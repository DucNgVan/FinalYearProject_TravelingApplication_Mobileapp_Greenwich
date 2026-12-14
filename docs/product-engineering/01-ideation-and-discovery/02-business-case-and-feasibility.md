# Giai đoạn 1.2 — Business Case & Feasibility Study

> **Tài liệu:** Phân tích Kinh doanh, ROI, Đối thủ & Tính khả thi (Công nghệ / Pháp lý)  
> **Vai trò phụ trách:** Business Analyst (BA) / Product Manager (PM)  
> **Phiên bản đối chiếu:** Production Baseline `TD-123`  

---

## 1. Bối cảnh Thị trường & Cơ hội Kinh doanh

Thị trường du lịch trực tuyến toàn cầu (Online Travel Market) tiếp tục tăng trưởng mạnh với sự dịch chuyển từ tour trọn gói sang **du lịch tự túc (FIT — Free Independent Travelers)** và **du lịch theo nhóm nhỏ (Millennials & Gen Z Travel Squads)**.

Tuy nhiên, người dùng đang đối mặt với **nghịch lý phân mảnh (App Sprawl Paradox)**:
- Trung bình một nhóm 4 người đi du lịch 5 ngày cần dùng **6 ứng dụng khác nhau**: Skyscanner/Google Flights (tìm vé), Booking/Agoda (tìm phòng), Google Maps (lưu ghim), Excel/Notion (lên lịch), Splitwise (chia tiền), Messenger/Zalo (nhắn tin & gửi ảnh).
- Các nền tảng du lịch mạng xã hội thế hệ mới lại vấp phải **khủng hoảng niềm tin về quyền riêng tư** (lộ lịch trình thời gian thực, dữ liệu vị trí, email cá nhân) và **rác nội dung do AI/spam tạo ra**.

**Đề xuất giá trị độc nhất của Nomadix (UVP):** Hợp nhất toàn bộ vòng đời chuyến đi trong một ứng dụng **Privacy-First**, kết nối trực tiếp dữ liệu đặt chỗ toàn cầu (Duffel + Nuitée/LiteAPI), tích hợp **AI 5-Agent có kiểm chứng địa lý/ngân sách** và **tối ưu hóa chi phí vận hành CSKH bằng RAG AI Support**.

---

## 2. Phân tích Đối thủ Cạnh tranh (Competitive Landscape)

| Tiêu chí so sánh | TripIt | Wanderlog | Splitwise | Skyscanner / Booking | **Nomadix (Hiện tại)** |
|---|---|---|---|---|---|
| **Đặt vé máy bay & khách sạn toàn cầu trực tiếp** | Không (chỉ đọc email) | Liên kết ngoài | Không | Rất mạnh | **Có (Duffel 9,000+ sân bay & Nuitée/LiteAPI)** |
| **AI Lập lịch đa ngày có kiểm chứng tuyến & thời tiết** | Không | Cơ bản (1-prompt) | Không | Hạn chế | **5-Agent Neuro-Symbolic + Critic Loop** |
| **Cộng tác nhóm thời gian thực & Phân quyền `VIEWER`** | Hạn chế | Có | Có (chỉ tiền) | Không | **Socket.IO Real-time + Khóa cứng `VIEWER`** |
| **Chia tiền 3 chế độ & Tối ưu nợ $O(N \log N)$** | Không | Cơ bản | Rất mạnh | Không | **Equal / Amount / Items + Greedy Min-Cashflow** |
| **Privacy-First & Zero-PII Public Profile** | Trung bình | Thấp (hay đẩy public) | Cao | Trung bình | **Mặc định Private + 3-tier Consent + 1-tap Revoke** |
| **Gamification GPS Check-in & Huy hiệu văn hóa** | Không | Không | Không | Điểm thưởng OTA | **GPS $\le 100\text{m}$ + Quiz + Collectible Badges** |
| **Hỗ trợ khách hàng bằng RAG AI + Live Agent** | Ticket chậm | Email chậm | Email | Tổng đài tốn kém | **RAG AI Chatbox 21 Guides + Anti-Spam Queue** |

