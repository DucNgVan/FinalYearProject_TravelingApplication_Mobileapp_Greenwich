# Giai đoạn 4.2 — Tài liệu Kiến trúc Tổng thể SAD / HLD: Mô hình 4+1 Architectural Views

> **Tài liệu:** Software Architecture Document (SAD) / High-Level Design (HLD) — Mô hình 4+1 Views (Kruchten)  
> **Vai trò phụ trách:** Principal Software Architect  
> **Phiên bản đối chiếu:** Production Baseline `TD-123`  

---

## 1. Logical View (Góc nhìn Logic — Miền Nghiệp vụ & Dữ liệu Polyglot)

Nomadix phân tách rõ ràng miền dữ liệu theo tính chất giao dịch và hình thái tài liệu:
- **Miền Quan hệ 3NF ACID (PostgreSQL 16 — `docker/init-db/01-init.sql` & `02-social-postgis-schema.sql`):**
  - *Identity & RBAC (9 bảng):* `roles`, `permissions`, `role_permissions`, `users`, `user_preferences`, `user_refresh_tokens`, `user_oauth_accounts`, `password_reset_tokens`, `auth_audit_logs`.
  - *Bookings & Payment Metadata (8 bảng):* `traveler_profiles`, `saved_offers`, `bookings`, `flight_bookings`, `hotel_bookings`, `booking_passengers`, `payment_transactions`, `affiliate_outbound_clicks`.
  - *Group Expenses & Collaboration Ledger (4 bảng):* `trip_members`, `trip_expenses`, `trip_expense_splits`, `trip_settlements`.
  - *Gamification Core (7 bảng):* `landmarks`, `checkins`, `badges`, `user_badges`, `quizzes`, `quiz_questions`, `quiz_attempts`.
  - *Geo/Social PostGIS Extension (11 bảng mở rộng):* `cities`, `places`, `posts`, `post_media`, `post_interactions`, `comments`, `friendships`, `conversations`, `conversation_participants`, `messages`, `reports`.
- **Miền Tài liệu Linh hoạt (MongoDB Atlas 7 — `server/src/models/`):**
  - `Itinerary` (days, stops, Cloudflare R2 `media[]`, `packingList[]`, `collaborators[]` với `OWNER/EDITOR/VIEWER`, `visibility: PRIVATE/LINK_ONLY/PUBLIC`, `recapToken`).
  - `SocialConversation` (Squad Chat gắn `tripId` & Direct Messages), `TripMemory`, `UgcPlace`, `SupportTicket` (Live Chat + `CONTENT_REPORT`), `UserNotification`, `UserGamificationBadge`, `ModerationReport`.
- **Miền Bộ nhớ Tạm (Redis 7):** Khóa cache `flight:*` (1800s), `hotel:*` (3600s), `weather:*`, `landmark:*` (24h), bộ đếm rate-limit & check-in nonce (300s).

### 1.1 Sơ đồ Thực thể Quan hệ Đa kho (Polyglot Logical ERD)

