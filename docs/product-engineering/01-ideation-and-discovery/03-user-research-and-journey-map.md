# Giai đoạn 1.3 — User Research & Journey Map

> **Tài liệu:** Chân dung Người dùng (Personas), Nỗi đau (Pain Points) & Bản đồ Hành trình (Journey Map)  
> **Vai trò phụ trách:** UX Researcher / Business Analyst (BA)  
> **Phiên bản đối chiếu:** Production Baseline `TD-123`  

---

## 1. Phương pháp Nghiên cứu & Nguồn Insights

Các phát hiện về hành vi người dùng trong Nomadix được đúc kết từ 2 nguồn chính:
1. **Phân tích hành vi du khách tự túc & nhóm bạn (Discovery Research):** Quan sát thói quen chuyển đổi ứng dụng khi đặt vé quốc tế, lập lịch đa ngày và quyết toán chi phí nhóm.
2. **Vòng lặp phản hồi thực tế qua 123 chu kỳ phát triển (`TD-01` → `TD-123`):** Trực tiếp giải quyết các nỗi đau phát sinh khi thử nghiệm sản phẩm thật (như thành viên `VIEWER` vô tình sửa nhầm kế hoạch của trưởng nhóm, thiếu đồng bộ thời gian thực giữa 2 máy, bộ lọc giá ẩn làm mất kết quả bay quốc tế `ZRH -> DAD`, hay khách hàng spam Live Chat hỏi những thao tác cơ bản).

---

## 2. Hệ thống 4 Chân dung Người dùng (User Personas)

### Persona 1: Minh Anh — *Solo Digital Nomad & Explorer* (26 tuổi, Product Designer)
- **Bối cảnh:** Làm việc từ xa, du lịch 4–6 chuyến/năm cả nội địa (Đà Nẵng, Phú Quốc) lẫn quốc tế (Tokyo, Zurich, Bangkok).
- **Mục tiêu:**
  - Lên lịch trình hợp lý theo nhịp độ cá nhân (`Balanced`), không bị AI chỉ đường chạy vòng vèo hay xếp 2 quán ăn sát nhau.
  - Muốn lưu lại kỷ niệm ảnh tại từng điểm dừng và xuất **Web Recap** đẹp gửi gia đình, nhưng **tuyệt đối không muốn lộ vị trí hay email cá nhân** cho người lạ trên mạng.
- **Nỗi đau (Pain Points):**
  - Các app tìm vé bay quốc tế thường hay thiếu sân bay nhỏ hoặc áp bộ lọc giá nội địa gây mất chuyến.
  - AI du lịch đại trà trả về kết quả chung chung, khó chỉnh sửa trực tiếp khi muốn đổi 1 điểm sang ngày khác.
- **Tính năng Nomadix giải quyết:** Global Flight Search (186 hub + 9,000+ sân bay Duffel), 5-Agent AI Wizard + Direct Stop Swap/Undo, Private by Default + Web Recap `/recap/:token`, Collectible Achievements & Zero-PII Profile.

### Persona 2: Hoàng Nam — *Squad Leader / Trip Organizer* (`OWNER` / `EDITOR`, 29 tuổi, Tech Lead)
- **Bối cảnh:** Thường xuyên là "đầu tàu" tổ chức chuyến đi cho nhóm 4–6 người bạn hoặc đồng nghiệp.
- **Mục tiêu:**
  - Mời bạn bè vào chung 1 kế hoạch qua Email hoặc mã tham gia, phân công đồ cần mang (`Packing Checklist`) và trao đổi trực tiếp trong **Squad Chat**.
  - Theo dõi ai đã chi tiền vé, khách sạn, ăn uống và chốt chia tiền công bằng theo từng món (`By Items`) hoặc chia đều (`Equal`) mà không gây cãi vã.
- **Nỗi đau (Pain Points):**
  - Phải nhắn đi nhắn lại lịch trình mỗi khi có thay đổi; khi người kia vừa thêm ảnh hoặc sửa điểm dừng, máy mình phải thoát ra vào lại mới thấy.
  - Cuối chuyến đi phải ngồi gõ Excel cộng trừ hàng chục hóa đơn lẻ tẻ, chuyển khoản chéo nhau rất rối.
- **Tính năng Nomadix giải quyết:** Squad Invites + Member Count Badges, Real-time Socket.IO Sync (`trip:updated`, `chat:message`, `notification:new`), 3-mode Bill Split & Greedy $O(N \log N)$ Debt Simplification.

