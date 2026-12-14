# Giai đoạn 3.2 — Wireframes & Interactive Prototype Spec

> **Tài liệu:** Bản vẽ Khung xương Low-Fidelity & Đặc tả Prototype Tương tác High-Fidelity (Figma-Ready)  
> **Vai trò phụ trách:** UI/UX Designer  
> **Phiên bản đối chiếu:** Production Baseline `TD-123`  

---

## 1. Mục tiêu & Chiến lược Thiết kế 2 Mức độ

Để đảm bảo sự thống nhất tuyệt đối giữa đội thiết kế (Figma) và đội kỹ thuật (React Native / Expo), mọi màn hình trọng yếu của Nomadix đều đi qua 2 lớp đặc tả:
1. **Low-Fidelity Wireframes:** Chốt thứ tự phân cấp thông tin (*visual hierarchy*), vị trí nút hành động chính (CTA), vùng chạm an toàn (touch targets $\ge 44\text{pt}$) và giới hạn chiều ngang chống tràn khung trên màn hình nhỏ (`375×812 pt`).
2. **High-Fidelity Interactive Prototype Spec:** Quy định chính xác thành phần đồ họa, độ bo góc, trạng thái tương tác (tap, swipe, modal sheet, toast), luồng chuyển cảnh (transitions) và trạng thái phân quyền (`OWNER` / `VIEWER`) để dựng nguyên mẫu tương tác trên **Figma**.

---

## 2. Low-Fidelity Wireframes (5 Màn hình Trọng yếu)

### 2.1 Home / Explore Blueprint Hub (`HomeScreen.js`)
```text
+--------------------------------------------------+
| [Avatar] Good evening, Minh Anh   [Chat] [Bell●] |  <- Top Header + Red Unread Badge
+--------------------------------------------------+
|  [============================================]  |
|  | HERO CARD (Navy-Teal 135deg Gradient)      |  |  <- Next Active Trip / Quick AI CTA
|  | Da Nang Squad · 4 Days · 3 members    [->] |  |
|  [============================================]  |
|                                                  |
|  Quick Tools: [Flights] [Hotels] [Expense] [AI]  |  <- Pastel Category Tiles
|                                                  |
|  Explore Verified Blueprints          See all    |
|  +--------------------------------------------+  |
|  | [Cover Photo / Gradient]            [ ... ]|  |  <- 3-Dot Report Menu (TD-120)
|  | 4D3N Da Nang - Hoi An Slow Craft           |  |
|  | [Avatar] Thu Ha (Tap -> Zero-PII Modal)    |  |
|  | [ 4 Days ] [ Balanced ]   [Fork & Remix ->]|  |
|  +--------------------------------------------+  |
|                                                  |
|  ( Flights | Hotels | [ N ] | Plan | Profile )   |  <- Floating 5-Tab Nav Dock
+--------------------------------------------------+
```

### 2.2 Global Flight Search & Airport Picker (`FlightSearchScreen.js`)
```text
+--------------------------------------------------+
| Explore Vietnam & Worldwide Flights              |
| [ One-way ] [ Round-trip ]          [ Filter ]   |  <- Filter: maxPrice = null default
| +----------------------------------------------+ |
| | FROM: [ ZRH ] Zurich, Switzerland    [ <-> ] | |  <- Swap button + Big IATA (38pt)
| | - - - - - - - - - - - - - - - - - - - - - -  | |  <- Dashed Separator (#D5D9D2)
| | TO:   [ DAD ] Da Nang, Vietnam               | |
| | Date: 18 Dec 2026     Passengers: 1 Adult    | |
| | [            Search Live Flights           ] | |
| +----------------------------------------------+ |
|                                                  |
| Results (19 International Itineraries)           |
| +----------------------------------------------+ |
| | Qatar Airways                  24,850,000 đ  | |
| | 15:20 ZRH  ----(1 stop · DOH)----> 10:35 DAD | |  <- Multi-day +1d & Layover IATA
| | Total: 35h 15m (P1DT11H15M parsed cleanly)   | |
| +----------------------------------------------+ |
+--------------------------------------------------+
```