```mermaid
erDiagram
    USERS {
        uuid id PK
        string email
        string full_name
        string password_hash
        uuid role_id FK
        timestamp created_at
    }
    BOOKINGS {
        uuid id PK
        uuid user_id FK
        string booking_type
        string provider_ref
        decimal total_amount
        string currency
        string status
    }
    TRIP_MEMBERS {
        uuid id PK
        string trip_id
        uuid user_id FK
        string role
        timestamp joined_at
    }
    TRIP_EXPENSES {
        uuid id PK
        string trip_id
        uuid paid_by FK
        string split_mode
        decimal total_amount
        string receipt_url
    }
    TRIP_EXPENSE_SPLITS {
        uuid id PK
        uuid expense_id FK
        uuid user_id FK
        decimal owed_amount
    }
    TRIP_SETTLEMENTS {
        uuid id PK
        string trip_id
        uuid from_user_id FK
        uuid to_user_id FK
        decimal amount
        string status
    }
    ITINERARY_MONGO {
        string object_id PK
        uuid owner_id
        string title
        string visibility
        string recap_token
        jsonb collaborators_array
        jsonb days_stops_r2_media
        jsonb packing_checklist
    }
    SUPPORT_TICKET_MONGO {
        string object_id PK
        uuid user_id
        string category
        string status
        string source_type
        jsonb messages_array
    }
    USER_NOTIFICATION_MONGO {
        string object_id PK
        uuid user_id
        string type
        string title
        boolean is_read
        timestamp created_at
    }

    USERS ||--o{ BOOKINGS : places
    USERS ||--o{ TRIP_MEMBERS : joins_with_rbac
    USERS ||--o{ TRIP_EXPENSES : pays
    TRIP_EXPENSES ||--|{ TRIP_EXPENSE_SPLITS : splits_into
    USERS ||--o{ TRIP_SETTLEMENTS : settles_debt
    USERS ||--o{ ITINERARY_MONGO : owns_or_collaborates
    ITINERARY_MONGO ||--o{ TRIP_EXPENSES : links_by_trip_id
    USERS ||--o{ SUPPORT_TICKET_MONGO : submits
    USERS ||--o{ USER_NOTIFICATION_MONGO : receives
```

---

## 2. Process View (Góc nhìn Tiến trình — Đồng thời, Bất đồng bộ & Thời gian thực)

Góc nhìn này mô tả cách hệ thống xử lý các tiến trình đồng thời (multi-device sync), tác vụ bất đồng bộ nặng (5-Agent AI, upload ảnh R2), phát tán sự kiện qua Socket.IO (`server/src/realtime/chat.socket.js`) và ngăn ngừa tranh chấp/flood.

### 2.1 Kiến trúc Phòng & Sự kiện Thời gian thực (`chat.socket.js`)
- **Cổng xác thực JWT:** Mọi kết nối WebSocket đều qua middleware `io.use(...)` giải mã `accessToken` và gắn `socket.userId`.
- **Quản lý đa thiết bị an toàn:** Bản đồ `userSocketCounts` đếm số socket sống của mỗi `userId`; chỉ đánh dấu offline khi thiết bị cuối cùng ngắt kết nối.
- **3 loại Room chuyên biệt:**
  1. `user:<userId>` — Nhận `notification:new`, `chat:read`, `chat:message` cá nhân và sự kiện được mời vào Plan.
  2. `trip:<tripId>` — Nhận `trip:updated` (khi `OWNER`/`EDITOR` thêm ảnh R2, đổi lịch trình, cập nhật Packing Checklist) và tin nhắn Squad Chat.
  3. `conv:<conversationId>` — Nhận trạng thái đang gõ `chat:typing`.

### 2.2 Biểu đồ Trình tự: Cộng tác Đa thiết bị & Thông báo Thời gian thực

```mermaid
sequenceDiagram
    participant DevA as Device A (OWNER)
    participant API as Express API + RBAC Guard
    participant R2 as Cloudflare R2 CDN
    participant Mongo as MongoDB (Itinerary + Notification)
    participant IO as Socket.IO Server
    participant DevB as Device B (VIEWER)

    DevB->>IO: Connect WSS (Bearer JWT) -> join user:B and trip:T1
    DevA->>API: POST /api/v1/itineraries/T1/stops/S1/media (Upload Photo)
    API->>API: Verify JWT + Role (OWNER/EDITOR allowed, VIEWER -> 403)
    API->>R2: PutObject optimized image
    R2-->>API: Return public zero-egress CDN URL
    API->>Mongo: Push media URL into Itinerary.days.stops.media
    API->>Mongo: Insert UserNotification for Squad Members
    API->>IO: emitTripUpdate(tripId=T1, eventType=MEDIA_ADDED, participantIds)
    API->>IO: emitUserNotification(userId=B, notification)
    API-->>DevA: 201 Created (Updated Stop)
    IO-->>DevB: Push event trip:updated (room trip:T1)
    IO-->>DevB: Push event notification:new (room user:B)
    DevB->>DevB: Auto-refresh Plan UI + Show NotificationToastBanner (<500ms)
```