### Persona 3: Thu Hà — *Passive Companion* (`VIEWER`, 24 tuổi, Marketing Executive)
- **Bối cảnh:** Đi du lịch cùng nhóm của Hoàng Nam; không rành sắp lịch, chỉ muốn xem lịch trình hằng ngày, biết giờ bay/khách sạn, nhắn tin với nhóm và xem mình cần chuyển khoản bao nhiêu.
- **Mục tiêu:** Theo dõi kế hoạch rõ ràng, dễ bấm xem hồ sơ các thành viên khác (huy hiệu, số chuyến đi) và không lo bấm nhầm làm hỏng lịch trình cả nhóm.
- **Nỗi đau (Pain Points):**
  - Nhiều app vẫn hiện nút "Đổi tên chuyến đi", "Xóa điểm dừng", "Sửa checklist" đối với người chỉ có quyền xem, gây lo lắng lỡ tay làm hỏng dữ liệu của trưởng nhóm.
- **Tính năng Nomadix giải quyết:** Chế độ **Read-Only `VIEWER` Strict Guard** — ẩn toàn bộ nút chỉnh sửa trên UI (đổi tên, sửa packing, thêm/xóa stop, mời thành viên) và khóa chặn trả `403 FORBIDDEN` ở tầng Backend API; vẫn cho phép xem lịch trình, xem bản đồ, nhắn tin Squad Chat và xem bảng chia tiền.

### Persona 4: Bảo Trân — *Support & Trust/Safety Operator* (27 tuổi, CSKH & Moderation Admin)
- **Bối cảnh:** Vận hành trung tâm hỗ trợ `/admin`, xử lý yêu cầu hoàn hủy vé/khách sạn, sự cố tài khoản và kiểm duyệt các bài viết công khai trên Explore bị người dùng báo cáo.
- **Mục tiêu:** Tập trung giải quyết các ca phức tạp thực sự (lỗi thanh toán, khiếu nại địa điểm giả/ảnh phản cảm) thay vì trả lời lặp đi lặp lại các câu hỏi "Làm sao chia tiền?", "Mời bạn vào plan thế nào?".
- **Nỗi đau (Pain Points):**
  - Hàng đợi Live Chat bị spam liên tục bởi cùng một người mở 5–10 ticket giống nhau hoặc gửi hàng chục tin nhắn liên tiếp trong vài giây.
- **Tính năng Nomadix giải quyết:** Kho tri thức 21 hướng dẫn + **RAG AI Support Chatbox** tự giải quyết trước khi chuyển người thật, chặn mở trùng ticket (`409`), giới hạn tối đa 3 ticket mở (`429`), chống flood tin nhắn (`429`), và luồng tự động gom báo cáo Explore (`FAKE_LOCATION` / `SENSITIVE_CONTENT`) về bảng điều khiển `/admin`.

---

## 3. Tổng hợp Ma trận Nỗi đau → Giải pháp Thiết kế (Pain Points Mapping)

| Nhóm nỗi đau | Mô tả cụ thể (Trước Nomadix) | Giải pháp kiến trúc trong Nomadix |
|---|---|---|
| **Phân mảnh công cụ** | Dùng 6+ app rời rạc, copy-paste mã đặt chỗ thủ công | 5-tab thống nhất (`Flights · Hotels · Explore · Plan · Profile`) + liên kết dữ liệu xuyên module |
| **AI thiếu thực tế** | Gợi ý quán ăn đóng cửa, đường đi zíc-zắc, vượt ngân sách | 5-Agent Planner (`Scout · Weather · Budget · Synthesizer · Critic`) + Mapbox WebGL + Direct Swap |
| **Rò rỉ riêng tư** | Lịch trình mặc định public, lộ email khi xem profile | `Private by Default`, 3 mức đồng thuận, 1-tap Revoke, Zero-PII `/public-profile` |
| **Độ trễ cộng tác** | Máy A thêm ảnh/nhắn tin, máy B phải reload thủ công | Socket.IO Event Bus (`trip:updated`, `chat:message`, `notification:new`) + Toast Banner |
| **Lỗi phân quyền nhóm** | `VIEWER` vẫn sửa được tên plan & danh sách hành lý | RBAC đồng bộ 2 lớp (Client UI gating + Server Middleware `403 FORBIDDEN`) |
| **Giới hạn bay quốc tế** | Chỉ hỗ trợ sân bay VN, bộ lọc giá ẩn làm mất tuyến châu Âu | 186 sân bay 6 châu lục + Duffel Places (9,000+) + sửa `maxPrice: null` & `P1DT...` duration |
| **Quá tải CSKH** | Khách nhắn Live Chat hỏi tính năng cơ bản hoặc spam ticket | Phễu 3 tầng: 21 Guides KB → RAG AI Support Chatbox → Anti-spam Guardrails |

---

