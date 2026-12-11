/**
 * Authoritative Nomadix Help Center Knowledge Base (Tier-0 Self-Service & Tier-1 AI RAG Grounding).
 * Covers 100% of Nomadix features across 7 structured categories (21 detailed step-by-step guides).
 */

const KB_CATEGORIES = [
  { id: 'BOOKING', label: 'Flights & Hotels', icon: 'plane', description: 'Booking, PNR, changes, refunds & vouchers' },
  { id: 'PLANNER', label: 'AI Trip Planner', icon: 'sparkles', description: '5-Agent AI itineraries, Pace, Maps & Stop Editing' },
  { id: 'SQUAD', label: 'Squad & Roles', icon: 'users', description: 'Invites, OWNER/EDITOR/VIEWER, Packing & Squad Chat' },
  { id: 'EXPENSES', label: 'Bill Splitting', icon: 'wallet', description: '3-Mode splits, receipt upload & Greedy settlement' },
  { id: 'PRIVACY_EXPLORE', label: 'Memories & Explore', icon: 'shield-check', description: 'Stop photos, 3-level privacy, Fork AI & Reporting' },
  { id: 'GAMIFICATION', label: 'Levels & Badges', icon: 'award', description: 'XP rules, Level Frames, City Stamps & Public Profile' },
  { id: 'ACCOUNT', label: 'Account & Alerts', icon: 'settings', description: 'OAuth, Phone OTP reset, Notifications & Security' },
];

