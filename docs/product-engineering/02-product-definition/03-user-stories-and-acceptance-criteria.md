# Giai đoạn 2.3 — User Stories & Acceptance Criteria (AC)

> **Tài liệu:** Bộ User Stories chuẩn Agile & Tiêu chí Nghiệm thu kèm Trường hợp Biên (Edge Cases)  
> **Vai trò phụ trách:** Product Owner (PO) / QA Lead  
> **Phiên bản đối chiếu:** Production Baseline `TD-123` (ánh xạ trực tiếp vào 1,090+ bài test tự động)  

---

## Epic 1: Tìm kiếm Vé Máy Bay & Khách Sạn Toàn Cầu (`Global Booking`)

### US-01: Tra cứu Sân bay Quốc tế & Tìm chuyến bay Liên lục địa
- **User Story:**  
  *As a* Solo Traveler planning an international trip,  
  *I want* to search any airport worldwide (not limited to Vietnam) and see all multi-leg flights with accurate multi-day durations and transparent prices,  
  *So that* I can compare real international routes like Zurich (`ZRH`) to Da Nang (`DAD`) without missing valid options.
- **Acceptance Criteria:**
  - **AC-01.1 (Global Catalog & Region Filters):**
    - `Given` người dùng mở bộ chọn sân bay trên `FlightSearchScreen`
    - `When` ô tìm kiếm đang trống hoặc chọn bộ lọc châu lục (`Asia`, `Europe`, `Americas`, `Oceania`, `Middle East & Africa`)
    - `Then` hệ thống hiển thị danh sách cân bằng toàn cầu từ `186` sân bay cục bộ, và khi nhập từ khóa $\ge 2$ ký tự (VD: `Zurich`, `ZRH`, `Incheon`), hệ thống gọi debounced live **Duffel Places API** trả kết quả từ hơn `9,000` sân bay.
  - **AC-01.2 (Multi-Leg International Flights — Case `ZRH -> DAD`):**
    - `Given` người dùng tìm chuyến bay `ZRH -> DAD` mà chưa đặt bộ lọc giá thủ công
    - `When` Duffel Offers API trả về các chuyến bay quá cảnh kéo dài qua ngày (VD: `P1DT11H15M`, giá `18M–35M VND`)
    - `Then` hệ thống không áp bộ lọc `maxPrice` ẩn, tính đúng tổng thời lượng (`2,115m` = `35h 15m`), hiển thị giờ hạ cánh của chặng cuối (`lastSegment.arriving_at`), và trả về đầy đủ các hành trình khác biệt về hãng/điểm quá cảnh (không xóa nhầm bởi deduplicator).
- **Edge Cases:**
  - *Edge Case 1 — Mất kết nối Duffel Places:* Nếu API ngoài timeout, danh sách gợi ý vẫn hoạt động mượt trên `186` sân bay cục bộ và thông báo nhẹ không làm văng màn hình.
  - *Edge Case 2 — Đổi tiền tệ ngoại tệ hiếm (`CHF`, `GBP`, `SGD`, `JPY`):* Hệ thống tự quy đổi sang `VND` theo bảng tỷ giá dự phòng `FX_TO_VND` mà không bị lỗi `NaN` hay `0 VND`.
  - *Edge Case 3 — Nhấn Reset trong `FlightFilterModal`:* Nút Reset phải đặt lại `maxPrice: null` (không áp mức trần nội địa `7,000,000 VND`), giữ nguyên kết quả bay quốc tế.

### US-02: Xem Khách sạn Nổi bật & Nhận Thông báo Đặt chỗ
- **User Story:**  
  *As a* Traveler browsing accommodations,  
  *I want* featured stays to display real resort cover images and receive an instant notification when my hotel or flight booking is confirmed,  
  *So that* I can visually trust the listings and immediately verify my reservation.
