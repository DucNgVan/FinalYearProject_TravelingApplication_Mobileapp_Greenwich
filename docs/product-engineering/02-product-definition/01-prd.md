# Giai đoạn 2.1 — PRD (Product Requirements Document)

> **Tài liệu:** Product Requirements Document (PRD) — Nomadix Platform  
> **Vai trò phụ trách:** Product Manager (PM)  
> **Phiên bản sản phẩm:** v1.0 Production Baseline (`TD-123`)  

---

## 1. Tổng quan Sản phẩm & Triết lý Thiết kế

**Nomadix** là nền tảng di động điều hành chuyến đi trọn gói theo định hướng **Privacy-First Travel Utility & Blueprint Library**. Sau cú pivot chiến lược tại `TD-103`–`TD-105` (loại bỏ Newsfeed mở và Q&A Forum nhiều nhiễu), sản phẩm tập trung tuyệt đối vào **9 phân hệ cốt lõi** phục vụ trọn vẹn vòng đời trước – trong – sau chuyến đi của cả cá nhân lẫn nhóm bạn.

---

## 2. Đặc tả Chi tiết Các Phân hệ Tính năng & Luồng Nghiệp vụ Chính

### 2.1 Định danh, Hồ sơ & Quyền Riêng tư (`Auth & Privacy Core`)
- **Mục tiêu:** Bảo vệ dữ liệu cá nhân ở mức cao nhất, đảm bảo tách biệt hoàn toàn giữa thiết bị dùng chung và tuyệt đối không rò rỉ PII (Email / SĐT).
- **Luồng nghiệp vụ chính:**
  - Đăng ký / Đăng nhập (Email + Mật khẩu băm Bcrypt), cấp phát cặp JWT Access + Refresh Token, khôi phục mật khẩu bằng OTP.
  - Quản lý thẻ thanh toán token hóa (`PaymentCardsModal`), tùy chỉnh tiền tệ mặc định (`VND/USD/EUR/...`), chuyển đổi Light/Dark Theme (`theme.store.js`).
  - **Hồ sơ Du khách Công khai Zero-PII (`TD-119`):** Khi bấm vào avatar bất kỳ thành viên nào (tại Explore, Plan Manage, Squad Chat, Direct Message), mở `TravelerProfileModal` gọi `GET /api/v1/gamification/users/:userId/public-profile` chỉ hiển thị tên, ảnh đại diện, cấp độ/XP, số chuyến đi, danh sách huy hiệu sưu tầm — **tuyệt đối không trả về Email hay SĐT**.
  - **Logout Hygiene (`TD-112`):** Đăng xuất xóa đồng loạt token và reset trạng thái của hơn 10 Zustand stores (`auth`, `itinerary`, `expense`, `booking`, `notification`, `support`, `social`, `gamification`, `blueprint`, `memory`).

### 2.2 Tìm kiếm & Đặt Vé Máy Bay Toàn Cầu (`Global Flights`)
- **Mục tiêu:** Tra cứu vé bay nội địa lẫn liên lục địa chính xác, đa hãng, đa chặng, không giới hạn địa lý.
- **Luồng nghiệp vụ chính:**
  - Gợi ý sân bay cân bằng toàn cầu (`186 sân bay quốc tế` trên 6 châu lục kèm bộ lọc khu vực `All · Asia · Europe · Americas · Oceania · Middle East & Africa`) kết hợp tìm kiếm trực tiếp **Duffel Places API (9,000+ sân bay)**.
  - Tìm chuyến bay live qua **Duffel Offers v2**, hỗ trợ chuyến bay quá cảnh nhiều chặng kéo dài qua ngày (`P1DT11H15M`), không áp ngưỡng `maxPrice` ẩn làm rơi kết quả quốc tế (`ZRH -> DAD` hiển thị `19+` hành trình).
  - Bộ lọc giá, số điểm dừng, hãng bay, khung giờ; chốt đặt vé sinh mã đặt chỗ và gửi **Notification xác nhận** tức thì.

