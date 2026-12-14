# Giai đoạn 3.3 — Design System / UI Style Guide

> **Tài liệu:** Hệ thống Thiết kế & Quy chuẩn Giao diện (Design System / UI Style Guide)  
> **Vai trò phụ trách:** Design Systems Lead / Frontend Architect  
> **Nguồn trích xuất trực tiếp từ mã nguồn:** `client/src/theme/designTokens.js`, `client/src/theme/colors.js`, `client/src/theme/typography.js`, `client/src/stores/theme.store.js`, `client/src/components/common/LucideIcon.js`  

---

## 1. Triết lý Thẩm mỹ (Visual Direction)

Giao diện Nomadix được xây dựng theo phong cách **Modern Editorial Travel Utility**:
- **Sạch & Giàu độ tương phản:** Nền giấy sáng ấm (`#F5F6F2` / `#F8FAFC`) kết hợp chữ xanh đen **Midnight Navy (`#0E1B2C`)** ở chế độ Sáng, và nền **Dark Slate (`#121316`)** kết hợp bề mặt thẻ `#1C1D21` ở chế độ Tối.
- **Định danh phân hệ bằng Pastel Tints:** Mỗi phân hệ nghiệp vụ mang một cặp màu nhận diện dịu mắt (Teal cho Flights/Primary, Coral cho Hotels, Indigo cho Plan/Payment, Amber cho Squad/Support) giúp người dùng nhận biết ngữ cảnh tức thì mà không bị rối mắt.
- **100% Biểu tượng Vector Sắc nét:** Toàn bộ giao diện chuẩn hóa bằng thư viện **Lucide Icons** (`LucideIcon.js`), loại bỏ các emoji không đồng nhất giữa iOS và Android.

---

## 2. Hệ thống Màu sắc (Color Tokens)

### 2.1 Bảng màu Master Redesign — Light Theme (`designTokens.js`)

| Token | Mã Hex | Vai trò & Quy tắc sử dụng |
|---|---|---|
| `canvas` | `#F5F6F2` | Màu nền chính (Warm sage canvas) tạo cảm giác thư thái khi đọc lịch trình dài |
| `dark` / `textPrimary` | `#0E1B2C` | **Midnight Navy** — Chữ tiêu đề, nội dung chính và tab đang chọn |
| `white` | `#FFFFFF` | Nền thẻ nội dung (Card surface), modal sheet và input |
| `textMuted` | `#5B6776` | Phụ đề, nhãn phụ, mô tả thời gian/địa điểm |
| `border` | `#E3E6E0` | Viền thẻ và đường phân cách trung tính |
| `borderLight` | `#EEF0EB` | Đường phân cách mảnh bên trong danh sách |
| `borderDashed` | `#D5D9D2` | Đường nét đứt kiểu cuống vé máy bay (boarding pass) trên thẻ Flight & Hotel |
| `teal` | `#0B7A75` | Màu nhấn tương tác chính (Primary brand teal) |
| `tealDark` | `#0B6B67` | Nút hành động chính & chữ nhấn trên nền sáng |
| `tealSoft` | `#E3F2F0` | Nền mềm cho huy hiệu chuyến bay & nút chỉnh sửa |
| `coralSoft` / `coralText` | `#FDECE7` / `#A8341D` | Phân hệ **Hotels**, ưu đãi nổi bật & cảnh báo xóa |
| `indigoSoft` / `indigoText` | `#E8EAF8` / `#3B3F9E` | Phân hệ **Plan / Itinerary** & Thẻ thanh toán |
| `amberSoft` / `amberText` | `#FBF1D6` / `#7A4A06` | Phân hệ **Squad Split**, Cảnh báo & **Help/Support** |

### 2.2 Chuyển đổi Light / Dark Mode (`theme.store.js`)