**Lợi thế cạnh tranh bền vững (Moat):**
1. **Chi phí chuyển đổi thấp nhờ tích hợp sâu:** Người dùng vừa chốt chuyến bay `ZRH -> DAD`, lịch bay và địa điểm khách sạn tự động làm **Base Hub** cho 5-Agent AI tối ưu tuyến, và hóa đơn tự động kết nối vào Expense Hub.
2. **Bảo vệ dữ liệu nghiêm ngặt:** Khi người dùng xem hồ sơ thành viên trong nhóm hay tác giả Blueprint công khai, API `/api/v1/gamification/users/:userId/public-profile` tuyệt đối không trả về email hay số điện thoại.

---

## 3. Phân tích Chi phí – Lợi ích & Mô hình Doanh thu (Cost–Benefit & ROI)

### 3.1 Dòng doanh thu dự kiến (Revenue Streams)
1. **Hoa hồng Đặt chỗ OTA (Affiliate & Direct Booking Commission):**
   - Vé máy bay (Duffel API): Phí dịch vụ/markup trung bình `$4 – $8 / vé` hoặc `1.5% – 2.5%` giá trị đơn hàng quốc tế.
   - Khách sạn (Nuitée/LiteAPI): Hoa hồng tiêu chuẩn ngành OTA từ `6% – 10%` giá trị phòng (trung bình `$15 – $30 / đơn đặt phòng`).
2. **Gói Nomadix Pro (Freemium Subscription — `$4.99 / tháng` hoặc `$39 / năm`):**
   - Không giới hạn số lượt Remix AI 5-Agent nâng cao, lưu trữ ảnh R2 độ phân giải gốc không giới hạn, xuất PDF/Web Recap tùy biến, phân tích ngân sách đa tiền tệ nâng cao.
3. **B2B Destination Partnerships:** Tài trợ huy hiệu văn hóa/điểm đến xác thực từ Sở Du lịch địa phương hoặc chuỗi boutique resort trong mục Featured Stays.

### 3.2 Ước tính Kinh tế Đơn vị & Điểm hòa vốn (Unit Economics & 18-Month ROI)

Giả định kịch bản tăng trưởng thận trọng (Pilot → Year 1.5) với 10,000 người dùng hoạt động hàng tháng (MAU), tỷ lệ đặt phòng/vé đạt 8% MAU/tháng và 3% nâng cấp Pro:

| Chỉ số tài chính | Giai đoạn Pilot (Tháng 1–6) | Giai đoạn Tăng trưởng (Tháng 7–18) | Ghi chú tính toán |
|---|---|---|---|
| **MAU (Active Travelers)** | 1,000 | 10,000 | Tăng trưởng hữu cơ qua tính năng mời Squad & Web Recap `/recap/:token` |
| **Doanh thu Booking (Duffel + Nuitée)** | $900 / tháng | $11,200 / tháng | 800 booking/tháng × hoa hồng trung bình $14 |
| **Doanh thu Nomadix Pro** | $150 / tháng | $1,500 / tháng | 300 thuê bao × $4.99 |
| **Tổng doanh thu (Gross Revenue)** | **$1,050 / tháng** | **$12,700 / tháng** | |
| **Chi phí Hạ tầng Cloud & AI Token** | $75 / tháng | $480 / tháng | Redis cache giảm ~65% API call; Gemini Flash-Lite cho RAG Support |
| **Chi phí Vận hành CSKH (sau RAG Deflection)** | $150 / tháng | $900 / tháng | **Tiết kiệm ~70% nhân sự CSKH** nhờ AI Support giải quyết câu hỏi cơ bản |
| **Chi phí Marketing & Payment Gateway** | $300 / tháng | $2,200 / tháng | |
| **Lợi nhuận gộp ròng (Net Margin / tháng)** | **+$525 / tháng** | **+$9,120 / tháng** | **Biên lợi nhuận phần mềm ~71.8%** |

**Đánh giá ROI:**
- Nhờ tận dụng kiến trúc Monorepo tinh gọn, Cloudflare R2 miễn phí băng thông egress, Redis Cache-Aside và **RAG AI Support Deflection** (giảm tải trực tiếp 70% khối lượng ticket nhân công), điểm hòa vốn vận hành (*Operational Break-even*) đạt được chỉ từ **~250 người dùng có giao dịch đặt chỗ mỗi tháng**.
- Hệ số hoàn vốn dự kiến (18-Month ROI) đạt **> 240%** sau khi trừ chi phí phát triển ban đầu và vận hành đám mây.

---

## 4. Đánh giá Tính khả thi (Feasibility Study)

