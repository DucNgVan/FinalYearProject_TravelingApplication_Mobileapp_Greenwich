# Nomadix Travel Social Platform — Production System Architecture & Security Blueprint

> **Role:** Principal Software Architect & Senior Security Engineer  
> **Scope:** High-Concurrency Location-Based Travel Social Media Platform (Posts, Multi-Photo Media, Geo-Trending, Hybrid News Feed, Friend Graph, Real-Time Direct Messaging, Content Safety & Gamification XP)

---

## 1. High-Level System Architecture (Mermaid)

```mermaid
flowchart TB
    subgraph Client["Mobile Client (React Native / Expo)"]
        UI["HomeScreen Social Feed\n(For You | Trending | Saved)"]
        Composer["Multi-Photo Post Composer\n(PUBLIC | FRIENDS_ONLY | PRIVATE)"]
        ChatUI["DirectMessageModal\n(1-1 & Group Chat + Location Cards)"]
    end

    subgraph Edge["Edge & Media Delivery"]
        CDN["AWS CloudFront CDN\n(Signed / Clean WebP & AVIF)"]
        S3Raw["AWS S3 Raw Quarantine Bucket\n(Direct Client Presigned PUT)"]
        S3Clean["AWS S3 Clean Media Bucket\n(EXIF-Stripped & Moderated)"]
    end

    subgraph API["Backend Modular API Cluster (Node.js / TypeScript / Express)"]
        Gateway["API Gateway + JWT Auth\n+ Zod Strict Validation"]
        RateLimit["Redis Sliding Window\nRate Limiter"]
        SocialSvc["Social Feed, Bookmarks\n& Geo-Trending Service"]
        FriendSvc["Canonical Friend Graph\n& Two-Way Block Guard"]
        ChatGW["Socket.io WebSocket Gateway\n(Typing + Read Receipts)"]
        GamifySvc["Gamification XP Engine\n(Posts + Likes + UGC Places)"]
    end

    subgraph Async["Async Queue & Workers (BullMQ)"]
        QMedia["media-sanitize-queue"]
        QFeed["feed-fanout-queue"]
        MediaWorker["Sharp Image Worker\n(Strip EXIF GPS -> WebP/AVIF)"]
        AIMod["AI Moderation Gate\n(OpenAI Moderation + AWS Rekognition)"]
        FanoutWorker["Hybrid Fan-out Worker\n(Push <10k followers / Pull KOL)"]
    end

    subgraph Data["Data & State Layer"]
        PG["PostgreSQL 16 + PostGIS\n(11 Tables + GIST Spatial & Composite Indexes)"]
        Redis["Redis Cluster\n(Feed ZSET, Counter Cache,\nRate Limit, Socket Pub/Sub)"]
    end

    Composer -->|"1. Request Presigned URL"| Gateway
    Composer -->|"2. Direct PUT (MIME + <=10MB)"| S3Raw
    S3Raw -->|"3. ObjectCreated Event"| QMedia
    QMedia --> MediaWorker
    MediaWorker -->|"4. Strip EXIF & Transcode"| AIMod
    AIMod -->|"5a. APPROVED"| S3Clean
    AIMod -->|"5b. REJECTED -> Quarantine"| PG
    S3Clean --> CDN
    CDN --> UI

    UI --> Gateway
    Gateway --> RateLimit
    RateLimit --> Redis
    Gateway --> SocialSvc
    Gateway --> FriendSvc
    SocialSvc -->|"PostGIS ST_DWithin + Time-Decay"| PG
    SocialSvc -->|"Hybrid Feed ZSET + Cursor"| Redis
    SocialSvc -->|"Publish Post Event"| QFeed
    QFeed --> FanoutWorker
    FanoutWorker --> Redis
    SocialSvc -->|"Award +120/+15/+25/+20 XP"| GamifySvc
    GamifySvc --> PG

    ChatUI <-->|"WSS Real-Time"| ChatGW
    ChatGW <-->|"Redis Pub/Sub Multi-Node Sync"| Redis
    ChatGW --> PG
```

---