| Token ngữ nghĩa | Light Mode (`lightColors`) | Dark Mode (`darkColors`) | Mục đích |
|---|---|---|---|
| `background` / `trekBg` | `#F8FAFC` / `#F5F6F8` | `#121316` | Nền màn hình toàn cục |
| `card` / `cardSurface` | `#FFFFFF` | `#1C1D21` | Nền thẻ nổi & bảng điều khiển |
| `text` | `#0F172A` | `#FFFFFF` | Văn bản chính (đạt WCAG AA $\ge 12:1$) |
| `textMuted` | `#64748B` | `#9CA3AF` | Văn bản thứ cấp / ghi chú |
| `border` / `borderSubtle` | `#E2E8F0` / `#E5E7EB` | `#2A2D35` | Viền khối ở cả 2 chế độ |
| `accentBlue` / `sky500` | `#0A84FF` / `#0EA5E9` | `#38BDF8` | Liên kết, đường dẫn bay & hành động phụ |
| `success` / `pineGreen` | `#2E7D5B` | `#2E7D5B` | Xác nhận đặt chỗ, Check-in GPS, Deflected ✓ |
| `warning` | `#F59E0B` | `#F59E0B` | Trạng thái chờ, cảnh báo Offline, nhắc `VIEWER` |
| `error` | `#EF4444` | `#EF4444` | Badge chưa đọc, lỗi validation, báo cáo vi phạm |

### 2.3 Dải màu Gradient Đặc trưng (`REDESIGN_THEME.gradients`)
- **Hero Card / Credit Card Front:** `135°` `#0E1B2C` → `#14485A` → `#0B7A75`
- **Credit Card Back:** `#E58C6A` → `#C8402A`
- **Card Chip Gold:** `#F3E2B8` → `#D9A85B`
- **Recent Trip Fallback:** `#6FA8B8` → `#E9B98A` → `#8B6B5A`

---

## 3. Hệ thống Chữ viết (Typography Scale)

Kết hợp thang đo cấu trúc (`typography.js`) và thang đo hiển thị du lịch (`designTokens.js`):

| Cấp độ (Role) | Cỡ chữ (`fontSize`) | Độ đậm (`fontWeight`) | Chiều cao dòng (`lineHeight`) | Ứng dụng thực tế |
|---|---|---|---|---|
| `bigAirport` | `38px` | `800` (ExtraBold) | `44px` | Mã sân bay IATA cỡ lớn (`ZRH`, `DAD`, `SGN`, `HND`) trên thẻ tìm vé |
| `h1` | `28px` | `700` (Bold) | `34px` | Tiêu đề chào mừng màn hình chính & tên chuyến đi |
| `h2` / `title` | `22px` | `600` (SemiBold) | `28px` | Tiêu đề màn hình phụ, tên Modal Sheet |
| `h3` / `headline` | `17px–18px` | `600` (SemiBold) | `24px` | Tiêu đề thẻ Plan, tên khách sạn, tên mục nhóm |
| `button` | `16px` | `600` (SemiBold) | `20px` | Nhãn nút CTA chính (Search, Generate AI Plan, Settle Up) |
| `body` | `14px–15px` | `400` (Regular) | `22px` | Nội dung lịch trình, tin nhắn chat, bài hướng dẫn KB |
| `caption` / `sub` | `12px–13px` | `400`–`500` | `18px` | Thông tin quá cảnh, thời lượng bay, mốc thời gian |
| `eyebrow` | `11px` | `600`–`700` (Uppercase) | `14px` | Nhãn phân loại phía trên tiêu đề (VD: `FEATURED STAYS`, `VIEW ONLY`) |

---

## 4. Khoảng cách, Bo góc & Đổ bóng (Spacing, Border Radii & Elevation)

### 4.1 Thang Khoảng cách (Spacing Scale — Hệ lưới 4pt)
- `xs = 4px`: Khoảng cách giữa icon và nhãn nhỏ bên trong badge.
- `sm = 8px`: Khoảng đệm giữa các phần tử liên quan trực tiếp (chip lọc, dòng thông số).
- `md = 12px–16px`: Lề ngang tiêu chuẩn màn hình (`paddingHorizontal: 16`), khoảng cách giữa các thẻ.
- `lg = 20px`: Khoảng đệm bên trong thẻ sưu tầm rộng rãi (VD: `AchievementBadgesGrid` `padding: 20`, `minHeight: 164`).
- `xl = 24px–32px`: Phân tách giữa các khu vực lớn (Hero → Quick Tools → Explore Feed).