### 4.1 Tính khả thi Công nghệ (Technical Feasibility — **ĐÃ CHỨNG MINH QUA MÃ NGUỒN**)
- **Kiến trúc Polyglot Persistence (PostgreSQL 16 + MongoDB 7 + Redis 7):** Đã chứng minh khả năng đồng bộ dữ liệu xuyên DB (`crossDbIntegrity.service.js`), duy trì ACID cho chia tiền/đặt chỗ trên PostgreSQL đồng thời tận dụng cấu trúc lồng nhau linh hoạt của MongoDB cho lịch trình nhiều ngày (`Itinerary`) và tin nhắn (`SocialConversation`).
- **Hiệu năng & Tính ổn định API ngoài:** Đã tích hợp thực tế **Duffel v2**, **Nuitée/LiteAPI v3**, **StayingAPI**, **Open-Meteo**, **Gemini 2.5 Flash/Lite**, kết hợp Redis Cache-Aside và cơ chế **Graceful Degradation** (dữ liệu dự phòng + bảng tỷ giá quốc tế + 186 sân bay cục bộ) đảm bảo ứng dụng không bao giờ trắng màn hình ngay cả khi nhà cung cấp bên thứ ba gián đoạn.
- **Khả năng mở rộng Real-time:** Socket.IO phân tách room theo `user:<id>`, `trip:<id>`, `conv:<id>` giúp phát tán sự kiện tức thời với độ trễ thấp, dễ mở rộng ngang bằng Redis Pub/Sub Adapter khi số kết nối đồng thời vượt 10,000.

### 4.2 Tính khả thi Pháp lý & Tuân thủ (Legal & Compliance Feasibility)
1. **Bảo vệ Dữ liệu Cá nhân (GDPR — EU & Nghị định 13/2023/NĐ-CP — Việt Nam):**
   - **Privacy by Default (Điều 25 GDPR):** Mọi kế hoạch chuyến đi khởi tạo đều ở trạng thái `PRIVATE`. Người dùng phải chủ động cấp quyền qua 3 mức độ đồng thuận trước khi xuất bản Blueprint và có thể thu hồi tức thì (`Instant Revoke`).
   - **Data Minimization:** Hồ sơ công khai (`/public-profile`) lọc bỏ 100% thông tin định danh nhạy cảm (email, SĐT, địa chỉ, lịch sử thẻ).
   - **Right to Clear Session / Erasure:** Khi đăng xuất, ứng dụng dọn sạch toàn bộ token và trạng thái trên 10+ Zustand stores để phòng chống rò rỉ dữ liệu trên thiết bị dùng chung.
2. **Bảo mật Thanh toán (PCI-DSS Compliance):**
   - Nomadix **không lưu trữ** số thẻ tín dụng thô (PAN), mã CVV hay dữ liệu từ tính. Thông tin thẻ chỉ được lưu dưới dạng metadata đã che dấu (`last4`, `brand`, `expiry`) hoặc chuyển giao cho cổng thanh toán chuẩn PCI-DSS (Duffel Payments / Stripe Tokenization).
3. **An toàn Nội dung & Kiểm duyệt (Digital Services Act / Luật An ninh mạng):**
   - Mọi Blueprint công khai đều gắn nút báo cáo `⋯` hỗ trợ phân loại `FAKE_LOCATION` (địa điểm giả mạo/lừa đảo) và `SENSITIVE_CONTENT` (hình ảnh/nội dung phản cảm), tự động tạo phiếu kiểm duyệt `CONTENT_REPORT` cho đội ngũ Admin `/admin` xử lý kịp thời.

### 4.3 Tính khả thi Vận hành (Operational Feasibility)
- Nguy cơ lớn nhất của một nền tảng du lịch quy mô nhỏ là **quá tải đội ngũ hỗ trợ trực tuyến (Live Chat Overload)** khi người dùng liên tục hỏi các thao tác đã có hướng dẫn.
- Giải pháp đã triển khai thành công tại `TD-121`: **Phễu hỗ trợ 3 tầng (3-Tier Deflection Funnel)** — (1) Kho tri thức 21 hướng dẫn chi tiết → (2) Chatbox **AI Support Assistant (RAG)** bám sát tài liệu thật → (3) Live Agent có bảo vệ chống spam (`max 3 open tickets`, `409 DUPLICATE_TICKET`, `429 RATE_LIMITED`). Điều này đảm bảo 1–2 nhân sự vận hành vẫn có thể phục vụ hàng nghìn du khách hiệu quả.
