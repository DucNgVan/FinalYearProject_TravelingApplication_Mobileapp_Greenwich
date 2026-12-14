# Giai đoạn 1.1 — Project Brief / Project Charter

> **Tài liệu:** Project Charter — Nền tảng Du lịch Thông minh Nomadix  
> **Vai trò phụ trách:** Project Manager (PM) / Project Sponsor  
> **Trạng thái:** Đã phê duyệt & Cập nhật theo Production Baseline (`TD-123`)  

---

## 1. Tóm tắt Điều hành (Executive Summary)

**Nomadix** là ứng dụng di động du lịch trọn gói theo triết lý **Privacy-First** (riêng tư mặc định), giải quyết tình trạng phân mảnh công cụ (*app sprawl*) cho người du lịch độc lập (*Solo Digital Nomad*) và nhóm bạn/gia đình (*Travel Squad*). Thay vì buộc người dùng phải chuyển đổi qua lại giữa 6–7 ứng dụng rời rạc để tìm chuyến bay, đặt phòng, lập lịch trình, chia tiền, nhắn tin nhóm và lưu giữ kỷ niệm, Nomadix hợp nhất toàn bộ hành trình vào một không gian đồng bộ thời gian thực, được tăng tốc bởi **hệ thống AI lập lịch 5-Agent Neuro-Symbolic** và **trợ lý hỗ trợ khách hàng AI (RAG Support Deflection)**.

---

## 2. Tầm nhìn & Mục tiêu Kinh doanh (Vision & SMART Goals)

### 2.1 Tầm nhìn Sản phẩm (Product Vision)
Trở thành "hệ điều hành chuyến đi" đáng tin cậy nhất cho du khách hiện đại: **mọi hành trình đều riêng tư mặc định, đồng bộ tức thì cho cả nhóm, minh bạch tài chính đến từng đồng, và có thể biến thành bản mẫu (Blueprint) truyền cảm hứng chỉ với 1 chạm khi chủ sở hữu cho phép.**

### 2.2 Mục tiêu SMART (Business & Engineering Objectives)

| Mã | Mục tiêu | Chỉ số đo lường (KPI / Target) | Trạng thái thực tế (`TD-123`) |
|---|---|---|---|
| `OBJ-01` | **Hợp nhất quy trình đặt chỗ toàn cầu** | Tìm kiếm vé máy bay (186 hub + 9,000+ sân bay Duffel Places) & khách sạn (Nuitée/LiteAPI) với độ trễ cache-hit `< 150ms` | Đạt — 19+ kết quả live cho tuyến quốc tế `ZRH -> DAD`, fallback an toàn |
| `OBJ-02` | **Tự động hóa lập lịch bằng AI có kiểm chứng** | Sinh lịch trình đa ngày tối ưu địa lý (không zíc-zắc, không trùng nhà hàng, bám ngân sách & thời tiết) trong `< 15s` và cho phép kéo/đổi trực tiếp `< 50ms` | Đạt — 5-Agent Gemini Planner + Critic Loop + Direct Stop Editor |
| `OBJ-03` | **Minh bạch tài chính nhóm tuyệt đối** | 3 chế độ chia bill (`Equal / By Amount / By Items`), tổng số dư ròng $\sum \text{NetBalance}_i = 0$, giảm số lần chuyển khoản xuống tối đa $N - 1$ giao dịch | Đạt — Thuật toán Greedy $O(N \log N)$ đã kiểm chứng ACID trên PostgreSQL |
| `OBJ-04` | **Cộng tác nhóm an toàn & thời gian thực** | Đồng bộ thay đổi lịch trình, ảnh điểm dừng, chat nhóm và thông báo `< 1s` qua Socket.IO; kiểm soát chặt phân quyền `OWNER / EDITOR / VIEWER` | Đạt — Socket.IO rooms + khóa read-only tuyệt đối cho `VIEWER` |
| `OBJ-05` | **Giảm tải chi phí vận hành hỗ trợ** | Giải quyết tự động $\ge 70\%$ câu hỏi thường gặp thông qua Knowledge Base (21 bài hướng dẫn) + RAG AI Support Chatbox, chặn spam ticket | Đạt — AI Support Deflection + Anti-spam guardrails (`409` / `429`) |
| `OBJ-06` | **Chất lượng kỹ thuật chuẩn Production** | Duy trì tỷ lệ pass 100% trên CI theo quy trình Extreme Programming + Strict TDD | Đạt — 307+ CI suites, 1,090+ automated tests PASS |

---

## 3. Phạm vi Dự án (Project Scope)

