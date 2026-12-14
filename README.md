# 🌍 Nomadix — Privacy-First Smart Travel Platform

> **Final Year Project (FYP) — University of Greenwich**  
> **Author:** Nguyễn Văn Đức · BSc (Hons) Computing  
> **Status:** Cross-Platform Mobile + Web Release (`TD-128`) · **Backend 103 Suites + Mobile 215 Suites + Web 7 Suites + E2E 10 Suites PASS**  

---

## 📖 Overview

**Nomadix** is an all-in-one, **Privacy-First** mobile travel platform engineered to eliminate app sprawl for solo digital nomads and travel squads. Every itinerary is **Private by Default** with 3-tier granular sharing (`Private` / `Link Only` / `Public Blueprint`), 1-tap instant revoke, and **Zero-PII** public traveler profiles.

### Core Capabilities

1. **Global Flights & Hotels Aggregator:**
   - **Flights:** Live **Duffel Offers v2** & **Duffel Places API (9,000+ airports)** backed by a balanced **186-hub global airport catalog** across 6 continents, multi-day ISO duration parsing (`P1DT11H15M`), international FX normalization, and route-signature deduplication (`ZRH -> DAD` 19+ live itineraries).
   - **Hotels:** Live **Nuitée/LiteAPI v3** & **StayingAPI** search with real-photo **Featured Stays**, powered by Redis Cache-Aside (`<50ms` cache hits) and resilient fallbacks.
2. **5-Agent Neuro-Symbolic AI Planner & Direct Plan Workspace:**
   - 5-step Trip Wizard powered by a **5-Agent Gemini Planner** (`Scout · Discovery · Weather · Budget · RouteOptimizer · Synthesizer · Critic`) generating closed-loop routes from your Hotel/City Base Hub with rush-hour buffers and anti-zig-zag / anti-consecutive-restaurant verification.
   - Zero-drift **Mapbox WebGL** route maps, `<50ms` direct stop editing (`CROSS_DAY_SWAP`, `MOVE_AND_DROP`, `SWAP_NEW`, `Undo`), **Cloudflare R2** stop-attached photos, DB-backed Packing Checklist, and Active vs History plan organization.
3. **Real-Time Squad Collaboration, Strict RBAC & Notifications:**
   - Real DB squad invitations (Email / Join Code), live member count badges, and strict 2-layer RBAC (`OWNER` / `EDITOR` / `VIEWER` — read-only UI + HTTP `403` enforcement for `VIEWER`).
   - Instant cross-device synchronization via JWT-gated **Socket.IO** (`trip:updated`, `chat:message`, `notification:new`), Trip Squad Chat, Direct Messages, and persistent + real-time toast notifications across Chat, Flights, Hotels, Squad Invites, and Support Replies.
4. **Group Expense Hub & Greedy Debt Simplification:**
   - Shared trip ledger on ACID PostgreSQL with receipt uploads (Cloudflare R2 / Cloudinary), 3 split modes (`Equal`, `By Amount`, `By Items`), net-balance conservation ($\sum \text{NetBalance}_i = 0$), and **Greedy Minimum Cash-Flow $O(N \log N)$** settlement ($\le N-1$ transfers).
5. **Explore Blueprints, Web Recap, Cultural Gamification & Moderation:**
   - **Explore Blueprint Library** with **Fork & Remix AI**, shareable **Web Recap (`/recap/:token`)**, and `⋯` content reporting (`FAKE_LOCATION`, `SENSITIVE_CONTENT`) auto-routing to Support Moderation.
   - GPS geofenced check-ins ($\le 100\text{m}$), cultural quizzes, 2-column collectible Achievement Badges, and tap-avatar **Zero-PII** `TravelerProfileModal`.
6. **3-Tier AI Support Deflection & Omnichannel Admin Console (`/admin`):**
   - Complete **7-category / 21-guide Knowledge Base** + **RAG AI Support Assistant Chatbox** (grounded strictly in Nomadix docs with seamless human handoff) + backend anti-spam guardrails (`409 DUPLICATE_TICKET`, max 3 open tickets `429 ACTIVE_TICKET_LIMIT`, flood protection `429 RATE_LIMITED`).

---

## 🏛️ System Architecture & Polyglot Persistence

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│     REACT NATIVE / EXPO CLIENT (16 Zustand Stores · Mapbox WebGL · Lucide)      │
│             + WEB SURFACES (/recap/:token & /admin Support Console)              │
└────────────────────────────────────────┬─────────────────────────────────────────┘
                                         │ HTTPS REST (JWT)  /  WSS Socket.IO
                                         ▼
┌──────────────────────────────────────────────────────────────────────────────────┐
│        EXPRESS.JS MODULAR MONOLITH + SOCKET.IO HUB (Docker · Port 5001)         │
│  18 Route Modules · 23 Services · 5-Agent Gemini Planner · RAG AI Support Engine │
└──────────────┬─────────────────────────┼─────────────────────────┬───────────────┘
               │                         │                         │
               ▼                         ▼                         ▼