const KB_ARTICLES = [
  // ── 1. FLIGHTS & HOTELS (BOOKING) ───────────────────────────────────────────
  {
    id: 'kb-flight-change-refund',
    legacyFaqId: 'faq-1',
    category: 'BOOKING',
    title: 'How do I change or refund my flight ticket?',
    summary: 'Self-service fare-rule lookup, schedule changes, and airline cancellation refunds via My Tickets.',
    answer:
      'Open Profile → My Tickets (or tap Ticket Support & Refunds Center). Select your flight PNR to inspect real-time carrier fare rules, request a flight reschedule, or submit a cancellation refund. Eligible refunds automatically create a tracked Refund Request ticket and notify you once dispatched.',
    steps: [
      'Go to Profile → My Tickets and select your confirmed flight ticket.',
      'Tap "Ticket Support & Refunds" and switch between Refund or Change Flight.',
      'Review the real-time airline penalty and net refund estimate before confirming.',
      'Track refund approval status in Help & Support → My Support Requests or Notifications.',
    ],
    keywords: [
      'flight', 'ticket', 'refund', 'cancel', 'reschedule', 'change flight', 'pnr', 'duffel', 'airline',
      'vé máy bay', 'hoàn vé', 'đổi vé', 'đổi giờ bay', 'hủy vé', 'hoàn tiền',
    ],
  },
  {
    id: 'kb-flight-booking-pnr',
    category: 'BOOKING',
    title: 'How to search flights, pick seats & view your Boarding Pass',
    summary: 'Search live Vietnam & international routes, choose seats/ancillaries, and open your digital boarding pass.',
    answer:
      'Open the Flights tab, choose origin/destination airports, departure date, and cabin class, then filter by Direct Only, price, or duration. After selecting a flight and seat map, your confirmed PNR and digital boarding pass are saved immediately under Profile → My Tickets with an instant FLIGHT notification.',
    steps: [
      'Open the Flights tab and enter Origin, Destination, and Departure Date.',
      'Filter by Direct Flights, Max Price, or Sort by lowest fare / shortest duration.',
      'Select your seat, baggage ancillaries, and complete checkout.',
      'View your PNR and barcode boarding pass anytime in Profile → My Tickets.',
    ],
    keywords: [
      'book flight', 'boarding pass', 'seat', 'baggage', 'search flight', 'e-ticket',
      'đặt vé', 'chọn ghế', 'hành lý', 'thẻ lên máy bay', 'tìm chuyến bay',
    ],
  },
  {
    id: 'kb-hotel-cancel-policy',
    legacyFaqId: 'faq-2',
    category: 'BOOKING',
    title: 'Can I cancel my hotel reservation or modify check-in dates?',
    summary: 'Free cancellation windows, voucher lookup, and check-in instructions under My Bookings.',
    answer:
      'Cancellation rules depend on the room rate you booked. Stays tagged "Free Cancellation" can be cancelled directly in Profile → My Bookings up to 24 hours before check-in for a 100% refund. For non-refundable or special check-in requests, open the voucher and attach it to a support request.',
    steps: [
      'Open Profile → My Bookings and select your hotel voucher (HTL-...).',
      'Check the rate cancellation policy and free cancellation deadline.',
      'Cancel directly if within the free window, or message our desk with your HTL voucher code for early check-in/date edits.',
    ],
    keywords: [
      'hotel', 'reservation', 'cancel hotel', 'check-in', 'voucher', 'free cancellation', 'stay', 'resort',
      'khách sạn', 'hủy phòng', 'đặt phòng', 'nhận phòng sớm', 'đổi ngày khách sạn',
    ],
  },

  // ── 2. AI TRIP PLANNER & MAPS (PLANNER) ─────────────────────────────────────
  {
    id: 'kb-ai-multi-agent-planner',
    category: 'PLANNER',
    title: 'How does the 5-Agent AI Trip Planner work?',
    summary: 'Scout, Weather, Budget, Synthesizer & Critic agents build balanced, rain-aware, closed-loop itineraries.',
    answer:
      'Tap Plan → + New Plan to launch the 5-step Trip Wizard. Nomadix runs 5 specialized AI agents in parallel: Scout (discovers & ranks real places), Weather (checks live Open-Meteo rain forecasts), Budget (fits your spend caps), Synthesizer (builds the schedule), and Critic (verifies zero hallucinations, balanced days, no consecutive sit-down restaurants, and open hours).',
    steps: [
      'Open Plan tab and tap "+ New Plan".',
      'Enter destination city, dates, optional custom trip name, and hotel stay (or Skip to anchor at City Center).',
      'Pick your Trip Pace (Relaxed 2–3/day, Balanced 3–4/day, Packed 5–6/day) and optional fixed Anchor Points.',
      'Wait for the full-screen Multi-Agent progress card to finalize your verified route and interactive Mapbox map.',
    ],
    keywords: [
      'ai planner', 'multi-agent', 'generate plan', 'create trip', 'pace', 'relaxed', 'balanced', 'packed', 'anchor', 'weather', 'hotel loop',
      'tạo lịch trình', 'tạo plan', 'ai lập kế hoạch', 'nhịp độ', 'thời tiết', 'khách sạn',
    ],
  },
  {
    id: 'kb-direct-stop-edit',
    category: 'PLANNER',
    title: 'How to swap, move, add, or optimize stops directly in your Plan',
    summary: 'Use Cross-Day Swap, Move & Drop, Swap with New Place, and 1-tap Undo without regenerating the whole trip.',
    answer:
      'Inside Plan Details → Itinerary, tap "Swap" on any stop card (or inside Stop Details) to replace it instantly. If the spot you pick is already on another day, Nomadix automatically lets you Cross-Day Swap or Move & Drop with zero duplicates and re-optimizes daily driving routes & transit times in under 50ms. You can also Undo the last edit with 1 tap.',
    steps: [
      'Open your trip in Plan → Itinerary tab (requires OWNER or EDITOR role).',
      'Tap "Swap" on any stop card or tap "+ Add Stop" to insert a spot.',
      'Choose a nearby corridor alternative or pick a spot from another day (Cross-Day Swap / Move & Drop).',
      'Mapbox pins, routes, and driving durations recalculate automatically. Tap Undo if you change your mind.',
    ],
    keywords: [
      'swap stop', 'edit stop', 'change place', 'move stop', 'add stop', 'undo', 'optimize route', 'map',
      'đổi địa điểm', 'tráo điểm', 'sửa lịch trình', 'thêm điểm', 'bản đồ', 'hoàn tác',
    ],
  },
  {
    id: 'kb-plan-active-history-rename',
    category: 'PLANNER',
    title: 'How to rename, delete, or view Completed plans in History',
    summary: 'Manage Active vs History tabs, edit custom trip names, and remove unwanted itineraries.',
    answer:
      'On the Plan Hub, ongoing trips live under the "Active" tab while 100% completed trips move automatically to the "History" tab. Trip Owners & Editors can rename any plan via the Edit icon on the plan card or inside Plan Details; only the Trip Owner can permanently delete a plan.',
    steps: [
      'Open the Plan tab and toggle between "Active (N)" and "History (M)" pills.',
      'To rename: tap the Edit icon on a plan card or header (available to OWNER and EDITOR).',
      'To delete: tap the Trash icon and confirm (available exclusively to the Trip OWNER).',
    ],
    keywords: [
      'rename plan', 'delete plan', 'history', 'completed trip', 'active tab',
      'đổi tên plan', 'xóa plan', 'lịch sử chuyến đi', 'hoàn thành chuyến đi',
    ],
  },

  // ── 3. SQUAD COLLABORATION & ROLES (SQUAD) ──────────────────────────────────
  {
    id: 'kb-squad-invite-join',
    category: 'SQUAD',
    title: 'How to invite friends to a Plan or join using an Invite Code',
    summary: 'Invite registered Nomadix travelers by email or share your trip link/code (nomadix.app/join/...).',
    answer:
      'Open Plan Details → Manage tab (or tap the Invite icon in the header). Enter a registered traveler\'s email (or pick from live suggestions) and choose EDITOR or VIEWER role. Invited travelers immediately receive a real-time notification and see a Pending Squad Invitation banner on their Plan Hub to Accept or Decline — or they can tap "Join" and paste the Invite Code.',
    steps: [
      'Open your trip → Manage tab → tap "+ Invite".',
      'Search or type the traveler\'s registered Nomadix email and select EDITOR or VIEWER.',
      'Or copy the Shareable Invite Code (e.g., nomadix.app/join/nx...) from Manage or the Plan Card.',
      'Your friend opens Plan → taps Accept on Pending Invitations (or taps Join and enters the code).',
    ],
    keywords: [
      'invite', 'squad', 'collaborator', 'join code', 'pending invitation', 'share trip', 'add member',
      'mời bạn', 'thêm người', 'mã mời', 'lời mời', 'tham gia plan', 'nhóm',
    ],
  },
  {
    id: 'kb-squad-roles',
    category: 'SQUAD',
    title: 'Squad Roles: OWNER, EDITOR & VIEWER Permissions',
    summary: 'Exact permission breakdown for Owners, Editors, and read-only Viewers.',
    answer:
      'Nomadix enforces strict role-based access on both the server and mobile app:\n• OWNER: Full control — edit itinerary, packing, expenses, memories, privacy settings, invite/change roles/remove members, and delete the plan.\n• EDITOR: Can rename the plan, add/swap/complete stops, upload stop check-in photos, edit packing items, log expenses, and chat.\n• VIEWER (Read-Only): Can view the itinerary, map, expenses, packing list, participate in Private Squad Chat, and leave the trip — cannot modify the plan, packing, photos, or expenses.',
    steps: [
      'Trip Owners can switch any member between EDITOR and VIEWER anytime in Plan → Manage → Squad Roster.',
      'VIEWER accounts display a "View Only" badge in the trip header and have all edit controls safely locked.',
      'Any member can tap "Leave This Trip" in Manage to remove themselves cleanly.',
    ],
    keywords: [
      'role', 'owner', 'editor', 'viewer', 'read only', 'permission', 'cannot edit', 'remove member', 'leave trip',
      'quyền', 'phân quyền', 'chỉ xem', 'không sửa được', 'xóa thành viên', 'rời nhóm',
    ],
  },
  {
    id: 'kb-squad-chat-packing-realtime',
    category: 'SQUAD',
    title: 'Private Squad Chat, Shared Packing Checklist & Real-Time Sync',
    summary: 'Everything syncs instantaneously across all squad devices via WebSockets (Socket.IO).',
    answer:
      'Every trip includes a dedicated Private Squad Chat tab (accessible strictly to invited squad members, never strangers) and a real database-backed Packing Checklist in Manage. Whenever a teammate sends a message, uploads a stop photo, checks off a packing item, or logs an expense, Socket.IO pushes the update live to every squad member\'s phone within milliseconds.',
    steps: [
      'Open Plan Details → Chat tab to coordinate privately with your squad (new messages trigger live notifications).',
      'Open Plan Details → Manage tab → Shared Packing Checklist to add, categorize, assign, check off, or delete real items.',
      'Ensure you are online; if your phone wakes from background, Nomadix automatically resyncs all trip data.',
    ],
    keywords: [
      'squad chat', 'packing list', 'real-time', 'sync', 'reload', 'socket', 'checklist',
      'nhắn tin nhóm', 'đồ mang theo', 'hành lý chung', 'đồng bộ thời gian thật', 'chậm cập nhật',
    ],
  },

  // ── 4. GROUP EXPENSES & BILL SPLITTING (EXPENSES) ───────────────────────────
  {
    id: 'kb-expense-split-algorithm',
    legacyFaqId: 'faq-3',
    category: 'EXPENSES',
    title: 'How does the Squad expense splitting & Greedy debt settlement work?',
    summary: 'Split bills Equally, By Amount, or By Items (with tax/tip) and condense group debts to minimal transfers.',
    answer:
      'In Plan Details → Expenses, tap "+ Log New Expense" to record shared costs and attach a real Camera/Gallery receipt photo. Choose between 3 split modes: Equal, By Amount, or By Items (assign specific dishes/drinks with automatic proportional tax & tip). Nomadix\'s O(N log N) Greedy Minimum Cash-Flow algorithm then condenses tangled multi-person debts into at most N-1 direct payments.',
    steps: [
      'Open Plan Details → Expenses tab and tap "+ Log New Expense".',
      'Enter total amount, payer, optional receipt photo (Camera or Library), and pick Equal / By Amount / By Items.',
      'Review the simplified "Who Owes Whom" settlement list generated automatically.',
      'Tap "Settle Up" once a teammate transfers money to mark the debt cleared.',
    ],
    keywords: [
      'expense', 'split bill', 'debt', 'settle up', 'greedy', 'receipt', 'by items', 'equal', 'by amount',
      'chia tiền', 'chi tiêu nhóm', 'hóa đơn', 'thanh toán nợ', 'quỹ nhóm', 'công nợ',
    ],
  },
  {
    id: 'kb-payment-security',
    legacyFaqId: 'faq-4',
    category: 'EXPENSES',
    title: 'Is my payment card information secure on Nomadix?',
    summary: 'PCI-DSS Level 1 tokenization, zero CVV storage, and strict validation on card checkout.',
    answer:
      'All payment card transactions are tokenized using PCI-DSS Level 1 compliant encryption. Nomadix never stores your full card number or CVV/CVC security code on our servers — only a masked last-4-digits reference is retained for your saved Payment Methods list.',
    steps: [
      'Manage saved cards under Profile → Payment Methods.',
      'Delete any saved card at any time with 1 tap.',
      'If you suspect an unauthorized charge, open the AI Assistant and request immediate Priority Refund escalation.',
    ],
    keywords: [
      'payment', 'card', 'cvv', 'pci', 'security', 'visa', 'mastercard', 'safe',
      'thẻ thanh toán', 'bảo mật thẻ', 'an toàn thanh toán', 'lộ thẻ',
    ],
  },

  // ── 5. MEMORIES, PRIVACY & EXPLORE (PRIVACY_EXPLORE) ────────────────────────
  {
    id: 'kb-stop-memories-photos',
    category: 'PRIVACY_EXPLORE',
    title: 'How to attach real check-in photos to stops in your Plan',
    summary: 'Tap any stop card, use the unified Add Photo popup (Camera or Library), and upload securely to Cloudflare R2.',
    answer:
      'Tap any stop card (or its completion check circle) in Plan → Itinerary to open Stop Details. Tap "Add Photo" and choose Camera or Photo Library. Your photo uploads permanently to Cloudflare R2 cloud storage, appears directly on the stop card thumbnail strip, syncs in real time to your squad, and stays 100% PRIVATE unless you explicitly opt in.',
    steps: [
      'Open Plan Details → Itinerary and tap any stop card.',
      'Tap "Add Photo" → choose Camera or Photo Library.',
      'Add an optional note; the photo saves privately to your trip and unlocks Verified City Stamps.',
    ],
    keywords: [
      'photo', 'memory', 'check-in', 'upload', 'camera', 'gallery', 'r2', 'stop photo',
      'ảnh check-in', 'thêm ảnh', 'tải ảnh', 'kỷ niệm', 'chụp ảnh', 'không hiện ảnh',
    ],
  },
  {
    id: 'kb-privacy-consent-revoke',
    category: 'PRIVACY_EXPLORE',
    title: 'Privacy-First Publishing: 3 Consent Levels & 1-Tap Instant Revoke',
    summary: 'Every trip is Private by Default; share Route Only or Selected Photos, and revoke back to Private anytime.',
    answer:
      'Every Nomadix trip starts strictly PRIVATE. When you finish a trip (or tap the Privacy Shield icon in Plan Details), you can optionally choose:\n1. Private Only (hidden from Explore)\n2. Public Route Only (Photos Hidden)\n3. Public Route + Selected Photos (only the exact photos you tick)\nOpt-in toggles for Anonymized Budget Reference and Anonymous POI Grounding default strictly OFF. Tap Revoke anytime to pull your trip off Explore instantly.',
    steps: [
      'Open Plan Details and tap the Privacy Shield button in the header (OWNER/EDITOR).',
      'Select your preferred privacy level and tick specific photos if using Level 3.',
      'Tap Save — changes apply immediately. Tap "Revoke to Private" anytime to unpublish instantly.',
    ],
    keywords: [
      'privacy', 'publish', 'public', 'revoke', 'share explore', 'selected photos', 'consent', 'private',
      'quyền riêng tư', 'công khai', 'ẩn ảnh', 'thu hồi', 'đăng lên explore',
    ],
  },
  {
    id: 'kb-explore-fork-remix',
    category: 'PRIVACY_EXPLORE',
    title: 'How to Explore real trips & 1-Tap Fork & Remix with AI',
    summary: 'Browse verified traveler trips, filter by city/pace, save favorites, and clone into your own Private Plan.',
    answer:
      'Open the Explore tab (center N icon) to browse real itineraries published by verified Nomadix travelers. Filter by City or Pace, Like or Save trips to your Saved tab, and tap "Fork & Remix with AI" to clone the itinerary into your own PRIVATE Plan remixed for your personal dates.',
    steps: [
      'Open the Explore tab and use Search, Pace chips, or City pills to find trips.',
      'Tap the Heart or Bookmark icon to Like/Save (authors earn XP automatically).',
      'Tap "Fork & Remix with AI" to copy the plan privately into your Plan tab.',
    ],
    keywords: [
      'explore', 'blueprint', 'fork', 'remix', 'clone', 'save trip', 'saved',
      'khám phá', 'sao chép lịch trình', 'lưu bài', 'dùng lịch trình này',
    ],
  },
  {
    id: 'kb-report-fake-content',
    category: 'PRIVACY_EXPLORE',
    title: 'How to report fake locations, scams, or offensive photos on Explore',
    summary: 'Tap the 3-dots (⋯) menu on any public Explore card to file a moderation report & tracked safety ticket.',
    answer:
      'On any public trip card in Explore, tap the three-dots (⋯) icon in the top-right corner of the card header. Select a reason — including "Fake or Non-Existent Location" or "Offensive or Inappropriate Photo / Content" — add optional details, and submit. Nomadix hides the post immediately, logs it in the Moderation Queue, and creates a tracked CONTENT_REPORT ticket so you get notified once reviewed.',
    steps: [
      'Tap the ⋯ (three-dots) button on the offending Explore card.',
      'Choose the reason (e.g., Fake Location, Offensive Photo/Content, Scam, Harassment).',
      'Tap "Submit Safety Report" — your ticket number appears immediately and updates arrive via Notifications.',
    ],
    keywords: [
      'report', 'fake location', 'offensive', 'inappropriate', 'scam', 'three dots', 'moderation', 'block',
      'báo cáo', 'địa điểm giả', 'phản cảm', 'hình ảnh không hợp lệ', 'lừa đảo', 'dấu 3 chấm',
    ],
  },

  // ── 6. PROFILE, GAMIFICATION & LEVELS (GAMIFICATION) ────────────────────────
  {
    id: 'kb-xp-levels-frames',
    category: 'GAMIFICATION',
    title: 'How Explorer XP, Levels (Lv.1–Lv.5) & Avatar Frames work',
    summary: 'Earn real XP from trips & verified sharing to unlock prestige avatar rings and Level Milestone cards.',
    answer:
      'Nomadix awards Explorer XP for real travel milestones (with strict anti-farm protection so each action counts once per trip):\n• Publish a verified trip to Explore: +150 XP\n• Receive a Like (+20 XP), Save (+30 XP), or Fork (+50 XP) on your public trip\n• Complete cultural check-ins & real trips.\nAs your XP grows from Lv.1 to Lv.5, you unlock glowing Avatar Level Frames (Emerald, Sapphire, Amethyst, Gold) and collectible Level Milestone badges.',
    steps: [
      'Check your live Level, XP progress bar, and Frame on the Profile tab.',
      'Share real completed trips or check in with real stop photos to level up.',
    ],
    keywords: [
      'xp', 'level', 'frame', 'avatar ring', 'rank', 'milestone', 'pathfinder',
      'kinh nghiệm', 'cấp độ', 'khung avatar', 'lên cấp', 'tăng xp',
    ],
  },
  {
    id: 'kb-city-stamps-public-profile',
    category: 'GAMIFICATION',
    title: 'Verified City Stamps & Viewing Public Traveler Profiles (No Email Shared)',
    summary: 'Unlock City Stamps with real stop photos and tap any traveler avatar to view their public achievements.',
    answer:
      'Uploading real stop check-in photos during a trip automatically unlocks that destination\'s Verified City Stamp card (e.g., Da Nang Explorer) in your Achievements & City Stamps showcase. You can tap any traveler\'s avatar across Explore, Squad Manage, or Chat to view their Public Traveler Profile (Level Frame, XP, Trips/Check-ins/Badges & Achievements) — personal emails and phone numbers are NEVER exposed.',
    steps: [
      'Attach at least 1 real check-in photo to a stop in a city to unlock its Verified City Stamp.',
      'Tap any person\'s avatar on Explore, Plan Manage, or Chat to inspect their public profile card safely.',
    ],
    keywords: [
      'badge', 'achievement', 'city stamp', 'public profile', 'email hidden', 'tap avatar',
      'huy hiệu', 'thành tựu', 'hồ sơ cá nhân', 'ấn vào avatar', 'ẩn email',
    ],
  },

  // ── 7. ACCOUNT, SECURITY & NOTIFICATIONS (ACCOUNT) ──────────────────────────
  {
    id: 'kb-forgot-password-otp',
    category: 'ACCOUNT',
    title: 'How to reset your password using Phone Number OTP (+84)',
    summary: 'Recover your account via country-code phone lookup, 6-digit OTP verification, and session revocation.',
    answer:
      'On the Login screen, tap "Forgot Password?". Select your country dial code (e.g., +84 Vietnam), enter your registered phone number, verify the 6-digit OTP code, and set a strong new password. All previous login sessions are automatically revoked for safety.',
    steps: [
      'Tap "Forgot Password?" on the Login screen.',
      'Pick your country flag/code and enter your registered phone number.',
      'Enter the 6-digit OTP code and create your new password.',
    ],
    keywords: [
      'password', 'forgot password', 'reset', 'otp', 'phone', 'login', 'google oauth', 'sign in',
      'quên mật khẩu', 'đặt lại mật khẩu', 'mã otp', 'đăng nhập', 'số điện thoại',
    ],
  },
  {
    id: 'kb-notifications-alerts',
    category: 'ACCOUNT',
    title: 'How Real-Time Notifications work (Chat, Flights, Hotels, Plans & Support)',
    summary: 'Instant floating alerts + persistent Notification Center for every important event.',
    answer:
      'Nomadix delivers instant real-time notifications (both a floating top toast banner and persistent inbox under the Home Bell icon) for:\n• New Squad Chat & Direct Messages\n• Flight confirmations, changes & refunds\n• Hotel reservation vouchers\n• Squad Plan invitations & member joins\n• Support Ticket & Safety Report replies from our team.',
    steps: [
      'Tap the Bell icon in the top-right of Explore (red badge shows unread count) or tap any live toast banner.',
      'Tap an alert to mark it read, or tap "Mark all as read" to clear the badge.',
    ],
    keywords: [
      'notification', 'alert', 'bell', 'unread', 'banner', 'push',
      'thông báo', 'chuông', 'tin nhắn mới', 'không thấy thông báo',
    ],
  },
  {
    id: 'kb-currency-weather',
    category: 'ACCOUNT',
    title: 'Using Live Currency Converter & Destination Weather Forecast',
    summary: 'Real-time VND/USD/EUR/JPY rates and Open-Meteo destination forecasts.',
    answer:
      'Nomadix includes a live currency converter supporting 12+ currencies (VND, USD, EUR, JPY, SGD, THB, KRW, etc.) and live Open-Meteo weather forecasts integrated directly into your AI Trip Planner so rainy days automatically prioritize indoor venues.',
    steps: [
      'Switch preferred display currency under Profile → App Settings.',
      'Weather forecasts are automatically factored in whenever you create a new AI Plan.',
    ],
    keywords: [
      'currency', 'exchange rate', 'vnd', 'usd', 'weather', 'forecast',
      'tỷ giá', 'đổi tiền', 'thời tiết', 'dự báo mưa',
    ],
  },
  {
    id: 'kb-trust-safety-sanctions',
    category: 'ACCOUNT',
    title: 'Trust & Safety Guidelines and Account Restrictions (SOCIAL_BAN vs ACCOUNT_BAN)',
    summary: 'How tiered moderation protects paid bookings while enforcing community safety.',
    answer:
      'Nomadix uses tiered Trust & Safety enforcement:\n• SOCIAL_BAN: Restricts public sharing and messaging for community violations while keeping your paid Flight Tickets, Hotel Bookings, and Private Plans 100% accessible.\n• ACCOUNT_BAN: Applied only for severe fraud, threats, or illegal abuse, suspending full account access.\nIf you believe a restriction was applied in error, escalate to a Live Specialist via the AI Assistant.',
    steps: [
      'Review our Legal & Privacy Policy under Profile → Legal & Privacy.',
      'Use the AI Support Assistant to submit an appeal if your account was restricted.',
    ],
    keywords: [
      'ban', 'suspended', 'restricted', 'blocked', 'appeal', 'policy', 'terms', 'safety',
      'khóa tài khoản', 'bị chặn', 'khiếu nại', 'vi phạm', 'quy định',
    ],
  },
];

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function searchKnowledgeBase(query = '', { category = 'ALL', limit = 4 } = {}) {
  const cleanCat = String(category || 'ALL').toUpperCase();
  const pool =
    cleanCat !== 'ALL'
      ? KB_ARTICLES.filter((a) => a.category === cleanCat)
      : KB_ARTICLES;

  const qNorm = normalizeText(query);
  if (!qNorm) {
    return pool.slice(0, limit).map((a) => ({ ...a, score: 1 }));
  }

  const tokens = qNorm.split(' ').filter((t) => t.length >= 2);
  const scored = pool
    .map((article) => {
      const titleNorm = normalizeText(article.title);
      const summaryNorm = normalizeText(article.summary);
      const answerNorm = normalizeText(article.answer);
      const kwNorms = (article.keywords || []).map(normalizeText);

      let score = 0;

      // Exact phrase boosts
      if (titleNorm.includes(qNorm)) score += 12;
      for (const kw of kwNorms) {
        if (!kw) continue;
        if (qNorm.includes(kw)) {
          score += kw.includes(' ') ? 9 : 5;
        } else if (kw.includes(qNorm) && qNorm.length >= 3) {
          score += 5;
        }
      }

      // Token-level overlap
      for (const tok of tokens) {
        if (titleNorm.includes(tok)) score += 3;
        if (kwNorms.some((kw) => kw.includes(tok))) score += 3;
        if (summaryNorm.includes(tok)) score += 1.5;
        if (answerNorm.includes(tok)) score += 0.8;
      }

      return { ...article, score };
    })
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

const URGENT_HUMAN_PATTERNS = [
  /charged\s*twice|double\s*charg|bi\s*tru\s*tien\s*2\s*lan|tru\s*tien\s*hai\s*lan|unauthorized\s*charge|mat\s*tien/i,
  /airline\s*cancel|flight\s*cancel|chuyen\s*bay\s*bi\s*huy|stranded|mac\s*ket|emergency|khan\s*cap/i,
  /urgent\s*refund|refund\s*failed|hoan\s*tien\s*that\s*bai|chua\s*nhan\s*duoc\s*tien\s*hoan|dispute/i,
  /account\s*(locked|hacked|suspended|banned)|bi\s*hack|bi\s*khoa\s*tai\s*khoan|cannot\s*access\s*paid\s*ticket/i,
  /speak\s*to\s*(a\s*)?(human|agent|specialist)|talk\s*to\s*(a\s*)?(human|agent)|gap\s*nhan\s*vien|tu\s*van\s*truc\s*tiep/i,
];

function detectUrgentEscalationIntent(message = '', bookingRef = null) {
  const norm = normalizeText(message);
  const raw = String(message || '');
  const hasBookingRef = Boolean(
    bookingRef || /\b(PNR|VN|VJ|QH|HTL)[-\s]?[A-Z0-9]{4,}\b/i.test(raw)
  );

  if (/charged\s*twice|double\s*charg|bi\s*tru\s*tien|tru\s*tien\s*2\s*lan|unauthorized/i.test(norm)) {
    return { needsHuman: true, reason: 'PAYMENT_DISPUTE', category: 'REFUND_REQUEST', priority: 'URGENT' };
  }
  if (/airline\s*cancel|flight\s*cancel|bi\s*huy|stranded|mac\s*ket|emergency|khan\s*cap/i.test(norm)) {
    return { needsHuman: true, reason: 'BOOKING_EMERGENCY', category: 'FLIGHT_BOOKING', priority: 'URGENT' };
  }
  if (/urgent\s*refund|refund\s*failed|chua\s*nhan\s*tien\s*hoan|dispute/i.test(norm) || (hasBookingRef && /refund|hoan\s*tien|cancel|huy/i.test(norm))) {
    return { needsHuman: true, reason: 'REFUND_DISPUTE', category: 'REFUND_REQUEST', priority: 'HIGH' };
  }
  if (/account\s*(locked|hacked|suspended|banned)|bi\s*hack|bi\s*khoa/i.test(norm)) {
    return { needsHuman: true, reason: 'ACCOUNT_LOCK', category: 'ACCOUNT_ACCESS', priority: 'HIGH' };
  }
  if (URGENT_HUMAN_PATTERNS.some((re) => re.test(norm))) {
    return { needsHuman: true, reason: 'HUMAN_REQUESTED', category: 'GENERAL', priority: 'MEDIUM' };
  }
  return { needsHuman: false, reason: null, category: null, priority: 'MEDIUM' };
}

function isVietnameseText(str = '') {
  return /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
    String(str)
  ) || /\b(lam sao|cach|khong|duoc|toi|giup|ho tro|ve may bay|khach san|chia tien|moi ban|huy|hoan)\b/i.test(
    normalizeText(str)
  );
}

module.exports = {
  KB_CATEGORIES,
  KB_ARTICLES,
  searchKnowledgeBase,
  detectUrgentEscalationIntent,
  isVietnameseText,
};
