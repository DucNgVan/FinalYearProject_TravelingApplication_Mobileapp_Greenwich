# Giai đoạn 3.1 — Information Architecture (IA) & User Flows

> **Tài liệu:** Kiến trúc Thông tin (Sitemap), Cây Điều hướng & Luồng Tương tác Người dùng (bao gồm Error, Empty, Offline & Viewer States)  
> **Vai trò phụ trách:** UX Designer / Product Architect  
> **Phiên bản đối chiếu:** Production Baseline `TD-123`  

---

## 1. Kiến trúc Thông tin Tổng thể (Information Architecture & Sitemap)

Sau cú pivot chiến lược sang **Privacy-First Travel Utility (`TD-105`)**, cấu trúc điều hướng của Nomadix được tinh gọn thành **3 bề mặt (Surfaces)** rõ ràng:
1. **Mobile App — Thanh Dock nổi 5 Tab (Floating Nav Dock):** `Flights` · `Hotels` · `Explore (N)` (nút tròn trung tâm nổi bật) · `Plan` · `Profile`.
2. **Global Overlays & Modals:** Chuông thông báo + `NotificationToastBanner`, `TravelerProfileModal` (Zero-PII), `TripWizardModal` (5-Agent AI), `HelpSupportModal` (KB → AI Support Chatbox → Live Chat), `GroupScreen` (Expense Hub), `ChatScreen` (Squad Chat & DM).
3. **Web Surfaces (Phục vụ trực tiếp từ Express Server):**
   - `GET /recap/:token` — Trang **Web Recap** chia sẻ hành trình đẹp mắt cho bạn bè/gia đình mà không cần cài app.
   - `GET /admin` — **Omnichannel Support & Content Moderation Console** cho nhân viên CSKH.

### 1.1 Sơ đồ Cấu trúc Trang (Sitemap)

```mermaid
flowchart TD
    Root["Nomadix Platform"]

    Root --> Gate["Auth and Onboarding Gate"]
    Gate --> Onboard["OnboardingScreen"]
    Gate --> Login["LoginScreen and RegisterScreen"]
    Gate --> Forgot["ForgotPasswordScreen (OTP)"]

    Root --> Dock["5-Tab Floating Navigation Dock"]

    Dock --> TabFlights["Tab 1: Flights (FlightSearchScreen)"]
    TabFlights --> FAirports["Global Airport Picker (186 Hubs + Duffel Places 9000+)"]
    TabFlights --> FFilter["FlightFilterModal (maxPrice null default)"]
    TabFlights --> FBook["Flight Details and Checkout"]

    Dock --> TabHotels["Tab 2: Hotels (HotelSearchScreen)"]
    TabHotels --> HFeatured["Featured Stays (Real Resort Photos)"]
    TabHotels --> HResults["Nuitee / LiteAPI Live Results"]
    TabHotels --> HBook["Room Selection and Booking"]

    Dock --> TabExplore["Tab 3 Center: Explore / Home (HomeScreen)"]
    TabExplore --> Bell["Notification Center and Toast Banner"]
    TabExplore --> Blueprints["Public Blueprints Library"]
    Blueprints --> ForkAI["Fork and Remix with 5-Agent AI"]
    Blueprints --> ReportMenu["3-Dot Report Menu (FAKE_LOCATION / SENSITIVE_CONTENT)"]
    TabExplore --> QuickActions["Quick Hub: Group Expense and Squad Chat"]

    Dock --> TabPlan["Tab 4: Plan (PlanScreen)"]
    TabPlan --> PlanTabs["Active Plans vs History Plans"]
    TabPlan --> Wizard["5-Step AI Trip Wizard"]
    TabPlan --> PlanDetail["Itinerary Workspace"]
    PlanDetail --> MapView["Mapbox WebGL Route Map"]
    PlanDetail --> StopEdit["Direct Stop Edit (Swap / Move / Undo) + R2 Photos"]
    PlanDetail --> Manage["Squad Manage (Invites / Roles / Packing / Share 3-Tier)"]
    PlanDetail --> ExpenseHub["GroupScreen (Equal / Amount / Items + Greedy Split)"]
    PlanDetail --> SquadChat["ChatScreen (Trip Squad Chat and DMs)"]

    Dock --> TabProfile["Tab 5: Profile (ProfileScreen)"]
    TabProfile --> PBadges["Collectible 2-Column Achievements and GPS Check-in"]
    TabProfile --> PBookings["MyBookingsModal"]
    TabProfile --> PCards["PaymentCardsModal (Tokenized)"]
    TabProfile --> PSettings["AccountSettingsModal and AppSettingsModal (Theme / Currency)"]
    TabProfile --> PPrivacy["LegalPrivacyModal"]
    TabProfile --> PSupport["HelpSupportModal (21 Guides -> AI Chatbox -> Live Tickets)"]

    Root --> WebSurfaces["Web Surfaces"]
    WebSurfaces --> WebRecap["Web Recap (/recap/:token)"]
    WebSurfaces --> AdminConsole["Support and Moderation Console (/admin)"]
```