---

## 3. Development View (Góc nhìn Phát triển — Tổ chức Monorepo & Phân tầng Code)

Dự án áp dụng cấu trúc **Monorepo thống nhất** tách sạch Client, Server, Hạ tầng Docker, Tài liệu Kỹ thuật và Memory Bank phục vụ quy trình **Solo XP + Strict TDD**:

```mermaid
flowchart TD
    Repo["FYP Monorepo Root (README.md · docker-compose.yml · render.yaml)"]

    Repo --> Client["client/ (React Native / Expo · 211+ Jest Suites)"]
    Client --> CScreens["src/screens/ (onboarding, auth, home, booking, plan, group, chat, account)"]
    Client --> CComps["src/components/ (common, booking, plan, map, gamification, social, support)"]
    Client --> CStores["src/stores/ (16 Zustand Stores + Logout Wipe)"]
    Client --> CTheme["src/theme/ (designTokens.js, colors.js, typography.js)"]
    Client --> CPreview["preview/admin.html (Omnichannel Support Console)"]

    Repo --> Server["server/ (Node.js / Express · 97+ CI Jest Suites)"]
    Server --> SRoutes["src/routes/ (18 API Route Modules)"]
    Server --> SServices["src/services/ (23 Domain Services)"]
    Server --> SAgents["src/agents/planner/ (10 Files: 5-Agent + Critic + Optimizer)"]
    Server --> SRealtime["src/realtime/chat.socket.js (Socket.IO Hub)"]
    Server --> SData["src/repositories/ (10) · src/models/ (4) · src/providers/ (11) · src/data/ (globalAirports, supportKB)"]

    Repo --> Infra["docker/init-db/ (01-init.sql · 02-social-postgis-schema.sql)"]
    Repo --> Docs["docs/product-engineering/ (4-Phase Complete Docs)"]
    Repo --> Mem["memory-bank/ (projectbrief, systemPatterns, activeContext, progress)"]
```

### Quy tắc Phụ thuộc Phân tầng (Strict Layering Rules)
1. **Routes** chỉ làm nhiệm vụ định tuyến, gắn Middleware (`auth`, `rbac`, `rateLimit`) và ủy quyền sang Controller/Service.
2. **Services** chứa toàn bộ quy tắc nghiệp vụ (Greedy Split, Anti-Spam Guardrails, RAG Grounding, RBAC `403`, Normalizer) — tuyệt đối không chọc trực tiếp SQL/Mongoose ngoài lớp Repository.
3. **Repositories & Providers** đóng gói toàn bộ giao tiếp DB và API đối tác, hỗ trợ chuyển đổi mượt sang Mock/Fallback trong môi trường CI không có mạng.

---

## 4. Physical View (Góc nhìn Vật lý — Hạ tầng Triển khai Thực tế)

Kiến trúc triển khai đám mây được định nghĩa rõ qua `render.yaml` (Production) và `docker-compose.yml` (Local Dev / Staging):

