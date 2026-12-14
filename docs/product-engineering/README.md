# Nomadix — Bộ Tài Liệu Kỹ Thuật & Sản Phẩm Toàn Diện (4 Giai Đoạn)

> **Dự án:** Nomadix — Privacy-First All-in-One Smart Travel Platform  
> **Phiên bản kiến trúc đối chiếu:** Production Baseline `TD-123` (307/307 CI Test Suites · 1,090/1,090 Tests PASS)  
> **Tác giả / Nhóm thực hiện:** Nguyễn Văn Đức — BSc (Hons) Computing, University of Greenwich  
> **Ngày tổng hợp:** 12/2026  

---

## 1. Mục lục 4 Giai đoạn Tài liệu

Bộ tài liệu này tái hiện đầy đủ vòng đời hình thành, định nghĩa sản phẩm, thiết kế trải nghiệm và thiết kế kiến trúc kỹ thuật của **Nomadix**, dựa trên 100% dữ liệu thực tế từ mã nguồn hiện tại và lịch sử tiến hóa xuyên suốt `TD-01` → `TD-123`.

| Giai đoạn | Tài liệu | Mục đích cốt lõi | Vai trò phụ trách |
|---|---|---|---|
| **01. Khởi tạo & Lên ý tưởng**<br>(`01-ideation-and-discovery/`) | [01-project-charter.md](./01-ideation-and-discovery/01-project-charter.md) | Chốt tầm nhìn, mục tiêu, phạm vi In-Scope / Out-of-Scope, cấu trúc chi phí và các bên liên quan | PM / Sponsor |
| | [02-business-case-and-feasibility.md](./01-ideation-and-discovery/02-business-case-and-feasibility.md) | Phân tích chi phí – lợi ích (ROI), đối thủ, tính khả thi công nghệ & pháp lý (GDPR / PCI-DSS) | BA / PM |
| | [03-user-research-and-journey-map.md](./01-ideation-and-discovery/03-user-research-and-journey-map.md) | Chân dung 4 Persona, nỗi đau (Pain Points) và Journey Map trước/sau Nomadix | UX Researcher / BA |
| | [04-poc-report.md](./01-ideation-and-discovery/04-poc-report.md) | Báo cáo kiểm chứng thực nghiệm 7 giả định công nghệ rủi ro cao từ mã nguồn | Tech Lead / R&D |
| **02. Xác định yêu cầu sản phẩm**<br>(`02-product-definition/`) | [01-prd.md](./02-product-definition/01-prd.md) | Đặc tả mục tiêu tính năng, luồng nghiệp vụ chính, KPIs/Metrics & độ ưu tiên MoSCoW | Product Manager |
| | [02-brd-and-srs.md](./02-product-definition/02-brd-and-srs.md) | Quy tắc kinh doanh/vận hành (BRD), Yêu cầu chức năng (`FR-*`) & Phi chức năng (`NFR-*`) | BA / System Analyst |
| | [03-user-stories-and-acceptance-criteria.md](./02-product-definition/03-user-stories-and-acceptance-criteria.md) | User Stories (`As a... I want... So that...`) kèm tiêu chí nghiệm thu Gherkin & Edge Cases | PO / QA Lead |
| **03. Thiết kế trải nghiệm & Giao diện**<br>(`03-ux-ui-design/`) | [01-information-architecture-and-user-flows.md](./03-ux-ui-design/01-information-architecture-and-user-flows.md) | Sitemap (5-tab dock + Modals + Web Recap + Admin), cây điều hướng & Mermaid User Flows | UX Designer |
| | [02-wireframes-and-prototype-spec.md](./03-ux-ui-design/02-wireframes-and-prototype-spec.md) | Khung Low-Fidelity & đặc tả tương tác High-Fidelity sẵn sàng bàn giao Figma | UI/UX Designer |
| | [03-design-system-and-ui-style-guide.md](./03-ux-ui-design/03-design-system-and-ui-style-guide.md) | Bảng màu Light (`#0E1B2C`) / Dark (`#121316`), Typography, Spacing, Lucide Icons & Components | Design Systems Lead |
| **04. Thiết kế kiến trúc & Kỹ thuật**<br>(`04-system-and-technical-design/`) | [01-sad-hld-c4-model.md](./04-system-and-technical-design/01-sad-hld-c4-model.md) | Kiến trúc tổng thể SAD / HLD theo mô hình C4 đầy đủ Level 1 → Level 4 | Solution Architect |
| | [02-sad-hld-4-plus-1-views.md](./04-system-and-technical-design/02-sad-hld-4-plus-1-views.md) | Mô hình 4+1 Architectural Views (Logical, Process, Development, Physical, +1 Scenarios) | Principal Engineer |