---

## 2. Cây Điều hướng & Cơ chế Kiểm soát Truy cập (Navigation Tree & Guards)

| Cấp độ | Màn hình / Modal | Điều kiện truy cập | Hành vi khi không đủ quyền / lỗi |
|---|---|---|---|
| **Public / Guest** | `Onboarding`, `Login`, `Register`, `ForgotPassword`, `/recap/:token`, `Flights/Hotels` xem trước | Không cần JWT | Hành động đặt chỗ, lưu kế hoạch, báo cáo bài viết (`⋯`) mở nhắc đăng nhập. |
| **Authenticated** | 5 Tab chính, `TravelerProfileModal`, `NotificationCenter`, `HelpSupportModal` | Yêu cầu JWT hợp lệ (`auth.store.js`) | Token hết hạn tự kích hoạt Refresh; Refresh lỗi tự đăng xuất sạch 10+ stores. |
| **Trip `OWNER`** | Toàn quyền `PlanScreen` + `Manage` + `Share 3-Tier` + `Instant Revoke` | Chủ sở hữu chuyến đi | — |
| **Trip `EDITOR`** | Sửa điểm dừng, tải ảnh R2, sửa `Packing Checklist`, thêm chi tiêu, Squad Chat | Được mời vai trò `EDITOR` | Ẩn nút xóa Plan & đổi quyền thành viên khác. |
| **Trip `VIEWER`** | Xem lịch trình, bản đồ, chi tiêu, hành lý (chỉ đọc) + nhắn tin Squad Chat | Được mời vai trò `VIEWER` | Hiển thị nhãn **View-only**, ẩn toàn bộ nút chỉnh sửa; API trả `403 FORBIDDEN`. |
| **Support Admin** | `/admin` Console | Tài khoản nhân viên / Admin key | Xử lý Live Ticket & báo cáo `CONTENT_REPORT`, bắn `notification:new` về App. |

---

## 3. Luồng Thao tác Trọng yếu (End-to-End User Flows)

### 3.1 Luồng 1: Tạo Lịch trình AI, Cộng tác Nhóm & Phân nhánh Quyền `VIEWER` / Offline / Error

```mermaid
flowchart TD
    Start["User opens Plan Tab"] --> CheckNet{"Network Online?"}
    CheckNet -- "No (Offline)" --> OfflineBanner["Show Offline Banner + Cached Read-Only Plans"]
    CheckNet -- "Yes" --> CheckEmpty{"Has Plans?"}

    CheckEmpty -- "No (Empty State)" --> EmptyCTA["Show Empty State: Create with AI or Explore Blueprints"]
    EmptyCTA --> OpenWizard["Open 5-Step AI Trip Wizard"]
    CheckEmpty -- "Yes" --> SelectPlan["Select Active Plan Card (Shows Member Count Badge)"]

    OpenWizard --> RunAgents["POST /api/v1/itineraries/ai-generate (5-Agent + Critic)"]
    RunAgents --> AgentOk{"Generation Succeeded?"}
    AgentOk -- "No (Timeout / 500)" --> GenError["Show Retryable Error Banner + Keep Wizard Input"]
    GenError --> RunAgents
    AgentOk -- "Yes" --> PlanReady["Open Plan Workspace (Default: PRIVATE)"]

    SelectPlan --> RoleGate{"Check User Role"}
    RoleGate -- "VIEWER" --> ReadOnlyUI["Lock Edit Buttons, Packing Checkboxes and Rename Input"]
    ReadOnlyUI --> ViewerChat["Allow Map View, Expense View, Squad Chat and Avatar Profile Tap"]

    RoleGate -- "OWNER or EDITOR" --> FullEditUI["Enable Direct Stop Swap, R2 Photo Upload and Packing DB Sync"]
    FullEditUI --> SocketEmit["Server Emits Socket.IO trip:updated"]
    SocketEmit --> PeerSync["Other Squad Devices Auto-Refresh in Under 1s"]
```

### 3.2 Luồng 2: Phễu Hỗ trợ Khách hàng 3 Tầng (KB → RAG AI Chatbox → Live Agent Anti-Spam)

