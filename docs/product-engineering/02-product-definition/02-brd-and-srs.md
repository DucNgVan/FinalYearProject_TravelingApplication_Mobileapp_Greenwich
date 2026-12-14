# Giai đoạn 2.2 — BRD & SRS (Business & Software Requirements Specification)

> **Tài liệu:** Đặc tả Yêu cầu Kinh doanh (BRD) & Yêu cầu Phần mềm (SRS — Functional & Non-Functional)  
> **Vai trò phụ trách:** Business Analyst (BA) / System Analyst  
> **Chuẩn tham chiếu:** IEEE 830 / ISO/IEC 25010 · Đối chiếu Production Baseline `TD-123`  

---

## Phần A — BRD (Business Requirements Document)

### 1. Quy tắc Kinh doanh & Vận hành Cốt lõi (Business Rules)

| Mã quy tắc | Nhóm nghiệp vụ | Nội dung quy tắc bắt buộc | Cơ chế thực thi trong hệ thống |
|---|---|---|---|
| `BR-01` | **Privacy by Default** | Mọi hành trình mới tạo (từ Wizard, thủ công hoặc Fork Blueprint) bắt buộc mang trạng thái `PRIVATE`. Chỉ hiển thị trên Explore khi chủ sở hữu chủ động bật `Public Blueprint`. | Trường `visibility: 'PRIVATE'` mặc định tại `itinerary.model.js`; nút `Instant Revoke` chuyển ngược về `PRIVATE` tức thì. |
| `BR-02` | **Zero-PII Exposure** | Hồ sơ công khai của du khách không được phép để lộ địa chỉ Email, số điện thoại, thông tin thẻ hay danh sách chuyến đi riêng tư. | `GET /api/v1/gamification/users/:userId/public-profile` sử dụng whitelist field projection. |
| `BR-03` | **Phân quyền Cộng tác 3 Vai trò (`OWNER` / `EDITOR` / `VIEWER`)** | • `OWNER`: Toàn quyền (sửa, xóa chuyến đi, đổi quyền/xóa thành viên, thay đổi trạng thái chia sẻ).<br>• `EDITOR`: Chỉnh sửa điểm dừng, hành lý, tải ảnh, thêm chi tiêu, chat.<br>• `VIEWER`: **Chỉ đọc** kế hoạch/bản đồ/hành lý/chi tiêu; được phép đọc & gửi tin nhắn Squad Chat; **cấm tuyệt đối** đổi tên plan, sửa packing, thêm/xóa điểm dừng hoặc mời người khác. | Khóa kép 2 tầng: Client ẩn toàn bộ điều khiển chỉnh sửa & Server middleware trả `403 FORBIDDEN` cho mọi lệnh ghi từ `VIEWER`. |
| `BR-04` | **Bảo toàn Tài chính Nhóm** | Tổng số dư ròng của toàn bộ thành viên trong một chuyến đi luôn bằng 0 ($\sum \text{NetBalance}_i = 0$). Mỗi lần chia bill (`Equal`, `By Amount`, `By Items`) phải kiểm tra khớp tổng số tiền hóa đơn trước khi ghi nhận. | Xác thực tại `expense.service.js` + giao dịch ACID PostgreSQL trên `trip_expenses` & `trip_expense_splits`. |
| `BR-05` | **Tầng Phễu Hỗ trợ & Chống Spam CSKH** | Khách hàng được điều hướng qua Knowledge Base (21 bài) → AI Support Assistant (RAG) trước khi mở Live Ticket. Mỗi người dùng chỉ được mở tối đa **3 ticket đang hoạt động**, không được tạo trùng chủ đề đang mở và không được xả tin nhắn liên tục. | `support.service.js`: trả `409 DUPLICATE_TICKET`, `429 ACTIVE_TICKET_LIMIT`, `429 RATE_LIMITED`. |
| `BR-06` | **Kiểm duyệt Nội dung Công khai** | Bất kỳ bài viết Blueprint công khai nào trên Explore đều phải có công cụ báo cáo (`FAKE_LOCATION`, `SENSITIVE_CONTENT`). Mọi báo cáo hợp lệ tự động sinh phiếu `CONTENT_REPORT` đưa về hàng đợi `/admin`. | Endpoint `POST /api/v1/moderation/reports` liên kết tự động `support.service.createTicket(...)`. |
| `BR-07` | **Không Giới hạn Địa lý Hàng không** | Tìm kiếm vé máy bay phải hỗ trợ mọi sân bay quốc tế (không giới hạn Việt Nam) và không được áp đặt ngưỡng giá trần nội địa ẩn làm mất chuyến bay liên lục địa. | `globalAirports.js` (186 hub) + `duffel.provider.js` (`searchAirports` 9,000+ sân bay) + `maxPrice: null` mặc định. |
| `BR-08` | **Cách ly Phiên Làm việc Thiết bị** | Khi người dùng đăng xuất, toàn bộ bộ nhớ đệm phiên (JWT, chuyến đi, thông báo, hỗ trợ, giỏ đặt chỗ) phải bị xóa sạch khỏi RAM/Storage để tài khoản tiếp theo không thấy dữ liệu cũ. | `auth.store.js` kích hoạt reset đồng bộ 10+ Zustand stores. |