## 2. End-to-End Data Flow (Upload → EXIF Strip → AI Moderation → Hybrid Fan-out → Geo-Trending → Chat)

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile Client
    participant API as Social API (Zod + RateLimit)
    participant S3 as AWS S3 (Raw -> Clean)
    participant Worker as BullMQ Media & AI Worker
    participant PG as PostgreSQL 16 + PostGIS
    participant Redis as Redis (ZSET + Pub/Sub)
    participant Chat as Socket.io Chat Gateway

    App->>API: POST /api/v1/social/media/presign (mimeType, sizeBytes <= 10MB)
    API-->>App: Presigned PUT URL + rawKey + cdnUrl
    App->>S3: PUT raw image bytes directly to S3 Quarantine
    S3->>Worker: Trigger media-sanitize-queue job
    Worker->>Worker: sharp(buf).rotate().webp() [Strip all EXIF GPS/Camera metadata]
    Worker->>Worker: AI Moderation (AWS Rekognition / OpenAI Moderation)
    alt Unsafe Content Detected
        Worker->>PG: Mark post_media.moderation_status = REJECTED
    else Safe Content
        Worker->>S3: Store clean WebP/AVIF in Clean Bucket
        Worker->>PG: Mark post_media.exif_stripped = true, APPROVED
    end

    App->>API: POST /api/v1/social/posts (caption, place_id, lat/lng, privacy)
    API->>API: Zod schema validation + Sliding Window Rate Limit + AI Text Moderation
    API->>PG: INSERT INTO posts (location = ST_MakePoint(lng, lat)::geography)
    API->>PG: Award Gamification XP (+120 XP)
    API->>Redis: Hybrid Fan-out (Push postId into friends' feed:zset; KOLs pulled on read)

    App->>API: GET /api/v1/social/trending?lat=...&lng=...&radiusKm=20&category=Food
    API->>PG: ST_DWithin(location, userPoint, 20000) + Two-Way Block & Privacy SQL Guard + Time-Decay Score
    PG-->>App: Ranked Geo-Trending posts + nextCursor

    App->>Chat: emit("message:send", { conversationId, type: "LOCATION_CARD", attachment })
    Chat->>PG: Verify participant & no Two-Way Block -> INSERT INTO messages
    Chat->>Redis: PUBLISH chat:conv:{id} (Cross-server delivery)
    Redis-->>Chat: Deliver to recipient node -> emit("message:new") + read receipt
```

---

## 3. Core Engineering Invariants

### 3.1 Hybrid Fan-out & Cursor-Based Pagination
- **Normal Users (`followers_count < 10,000`):** Push `post_id` into followers' Redis Sorted Sets `feed:user:{id}` scored by `epoch_ms` (capped at `ZREMRANGEBYRANK` top 500 entries).
- **KOL / High-Fanout Accounts (`is_kol = true`):** Skipped during write fan-out; dynamically merged on feed read from PostgreSQL indexed by `(author_id, created_at DESC, id DESC)`.
- **Cursor Pagination:** Strictly keyed on `(created_at, id)` (`UUIDv7` / composite cursor token) — never `OFFSET` — eliminating duplicate or skipped posts during concurrent writes.

### 3.2 Geo-Trending Time-Decay Formula
$$\text{TrendingScore} = \frac{1.0 \cdot \text{likes} + 2.5 \cdot \text{comments} + 3.0 \cdot \text{bookmarks} + 1.0}{(\text{age\_hours} + 2.0)^{1.5}}$$
Combined with PostGIS `ST_DWithin(p.location, ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography, $radiusMeters)` backed by a `GIST` spatial index for sub-15ms radius queries across `5km`, `20km`, and `50km`.

### 3.3 Security, Privacy & App Store / Google Play UGC Compliance
1. **Media Security:** Strict allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/avif`), hard cap `10MB`, direct-to-S3 Presigned PUT URLs (never proxying raw uploads through Node memory), mandatory BullMQ worker **EXIF stripping** (`sharp.rotate()` without `.withMetadata()`) to prevent GPS coordinate leaks.
2. **Canonical Friend Graph & Two-Way Block:** Enforced at the database schema level via `CHECK (user_low_id < user_high_id)` and `UNIQUE (user_low_id, user_high_id)`. Every SQL read for feed, trending, comments, profiles, and chat applies a mandatory `NOT EXISTS` two-way block guard and `PUBLIC | FRIENDS_ONLY | PRIVATE` privacy predicate.
3. **Content Safety:** Pre-publish AI Moderation gate + `POST /api/v1/social/reports` + immediate Two-Way Block hiding offensive users in <100ms.
4. **Anti-Spam:** Redis Sliding Window Rate Limiter (`ZREMRANGEBYSCORE` + `ZCARD`) tuned per action (`posts`, `comments`, `friend_requests`, `messages`) + strict **Zod** schema validation.

### 3.4 Gamification XP Integration
| Traveler Action | XP Reward | Purpose |
| :--- | :---: | :--- |
| `POST_CREATED` (Verified travel photo post) | **+120 XP** | Encourages high-quality local travel stories |
| `LIKE_RECEIVED` | **+15 XP** | Rewards community-validated recommendations |
| `COMMENT_ADDED` | **+25 XP** | Encourages helpful travel Q&A in comments |
| `BOOKMARK_RECEIVED` | **+20 XP** | Rewards save-worthy itineraries & hidden gems |
| `UGC_PLACE_CONTRIBUTED` (Tier-3 New Spot) | **+150 XP** | Enriches Nomadix's proprietary local Places DB |