### 3.1 Trong Phạm vi (In-Scope)
1. **Định danh, Bảo mật & Quyền riêng tư (Auth & Privacy Core):**
   - Đăng ký, đăng nhập Email/Mật khẩu (Bcrypt + JWT Access/Refresh Token), quên mật khẩu OTP, RBAC, xóa sạch 100% trạng thái 10+ store cục bộ khi đăng xuất.
   - Cơ chế **Privacy-First**: mọi chuyến đi mặc định `PRIVATE`, chia sẻ 3 cấp độ (`Private` / `Link Only` / `Public Blueprint`), thu hồi công khai tức thì 1 chạm (`Instant Revoke`), hồ sơ công khai **Zero-PII** (tuyệt đối ẩn email/SĐT).
2. **Tổng hợp Đặt chỗ Toàn cầu (Global Booking Aggregator):**
   - **Vé máy bay:** Duffel Offers API v2 + Duffel Places API (9,000+ sân bay) + danh mục cục bộ 186 sân bay trên 6 châu lục, hỗ trợ hành trình quốc tế đa chặng qua ngày (`P1DT...`), chuyển đổi đa tiền tệ (VND, USD, EUR, GBP, CHF, SGD, AUD, CAD, JPY).
   - **Khách sạn:** Nuitée/LiteAPI v3 + StayingAPI + danh mục Featured Stays có ảnh thật, lọc tiện ích/giá/sao.
3. **Lập kế hoạch AI 5-Agent & Cộng tác Nhóm (Plan Workspace):**
   - Wizard tạo chuyến đi 5 bước tích hợp 5-Agent AI (`Scout · Weather · Budget · Synthesizer · Critic`).
   - Bản đồ tương tác **Mapbox WebGL** không trôi ghim, chỉnh sửa điểm dừng trực tiếp (`CROSS_DAY_SWAP`, `MOVE_AND_DROP`, `SWAP_NEW`, `Undo`), ảnh kỷ niệm đính kèm điểm dừng lưu trên **Cloudflare R2**.
   - Quản lý nhóm (mời qua Email / Join Code), phân quyền `OWNER / EDITOR / VIEWER`, danh sách hành lý (`Packing Checklist`) lưu DB thật, tách riêng chuyến đi Active và History, cùng **Squad Chat** gắn theo chuyến đi.
4. **Chia tiền Nhóm (Group Expense Hub):**
   - Ghi nhận chi phí kèm hóa đơn (Cloudinary/R2), 3 chế độ chia bill (`Equal`, `By Amount`, `By Items`), tính số dư ròng & gợi ý tất toán tối ưu Greedy $O(N \log N)$.
5. **Explore Blueprints, Web Recap & Kiểm duyệt Nội dung:**
   - Khám phá các hành trình công khai đã được tác giả đồng ý chia sẻ, **Fork & Remix bằng AI**, xuất **Web Recap `/recap/:token`**, nút báo cáo `⋯` (`FAKE_LOCATION`, `SENSITIVE_CONTENT`) tự động mở Support Ticket kiểm duyệt.
6. **Gamification Văn hóa & Hồ sơ Du khách:**
   - Check-in GPS geofencing ($\le 100\text{m}$), quiz văn hóa, tích lũy XP, bộ sưu tập Huy hiệu 2 cột, modal xem hồ sơ công khai khi bấm vào avatar.
7. **Hệ thống Thông báo & Trung tâm Hỗ trợ AI/Human:**
   - Thông báo lưu trữ DB + đẩy thời gian thực (`notification:new`) + toast banner & badge đỏ trên Home cho Chat, Booking, Squad Invite, Support Reply.
   - Kho tri thức 7 danh mục / 21 hướng dẫn + **RAG AI Support Chatbox** + leo thang Live Support + Console CSKH `/admin` + hàng rào chống spam.

### 3.2 Ngoài Phạm vi (Out-of-Scope)
- **Mạng xã hội mở & Q&A Forum công khai (Đã loại bỏ có chủ đích tại `TD-103`–`TD-105`):** Không xây dựng newsfeed thuật toán, follower/influencer công khai hay diễn đàn hỏi đáp mở do tạo nhiễu và xung đột định vị Privacy-First.
- **Lưu trữ trực tiếp số thẻ tín dụng thô (Raw PAN/CVV):** Không xử lý lưu thẻ thô để tránh gánh nặng tuân thủ PCI-DSS Level 1; thanh toán/thẻ sử dụng cơ chế mã hóa token hóa (tokenized payment cards / sandbox checkout).
- **Hệ thống đặt vé tàu hỏa, xe khách liên tỉnh & thuê xe tự lái:** Dự kiến mở rộng ở lộ trình Phase 2 sau tốt nghiệp.
- **Ứng dụng native riêng biệt viết bằng Swift/Kotlin thuần:** Toàn bộ mobile dùng chung codebase React Native / Expo để tối ưu chi phí bảo trì cho đội ngũ tinh gọn.

---

## 4. Cơ cấu Ngân sách & Chi phí Hạ tầng (Budget & Cost Profile)