### 4.2 Độ bo góc (`REDESIGN_THEME.radius`)
- `hero`: **`28px`** — Hero Card, Bottom Sheet Modal lớn.
- `navDock`: **`30px`** — Thanh điều hướng nổi 5 tab dưới đáy màn hình.
- `card`: **`24px`** — Thẻ chuyến đi, thẻ vé máy bay, thẻ khách sạn, `TravelerProfileModal`.
- `pill`: **`20px`** — Nút CTA dạng viên thuốc, `NotificationToastBanner`.
- `segment`: **`18px`** — Thanh chuyển tab phụ (`Active / History`, `One-way / Round-trip`).
- `field`: **`16px`** — Ô nhập văn bản, bộ chọn sân bay, ô chat.
- `badge`: **`99px`** — Nhãn trạng thái tròn hoàn toàn (`OWNER`, `VIEWER`, `3 members`, unread dot).

### 4.3 Hệ thống Đổ bóng (`REDESIGN_THEME.shadows`)
- **`card`:** `shadowColor: '#0E1B2C'`, offset `(0, 8)`, opacity `0.06`, radius `24`, Android `elevation: 4`.
- **`nav`:** `shadowColor: '#0E1B2C'`, offset `(0, 10)`, opacity `0.12`, radius `30`, Android `elevation: 8`.
- **`homeFloating`:** `shadowColor: '#0E1B2C'`, offset `(0, 8)`, opacity `0.30`, radius `20`, Android `elevation: 10` (dành riêng cho nút tròn trung tâm `Explore (N)`).

---

## 5. Bộ Biểu tượng & Thư viện Component Tái sử dụng

### 5.1 Quy chuẩn Biểu tượng (`LucideIcon.js`)
- Sử dụng `lucide-react-native` làm nguồn duy nhất (`strokeWidth: 1.8–2.2`).
- Kích thước chuẩn: `16px` (inline badge/chip), `20px` (input/action), `22px` (tab bar), `24px–28px` (header/achievement emblem).

### 5.2 Danh mục Component Cốt lõi (`client/src/components/`)

| Nhóm thư mục | Component tiêu biểu | Vai trò tái sử dụng |
|---|---|---|
| `common/` | `LucideIcon`, `NotificationToastBanner`, `OfflineBanner`, `TravelerProfileModal` | Biểu tượng chuẩn, thông báo toast thời gian thực, thanh báo mất mạng, modal hồ sơ Zero-PII |
| `booking/` | `FlightCard`, `FlightFilterModal`, `HotelCard`, `AirportPickerModal` | Thẻ vé dạng cuống vé (hỗ trợ multi-day & layover IATA), bộ lọc `maxPrice: null`, tìm sân bay 6 châu lục |
| `plan/` | `TripWizardModal`, `PlanCard`, `StopCard`, `PackingChecklistPanel`, `SquadManageModal` | Wizard 5-Agent AI, thẻ chuyến đi kèm số thành viên, kéo/đổi điểm dừng, khóa UI cho `VIEWER` |
| `map/` | `MapboxRouteView` | Bản đồ WebGL không trôi ghim (zero-drift markers) & polyline khép kín từ Base Hub |
| `gamification/` | `AchievementBadgesGrid`, `CheckInModal` | Lưới huy hiệu sưu tầm 2 cột (`minHeight: 164`, `padding: 20`) & xác thực GPS $\le 100\text{m}$ |
| `social/` | `BlueprintCard`, `ContentReportModal` | Thẻ Blueprint công khai trên Explore kèm nút `⋯` gửi báo cáo `FAKE_LOCATION` / `SENSITIVE_CONTENT` |
| `support/` | `AiSupportChatModal`, `LiveSupportChatModal`, `KnowledgeBaseBrowser` | Phễu hỗ trợ 3 tầng: duyệt 21 hướng dẫn → Chat AI RAG → Leo thang Live Agent |