### 2.3 Plan Workspace — AI Itinerary, Mapbox & Squad Manage (`PlanScreen.js`)
```text
+--------------------------------------------------+
| [ Active (2) ] [ History (3) ]      [ + AI Plan] |
| +----------------------------------------------+ |
| | Da Nang Escape [OWNER]  [3 members] [Share]  | |  <- Compact wrapped card (no overflow)
| +----------------------------------------------+ |
| [ Itinerary ] [ Map ] [ Packing ] [ Manage ]     |  <- Sub-tabs (Edit locked for VIEWER)
| +----------------------------------------------+ |
| |        MAPBOX WEBGL ZERO-DRIFT MAP           | |  <- Numbered Pins + Closed-Loop Polyline
| +----------------------------------------------+ |
| Day 1 · Sun 18 Dec · Weather 26°C Clear          |
| +----------------------------------------------+ |
| | 09:00 Marble Mountains      [Swap] [Photo+]  | |  <- R2 Stop Photo + <50ms Direct Swap
| |   [img1] [img2] (Cloudflare R2 thumbnails)   | |
| +----------------------------------------------+ |
| [ Undo Last Edit ]        [ Open Expense Hub ]   |
+--------------------------------------------------+
```

### 2.4 Profile, Collectible Achievements & Zero-PII Traveler Modal (`ProfileScreen.js`)
```text
+--------------------------------------------------+
|  [  Avatar  ]  Minh Anh                          |
|                Level 4 Explorer · 1,240 XP       |
|  [ 5 Trips ]   [ 8 Badges ]   [ 12 Check-ins ]   |
|                                                  |
|  Achievements (2-Column Collectible Grid)        |
|  +--------------------+  +--------------------+  |
|  | [Icon Badge]       |  | [Icon Badge]       |  |  <- minHeight: 164, padding: 20
|  | Coastal Pioneer    |  | Heritage Seeker    |  |     (Spacious breathing room)
|  | Unlocked · +200 XP |  | 2 / 3 Landmarks    |  |
|  +--------------------+  +--------------------+  |
|                                                  |
|  [ My Bookings ]  [ Payment Cards ]              |
|  [ Help & Support (AI + 24/7 Live Chat) ]        |
|  [ App Settings ] [ Legal & Privacy ] [ Logout ] |
+--------------------------------------------------+
```

### 2.5 Help & Support — 3-Tier Deflection Flow (`HelpSupportModal.js` → `AiSupportChatModal.js`)
```text
+--------------------------------------------------+
| Help & Support                            [ X ]  |
| [ Search 21 Official Guides...                 ] |
|                                                  |
| +----------------------------------------------+ |
| | [Sparkles] Ask Nomadix AI Support (Instant)  | |  <- Primary RAG Deflection Entry
| | Grounded in 7 categories / 21 app guides     | |
| +----------------------------------------------+ |
|                                                  |
| Knowledge Base Categories (Zero Sample Data)     |
| [ Flights & Airports ] [ Hotels ] [ AI Planner ] |
| [ Squad & Viewer RBAC ] [ Bill Split ] [ Privacy]|
|                                                  |
| Still need a human?                              |
| [ 24/7 Live Chat ]        [ My Support Tickets ] |
+--------------------------------------------------+
```

---

## 3. Đặc tả Prototype Tương tác High-Fidelity (Figma Handoff Spec)