```mermaid
flowchart LR
    subgraph Users["End-User Devices"]
        IOS["iOS / Android Mobile Client (Expo)"]
        Browser["Web Browser (/recap/:token and /admin)"]
    end

    subgraph Edge["Edge Security and CDN"]
        RenderLB["Render HTTPS Load Balancer (TLS 1.3 Termination + WSS Upgrade)"]
        R2Edge["Cloudflare R2 Global CDN Edge (Zero-Egress Media)"]
    end

    subgraph Compute["Render Cloud Runtime (render.yaml)"]
        DockerWeb["Container: nomadix-api (Docker · Node.js · Port 5001 · Healthcheck /health)"]
    end

    subgraph ManagedData["Managed Cloud Data Plane (Private TLS Connections)"]
        Supabase["Supabase PostgreSQL 16 (TLS 5432)"]
        Atlas["MongoDB Atlas 7 Cluster (TLS 27017)"]
        ManagedRedis["Managed Redis 7 (TLS 6379)"]
    end

    subgraph CICD["CI / CD Automation"]
        GHActions["GitHub Actions (307+ CI Suites · 1,090+ Tests) -> Auto Deploy Render"]
    end

    IOS -- "HTTPS / WSS" --> RenderLB
    Browser -- "HTTPS / WSS" --> RenderLB
    IOS -- "HTTPS Image Fetch" --> R2Edge

    RenderLB -- "HTTP / WS Proxy :5001" --> DockerWeb
    DockerWeb -- "Encrypted SQL" --> Supabase
    DockerWeb -- "Encrypted Wire" --> Atlas
    DockerWeb -- "Encrypted Cache" --> ManagedRedis
    DockerWeb -- "S3 Upload" --> R2Edge
    GHActions -- "Build and Deploy on Green Main" --> DockerWeb
```