┌─────────────────────────────┐ ┌────────────────────────┐ ┌─────────────────────────┐
│        POSTGRESQL 16        │ │    MONGODB ATLAS 7     │ │         REDIS 7         │
│    (Relational 3NF ACID)    │ │  (Flexible Documents)  │ │    (In-Memory Cache)    │
├─────────────────────────────┤ ├────────────────────────┤ ├─────────────────────────┤
│ • Identity & RBAC (9 tabs)  │ │ • Itinerary (Stops,    │ │ • Flight Cache (1800s)  │
│ • Bookings & Manifest (8)   │ │   R2 Media, Packing,   │ │ • Hotel Cache (3600s)   │
│ • Group Expenses & Debts (4)│ │   RBAC, Privacy Tiers) │ │ • Landmark Cache (24h)  │
│ • Gamification Core (7)     │ │ • SocialConversation   │ │ • Rate Limiting         │
│ • PostGIS Geo/Social (11)   │ │ • SupportTicket        │ │ • Check-in Nonce (300s) │
│                             │ │ • UserNotification     │ │                         │
│                             │ │ • UserGamificationBadge│ │                         │
└─────────────────────────────┘ └────────────────────────┘ └─────────────────────────┘
```

---

## 📑 Complete 4-Phase Product & Engineering Documentation

All project specifications, evolutionary history (`TD-01` → `TD-123`), UX/UI design system, and SAD/HLD architecture diagrams live in **[docs/product-engineering/README.md](./docs/product-engineering/README.md)**:

| Phase | Documents | Highlights |
|---|---|---|
| **1. Ideation & Discovery** | [Project Charter](./docs/product-engineering/01-ideation-and-discovery/01-project-charter.md) · [Business Case & Feasibility](./docs/product-engineering/01-ideation-and-discovery/02-business-case-and-feasibility.md) · [User Research & Journey Map](./docs/product-engineering/01-ideation-and-discovery/03-user-research-and-journey-map.md) · [PoC Report](./docs/product-engineering/01-ideation-and-discovery/04-poc-report.md) | Vision, Scope, Unit Economics/ROI, GDPR & PCI-DSS, 4 Personas, 7 Empirical PoCs (incl. `ZRH -> DAD` case study) |
| **2. Product Definition** | [PRD](./docs/product-engineering/02-product-definition/01-prd.md) · [BRD & SRS](./docs/product-engineering/02-product-definition/02-brd-and-srs.md) · [User Stories & AC](./docs/product-engineering/02-product-definition/03-user-stories-and-acceptance-criteria.md) | 9 Core Modules, KPIs, MoSCoW, `BR-01..08`, `FR-01..12`, ISO 25010 `NFR-01..08`, Gherkin AC & Edge Cases |
| **3. UX/UI Design** | [IA & User Flows](./docs/product-engineering/03-ux-ui-design/01-information-architecture-and-user-flows.md) · [Wireframes & Prototype Spec](./docs/product-engineering/03-ux-ui-design/02-wireframes-and-prototype-spec.md) · [Design System](./docs/product-engineering/03-ux-ui-design/03-design-system-and-ui-style-guide.md) | 5-Tab Sitemap, Mermaid Flows (Empty/Error/Offline/Viewer), Figma Specs, Light (`#0E1B2C`) / Dark (`#121316`) & Lucide Tokens |
| **4. System & Technical Design** | [SAD / HLD — C4 Model (L1–L4)](./docs/product-engineering/04-system-and-technical-design/01-sad-hld-c4-model.md) · [SAD / HLD — 4+1 Architectural Views](./docs/product-engineering/04-system-and-technical-design/02-sad-hld-4-plus-1-views.md) | Complete C4 Levels 1–4, Polyglot ERD, Socket.IO Process View, Monorepo Development View, Render Physical View & +1 Scenarios |

---

## 💻 Tech Stack Summary

| Layer | Technologies |
|---|---|
| **Mobile Client** | React Native, Expo, Zustand (16 stores), Mapbox WebGL, `lucide-react-native`, Socket.IO Client |
| **Web Client (`web/`)** | React 19, TypeScript, Vite 6, React Router v7, Tailwind CSS, Zustand, Mapbox GL JS v3, `lucide-react`, Socket.IO Client, Vitest + RTL |
| **API & Real-Time Server** | Node.js, Express.js, Socket.IO, Helmet, CORS, Bcrypt, JWT Access/Refresh, Mongoose 8, `pg` |
| **Polyglot Databases** | PostgreSQL 16 (Supabase / Docker 3NF ACID), MongoDB Atlas 7, Redis 7 |
| **AI & Support Engines** | Google Gemini 2.5 Flash / Flash-Lite (5-Agent Neuro-Symbolic Planner + RAG AI Support Chatbox) |
| **Travel & Media Providers** | Duffel Flights & Places API v2, Nuitée/LiteAPI v3, StayingAPI, Open-Meteo, Mapbox, Cloudflare R2, Cloudinary |
| **Deployment & CI/CD** | Docker (`server/Dockerfile`, `docker-compose.yml`), Render (`render.yaml`), GitHub Actions, Jest + RNTL |

---

## 🚀 Quick Start & Testing

### 1. Start Local Polyglot Databases
```bash
docker compose up -d
```

### 2. Run Backend API & Socket.IO Server (`http://localhost:5001`)
```bash
cd server
npm install
npm start
# Health check:   GET http://localhost:5001/health
# Support Admin:  GET http://localhost:5001/admin
```

### 3. Run Nomadix Web App (`http://localhost:5173`)
```bash
cd web
npm install
npm run dev
# Or from root: npm run dev:web
```

### 4. Run Expo Mobile Client
```bash
cd client
npm install
npx expo start
```

### 5. Run Full Automated CI Test Suite
```bash
# Backend CI Suite (excludes external live-network tests)
cd server && npx jest --testPathIgnorePatterns='\.live\.test\.js$|database\.real\.connection\.test\.js$' --no-coverage

# Mobile Client CI Suite
cd client && npx jest --no-coverage

# Web Client Unit & Component Suite + Production Build
cd web && npx tsc --noEmit && npm test && npm run build

# Full Live E2E Suite (API + Admin + Web Recap + Nomadix Web Chromium)
cd e2e && npm test
```
```
