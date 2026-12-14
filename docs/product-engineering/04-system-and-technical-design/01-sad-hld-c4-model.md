# Giai đoạn 4.1 — Tài liệu Kiến trúc Tổng thể SAD / HLD: Mô hình C4 (Levels 1 → 4)

> **Tài liệu:** Software Architecture Document (SAD) / High-Level Design (HLD) — Bộ sơ đồ C4 Model  
> **Vai trò phụ trách:** Solution Architect / Tech Lead  
> **Phiên bản đối chiếu:** Production Baseline `TD-123` (Monorepo · Modular Monolith · Polyglot Persistence)  

---

## 1. Tổng quan Kiến trúc (Architecture Philosophy)

Nomadix áp dụng phong cách **Modular Monolith kết hợp Polyglot Persistence và Real-time Event Bus (Socket.IO)**:
- **Tại sao chọn Modular Monolith thay vì Microservices sớm?** Cho phép đội ngũ phát triển nhanh theo XP/TDD, loại bỏ độ trễ mạng nội bộ giữa 18 nhóm nghiệp vụ, chia sẻ nhất quán lớp kiểm tra toàn vẹn chéo (`crossDbIntegrity.service.js`), đồng thời vẫn tách rạch ròi ranh giới module (`routes → controllers → services → repositories → providers`) để sẵn sàng tách dịch vụ độc lập (như AI Planner hoặc Booking Aggregator) khi lưu lượng vượt ngưỡng.
- **Tại sao chọn Polyglot Persistence?** Mỗi kho dữ liệu đảm nhận đúng thế mạnh cốt lõi: **PostgreSQL 16** cho quan hệ 3NF & giao dịch tài chính ACID, **MongoDB Atlas 7** cho tài liệu lồng nhau tiến hóa nhanh (lịch trình, chat, ticket, thông báo), **Redis 7** cho Cache-Aside `< 50ms` & chống spam.

---

## 2. C4 Level 1 — System Context Diagram (Ngữ cảnh Hệ thống)

Sơ đồ xác định ranh giới của **Nomadix Platform**, 4 nhóm người dùng tương tác trực tiếp và các hệ thống đối tác bên ngoài.

```mermaid
flowchart TD
    Traveler["Traveler (Solo / Trip Owner)"]
    Companion["Squad Member (EDITOR / VIEWER)"]
    Guest["Web Recap Guest Viewer"]
    Admin["Support and Moderation Admin"]

    Nomadix["Nomadix Travel Platform (Mobile App + API Gateway + Web Recap + Admin Console)"]

    Duffel["Duffel Flights and Places API v2 (9000+ Airports / Live Offers)"]
    Nuitee["Nuitee / LiteAPI v3 and StayingAPI (Live Hotels)"]
    Gemini["Google Gemini 2.5 Flash / Flash-Lite (5-Agent Planner and RAG AI Support)"]
    Mapbox["Mapbox GL and Places API (Zero-Drift Route Maps and Geocoding)"]
    Weather["Open-Meteo Weather API (Daily Trip Forecasts)"]
    MediaCDN["Cloudflare R2 and Cloudinary CDN (Stop Photos and Bill Receipts)"]

    Traveler -- "Plans trips, books flights/hotels, splits bills, chats (HTTPS / WSS)" --> Nomadix
    Companion -- "Collaborates in real time, views/edits per RBAC (HTTPS / WSS)" --> Nomadix
    Guest -- "Views shared trip recap via /recap/:token (HTTPS)" --> Nomadix
    Admin -- "Resolves live tickets and content reports at /admin (HTTPS / WSS)" --> Nomadix

    Nomadix -- "Searches live flights and airports (HTTPS JSON)" --> Duffel
    Nomadix -- "Queries hotel availability and rates (HTTPS JSON)" --> Nuitee
    Nomadix -- "Executes 5-Agent planning and RAG support replies (HTTPS JSON)" --> Gemini
    Nomadix -- "Loads map tiles, routes and POI geodata (HTTPS)" --> Mapbox
    Nomadix -- "Fetches destination forecasts (HTTPS JSON)" --> Weather
    Nomadix -- "Uploads and serves zero-egress media (S3 API / HTTPS)" --> MediaCDN
```

---

## 3. C4 Level 2 — Container Diagram (Các Khối Chạy Độc lập & Giao thức)

Phóng to bên trong hộp **Nomadix Travel Platform** để thấy rõ các container triển khai độc lập và giao thức giao tiếp.