## 4. Bản đồ Hành trình Trải nghiệm (End-to-End User Journey Map)

### 4.1 Bảng so sánh Trải nghiệm (As-Is vs To-Be Nomadix)

| Giai đoạn hành trình | Hành động của người dùng | Cảm xúc & Nỗi đau (As-Is — Không có Nomadix) | Trải nghiệm trên Nomadix (To-Be) | Điểm chạm (Touchpoints) |
|---|---|---|---|---|
| **1. Truyền cảm hứng & Khởi tạo** | Tìm ý tưởng điểm đến, chốt ngày đi và ngân sách | Đọc hàng chục bài blog/forum tạp nham, sợ review ảo | Duyệt **Explore Blueprints** đã xác thực (hoặc báo cáo bài giả bằng `⋯`), bấm **Fork & Remix AI** hoặc mở **Trip Wizard 5 bước** | `HomeScreen`, `Explore`, `TripWizardModal` |
| **2. Tìm kiếm & Đặt chỗ Toàn cầu** | Tìm vé máy bay (kể cả tuyến quốc tế `ZRH -> DAD`) & đặt khách sạn | Mở nhiều tab OTA, giá nhảy loạn, bộ lọc thiếu sân bay | Tìm vé 9,000+ sân bay (Duffel live) + khách sạn (Nuitée/Featured Stays), nhận **Notification xác nhận** tức thì | `FlightSearchScreen`, `HotelSearchScreen`, `NotificationToastBanner` |
| **3. Lập lịch & Cộng tác Nhóm** | Tối ưu lộ trình, mời bạn bè (`EDITOR`/`VIEWER`), phân công hành lý | Gửi ảnh chụp màn hình qua chat, sửa 1 chỗ phải báo lại cả nhóm | **5-Agent AI** xuất lịch khép kín từ khách sạn; kéo/đổi điểm `<50ms`; mời nhóm + đồng bộ tức thì **Socket.IO**; `VIEWER` an tâm chỉ đọc | `PlanScreen`, `RouteMap`, `SquadManage`, `ChatScreen` |
| **4. Trong chuyến đi (On-Trip)** | Di chuyển theo lịch, check-in điểm văn hóa, lưu ảnh & chia tiền | Quên giữ hóa đơn, ảnh lưu rải rác, cuối ngày mệt mỏi cộng tiền | Bấm **GPS Check-in ($\le 100\text{m}$)** mở khóa Quiz & Huy hiệu; chụp ảnh gắn thẳng vào điểm dừng (R2); nhập hóa đơn chia **Equal / Amount / Items** | `PlanStopMedia`, `GroupScreen`, `GamificationModal` |
| **5. Hỗ trợ khi gặp sự cố** | Gặp trục trặc đổi lịch, hoàn vé hoặc cần hỏi cách dùng tính năng | Chờ tổng đài/email 24–48h hoặc bị đẩy vòng vo | Hỏi **AI Support Assistant (RAG)** có ngay đáp án theo 21 tài liệu chuẩn; nếu là sự cố thật, bấm **Escalate to Live Agent** mang theo toàn bộ ngữ cảnh chat | `HelpSupportModal`, `AiSupportChatModal`, `LiveSupportChatModal`, `/admin` |
| **6. Sau chuyến đi (Post-Trip)** | Tất toán nợ nhóm, lưu kỷ niệm & chia sẻ chọn lọc | Nhắc nợ ngại ngùng, chuyển khoản lòng vòng nhiều lượt | Chạy **Greedy Settlement** chốt tối đa $N-1$ giao dịch; lưu Plan sang tab **History**; xuất **Web Recap `/recap/:token`** hoặc chia sẻ Blueprint (có thể thu hồi 1 chạm) | `GroupSettlement`, `PlanHistory`, `/recap/:token` |

### 4.2 Biểu đồ Cảm xúc Hành trình (Experience Arc)

```text
Mức hài lòng
  ▲
  │                                  [★ 5-Agent AI]      [★ Real-time Sync]    [★ Greedy Split & Web Recap]
5 │                                      ●──────────────────────●─────────────────────────●
4 │               [★ Global Flights]   ╱                        │                         │
3 │       [Explore]●─────────────────╱                          ● (Gặp sự cố -> RAG AI    │
2 │       ╱                                                       gỡ rối < 5s)            │
1 │ ─────● (As-Is: App sprawl, lộ riêng tư, chờ CSKH lâu, chia tiền rối)                  │
  └──────┴────────────┴──────────────────┴──────────────────────┴─────────────────────────┴──▶ Giai đoạn
      Khởi tạo     Đặt chỗ           Lập lịch AI           Trong chuyến đi             Sau chuyến đi
```