- **Acceptance Criteria:**
  - **AC-02.1:** `Given` người dùng mở tab `Hotels`, `When` khu vực `Featured Stays` hiển thị, `Then` mọi thẻ lưu trú đều hiển thị ảnh thật (`thumbnailUrl`) không bị khung trắng/rỗng.
  - **AC-02.2:** `Given` người dùng hoàn tất đặt vé máy bay hoặc phòng khách sạn, `When` backend lưu booking thành công, `Then` hệ thống tạo bản ghi `UserNotification`, đẩy sự kiện Socket.IO `notification:new`, hiện `NotificationToastBanner` và tăng badge đỏ trên chuông `HomeScreen`.
- **Edge Cases:**
  - *Edge Case 1 — Ảnh bìa tải chậm hoặc đứt mạng:* Hiển thị fallback nền gradient Navy-Teal chuẩn Design System thay vì icon ảnh vỡ.

---

## Epic 2: Lập Lịch Trình AI 5-Agent & Cộng Tác Nhóm Thời Gian Thực (`Plan Workspace`)

### US-03: Tạo Lịch trình bằng 5-Agent AI & Chỉnh sửa Trực tiếp
- **User Story:**  
  *As a* Trip Organizer (`OWNER`),  
  *I want* to generate a weather-aware, budget-aligned multi-day itinerary from my hotel Base Hub and drag/swap stops instantaneously,  
  *So that* my squad gets a realistic route without zig-zag travel or back-to-back restaurant suggestions.
- **Acceptance Criteria:**
  - **AC-03.1:** `Given` người dùng hoàn tất 5 bước Trip Wizard (chọn điểm đến, ngày đi, nhịp độ `Balanced`, ngân sách, Base Hub), `When` bấm tạo lịch trình, `Then` 5-Agent Planner chạy vòng lặp `Critic` đảm bảo tuyến đi khép kín từ Base Hub, không có 2 nhà hàng liên tiếp và khớp ngân sách.
  - **AC-03.2:** `Given` lịch trình đã hiển thị trên `PlanScreen` cùng bản đồ Mapbox WebGL, `When` `OWNER`/`EDITOR` thực hiện `CROSS_DAY_SWAP`, `MOVE_AND_DROP` hoặc `SWAP_NEW`, `Then` giao diện cập nhật `< 50ms` và cho phép bấm `Undo` khôi phục trạng thái trước đó.
- **Edge Cases:**
  - *Edge Case 1 — Gemini API quá tải hoặc trả JSON lỗi:* `schemas.js` bắt lỗi định dạng, tự kích hoạt retry/fallback đảm bảo không trả dữ liệu hỏng về client.
  - *Edge Case 2 — Chuyến đi đã qua ngày kết thúc:* Hệ thống tự phân loại sang tab **History** thay vì trộn lẫn với chuyến đi **Active**.

### US-04: Mời Thành viên Nhóm, Hiển thị Số người & Khóa Quyền `VIEWER`
- **User Story:**  
  *As a* Squad Leader (`OWNER`),  
  *I want* to invite companions into my plan with `EDITOR` or `VIEWER` roles, see the live member count on every plan card, and ensure `VIEWER` members strictly cannot alter trip settings or packing items,  
  *So that* everyone stays aligned while protecting the plan from accidental edits.
- **Acceptance Criteria:**
  - **AC-04.1 (Real DB Invites & Member Badge):** `Given` `OWNER` mở mục Manage trên `PlanScreen`, `When` mời thành viên bằng Email hoặc chia sẻ Join Code, `Then` thành viên được ghi nhận vào DB thật, nhận thông báo `notification:new`, và thẻ Plan hiển thị chính xác tổng số thành viên (VD: `3 members`).
  - **AC-04.2 (Strict `VIEWER` Read-Only Enforcement):** `Given` tài khoản B tham gia chuyến đi với vai trò `VIEWER`, `When` tài khoản B mở chuyến đi, `Then` toàn bộ nút đổi tên Plan, chỉnh sửa/tick `Packing Checklist`, thêm/xóa điểm dừng, tải ảnh điểm dừng hoặc mời thêm người đều bị ẩn/vô hiệu hóa trên UI; và nếu gửi request API trực tiếp (`PATCH`/`POST`/`DELETE`), backend bắt buộc trả HTTP `403 FORBIDDEN`.
  - **AC-04.3 (Real-time Cross-Device Sync):** `Given` tài khoản A (`OWNER`) và tài khoản B (`VIEWER`/`EDITOR`) cùng mở 1 chuyến đi trên 2 máy khác nhau, `When` tài khoản A thêm ảnh Cloudflare R2, đổi lịch trình hoặc gửi tin nhắn Squad Chat, `Then` máy của tài khoản B tự động cập nhật giao diện trong `< 1s` qua sự kiện Socket.IO (`trip:updated` / `chat:message`) mà không cần tải lại thủ công.