---

## Phần B — SRS (Software Requirements Specification)

### 2. Yêu cầu Chức năng (Functional Requirements — `FR-*`)

| Mã FR | Phân hệ | Đặc tả Yêu cầu Chức năng Chi tiết | API / Module ánh xạ |
|---|---|---|---|
| `FR-01` | **Auth & Session** | Hệ thống cho phép đăng ký, đăng nhập bằng Email/Mật khẩu, cấp cặp Access/Refresh JWT, đổi mật khẩu bằng OTP qua email và đăng xuất xóa sạch 10+ client stores. | `/api/v1/auth/*`, `auth.service.js`, `otp.service.js`, `token.service.js` |
| `FR-02` | **Global Flight Search** | Hệ thống cho phép tìm kiếm sân bay theo mã IATA, tên thành phố hoặc quốc gia (kết hợp 186 sân bay cục bộ, lọc theo châu lục và tìm trực tiếp Duffel Places API); tìm chuyến bay 1 chiều/khứ hồi/đa chặng qua ngày (`P<d>DT<h>H<m>M`), quy đổi tỷ giá đa tiền tệ (`VND/USD/EUR/GBP/CHF/SGD/AUD/CAD/JPY`) và khử trùng thông minh theo `routeSignature`. | `/api/v1/flights/airports`, `/api/v1/flights/search`, `duffel.provider.js`, `normalizer.service.js` |
| `FR-03` | **Hotel Search & Featured Stays** | Hệ thống tra cứu khách sạn trực tuyến qua Nuitée/LiteAPI & StayingAPI theo thành phố, ngày nhận/trả phòng, số khách; hiển thị danh sách Featured Stays kèm ảnh thực (`thumbnailUrl`) và bộ lọc tiện ích/giá. | `/api/v1/hotels/search`, `nuitee.provider.js`, `stayingapi.provider.js` |
| `FR-04` | **Booking Management** | Hệ thống lưu trữ lịch sử đặt vé máy bay/khách sạn trong PostgreSQL (`bookings`, `flight_bookings`, `hotel_bookings`), hiển thị tại `MyBookingsModal` và phát thông báo xác nhận ngay lập tức. | `/api/v1/payments/*`, `booking.service.js`, `notification.service.js` |
| `FR-05` | **5-Agent AI Itinerary Generation** | Hệ thống tiếp nhận đầu vào từ Trip Wizard 5 bước và điều phối chuỗi 5-Agent (`Scout · Discovery · Weather · Budget · RouteOptimizer · Synthesizer · Critic`) để tạo lịch trình đa ngày tối ưu địa lý quanh Base Hub, kiểm duyệt chống zíc-zắc và chống 2 quán ăn liên tiếp. | `POST /api/v1/itineraries/ai-generate`, `server/src/agents/planner/*` |
| `FR-06` | **Direct Plan Editing & Media** | Người dùng (`OWNER`/`EDITOR`) có thể kéo/đổi điểm dừng (`CROSS_DAY_SWAP`, `MOVE_AND_DROP`, `SWAP_NEW`, `Undo`), cập nhật tên chuyến đi, quản lý `Packing Checklist` lưu DB thật và đính kèm ảnh từng điểm dừng lên Cloudflare R2. | `/api/v1/itineraries/:id/*`, `itineraryEditor.service.js`, `cloudflareR2.provider.js` |
| `FR-07` | **Squad Management & RBAC** | `OWNER` có thể mời thành viên bằng Email hoặc mã tham gia (Join Code), gán vai trò `EDITOR` hoặc `VIEWER` và hiển thị tổng số thành viên trên thẻ Plan. Mọi thao tác ghi từ `VIEWER` bị từ chối với HTTP `403`. | `/api/v1/itineraries/:id/collaborators`, `itinerary.service.js` |
| `FR-08` | **Group Expense & Greedy Settlement** | Thành viên ghi nhận chi tiêu kèm ảnh hóa đơn, chọn 1 trong 3 chế độ chia (`Equal`, `By Amount`, `By Items`), xem bảng cân đối ròng và thực thi thuật toán tối ưu nợ Greedy $O(N \log N)$ cho ra tối đa $N - 1$ giao dịch tất toán. | `/api/v1/trips/:tripId/expenses`, `/api/v1/trips/:tripId/debts`, `expense.service.js` |
| `FR-09` | **Explore Blueprints, Recap & Reporting** | Cho phép chia sẻ chuyến đi theo 3 cấp độ (`PRIVATE`, `LINK_ONLY` cho Web Recap `/recap/:token`, `PUBLIC` cho Explore Blueprint), thu hồi 1 chạm (`Instant Revoke`), Fork & Remix bằng AI, và báo cáo bài công khai (`FAKE_LOCATION`, `SENSITIVE_CONTENT`) qua nút `⋯`. | `/api/v1/blueprints/*`, `/recap/:token`, `/api/v1/moderation/reports` |
| `FR-10` | **Real-time Squad Chat & Notifications** | Đồng bộ tin nhắn Squad Chat/DM, thay đổi lịch trình (`trip:updated`) và thông báo đa kênh (`notification:new`) qua Socket.IO có xác thực JWT; lưu trữ thông báo tại MongoDB (`UserNotification`) kèm trạng thái đã đọc/chưa đọc và toast banner. | `/api/v1/trips/:tripId/chat`, `/api/v1/notifications/*`, `chat.socket.js`, `notification.service.js` |
| `FR-11` | **Cultural Gamification & Zero-PII Profile** | Xác thực GPS check-in bán kính $\le 100\text{m}$ (công thức Haversine), chạy quiz văn hóa, cấp XP & Huy hiệu 2 cột, cung cấp API xem hồ sơ công khai không chứa PII khi chạm vào avatar. | `/api/v1/gamification/*`, `gamification.service.js` |
| `FR-12` | **KB, RAG AI Support & Admin Console** | Cung cấp 7 danh mục / 21 hướng dẫn (`GET /api/v1/support/kb`), chatbox **AI Support Assistant (RAG)** (`POST /api/v1/support/ai-chat`), ghi nhận deflection, tạo/chat Live Ticket kèm hàng rào chống spam và giao diện xử lý `/admin`. | `/api/v1/support/*`, `/admin`, `aiSupport.service.js`, `support.service.js` |