```mermaid
flowchart TD
    subgraph ClientTier["Client and Web Surfaces"]
        MobileApp["Nomadix Mobile App (React Native / Expo · 16 Zustand Stores · Mapbox WebGL)"]
        WebPortal["Web Recap and Support Admin UI (HTML/JS served via /recap/:token and /admin)"]
    end

    subgraph AppTier["Application Container (Docker · Render Port 5001)"]
        ApiGateway["Express.js Modular API Server (18 Route Modules · Helmet · CORS · JWT Auth)"]
        SocketServer["Socket.IO Real-Time Server (JWT Handshake · Rooms: user, trip, conv)"]
        AgentEngine["5-Agent Neuro-Symbolic AI Planner + RAG AI Support Engine"]
    end

    subgraph DataTier["Polyglot Data Persistence Layer"]
        Postgres["PostgreSQL 16 (Supabase / Docker · 28+ Core 3NF ACID Tables)"]
        MongoDB["MongoDB Atlas 7 (Mongoose · Itineraries, Chat, Tickets, Notifications, Badges)"]
        Redis["Redis 7 (Cache-Aside TTL · Rate Limiting · Nonces)"]
        R2["Cloudflare R2 and Cloudinary (Object Storage and Global CDN)"]
    end

    MobileApp -- "REST JSON / JWT (HTTPS)" --> ApiGateway
    MobileApp -- "Bidirectional Events (WSS Socket.IO)" --> SocketServer
    WebPortal -- "REST JSON / Live Queue (HTTPS / WSS)" --> ApiGateway

    ApiGateway -- "Dispatches AI generation and RAG queries (In-Process Async)" --> AgentEngine
    ApiGateway -- "Emits trip:updated, chat:message, notification:new" --> SocketServer

    ApiGateway -- "SQL / ACID Transactions (TCP 5432 TLS)" --> Postgres
    ApiGateway -- "Document CRUD / Aggregations (TCP 27017 TLS)" --> MongoDB
    ApiGateway -- "Cache-Aside and Rate Limits (TCP 6379 TLS)" --> Redis
    ApiGateway -- "Media Upload / Presigned URLs (HTTPS S3)" --> R2
    AgentEngine -- "Reads/Writes Itinerary and KB Context" --> MongoDB
```

---

## 4. C4 Level 3 — Component Diagram (Cấu trúc Module Bên trong API Server & Mobile Client)

### 4.1 Backend Modular Monolith Components (`server/src/`)

```mermaid
flowchart LR
    subgraph Routes["18 Express Route Modules (server/src/routes)"]
        RAuth["auth · payment"]
        RBook["flight · hotel · places · weather · currency"]
        RPlan["itinerary · blueprint · recap · expense"]
        RSocial["tripChat · social · feed · notification · gamification"]
        RSupport["support · forum · moderation"]
    end

    subgraph Services["23 Domain Services (server/src/services)"]
        SAuth["auth · token · otp · payment"]
        SBook["booking · normalizer · cache · places · weather · currency"]
        SPlan["itinerary · itineraryEditor · blueprint · recap · expense"]
        SCollab["social · feed · notification · gamification · crossDbIntegrity"]
        SSupport["aiSupport (RAG) · support (Anti-Spam) · forum"]
    end

    subgraph Engines["Specialized Engines and Gateways"]
        Planner["5-Agent Planner (orchestrator, scout, discovery, weather, budget, routeOptimizer, synthesizer, critic)"]
        Socket["chat.socket.js (JWT Gate · Presence · Rooms)"]
        Providers["11 External Providers (duffel, nuitee, stayingapi, cloudflareR2, cloudinary, weather, currency, places, opentripmap, google, mock)"]
        Repos["10 Repositories (user, itinerary, expense, social, feed, gamification, notification, support, placeUgc, forum)"]
    end

    RAuth --> SAuth
    RBook --> SBook
    RPlan --> SPlan
    RSocial --> SCollab
    RSupport --> SSupport

    SPlan --> Planner
    SCollab --> Socket
    SPlan --> Socket
    SSupport --> Socket
    SBook --> Providers
    SPlan --> Providers
    SAuth --> Repos
    SPlan --> Repos
    SCollab --> Repos
    SSupport --> Repos
```

### 4.2 Mobile Client State & Screen Architecture (`client/src/`)
- **16 Zustand Stores (`client/src/stores/`):** `auth`, `itinerary`, `blueprint`, `booking`, `expense`, `social`, `notification`, `support`, `gamification`, `memory`, `places`, `currency`, `connectivity`, `payment`, `feed`, `theme`.
- **8 Nhóm Màn hình (`client/src/screens/`):** `onboarding`, `auth`, `home`, `booking`, `plan`, `group`, `chat`, `account`.
- **Cơ chế Logout Hygiene:** Khi gọi `auth.store.logout()`, 10+ store nghiệp vụ nhận tín hiệu reset đồng loạt về trạng thái sạch ban đầu.

---

## 5. C4 Level 4 — Code Level Diagrams (Chi tiết 3 Module Phức tạp Nhất)

### 5.1 Module 1: 5-Agent Neuro-Symbolic AI Planner & Critic Loop (`server/src/agents/planner/`)