Vì dự án phát triển theo mô hình tinh gọn (*Solo XP / Academic FYP to Production MVP*), hạ tầng được thiết kế theo kiến trúc **Serverless / Managed Free-to-Starter Tier** để giữ chi phí vận hành cực thấp trong giai đoạn khởi chạy:

| Hạng mục | Nhà cung cấp / Công nghệ | Gói triển khai (MVP / Pilot) | Chi phí ước tính / tháng |
|---|---|---|---|
| API Server + Socket.IO | Render (`render.yaml` — Docker Starter) | 512MB–1GB RAM, Auto-deploy CI | $7 / tháng |
| Relational DB (3NF ACID) | Supabase PostgreSQL 16 | Free / Pro Tier | $0 – $25 / tháng |
| Document Store | MongoDB Atlas 7 (M0 / M10) | Shared Cluster / Serverless | $0 – $9 / tháng |
| In-Memory Cache | Upstash / Managed Redis 7 | Pay-as-you-go / Free Tier | $0 – $10 / tháng |
| Media CDN (Ảnh hành trình / Hóa đơn) | Cloudflare R2 + Cloudinary | 10GB miễn phí + Zero Egress Fee | $0 – $5 / tháng |
| AI Engine (5-Agent Planner + RAG Support) | Google Gemini 2.5 Flash / Flash-Lite | Token-based (có cache & context trimming) | $5 – $20 / tháng |
| Maps, Weather, Flights, Hotels APIs | Mapbox, Open-Meteo, Duffel v2, Nuitée/LiteAPI | Free tier + Sandbox/Affiliate Revenue Share | $0 cố định (trả theo giao dịch/hoa hồng) |
| **Tổng ngân sách vận hành MVP** | | | **~$12 – $76 / tháng** |

---

## 5. Các bên liên quan & Ma trận Trách nhiệm (Stakeholders & RACI)

| Bên liên quan (Stakeholder) | Vai trò trong dự án | Kỳ vọng cốt lõi |
|---|---|---|
| **Nguyễn Văn Đức** | Product Owner / Lead Full-Stack Engineer (Navigator & Implementation Owner) | Hoàn thiện sản phẩm chất lượng Production, kiến trúc sạch, pass 100% CI TDD |
| **Giảng viên hướng dẫn / Hội đồng FYP (University of Greenwich)** | Project Sponsor / Academic Assessor | Kiểm chứng tính học thuật, chiều sâu kỹ thuật (Polyglot DB, AI Agents, Thuật toán, Bảo mật) |
| **Du khách Solo & Nhóm bạn (End-Users)** | Primary Users (`OWNER`, `EDITOR`, `VIEWER`) | Đặt chỗ nhanh, AI lập lịch sát thực tế, chia tiền công bằng, bảo mật vị trí & lịch trình |
| **Đội ngũ Vận hành & CSKH (Support / Moderation Agents)** | Internal Operators (`/admin` Console) | Không bị quá tải bởi câu hỏi cơ bản nhờ AI Deflection; xử lý báo cáo vi phạm minh bạch |
| **Đối tác Cung cấp Dữ liệu (Duffel, Nuitée/LiteAPI, Mapbox, Google AI)** | External API Providers | Tuân thủ giới hạn tần suất (Rate Limit), caching hợp lý và chuẩn bảo mật API Key |

---

## 6. Các Mốc Tiến độ & Tiêu chí Nghiệm thu Tổng thể (Milestones)

1. **M1 — Kiến trúc Polyglot & Lõi Đặt chỗ (`TD-01`–`TD-50`):** Hoàn tất Auth/RBAC, 28 bảng PostgreSQL, Duffel/Nuitée Aggregator, Redis Cache-Aside.
2. **M2 — Lập lịch Cộng tác, Chia tiền & Gamification (`TD-51`–`TD-80`):** Hoàn tất Greedy $O(N \log N)$ Expense Hub, Mapbox routing, GPS Check-in & Support `/admin`.
3. **M3 — Privacy-First Pivot & 5-Agent AI Planner (`TD-81`–`TD-109`):** Pivot sang Blueprint Library, hoàn tất 5-Agent Gemini Planner + Critic, Cloudflare R2 & Direct Stop Editing.
4. **M4 — Production Hardening, Global Flights & RAG AI Support (`TD-110`–`TD-123`):** Socket.IO đồng bộ đa thiết bị, khóa quyền `VIEWER`, Thông báo đa kênh, RAG AI Support Chatbox chống spam, 186/9,000+ sân bay toàn cầu.
5. **M5 — Đóng gói Hồ sơ Sản phẩm & Kiến trúc (`TD-124`):** Hoàn thiện toàn bộ bộ tài liệu 4 giai đoạn và cập nhật `README.md` đồng bộ với mã nguồn thực tế.