### 2.3 Tìm kiếm & Đặt Khách sạn (`Global Hotels & Featured Stays`)
- **Mục tiêu:** Cung cấp lựa chọn lưu trú trực quan, có ảnh thật và đồng bộ liền mạch làm điểm gốc (Base Hub) cho lịch trình.
- **Luồng nghiệp vụ chính:**
  - Tra cứu khách sạn live qua **Nuitée/LiteAPI v3** & **StayingAPI**, kết hợp khu vực **Featured Stays** có ảnh bìa resort thật (`thumbnailUrl`).
  - Lọc theo số sao, mức giá, tiện ích; sau khi xác nhận đặt phòng, hệ thống ghi nhận vào `MyBookingsModal`, gửi **Notification thời gian thực** và cho phép gắn trực tiếp làm Base Hub trong Plan.

### 2.4 Explore Blueprint Library & Kiểm duyệt Nội dung (`Explore`)
- **Mục tiêu:** Thay thế mạng xã hội ồn ào bằng thư viện **Blueprints** (bản mẫu hành trình thực tế) sạch, hữu ích và có thể tái sử dụng ngay bằng AI.
- **Luồng nghiệp vụ chính:**
  - Hiển thị các hành trình đã được chủ sở hữu chủ động mở chế độ `Public Blueprint` (chỉ hiển thị những gì tác giả đồng ý chia sẻ).
  - **Fork & Remix with AI:** Người xem sao chép nhanh một Blueprint về làm kế hoạch riêng (`PRIVATE` mặc định) và tùy biến ngày đi/ngân sách bằng 5-Agent AI.
  - **Báo cáo nội dung vi phạm (`TD-120`):** Mọi thẻ công khai trên Explore đều có nút 3 chấm (`⋯`) cho phép người dùng báo cáo (`FAKE_LOCATION` — địa điểm giả/sai sự thật, `SENSITIVE_CONTENT` — hình ảnh/nội dung không hợp lệ hoặc phản cảm), tự động tạo phiếu kiểm duyệt loại `CONTENT_REPORT` trong hệ thống hỗ trợ `/admin`.

### 2.5 AI Trip Wizard 5-Agent & Không gian Lập kế hoạch (`Plan Workspace`)
- **Mục tiêu:** Rút ngắn thời gian lập lịch trình chi tiết từ hàng giờ xuống dưới 15 giây nhưng vẫn đảm bảo tính thực tế địa lý và khả năng tùy biến linh hoạt.
- **Luồng nghiệp vụ chính:**
  - **5-Step Trip Wizard:** Chọn điểm đến → Ngày đi/về → Nhịp độ (`Relaxed / Balanced / Packed`) & Base Hub (Khách sạn/Trung tâm) → Ngân sách & Sở thích mở → Khởi chạy **5-Agent Gemini Planner** (`Scout · Discovery · Weather · Budget · RouteOptimizer · Synthesizer · Critic`).
  - **Chỉnh sửa Trực tiếp `< 50ms`:** Xem bản đồ **Mapbox WebGL** không trôi ghim; kéo/đổi điểm dừng (`CROSS_DAY_SWAP`, `MOVE_AND_DROP`, `SWAP_NEW`) và `Undo` tức thì.
  - **Media & Hành lý & Lịch sử:** Tải ảnh kỷ niệm gắn trực tiếp từng điểm dừng lên **Cloudflare R2**; quản lý danh sách đồ mang theo (`Packing Checklist`) lưu DB thật; tự động tách danh sách chuyến đi **Active** và **History**.
  - **Cộng tác Nhóm & Phân quyền chặt:** Mời bạn bè vào chuyến đi qua Email hoặc Join Code; hiển thị số lượng thành viên ngay trên thẻ kế hoạch; áp dụng chặt 3 vai trò `OWNER`, `EDITOR`, `VIEWER` (khóa cứng quyền sửa trên UI & API cho `VIEWER`).
  - **Chia sẻ 3 cấp độ & Web Recap:** Mặc định `PRIVATE` → tùy chọn tạo link **Web Recap `/recap/:token`** hoặc xuất bản `Public Blueprint`, có nút thu hồi 1 chạm (`Instant Revoke`).