- **Môi trường phát triển cục bộ (`docker-compose.yml`):** Khởi chạy 3 container có `healthcheck` tự động: `nomadix_postgres` (`postgres:16-alpine` port `5432` nạp sẵn `./docker/init-db`), `nomadix_mongodb` (`mongo:7.0` port `27017`), và `nomadix_redis` (`redis:7-alpine` port `6379`).
- **Bảo mật cấu hình Production (`render.yaml`):** Các khóa bí mật (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`) tự sinh bảo mật; chuỗi kết nối `DATABASE_URL`, `MONGODB_URI`, `REDIS_URL` và API key bên thứ ba (`DUFFEL_API_KEY`, `NUITEE_API_KEY`, `GEMINI_API_KEY`, `R2_*`) được quản lý ngoài mã nguồn qua Secret Manager (`sync: false`).

---

## 5. +1 Scenarios (5 Kịch bản Use Case Trọng yếu Kiểm chứng Chéo 4 Góc nhìn)

Để kiểm chứng cả 4 góc nhìn (**Logical · Process · Development · Physical**) khớp nhau không mâu thuẫn, dưới đây là chạy thử trên giấy cho 5 kịch bản xương sống của hệ thống:

### Scenario 1: Tìm kiếm Vé Máy Bay Liên lục địa `ZRH -> DAD` (Global Booking)
- **Development:** `FlightSearchScreen.js` → `flight.routes.js` → `booking.service.js` → `duffel.provider.js` + `normalizer.service.js`.
- **Logical:** Đọc danh mục `186` hub (`globalAirports.js`), cache kết quả Duffel vào khóa Redis `flight:ZRH:DAD:*` (TTL `1800s`).
- **Process:** Tìm sân bay debounced gọi Duffel Places; truy vấn offer không áp `maxPrice` ẩn; phân tích `P1DT11H15M` → `2,115m`; quy đổi FX và khử trùng theo `routeSignature` trả `19+` hành trình.
- **Physical:** Mobile → Render LB (TLS) → Docker `nomadix-api:5001` → Redis (miss → gọi Duffel API HTTPS → lưu cache) → trả JSON nén về thiết bị.

### Scenario 2: Khởi tạo Kế hoạch 5-Agent AI & Chỉnh sửa `< 50ms` + Chặn quyền `VIEWER`
- **Development:** `PlanScreen.js` → `itinerary.routes.js` → `agents/planner/orchestrator.js` & `itineraryEditor.service.js`.
- **Logical:** Lưu tài liệu `Itinerary` vào MongoDB với `visibility: 'PRIVATE'`; lưu bảng phân quyền thành viên vào `collaborators[]` & PostgreSQL `trip_members`.
- **Process:** Chạy song song `WeatherAgent` (Open-Meteo) và `BudgetAgent`, hậu kiểm bằng `CriticAgent`; khi `OWNER` đổi vị trí stop, server phát `trip:updated` qua Socket.IO; nếu `VIEWER` gửi `PATCH`, middleware RBAC cắt ngay ở lớp Route trả `403 FORBIDDEN`.
- **Physical:** `nomadix-api` giao tiếp outbound HTTPS tới Gemini + Open-Meteo, ghi MongoDB Atlas, phát WSS qua Render LB tới tất cả thiết bị thuộc room `trip:<id>`.

### Scenario 3: Chia tiền Nhóm 3 Chế độ & Tối ưu Giao dịch Greedy $O(N \log N)$
- **Development:** `GroupScreen.js` → `expense.routes.js` → `expense.service.js` → `expense.repository.js` + `cloudinary.provider.js`.
- **Logical:** Bắt đầu ACID Transaction trên PostgreSQL ghi đồng thời `trip_expenses` + các dòng `trip_expense_splits`, đảm bảo bất biến $\sum \text{NetBalance}_i = 0$ và sinh bản ghi `trip_settlements`.
- **Process:** Tải ảnh hóa đơn lên CDN trước, sau đó chạy giao dịch DB; thuật toán Greedy sắp xếp $O(N \log N)$ rút gọn toàn bộ công nợ về $\le N - 1$ lệnh chuyển khoản.
- **Physical:** Ảnh đi trực tiếp tới Cloudflare R2/Cloudinary; giao dịch tài chính khóa chặt trên Supabase PostgreSQL 16 qua kết nối TLS 5432.

### Scenario 4: Báo cáo Nội dung Công khai Explore (`⋯`) & Hồ sơ Zero-PII
- **Development:** `HomeScreen.js` / `BlueprintCard` → `forum.routes.js` (`moderationRouter`) → `support.service.js` & `gamification.routes.js`.
- **Logical:** Ghi `ModerationReport` (`targetType: 'BLUEPRINT'`, `reason: FAKE_LOCATION | SENSITIVE_CONTENT`) + tự động sinh `SupportTicket` (`CONTENT_REPORT`) trên MongoDB; endpoint `/public-profile` chỉ chiếu các trường công khai (loại bỏ tuyệt đối `email`).
- **Process:** Khi Admin xử lý phiếu tại `/admin`, hệ thống lưu `UserNotification` và phát `notification:new` tới room `user:<reporterId>`.
- **Physical:** Admin Console tải từ `/admin` trên `nomadix-api`, kết nối chung cơ sở dữ liệu MongoDB Atlas và Socket.IO Hub.

### Scenario 5: Phễu Hỗ trợ RAG AI Deflection & Bảo vệ Hàng đợi Live Support
- **Development:** `HelpSupportModal.js` → `AiSupportChatModal.js` → `support.routes.js` → `aiSupport.service.js` + `support.service.js`.
- **Logical:** Nạp 7 danh mục / 21 hướng dẫn (`supportKnowledgeBase.js`); lưu Ticket & tin nhắn thật vào MongoDB `SupportTicket`; bộ đếm chống flood & giới hạn 3 ticket mở kiểm soát ở tầng Service/Redis.
- **Process:** AI trả lời dựa trên tài liệu thật (`POST /ai-chat`); nếu khách tự giải quyết → ghi nhận `POST /triage/deflected`; nếu leo thang gặp người thật → kiểm tra anti-spam (`409 DUPLICATE_TICKET`, `429 ACTIVE_TICKET_LIMIT`, `429 RATE_LIMITED`) trước khi đẩy vào hàng đợi `/admin`.
- **Physical:** Lưu lượng câu hỏi cơ bản được Gemini Flash-Lite + kho tri thức cục bộ hấp thụ ngay tại container `nomadix-api`, bảo vệ băng thông vận hành của đội ngũ CSKH trên `/admin`.