---

## 2. Lịch sử Hình thành & 4 Chặng Tiến hóa Kiến trúc (`TD-01` → `TD-123`)

Nomadix không sinh ra ở hình hài hiện tại ngay từ ngày đầu. Sản phẩm tiến hóa qua **4 chặng kiến trúc rõ rệt** theo phương pháp **Extreme Programming (XP) + Strict TDD** (Red → Green → Refactor):

### Chặng 1: Nền tảng Polyglot & Hợp nhất Công cụ Du lịch (`TD-01` → `TD-80`)
- **Bài toán khởi điểm:** Du khách phải chuyển đổi qua lại giữa 5–7 ứng dụng rời rạc (Skyscanner đặt vé, Booking đặt phòng, Google Maps xem đường, Notion/Sheets ghi lịch trình, Splitwise chia tiền nhóm).
- **Quyết định kỹ thuật:** Xây dựng hệ sinh thái **All-in-One** chạy trên kiến trúc **Polyglot Persistence** (PostgreSQL 16 chuẩn 3NF cho giao dịch ACID/RBAC/Tài chính + MongoDB Atlas 7 cho tài liệu lịch trình linh hoạt + Redis 7 Cache-Aside), kết nối nguồn dữ liệu live (**Duffel Flights v2**, **Nuitée/LiteAPI & StayingAPI Hotels**, **Open-Meteo Weather**, **Currency FX**) và thuật toán chia nợ nhóm **Greedy Minimum Cash-Flow** $O(N \log N)$.
- **Tính năng khác biệt (USP giai đoạn đầu):** Hệ thống **Cultural Gamification** (check-in định vị GPS bán kính $\le 100\text{m}$, quiz văn hóa, huy hiệu thành phố) và trung tâm hỗ trợ đa kênh `/admin`.

### Chặng 2: Thử nghiệm Mạng xã hội Du lịch → Cú Pivot sang **Privacy-First** (`TD-81` → `TD-105`)
- **Bối cảnh thử nghiệm (`TD-81` → `TD-95`):** Thử nghiệm mở rộng sang nền tảng mạng xã hội du lịch công khai (PostGIS DDL, Public Feed, Direct Messaging, Q&A Forum `TD-91`, Cloudflare R2 CDN `TD-95`, Socket.IO real-time `TD-102`).
- **Nhận diện vấn đề sản phẩm:** Mạng xã hội mở tạo ra tiếng ồn nội dung (spam, bài đăng không xác thực), khiến người dùng e ngại lộ hành trình/thời gian thực (rủi ro an toàn cá nhân) và làm phân tán giá trị cốt lõi là **lên kế hoạch chuyến đi tiện lợi**.
- **Quyết định Pivot chiến lược (`TD-103` → `TD-105`):**
  - Loại bỏ hoàn toàn Q&A Forum công khai và Social Feed ồn ào khỏi luồng người dùng chính.
  - Chuyển định vị sang **Privacy-First Travel Utility & Blueprint Library**: mọi chuyến đi mặc định là **Private (`Private by Default`)**, áp dụng cơ chế đồng thuận 3 cấp độ (`Private` / `Link Only` / `Public Blueprint`) với nút thu hồi 1 chạm (`Instant Revoke`).
  - Thay Feed bằng thư viện **Explore Blueprints** có thể **Fork & Remix bằng AI**, kết hợp **Web Recap `/recap/:token`** và thanh điều hướng 5 tab tối giản (`Flights · Hotels · Explore (N) · Plan · Profile`).