---

### 3. Yêu cầu Phi chức năng (Non-Functional Requirements — `NFR-*`, Chuẩn ISO/IEC 25010)

| Mã NFR | Thuộc tính chất lượng | Chỉ số & Ngưỡng cam kết (Target SLA) | Biện pháp kỹ thuật hiện hành |
|---|---|---|---|
| `NFR-01` | **Hiệu năng Độ trễ API (Latency)** | • API CRUD chuẩn (PostgreSQL/MongoDB): `P95 < 250ms`<br>• Tìm kiếm có Redis Cache-Hit: `P95 < 150ms`<br>• Chỉnh sửa trực tiếp điểm dừng (`SWAP`/`Undo`): `< 50ms` trên client<br>• Pipeline 5-Agent AI Planner: `P95 < 15s`<br>• AI Support RAG Chatbox: `P95 < 3s` | Redis Cache-Aside (`1800s` flights, `3600s` hotels, `24h` landmarks), parallel execution cho `Weather` & `Budget` agents, optimistic state updates trên Zustand. |
| `NFR-02` | **Độ trễ Thời gian thực (Real-time Sync)** | Sự kiện `trip:updated`, `chat:message`, `notification:new` lan truyền giữa 2 thiết bị trong `< 500ms` (mạng ổn định). | Socket.IO persistent WebSocket (fallback long-polling), định tuyến room hẹp `user:<id>` & `trip:<id>`. |
| `NFR-03` | **Khả năng Chịu tải & Mở rộng (Scalability)** | Phục vụ tối thiểu `500` kết nối WebSocket đồng thời và `100 req/s` trên 1 instance Docker Starter (`512MB–1GB RAM`); sẵn sàng mở rộng ngang (*stateless API*). | JWT stateless auth, giới hạn payload JSON `15MB`, tách Media sang Cloudflare R2, sẵn sàng gắn `@socket.io/redis-adapter`. |
| `NFR-04` | **Bảo mật & Quyền riêng tư (Security)** | • Mật khẩu băm Bcrypt (cost factor $\ge 10$)<br>• HTTP Security Headers (`helmet`) & CORS kiểm soát<br>• Chống brute-force & flood (`429 RATE_LIMITED`)<br>• Cổng JWT bắt buộc trên cả REST lẫn Socket.IO handshake<br>• **Zero raw PAN/CVV storage** & **Zero PII leak** trên public endpoints | `helmet()`, `token.service.js`, `io.use()` JWT gate, anti-spam guardrails tại `support.service.js`, projection whitelist tại `gamification.service.js`. |
| `NFR-05` | **Tính sẵn sàng & Chịu lỗi (Availability & Resilience)** | • Uptime mục tiêu: `99.5%` / tháng<br>• Không sập dịch vụ (*Graceful Degradation*) khi Duffel, Nuitée, Gemini hoặc Redis tạm gián đoạn. | Endpoint `/health` giám sát 3 DB, cơ chế Fallback sang `mock.provider.js` / `globalAirports.js` / deterministic RAG engine khi API ngoài timeout; `connectivity.store.js` báo trạng thái Offline. |
| `NFR-06` | **Toàn vẹn Dữ liệu (Data Integrity)** | • Không sai lệch giao dịch tài chính (`ACID` PostgreSQL)<br>• Không tồn tại dữ liệu mồ côi giữa PostgreSQL & MongoDB. | Khóa ngoại 3NF trên PostgreSQL, `crossDbIntegrity.service.js`, Mongoose schema validation. |
| `NFR-07` | **Khả năng Bảo trì & Kiểm thử (Maintainability)** | • Kiến trúc phân tầng rõ ràng (`routes → controllers → services → repositories → providers`)<br>• Mọi thay đổi bắt buộc qua chu kỳ Strict TDD (Red → Green → Refactor) với tỷ lệ pass `100%` trên CI. | Monorepo chuẩn hóa; **307+ CI test suites (1,090+ tests)** chạy tự động bằng Jest trên cả Backend và Frontend. |
| `NFR-08` | **Khả năng Khả dụng & Tiếp cận (Usability)** | • Giao diện hỗ trợ đầy đủ Light Mode (`#0E1B2C`) & Dark Mode (`#121316`) với độ tương phản chữ đạt chuẩn WCAG AA ($\ge 4.5:1$)<br>• 100% icon vector Lucide sắc nét, không dùng emoji vỡ khung ở các thành phần điều hướng cốt lõi. | `designTokens.js`, `theme.store.js`, `LucideIcon.js`, bộ kiểm thử UI regression trên React Native Testing Library. |