| Màn hình / Thành phần | Kích thước & Lưới (Figma Frame) | Tương tác & Chuyển động (Prototype Interactions) | Biến thể bắt buộc (Component Variants) |
|---|---|---|---|
| **Floating 5-Tab Nav Dock** | Width `100% - 32px`, Height `64px`, Radius `30px`, Elevation Shadow `nav` | Chạm tab chuyển mượt `150ms ease-out`; nút trung tâm `Explore (N)` trồi cao `10px` với đổ bóng `homeFloating`. | `Light Mode`, `Dark Mode`, Active tab indicator `#0E1B2C` (Light) / `#FFFFFF` (Dark). |
| **Notification Toast Banner** | Top Floating Pill, Safe-Area Top `+ 8px`, Radius `20px` | Trượt xuống (`Spring 250ms`) khi Socket.IO nhận `notification:new`; tự ẩn sau `4s` hoặc bấm để nhảy thẳng tới màn hình đích (Chat / Plan / Booking / Support). | `CHAT`, `BOOKING`, `SQUAD`, `SUPPORT` (mỗi loại gắn 1 màu tint pastel + Lucide icon tương ứng). |
| **Traveler Profile Modal** | Bottom Sheet / Centered Card `width: 90%`, Radius `24px`, Backdrop `rgba(14,27,44,0.55)` | Kích hoạt khi bấm avatar bất kỳ ở Explore, Plan Manage, Squad Chat, DM; vuốt xuống hoặc bấm backdrop để đóng. | `Loaded (With Badges)`, `New Traveler (Empty Badges)`, **Strict Zero-PII** (tuyệt đối không có trường Email). |
| **Explore Card `⋯` Action Sheet** | Bottom Modal Sheet, Radius `28px` | Bấm `⋯` trên thẻ Blueprint → chọn `Fake or Misleading Location` hoặc `Inappropriate / Offensive Content` → nhập ghi chú → gửi báo cáo hiển thị trạng thái `Reported ✓`. | `Idle`, `Submitting`, `Submitted`, `Guest Redirect`. |
| **AI Support Chatbox Modal** | Full-height Modal Sheet, Sticky Input Composer | Bấm gợi ý câu hỏi nhanh (Quick Chips) hoặc nhập câu hỏi → hiển thị typing indicator → bong bóng trả lời có trích dẫn hướng dẫn liên quan + 2 nút cuối tin nhắn: `Solved ✓` (deflected) và `Talk to Live Agent` (handoff). | `Welcome Chips`, `Answering`, `Self-Served`, `Escalation Suggested`. |
| **Plan Card & Role Badge** | Card Radius `24px`, Padding `16px`, Flex-wrap header | Chạm thẻ mở chi tiết chuyến đi; khi ở chế độ `VIEWER`, tự động chuyển sang variant **Read-Only** khóa nút Rename, Packing checkbox và Stop Editor. | `OWNER (Active)`, `EDITOR (Active)`, `VIEWER (Read-Only)`, `History (Archived)`. |

---

## 4. Nguyên tắc Khả năng Tiếp cận & Thích ứng Thiết bị (Responsive & A11y Rules)

1. **Vùng chạm tối thiểu:** Mọi nút tương tác (`⋯`, chuông thông báo, hoán đổi sân bay, chip lọc châu lục) có vùng bấm $\ge 44 \times 44\text{pt}$.
2. **Chống tràn màn hình (`TD-118`):** Mọi nhãn dài (tên thành phố quốc tế, tên kế hoạch, số thành viên) sử dụng `flexShrink: 1`, `numberOfLines` và `flexWrap: 'wrap'` để không bao giờ đẩy nội dung ra ngoài khung hình `360px–390px`.
3. **Độ thoáng của thẻ nội dung (`TD-120`):** Các thẻ huy hiệu thành tựu dùng `padding: 20`, `minHeight: 164` giúp chữ và biểu tượng không bị dính sát viền.
4. **Hỗ trợ Safe Area & Keyboard Avoiding:** Mọi hộp soạn tin (`ChatScreen`, `AiSupportChatModal`, `LiveSupportChatModal`) đều bọc `KeyboardAvoidingView` và tính chuẩn `SafeAreaInsets`.