```mermaid
classDiagram
    class PlannerOrchestrator {
        +generateItinerary(wizardInput, userContext) ItineraryDraft
        -resolveBaseHub(hotelOrCenter) GeoPoint
        -runParallelEnrichment(destination, dates, budget) ContextBundle
    }
    class ScoutAndDiscoveryAgent {
        +discoverCandidatePOIs(destination, interests, hub) List~POI~
    }
    class WeatherAgent {
        +fetchDailyForecast(coords, startDate, endDate) List~DayWeather~
    }
    class BudgetAgent {
        +allocateDailyCaps(totalBudget, currency, days, pace) BudgetPlan
    }
    class RouteOptimizerAgent {
        +clusterByDay(pois, days, pace) DayClusters
        +orderClosedLoop(dayStops, baseHub) OrderedStops
        +insertRushHourBuffers(stops) TimedStops
    }
    class SynthesizerAgent {
        +composeItinerary(clusters, weather, budget) ItineraryDraft
    }
    class CriticAgent {
        +evaluate(draft, constraints) CriticVerdict
        -checkNoConsecutiveRestaurants(day) Boolean
        -checkNoZigZagDetour(day, baseHub) Boolean
        -checkPaceBalance(day, pace) Boolean
    }
    class ItineraryEditorService {
        +applyDirectEdit(tripId, opType, payload) UpdatedItinerary
        +undoLastEdit(tripId) RestoredItinerary
    }

    PlannerOrchestrator --> ScoutAndDiscoveryAgent : 1. Open-world POI discovery
    PlannerOrchestrator --> WeatherAgent : 2a. Parallel forecast
    PlannerOrchestrator --> BudgetAgent : 2b. Parallel budget split
    PlannerOrchestrator --> RouteOptimizerAgent : 3. Geo clustering and loop
    PlannerOrchestrator --> SynthesizerAgent : 4. LLM structured synthesis
    SynthesizerAgent --> CriticAgent : 5. Symbolic verification loop
    CriticAgent --> SynthesizerAgent : Re-synthesize if violations found
    ItineraryEditorService ..> PlannerOrchestrator : Direct <50ms edits post-generation
```

### 5.2 Module 2: Thuật toán Tối ưu Chia nợ Nhóm Greedy $O(N \log N)$ (`expense.service.js`)

```mermaid
classDiagram
    class ExpenseService {
        +createExpense(tripId, actorId, payload) ExpenseRecord
        +computeNetBalances(expenses, members) Map~UserId,Decimal~
        +calculateMinimumCashFlow(netBalances) List~SettlementTransfer~
        -validateSplitConservation(totalAmount, splits, mode) Boolean
    }
    class SplitStrategy {
        <<enumeration>>
        EQUAL
        BY_AMOUNT
        BY_ITEMS
    }
    class SettlementTransfer {
        +String fromUserId
        +String toUserId
        +Decimal amount
        +String currency
    }

    ExpenseService --> SplitStrategy : Validates exact sum match
    ExpenseService --> SettlementTransfer : Greedy sort O(N log N) produces at most N-1 transfers
```

- **Bất biến toán học được kiểm chứng:**
  1. $\sum_{k} \text{Split}_k = \text{ExpenseTotal}$ (bất kể chế độ `EQUAL`, `BY_AMOUNT`, hay `BY_ITEMS`).
  2. $\sum_{i=1}^{N} \text{NetBalance}_i = 0$.
  3. Tách `Debtors` ($\text{bal} < 0$) và `Creditors` ($\text{bal} > 0$), sắp giảm dần theo trị tuyệt đối ($O(N \log N)$), mỗi vòng ghép $\min(|\text{debtor}|, \text{creditor})$ xóa sổ ít nhất 1 đỉnh nên luôn dừng sau tối đa $N - 1$ bước.

### 5.3 Module 3: Pipeline Chuẩn hóa Chuyến bay Quốc tế (`TD-123`) & RAG AI Support (`TD-121`)

```mermaid
sequenceDiagram
    participant Client as FlightSearchScreen
    participant API as flight.routes / booking.service
    participant Duffel as duffel.provider.js
    participant Norm as normalizer.service.js

    Client->>API: GET /api/v1/flights/search (origin=ZRH, dest=DAD, maxPrice=null)
    API->>Duffel: searchFlights(ZRH, DAD, date)
    Duffel-->>Duffel: Parse ISO duration P1DT11H15M -> 2115m
    Duffel-->>Duffel: Set arrivalTime = lastSegment.arriving_at
    Duffel-->>Duffel: Convert FX (EUR/CHF/GBP/USD) -> VND + build routeSignature(layoverAirports)
    Duffel-->>API: Raw normalized offers
    API->>Norm: deduplicateFlights(offers) using airline + departure + routeSignature
    Norm-->>API: 19+ distinct international itineraries (lowest fare per unique routing)
    API-->>Client: 200 OK (Sorted offers + multi-day badges + city names)
```

- **Song song cho RAG AI Support (`aiSupport.service.js`):** Truy vấn người dùng → Chuẩn hóa văn bản & chấm điểm liên quan trên 21 hướng dẫn (`supportKnowledgeBase.js`) → Ghép Top-K đoạn hướng dẫn làm grounding context cho Gemini Flash-Lite (hoặc deterministic fallback khi offline) → Trả `{ reply, matchedGuides, shouldEscalate, suggestedAction }` → Nếu khách cần người thật, chuyển toàn bộ transcript vào `support.service.createTicket(...)` có kiểm duyệt anti-spam (`409` / `429`).