- **Edge Cases:**
  - *Edge Case 1 — Mời email chưa đăng ký hoặc đã tồn tại trong Plan:* Backend trả mã lỗi rõ ràng (`404 USER_NOT_FOUND` hoặc `409 ALREADY_MEMBER`) và hiện thông báo dễ hiểu, không tạo bản ghi trùng lặp.
  - *Edge Case 2 — Thẻ Plan bị tràn màn hình trên thiết bị nhỏ:* Bố cục thẻ sử dụng flex-wrap và ellipsis hợp lý, không cắt chữ hoặc tràn ngang khỏi viewport.

---

## Epic 3: Chia Tiền Nhóm & Quyết Toán Tối Ưu (`Group Expense Hub`)

### US-05: Ghi nhận Chi phí 3 Chế độ & Tối ưu Hóa Chuyển khoản Nhóm
- **User Story:**  
  *As a* Travel Squad Member,  
  *I want* to log shared expenses by Equal split, Exact Amount, or Individual Items and calculate the minimum number of settlement transfers,  
  *So that* nobody overpays and the group settles all debts in just a few transactions.
- **Acceptance Criteria:**
  - **AC-05.1:** `Given` nhóm có 4 thành viên, `When` thành viên nhập hóa đơn `1,200,000 VND` chọn 1 trong 3 chế độ (`Equal`, `By Amount`, `By Items`), `Then` hệ thống kiểm tra tổng phần chia khớp `1,200,000 VND`, lưu ACID vào PostgreSQL và cập nhật `NetBalance` của từng người với $\sum \text{NetBalance}_i = 0$.
  - **AC-05.2:** `Given` nhóm có nhiều khoản chi đan xen, `When` bấm xem phương án tất toán, `Then` thuật toán Greedy $O(N \log N)$ sinh danh sách giao dịch tối giản với số lượng chuyển khoản $\le N - 1$.
- **Edge Cases:**
  - *Edge Case 1 — Tổng các phần chia `By Amount` lệch so với tổng hóa đơn:* Chặn lưu và báo rõ số tiền chênh lệch còn thiếu/dư.
  - *Edge Case 2 — Số tiền chia lẻ (VD: `100,000 / 3`):* Xử lý làm tròn nhất quán để không tạo số dư ma (`0.01`) treo vĩnh viễn.

---

## Epic 4: Quyền Riêng Tư, Explore Blueprints, Kiểm Duyệt & Hồ Sơ Công Khai

### US-06: Xem Hồ sơ Du khách Không lộ PII & Bộ sưu tập Huy hiệu
- **User Story:**  
  *As a* Traveler interacting with squad members or blueprint authors,  
  *I want* to tap any user's avatar to view their travel stats and collectible achievement badges without seeing their private email address,  
  *So that* I can learn about my travel companions while everyone's personal contact info stays protected.
- **Acceptance Criteria:**
  - **AC-06.1:** `Given` người dùng xem màn hình Profile hoặc bấm vào avatar của người khác tại Explore / Plan Manage / Squad Chat / Direct Message, `When` `TravelerProfileModal` mở ra, `Then` hiển thị tên, ảnh đại diện, cấp độ/XP, số chuyến đi và lưới huy hiệu 2 cột rộng rãi (`padding: 20`, `minHeight: 164`), **tuyệt đối không hiển thị Email hoặc SĐT**.
- **Edge Cases:**
  - *Edge Case 1 — Người dùng mới chưa mở khóa huy hiệu nào:* Hiển thị trạng thái trống (Empty State) thân thiện khuyến khích GPS Check-in đầu tiên thay vì khung trắng.

