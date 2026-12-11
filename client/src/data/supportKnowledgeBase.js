/**
 * Offline-first mirror of the official Nomadix Help Center Knowledge Base (7 Categories · 21 Guides).
 * Automatically kept fresh via GET /api/v1/support/kb when online.
 */

export const SUPPORT_KB_CATEGORIES = [
  { id: 'BOOKING', label: 'Flights & Hotels', icon: 'plane' },
  { id: 'PLANNER', label: 'AI Planner', icon: 'sparkles' },
  { id: 'SQUAD', label: 'Squad & Roles', icon: 'users' },
  { id: 'EXPENSES', label: 'Bill Split', icon: 'wallet' },
  { id: 'PRIVACY_EXPLORE', label: 'Explore & Privacy', icon: 'shield-check' },
  { id: 'GAMIFICATION', label: 'Levels & Badges', icon: 'award' },
  { id: 'ACCOUNT', label: 'Account & Alerts', icon: 'settings' },
];

export const SUPPORT_KB_ARTICLES = [
  {
    id: 'kb-flight-change-refund',
    legacyFaqId: 'faq-1',
    category: 'BOOKING',
    title: 'How do I change or refund my flight ticket?',
    summary: 'Self-service fare rules, flight rescheduling, and cancellation refunds via My Tickets.',
    answer:
      'Open Profile -> My Tickets (or Ticket Support & Refunds Center). Select your PNR to view real-time airline fare rules, reschedule your flight, or request a refund. Eligible requests create a tracked Refund ticket and alert you via Notifications.',
    steps: [
      'Open Profile -> My Tickets and select your confirmed flight.',
      'Tap "Ticket Support & Refunds" and pick Refund or Change Flight.',
      'Review real-time airline fees and net refund estimate before confirming.',
    ],
    keywords: ['flight', 'ticket', 'refund', 'cancel', 'reschedule', 'pnr', 'duffel', 've may bay', 'hoan ve', 'doi ve'],
  },
  {
    id: 'kb-flight-booking-pnr',
    category: 'BOOKING',
    title: 'How to search flights, pick seats & view your Boarding Pass',
    summary: 'Search Vietnam & global flights, pick seats/baggage, and access your barcode Boarding Pass.',
    answer:
      'Use the Flights tab to search routes, filter by Direct Only or lowest fare, select seats & baggage, and check out. Your PNR and digital Boarding Pass appear immediately in Profile -> My Tickets with an instant FLIGHT notification.',
    steps: [
      'Open Flights tab, pick Origin, Destination, and Departure Date.',
      'Filter by Direct Flights or Max Price, then choose your seat and baggage.',
      'Access your PNR and barcode Boarding Pass anytime under Profile -> My Tickets.',
    ],
    keywords: ['book flight', 'boarding pass', 'seat', 'baggage', 'dat ve', 'chon ghe'],
  },
  {
    id: 'kb-hotel-cancel-policy',
    legacyFaqId: 'faq-2',
    category: 'BOOKING',
    title: 'Can I cancel my hotel reservation or modify check-in dates?',
    summary: 'Free cancellation deadlines, hotel vouchers (HTL-...), and early check-in requests.',
    answer:
      'Cancellation rules depend on the rate chosen. Rooms with "Free Cancellation" can be cancelled in Profile -> My Bookings up to 24 hours before check-in for a 100% refund. For non-refundable edits or early check-in, attach your HTL voucher to a support request.',
    steps: [
      'Open Profile -> My Bookings and open your HTL voucher.',
      'Check the rate cancellation window before cancelling.',
      'Attach your HTL voucher code in Support if you need property-approved date adjustments.',
    ],
    keywords: ['hotel', 'reservation', 'cancel hotel', 'voucher', 'check-in', 'khach san', 'huy phong'],
  },
  {
    id: 'kb-ai-multi-agent-planner',
    category: 'PLANNER',
    title: 'How does the 5-Agent AI Trip Planner work?',
    summary: 'Scout, Weather, Budget, Synthesizer & Critic agents build balanced, rain-aware closed-loop trips.',
    answer:
      'Tap Plan -> + New Plan to start the 5-step Trip Wizard. Nomadix coordinates 5 specialized AI agents in parallel to discover real destinations, adapt indoor stops for live rain forecasts, respect your budget, balance stops evenly across days, and anchor each day as a closed loop from your Hotel or City Center.',
    steps: [
      'Open Plan tab and tap "+ New Plan".',
      'Set destination city, dates, optional custom trip title, and hotel stay (or Skip for City Center).',
      'Choose Trip Pace (Relaxed 2-3/day, Balanced 3-4/day, Packed 5-6/day) and optional fixed Anchor Points.',
    ],
    keywords: ['ai planner', 'multi-agent', 'pace', 'anchor', 'weather', 'create trip', 'tao plan', 'lich trinh'],
  },
  {
    id: 'kb-direct-stop-edit',
    category: 'PLANNER',
    title: 'How to swap, move, add, or optimize stops directly in your Plan',
    summary: 'Cross-Day Swap, Move & Drop, Swap New Spot, and 1-tap Undo with instant Mapbox recalculation.',
    answer:
      'Inside Plan Details -> Itinerary, tap "Swap" on any stop card to replace it immediately. Picking a venue already scheduled on another day automatically offers Cross-Day Swap or Move & Drop with zero duplicates and recalculates road routes & transit times in under 50ms.',
    steps: [
      'Open your trip -> Itinerary tab (OWNER or EDITOR role required).',
      'Tap "Swap" on any stop card or "+ Add Stop" to insert a new destination.',
      'Use the Undo bar right away if you want to revert your latest change.',
    ],
    keywords: ['swap stop', 'edit stop', 'move stop', 'undo', 'map', 'doi dia diem', 'trao diem'],
  },
  {
    id: 'kb-plan-active-history-rename',
    category: 'PLANNER',
    title: 'How to rename, delete, or view Completed plans in History',
    summary: 'Active vs History split, custom trip titles, and Owner-only plan deletion.',
    answer:
      'Active trips live under the "Active" pill while 100% completed trips automatically move to "History". Owners and Editors can rename any plan via the Edit button; only the Trip Owner can delete a plan permanently.',
    steps: [
      'Switch between "Active" and "History" tabs on the Plan Hub.',
      'Tap the Edit button on a plan card or trip header to rename (OWNER/EDITOR).',
      'Tap Trash and confirm to delete a plan permanently (OWNER only).',
    ],
    keywords: ['rename plan', 'delete plan', 'history', 'completed', 'doi ten plan', 'xoa plan'],
  },
  {
    id: 'kb-squad-invite-join',
    category: 'SQUAD',
    title: 'How to invite friends to a Plan or join using an Invite Code',
    summary: 'Invite registered travelers by email or share nomadix.app/join/... invite codes.',
    answer:
      'Open Plan Details -> Manage tab -> Invite. Search or enter a registered traveler\'s email and pick EDITOR or VIEWER. They get an instant real-time notification and see a Pending Squad Invitation card on their Plan Hub, or they can tap "Join" and paste the trip\'s Invite Code.',
    steps: [
      'Open Plan Details -> Manage tab and tap "+ Invite".',
      'Select a registered user by email and pick EDITOR or VIEWER role.',
      'Alternatively share the Invite Code (nomadix.app/join/nx...) for 1-tap Join on Plan Hub.',
    ],
    keywords: ['invite', 'squad', 'join code', 'pending invitation', 'add member', 'moi ban', 'them nguoi', 'ma moi'],
  },
  {
    id: 'kb-squad-roles',
    category: 'SQUAD',
    title: 'Squad Roles: OWNER, EDITOR & VIEWER Permissions',
    summary: 'Exact permission rules for Owners, Editors, and strictly read-only Viewers.',
    answer:
      'OWNER has full control (itinerary, packing, expenses, memories, privacy, roles, delete). EDITOR can rename plans, edit/swap/complete stops, upload check-in photos, edit packing items, and log expenses. VIEWER is strictly read-only across both backend and UI ("View Only" badge) — Viewers can read everything, chat in Private Squad Chat, and leave the trip.',
    steps: [
      'Trip Owners can toggle any teammate between EDITOR and VIEWER in Plan -> Manage -> Squad Roster.',
      'VIEWER accounts cannot edit stops, rename plans, upload photos, modify packing, or log expenses.',
    ],
    keywords: ['role', 'owner', 'editor', 'viewer', 'read only', 'permission', 'phan quyen', 'chi xem'],
  },
  {
    id: 'kb-squad-chat-packing-realtime',
    category: 'SQUAD',
    title: 'Private Squad Chat, Shared Packing Checklist & Real-Time Sync',
    summary: 'Dedicated trip-only chat, MongoDB-persisted packing list, and instant Socket.IO device sync.',
    answer:
      'Every trip includes a Private Squad Chat tab (strictly restricted to invited teammates) and a real database-backed Shared Packing Checklist in Manage. All messages, check-in photos, itinerary edits, packing toggles, and expenses sync live across squad devices via WebSockets.',
    steps: [
      'Use Plan Details -> Chat for private trip coordination with instant notifications.',
      'Use Plan Details -> Manage -> Shared Packing Checklist to add, categorize, assign, and check off items.',
    ],
    keywords: ['squad chat', 'packing', 'real-time', 'sync', 'socket', 'nhan tin nhom', 'dong bo'],
  },
  {
    id: 'kb-expense-split-algorithm',
    legacyFaqId: 'faq-3',
    category: 'EXPENSES',
    title: 'How does the Squad expense splitting & Greedy debt settlement work?',
    summary: '3 split modes (Equal, By Amount, By Items with tax/tip) + O(N log N) minimal transfers.',
    answer:
      'In Plan Details -> Expenses, log shared costs with real Camera/Gallery receipt photos and split Equally, By Amount, or By Items (assigning individual dishes + proportional tax/tip). Nomadix\'s O(N log N) Greedy Minimum Cash-Flow algorithm condenses tangled debts into at most N-1 direct transfers.',
    steps: [
      'Open Plan Details -> Expenses and tap "+ Log New Expense".',
      'Attach an optional receipt photo and pick Equal, By Amount, or By Items.',
      'Review the simplified settlements and tap "Settle Up" once paid.',
    ],
    keywords: ['expense', 'split bill', 'debt', 'settle', 'greedy', 'receipt', 'chia tien', 'hoa don'],
  },
  {
    id: 'kb-payment-security',
    legacyFaqId: 'faq-4',
    category: 'EXPENSES',
    title: 'Is my payment card information secure on Nomadix?',
    summary: 'PCI-DSS Level 1 tokenization with zero CVV/CVC storage.',
    answer:
      'All card payments use PCI-DSS Level 1 tokenization. Nomadix never stores full card numbers or CVV/CVC codes on our servers — only masked last-4-digit identifiers appear in Payment Methods.',
    steps: [
      'View or remove saved cards anytime under Profile -> Payment Methods.',
      'Report any unexpected charge immediately via the AI Assistant for Priority Refund escalation.',
    ],
    keywords: ['payment', 'card', 'cvv', 'pci', 'security', 'bao mat the', 'the thanh toan'],
  },
  {
    id: 'kb-stop-memories-photos',
    category: 'PRIVACY_EXPLORE',
    title: 'How to attach real check-in photos to stops in your Plan',
    summary: 'Tap any stop, open the unified Add Photo popup (Camera/Library), and store privately on Cloudflare R2.',
    answer:
      'Tap any stop card in Plan -> Itinerary to open Stop Details, tap "Add Photo", and choose Camera or Photo Library. Photos upload to Cloudflare R2, appear inline on the stop card, sync live to your squad, and remain strictly PRIVATE unless you publish them.',
    steps: [
      'Tap any stop card in Plan -> Itinerary.',
      'Tap "Add Photo" -> select Camera or Photo Library.',
      'Check-in photos also unlock Verified City Stamps on your profile.',
    ],
    keywords: ['photo', 'memory', 'check-in', 'camera', 'library', 'r2', 'them anh', 'chup anh'],
  },
  {
    id: 'kb-privacy-consent-revoke',
    category: 'PRIVACY_EXPLORE',
    title: 'Privacy-First Publishing: 3 Consent Levels & 1-Tap Instant Revoke',
    summary: 'Private by Default -> Route Only -> Selected Photos, with 1-tap instant revoke back to Private.',
    answer:
      'Every trip defaults to PRIVATE. Tap the Privacy Shield icon to optionally publish Route Only (Photos Hidden) or Route + Selected Photos (only the exact photos you tick). Anonymized Budget & POI Grounding toggles default OFF, and 1-tap Revoke returns the trip to PRIVATE immediately.',
    steps: [
      'Tap the Privacy Shield icon in Plan Details (OWNER/EDITOR).',
      'Pick your consent level and tick exact photos if sharing photos.',
      'Tap Save or tap "Revoke to Private" anytime to remove it from Explore immediately.',
    ],
    keywords: ['privacy', 'publish', 'revoke', 'consent', 'private', 'quyen rieng tu', 'thu hoi'],
  },
  {
    id: 'kb-explore-fork-remix',
    category: 'PRIVACY_EXPLORE',
    title: 'How to Explore real trips & 1-Tap Fork & Remix with AI',
    summary: 'Browse verified trips by City/Pace, Like/Save favorites, and clone privately into your Plan.',
    answer:
      'Open the Explore tab (center N icon) to browse real itineraries shared by travelers. Filter by City or Pace, Like or Bookmark into Saved, and tap "Fork & Remix with AI" to clone the itinerary into a PRIVATE trip tailored to your dates.',
    steps: [
      'Open Explore and filter by City, Pace, or keyword search.',
      'Tap Heart / Bookmark to save or tap "Fork & Remix with AI" to clone into Plan.',
    ],
    keywords: ['explore', 'blueprint', 'fork', 'remix', 'clone', 'saved', 'kham pha', 'sao chep'],
  },
  {
    id: 'kb-report-fake-content',
    category: 'PRIVACY_EXPLORE',
    title: 'How to report fake locations, scams, or offensive photos on Explore',
    summary: 'Tap the 3-dots (⋯) menu on any public Explore card to submit a safety report & tracked ticket.',
    answer:
      'Tap the three-dots (⋯) icon in the header of any public Explore card, choose a reason ("Fake or Non-Existent Location", "Offensive or Inappropriate Photo / Content", Scam, Harassment), and submit. Nomadix hides the post immediately and creates a tracked CONTENT_REPORT ticket.',
    steps: [
      'Tap the ⋯ menu on any public trip card in Explore.',
      'Pick the violation reason and add optional details.',
      'Submit — track moderation updates via Notifications and Help & Support.',
    ],
    keywords: ['report', 'fake location', 'offensive', 'scam', 'three dots', 'bao cao', 'dia diem gia', 'phan cam'],
  },
  {
    id: 'kb-xp-levels-frames',
    category: 'GAMIFICATION',
    title: 'How Explorer XP, Levels (Lv.1–Lv.5) & Avatar Frames work',
    summary: 'Anti-farm XP rules from publishing trips (+150 XP), Likes (+20), Saves (+30), and Forks (+50).',
    answer:
      'Earn real Explorer XP from verified travel milestones (+150 XP for sharing a trip, +20 XP per Like, +30 XP per Save, +50 XP per Fork) with anti-farm guards. Leveling from Lv.1 to Lv.5 unlocks glowing Avatar Level Frames and Level Milestone cards.',
    steps: [
      'View your current Level, XP bar, and active Level Frame on the Profile tab.',
      'Complete real trips and share helpful routes to unlock higher tiers.',
    ],
    keywords: ['xp', 'level', 'frame', 'avatar ring', 'rank', 'kinh nghiem', 'cap do', 'khung avatar'],
  },
  {
    id: 'kb-city-stamps-public-profile',
    category: 'GAMIFICATION',
    title: 'Verified City Stamps & Viewing Public Traveler Profiles (No Email Shared)',
    summary: 'Unlock City Stamps with stop photos and tap any avatar to inspect public profiles safely.',
    answer:
      'Attaching real stop photos unlocks that city\'s Verified City Stamp card in Achievements & City Stamps. Tap any traveler\'s avatar across Explore, Squad Manage, or Chat to view their Public Profile (Level Frame, XP, Stats & Achievements) — personal emails and phone numbers are strictly hidden.',
    steps: [
      'Upload at least 1 real stop photo in a destination to unlock its City Stamp.',
      'Tap any person\'s avatar to view their public achievements without exposing private PII.',
    ],
    keywords: ['badge', 'achievement', 'city stamp', 'public profile', 'avatar', 'huy hieu', 'thanh tuu'],
  },
  {
    id: 'kb-forgot-password-otp',
    category: 'ACCOUNT',
    title: 'How to reset your password using Phone Number OTP (+84)',
    summary: 'Country-flag phone recovery, 6-digit OTP verification, and automatic old-session revocation.',
    answer:
      'Tap "Forgot Password?" on the Login screen, pick your country dial code (e.g., +84), enter your registered phone number, verify the 6-digit OTP, and save your new password. Previous sessions are automatically revoked.',
    steps: [
      'Tap "Forgot Password?" on Login.',
      'Select country flag/code and enter your registered phone number.',
      'Verify the 6-digit OTP and set a strong new password.',
    ],
    keywords: ['password', 'forgot password', 'reset', 'otp', 'phone', 'quen mat khau', 'ma otp'],
  },
  {
    id: 'kb-notifications-alerts',
    category: 'ACCOUNT',
    title: 'How Real-Time Notifications work (Chat, Flights, Hotels, Plans & Support)',
    summary: 'Floating top toast banners + persistent Bell inbox for every live event.',
    answer:
      'Nomadix pushes instant notifications (floating top banner + Bell inbox on Explore) for Squad Chat & Direct Messages, Flight bookings/refunds, Hotel reservations, Squad Plan invites/joins, and Support Ticket / Report replies.',
    steps: [
      'Tap any live floating notification banner or the Bell icon on Explore.',
      'Tap individual items to mark read or tap "Mark all as read".',
    ],
    keywords: ['notification', 'alert', 'bell', 'unread', 'banner', 'thong bao', 'chuong'],
  },
  {
    id: 'kb-currency-weather',
    category: 'ACCOUNT',
    title: 'Using Live Currency Converter & Destination Weather Forecast',
    summary: '12+ live exchange rates and rain-aware Open-Meteo planning forecasts.',
    answer:
      'Nomadix tracks live rates across 12+ currencies (VND, USD, EUR, JPY, SGD, THB, KRW, etc.) and pulls live Open-Meteo destination forecasts automatically when generating AI itineraries.',
    steps: [
      'Change your preferred display currency under Profile -> App Settings.',
      'Weather forecasts are applied automatically by the Weather Agent during AI planning.',
    ],
    keywords: ['currency', 'exchange rate', 'weather', 'forecast', 'ty gia', 'thoi tiet'],
  },
  {
    id: 'kb-trust-safety-sanctions',
    category: 'ACCOUNT',
    title: 'Trust & Safety Guidelines and Account Restrictions (SOCIAL_BAN vs ACCOUNT_BAN)',
    summary: 'Tiered enforcement protects paid flight/hotel bookings during social restrictions.',
    answer:
      'SOCIAL_BAN restricts public posting/messaging for community guideline violations while preserving full access to paid Flight Tickets, Hotel Bookings, and Private Plans. ACCOUNT_BAN applies only to severe fraud or abuse. Use the AI Support Assistant to submit an appeal if needed.',
    steps: [
      'Review Nomadix policies under Profile -> Legal & Privacy.',
      'Escalate through the AI Support Assistant to appeal a restriction.',
    ],
    keywords: ['ban', 'suspended', 'restricted', 'policy', 'appeal', 'khoa tai khoan', 'khieu nai'],
  },
];

export function filterKnowledgeBase(articles = SUPPORT_KB_ARTICLES, { category = 'ALL', query = '' } = {}) {
  const cleanCat = String(category || 'ALL').toUpperCase();
  const base =
    cleanCat !== 'ALL'
      ? articles.filter((a) => String(a.category || '').toUpperCase() === cleanCat)
      : articles;

  const q = String(query || '').trim().toLowerCase();
  if (!q) return base;

  return base.filter((a) => {
    const hay = `${a.title || ''} ${a.summary || ''} ${a.answer || ''} ${(a.keywords || []).join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}