### 2.6 Chia tiền Nhóm & Quyết toán Tối ưu (`Group Expense Hub`)
- **Mục tiêu:** Minh bạch hóa 100% chi tiêu nhóm và giảm thiểu tối đa số giao dịch chuyển khoản qua lại.
- **Luồng nghiệp vụ chính:**
  - Thêm khoản chi theo danh mục (Ăn uống, Di chuyển, Lưu trú, Vé tham quan...), đính kèm ảnh hóa đơn (Cloudinary/R2).
  - 3 chế độ chia bill: **Equal** (chia đều), **By Amount** (nhập số tiền cụ thể từng người), **By Items** (tách từng món theo người dùng).
  - Hiển thị số dư ròng thời gian thực và nút **Settle Up** chạy thuật toán **Greedy Minimum Cash-Flow** $O(N \log N)$ rút gọn số giao dịch tất toán về tối đa $N - 1$.

### 2.7 Squad Chat & Hệ thống Thông báo Thời gian thực (`Messaging & Notifications`)
- **Mục tiêu:** Đồng bộ mọi thay đổi giữa các thiết bị ngay lập tức mà không cần kéo tải lại thủ công.
- **Luồng nghiệp vụ chính:**
  - Phòng **Squad Chat** tự động gắn theo từng chuyến đi + **Direct Messages** (1-1), hỗ trợ typing indicator, trạng thái đã đọc và đồng bộ tức thì qua Socket.IO (`chat:message`, `trip:updated`).
  - **Persistent + Real-time Notifications (`TD-120`):** Mọi sự kiện quan trọng (Tin nhắn mới, Đặt vé máy bay, Đặt khách sạn, Được mời/có người vào Plan, Phản hồi Support Ticket) đều lưu vào MongoDB (`UserNotification`), đẩy sự kiện `notification:new` bật `NotificationToastBanner` và tăng số badge đỏ trên chuông `HomeScreen`.

### 2.8 Gamification Văn hóa (`Cultural Gamification`)
- **Mục tiêu:** Khuyến khích khám phá văn hóa bản địa một cách chân thực.
- **Luồng nghiệp vụ chính:**
  - Check-in tại địa danh bằng xác thực vị trí GPS bán kính $\le 100\text{m}$, trả lời câu hỏi văn hóa (Quiz), tích lũy XP và mở khóa **Bộ sưu tập Huy hiệu 2 cột (Collectible Badges)** hiển thị nổi bật trên Profile và Public Traveler Modal.

### 2.9 Trung tâm Hỗ trợ AI & Live Support Console (`AI Support & Admin`)
- **Mục tiêu:** Đảm bảo người dùng luôn được trợ giúp tức thì 24/7 trong khi bảo vệ đội ngũ CSKH khỏi quá tải và spam.
- **Luồng nghiệp vụ chính:**
  - **Tầng 1 — Kho tri thức chuẩn (Knowledge Base):** 7 danh mục / 21 bài hướng dẫn bao phủ toàn bộ ứng dụng (`GET /api/v1/support/kb`), tìm kiếm tức thì.
  - **Tầng 2 — Chatbox AI Support Assistant (RAG — `TD-121`):** Người dùng hỏi bằng ngôn ngữ tự nhiên (Tiếng Việt / Tiếng Anh); hệ thống truy xuất hướng dẫn liên quan để trả lời chính xác, ghi nhận lượt tự giải quyết (`POST /api/v1/support/triage/deflected`).
  - **Tầng 3 — Leo thang Live Agent & Anti-Spam:** Khi AI nhận diện vấn đề cần can thiệp thực (hoàn tiền, lỗi giao dịch, báo cáo khẩn), cho phép mở Live Ticket chuyển toàn bộ ngữ cảnh chat tới màn hình **Omnichannel Admin Console (`/admin`)**, áp dụng chống mở trùng (`409`), tối đa 3 ticket mở (`429`) và giới hạn xả tin nhắn (`429`).