### US-07: Báo cáo Nội dung Công khai Vi phạm trên Explore (`⋯`)
- **User Story:**  
  *As a* Community Member browsing public blueprints on Explore,  
  *I want* to tap the `⋯` menu on any public card to report fake locations or offensive/invalid images and text,  
  *So that* moderators can review and keep the blueprint library trustworthy.
- **Acceptance Criteria:**
  - **AC-07.1:** `Given` người dùng xem các bài Blueprint công khai trên tab `Explore`, `When` bấm nút `⋯` → chọn lý do (`FAKE_LOCATION` hoặc `SENSITIVE_CONTENT`) → nhập ghi chú tùy chọn và gửi, `Then` hệ thống lưu báo cáo với `targetType: 'BLUEPRINT'`, tự động tạo Support Ticket loại `CONTENT_REPORT` hiển thị trên `/admin` và xác nhận đã tiếp nhận cho người báo cáo.
- **Edge Cases:**
  - *Edge Case 1 — Chưa đăng nhập (Guest Mode) bấm báo cáo:* Yêu cầu đăng nhập trước khi gửi để ngăn spam ẩn danh.
  - *Edge Case 2 — Thu hồi công khai (`Instant Revoke`):* Khi chủ sở hữu chuyển Blueprint về `PRIVATE`, bài viết biến mất ngay khỏi Explore.

---

## Epic 5: Trung Tâm Hỗ Trợ AI (RAG Deflection) & Bảo Vệ Hàng Đợi Live Chat

### US-08: Trò chuyện với AI Support Assistant & Chống Spam Ticket
- **User Story:**  
  *As a* Traveler needing help with an app feature or booking issue,  
  *I want* an AI Support Chatbox grounded in Nomadix's complete official documentation to answer my questions immediately, and smoothly hand me off to a live human agent only when truly necessary,  
  *So that* I get instant solutions while human support remains fast and unblocked for urgent cases.
- **Acceptance Criteria:**
  - **AC-08.1 (Real Knowledge Base + AI RAG):** `Given` người dùng mở `Help & Support`, `When` xem danh mục hướng dẫn hoặc mở `AiSupportChatModal` đặt câu hỏi (VD: *"Làm sao chia tiền theo từng món?"* hoặc *"Tại sao viewer không sửa được plan?"*), `Then` không có bất kỳ dữ liệu mẫu (sample data) nào; AI trả lời chuẩn xác theo 7 danh mục / 21 tài liệu hướng dẫn thật và cho phép bấm *"Đã giải quyết"* (ghi nhận `deflected`).
  - **AC-08.2 (Seamless Human Handoff):** `Given` câu hỏi liên quan đến hoàn tiền khẩn cấp / lỗi thanh toán / tranh chấp, `When` AI đánh dấu `shouldEscalate: true` hoặc người dùng chọn gặp nhân viên thật, `Then` hệ thống mở Live Ticket chuyển kèm ngữ cảnh cuộc hội thoại sang `/admin` và bắn thông báo `notification:new` ngay khi Admin phản hồi.
  - **AC-08.3 (Anti-Spam Guardrails):**
    - `Given` người dùng cố tạo 2 ticket cùng chủ đề khi ticket cũ đang mở → Backend từ chối với `409 DUPLICATE_TICKET` và dẫn về ticket cũ (`existingTicketId`).
    - `Given` người dùng đã có **3 ticket đang mở** và cố mở ticket thứ 4 → Backend chặn với `429 ACTIVE_TICKET_LIMIT`.
    - `Given` người dùng gửi dồn dập quá ngưỡng tin nhắn trong 1 phút vào Live Chat → Backend chặn tạm thời với `429 RATE_LIMITED`.
- **Edge Cases:**
  - *Edge Case 1 — Đăng xuất rồi đăng nhập tài khoản khác:* `support.store.js` được xóa trắng hoàn toàn; tài khoản mới không bao giờ thấy lịch sử ticket hay cuộc chat AI của tài khoản trước.
  - *Edge Case 2 — Mất kết nối Gemini API khi hỏi AI Support:* Bộ truy xuất deterministic cục bộ trên 21 hướng dẫn vẫn trả câu trả lời đúng trọng tâm kèm nút leo thang Live Support.