```mermaid
flowchart TD
    OpenHelp["User opens Help and Support"] --> LoadKB["GET /api/v1/support/kb (7 Categories / 21 Guides)"]
    LoadKB --> SearchGuide{"Found Answer in KB?"}
    SearchGuide -- "Yes" --> SolvedKB["User Reads Guide -> Issue Resolved"]
    SearchGuide -- "No" --> OpenAI["Open AI Support Assistant Chatbox"]

    OpenAI --> AskAI["POST /api/v1/support/ai-chat (RAG Grounded in 21 Guides)"]
    AskAI --> AIResult{"AI Needs Human Escalation?"}
    AIResult -- "No (Self-Servable)" --> MarkDeflected["User Taps Solved -> POST /triage/deflected"]
    AIResult -- "Yes (Refund / Bug / Account)" --> EscalateBtn["Show Escalate to Live Support CTA"]

    EscalateBtn --> CreateTicket["POST /api/v1/support/tickets (With AI Transcript Context)"]
    CreateTicket --> SpamCheck{"Pass Anti-Spam Guardrails?"}
    SpamCheck -- "Duplicate Open Topic" --> Err409["HTTP 409 DUPLICATE_TICKET -> Redirect to Existing Ticket"]
    SpamCheck -- "Already 3 Open Tickets" --> Err429Limit["HTTP 429 ACTIVE_TICKET_LIMIT -> Prompt to Resolve Active Tickets"]
    SpamCheck -- "Pass" --> LiveChat["Open LiveSupportChatModal + Notify /admin Queue"]

    LiveChat --> SendMsg["Send Message"]
    SendMsg --> FloodCheck{"Under Rate Limit?"}
    FloodCheck -- "No (Flooding)" --> Err429Rate["HTTP 429 RATE_LIMITED -> Cooldown Notice"]
    FloodCheck -- "Yes" --> AdminReply["Admin Replies in /admin -> Emit notification:new Toast to User"]
```

### 3.3 Luồng 3: Tìm kiếm Vé Máy Bay Quốc tế Toàn cầu (`ZRH -> DAD`) & Trạng thái Biên

```mermaid
flowchart LR
    OpenFlights["Open FlightSearchScreen"] --> PickOrigin["Open Origin Airport Modal"]
    PickOrigin --> FilterRegion["Filter by Continent or Type 2+ Chars"]
    FilterRegion --> LivePlaces["Merge 186 Local Hubs + Debounced Duffel Places API"]
    LivePlaces --> SearchFlights["GET /api/v1/flights/search (maxPrice: null)"]
    SearchFlights --> HasResults{"Itineraries Found?"}
    HasResults -- "Yes (e.g. 19+ ZRH-DAD)" --> ShowCards["Render FlightCards (Multi-day Duration + Layovers + FX VND)"]
    HasResults -- "No (Empty State)" --> EmptyFlights["Show Empty State + Clear Filters / Try Nearby Dates CTA"]
    SearchFlights -- "Upstream Timeout" --> FallbackNotice["Graceful Fallback / Retry Banner (Zero Crash)"]
```

---

## 4. Quy chuẩn Thiết kế Các Trạng thái Đặc biệt (Edge-State Matrix)

| Trạng thái | Hành vi UI bắt buộc trên Nomadix |
|---|---|
| **Empty State (Trạng thái trống)** | Không bao giờ để màn hình trắng trơn. Luôn có icon vector Lucide tinh tế, 1 câu giải thích ngắn gọn và 1 CTA chính (VD: *No plans yet → Create with AI*, *No notifications yet*, *No flights match your filter → Reset Filters*). |
| **Loading State** | Sử dụng Skeleton shimmer hoặc chỉ báo tiến trình rõ ràng (VD: Wizard AI hiển thị tiến độ các tác tử `Scout → Weather → Optimizer → Critic` thay vì vòng xoay vô định). |
| **Error State** | Hiển thị thông báo lỗi thân thiện bằng ngôn ngữ người dùng (không lộ stack trace kỹ thuật), giữ nguyên dữ liệu đã nhập trong form và cung cấp nút `Retry`. |
| **Offline State** | `connectivity.store.js` kích hoạt banner báo mất kết nối ở mép trên, khóa các hành động cần ghi server và cho phép đọc dữ liệu lịch trình đã cache. |
| **Read-Only (`VIEWER`) State** | Gắn huy hiệu vai trò `VIEWER` rõ ràng, vô hiệu hóa/ẩn hoàn toàn các nút sửa/xóa để loại bỏ cảm giác bấm vào rồi mới bị báo lỗi. |