---

## 3. Chỉ số Đo lường Thành công (Product KPIs & North Star Metrics)

| Nhóm chỉ số | Tên KPI | Định nghĩa đo lường | Mục tiêu (Target) |
|---|---|---|---|
| **North Star Metric** | **Completed Synchronized Trips / Month** | Số chuyến đi có $\ge 3$ điểm dừng được tạo, có ít nhất 1 hoạt động cộng tác/chia tiền/đặt chỗ thành công | Tăng trưởng $\ge 20\%\text{ MoM}$ |
| **Activation** | **AI Plan Acceptance Rate** | Tỷ lệ lịch trình do 5-Agent AI tạo ra được người dùng lưu lại (không hủy) | $\ge 75\%$ |
| **Collaboration** | **Squad Invite Conversion Rate** | Tỷ lệ chuyến đi nhóm mời thành công $\ge 2$ thành viên vào cùng Plan | $\ge 55\%$ |
| **Booking** | **Search-to-Booking Click / Conversion** | Tỷ lệ phiên tìm kiếm vé bay/khách sạn toàn cầu dẫn tới xác nhận đặt chỗ | $\ge 8\%$ |
| **Support Efficiency** | **AI Support Deflection Rate** | Tỷ lệ phiên hỏi đáp được AI Support / KB giải quyết dứt điểm mà không tạo Live Ticket | $\ge 70\%$ |
| **Trust & Safety** | **PII Leak Incidents & Moderation SLA** | Số ca rò rỉ email/SĐT công khai (`= 0`) và thời gian phản hồi báo cáo `CONTENT_REPORT` | `0` sự cố PII · SLA `< 12h` |
| **Reliability** | **Real-time Sync Latency & Crash-Free Rate** | Độ trễ nhận `trip:updated` / `notification:new` trên thiết bị thứ 2 & tỷ lệ phiên không crash | `< 500ms` · `99.5%` crash-free |

---

## 4. Ma trận Ưu tiên Phát hành (Release Prioritization — MoSCoW)

| Mức ưu tiên | Phân hệ / Tính năng | Giai đoạn hoàn thành |
|---|---|---|
| **P0 — Must Have** | Auth/JWT/Logout Wipe, Polyglot DB, Global Flights (Duffel 186/9,000+ sân bay) & Hotels (Nuitée), 5-Agent AI Planner + Direct Editor, Squad Invites + Strict `VIEWER` RBAC, 3-Mode Expense Split + Greedy Settlement, Socket.IO Real-time Sync & Notifications | Hoàn tất (`TD-01`–`TD-123`) |
| **P1 — Should Have** | Privacy-First 3-tier Sharing + Instant Revoke, Explore Blueprints + Fork/Remix AI + `⋯` Content Reporting, Web Recap `/recap/:token`, Cloudflare R2 Stop Photos, Collectible Achievements + Zero-PII Public Profile, 21-Guide KB + RAG AI Support Chatbox + Anti-Spam Guardrails | Hoàn tất (`TD-95`–`TD-121`) |
| **P2 — Could Have** | Offline Itinerary Read-Only Cache Enhancement, Dark/Light Theme Sync theo OS, Multi-currency live analytics export (CSV/PDF), Push Notifications native (APNs/FCM) | Đã sẵn nền tảng (`connectivity.store`, `theme.store`), mở rộng Phase 2 |
| **P3 — Won't Have (Hiện tại)** | Mạng xã hội mở (Public Feed / Follower), Q&A Forum công khai, Lưu số thẻ tín dụng thô (Raw PAN/CVV) | Chủ động loại trừ để giữ định vị Privacy-First & tuân thủ PCI-DSS |