### Chặng 3: Công cụ Lập kế hoạch AI 5-Agent Neuro-Symbolic & Chỉnh sửa Trực tiếp (`TD-96` → `TD-109`)
- **Nỗi đau của AI du lịch truyền thống:** LLM đơn lẻ thường sinh địa điểm ảo (hallucination), sắp lịch chạy zíc-zắc ngược đường, xếp 2 quán ăn liên tiếp, bỏ qua giờ cao điểm và vượt ngân sách.
- **Đột phá kiến trúc (`server/src/agents/planner/`):** Xây dựng pipeline **5-Agent Neuro-Symbolic** dùng Gemini 2.5 Flash/Lite kết hợp thuật toán đồ thị/địa lý:
  1. `Scout` & `Discovery` (tìm POI thực tế theo sở thích mở)
  2. `Weather` (dữ liệu Open-Meteo theo ngày thực)
  3. `Budget` (phân bổ ngân sách đa tệ)
  4. `RouteOptimizer` & `Synthesizer` (tối ưu tuyến khép kín từ Base Hub — khách sạn hoặc trung tâm thành phố, chèn vùng đệm giờ cao điểm)
  5. `Critic` (hậu kiểm chống zíc-zắc, chống 2 bữa ăn liền nhau, cân bằng nhịp độ `Relaxed / Balanced / Packed`).
- **Tương tác tức thì (`TD-109`):** Bản đồ WebGL Mapbox không trôi ghim (zero-drift), cùng công cụ chỉnh sửa trực tiếp trên lịch trình (`CROSS_DAY_SWAP`, `MOVE_AND_DROP`, `SWAP_NEW`, `Undo` trong `<50ms`).

### Chặng 4: Cộng tác Thời gian thực, Hàng không Toàn cầu & AI Support Deflection (`TD-110` → `TD-123`)
- **Cộng tác & Bảo mật dữ liệu (`TD-110` → `TD-119`):** Ảnh đính kèm từng điểm dừng trên Cloudflare R2, chia tiền 3 chế độ (`Equal | By Amount | By Items`), tách Active/History Plan, xóa sạch 10+ Zustand store khi đăng xuất, danh sách đồ mang theo (`Packing Checklist`) lưu DB thật, mời thành viên nhóm qua email/mã tham gia, khóa cứng quyền chỉ đọc cho `VIEWER` ở cả UI lẫn API, đồng bộ real-time qua Socket.IO (`trip:updated`, `chat:message`, `notification:new`), và hồ sơ du khách công khai **Zero-PII** (ẩn tuyệt đối email/số điện thoại).
- **Kiểm duyệt & Thông báo đa kênh (`TD-120`):** Nút `⋯` báo cáo nội dung công khai trên Explore (`FAKE_LOCATION`, `SENSITIVE_CONTENT`) tự động sinh Support Ticket `CONTENT_REPORT`, cùng hệ thống thông báo lưu trữ + toast thời gian thực cho Chat, Vé máy bay, Khách sạn, Mời nhóm và Phản hồi hỗ trợ.
- **AI Support Chatbox chống quá tải CSKH (`TD-121`):** Xóa 100% dữ liệu mẫu ở Help & Support, xây dựng kho tri thức 7 danh mục / 21 hướng dẫn (`supportKnowledgeBase.js`), triển khai **RAG AI Support Assistant** trả lời tức thì trước khi leo thang gặp nhân viên thật, đi kèm hàng rào chống spam (`409 DUPLICATE_TICKET`, giới hạn tối đa 3 ticket mở `429 ACTIVE_TICKET_LIMIT`, chống xả tin nhắn `429 RATE_LIMITED`).
- **Mạng bay Quốc tế toàn cầu (`TD-122` → `TD-123`):** Mở rộng danh mục từ 28 lên **186 sân bay quốc tế** trải đều 6 châu lục kết hợp **Duffel Places API trực tiếp (9,000+ sân bay)**, gỡ bỏ ngưỡng giá nội địa ẩn (`maxPrice`), sửa bộ phân tích thời lượng bay qua ngày (`P1DT11H15M` → `2,115m`) và khử trùng tuyến đa chặng (`ZRH -> DAD` tăng từ 1 lên **19+ hành trình quốc tế riêng biệt**).

---

## 3. Quy chuẩn Kiểm thử & Đảm bảo Chất lượng

Toàn bộ tài liệu và mã nguồn được bảo vệ liên tục bằng bộ test tự động CI:
- **Backend CI (`server/`):** 97+ Jest suites (Unit, Integration, Contract, Integrity) bao gồm [ProductEngineeringDocs.test.js](../../server/tests/unit/integrity/ProductEngineeringDocs.test.js) và [DefenseFilesRemoval.test.js](../../server/tests/unit/integrity/DefenseFilesRemoval.test.js).
- **Frontend CI (`client/`):** 211+ Jest / React Native Testing Library suites (775+ tests).
