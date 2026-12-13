# FixTrack ITSM Product Upgrade Roadmap

## 1. Repository Audit Summary

### Existing Verified Baseline
- **Backend (`server/`)**: Node.js + Express 4 + Mongoose 9, JWT (`HttpOnly` cookie + Bearer fallback), `bcryptjs`, `express-validator`, `helmet`, `cors`, `express-rate-limit`. Models: `User`, `Ticket`, `Comment`, `Activity`. Tests: **26/26 passing** (`api.test.js`, `models.test.js`, `health.test.js`).
- **Frontend (`client/`)**: React 18 + Vite 8 + React Router DOM 7 + Tailwind CSS 3.4 + Axios + Lucide React + Recharts. Tests: **21/21 passing** (`UiAndRouting.test.jsx`, `AuthPages.test.jsx`, `TicketWorkflows.test.jsx`), production Vite build green.
- **Deployment & Docs**: `render.yaml`, `client/vercel.json`, `docs/deployment.md`, `docs/database-design.md`, `SECURITY.md`, `TESTING.md`.
- **Database Topology Note**: Local MongoDB on this workstation is **standalone `MongoDB 8.3.7`** (`isReplicaSet: false`), while production MongoDB Atlas uses a replica set.

### Existing Components & Services to Reuse
- **Backend**: `authenticate`, `requireRole` (extended with `requirePermission`), `validate`, `asyncHandler`, `errorHandler`, `sendSuccess`, `recordActivity`, `escapeRegex`, `loadAccessibleTicket`, `adminController` aggregation patterns.
- **Frontend**: `AuthContext`, `ToastContext`, `api.js` (`cleanParams`, `fixtrack:unauthorized`), `AppLayout` (persistent sidebar + mobile drawer), `ui.jsx` (`Button`, `Card`, `Field`, `Modal`, `ConfirmDialog`, `StatusBadge`, `PriorityBadge`, skeletons, empty/error states), `TicketForm`, `TicketTable`.

---

## 2. Database Schema Changes

### Updates to Existing Models (Backward Compatible)
1. **`User`**:
   - Expand `role` enum to `["USER", "AGENT", "ADMIN"]` (default `"USER"`).
   - Add `team: ObjectId -> Team` (`default: null`), `jobTitle: String`, `isActive: Boolean` (`default: true`), `permissions: [String]` (optional fine-grained overrides).
2. **`Ticket`**:
   - Add `type: { type: String, enum: ["Incident", "Service Request"], default: "Incident" }`.
   - Add `impact` (`Low`/`Medium`/`High`) and `urgency` (`Low`/`Medium`/`High`).
   - Add `team: ObjectId -> Team`, `catalogItem: ObjectId -> CatalogItem`, `asset: ObjectId -> Asset`, `problem: ObjectId -> Problem`, `duplicateOf: ObjectId -> Ticket`.
   - Add SLA fields: `slaPolicy: ObjectId -> SlaPolicy`, `slaResponseDueAt: Date`, `slaResolutionDueAt: Date`, `firstResponseAt: Date`, `slaBreached: Boolean`.
   - Add `tags: [String]` (indexed), `customFields: Map` (string/boolean/number values).
3. **`Comment`**:
   - Add `isInternal: { type: Boolean, default: false }` and `mentions: [{ type: ObjectId, ref: "User" }]`.
4. **`Activity`**:
   - Expand `action` enum to include `"sla_breached"`, `"automated"`, `"linked_problem"`, `"marked_duplicate"`, `"feedback_received"`, `"internal_note"`.

### New Mongoose Models
- `Team`: `name` (unique), `description`, `lead` (`User`), `members` (`[User]`), `categories` (`[String]`).
- `SlaPolicy`: `priority` (unique), `responseMinutes`, `resolutionMinutes`, `isActive`.
- `AutomationRule`: `name`, `trigger`, `conditions`, `actions`, `isActive`, `executionCount`, `lastTriggeredAt`.
- `Notification`: `recipient` (indexed), `type`, `title`, `message`, `link`, `isRead` (indexed), `createdAt`.
- `KnowledgeArticle`: `title`, `slug` (unique), `category`, `content`, `tags`, `status`, `helpfulCount`, `helpfulVoters: [ObjectId]`, `author`, text index.
- `Asset`: `assetTag` (unique), `name`, `type`, `serialNumber`, `status`, `assignedTo`, `location`, `warrantyExpiry`, `notes`.
- `Problem`: `problemNumber` (unique `PRB-*`), `title`, `description`, `rootCause`, `workaround`, `status`, `priority`, `owner`, `linkedTickets: [ObjectId]`.
- `ChangeRequest`: `changeNumber` (unique `CHG-*`), `title`, `description`, `riskLevel`, `impactPlan`, `rollbackPlan`, `status`, `scheduledStart`, `scheduledEnd`, `linkedProblem`, `requestedBy`, `approvedBy`.
- `Feedback`: `ticket` (unique), `submittedBy`, `rating` (`1..5`), `comment`.
- `SavedFilter`: `owner`, `name`, `scope`, `filters`, `isShared`.
- `AuditLog`: `actor`, `action`, `resourceType`, `resourceId`, `summary`, `metadata`, `createdAt` (immutable, indexed `{ createdAt: -1 }`, `{ resourceType: 1, createdAt: -1 }`).

---

## 3. Transaction Strategy (`runInTransaction`)
- Multi-document mutations (e.g., ticket creation + activity + automation + notification; problem linking; change approval + audit log; feedback + ticket update) will use a shared `server/utils/transaction.js` helper:
  - Uses `mongoose.startSession()` + `session.withTransaction(...)` whenever connected to a **replica set** (MongoDB Atlas or `MongoMemoryReplSet` in transaction tests).
  - Detects standalone MongoDB (`Transaction numbers are only allowed on a replica set member` / topology check) and executes sequentially with clean error logging so local standalone `mongod` (`8.3.7`) continues working without breaking.

---

## 4. Phased Implementation Roadmap

### Wave 1 — Enterprise Dark Design System & Navigation Upgrade
- Re-theme `tailwind.config.js`, `styles.css`, `ui.jsx`, `AppLayout.jsx`, `LandingPage.jsx`, `AuthPages.jsx`, and existing pages to the mandatory `#111418` / `#1C2127` / `#C6F432` / `#ECEFF3` palette.
- Expand layout for `1440px`/`1920px` desktop + responsive mobile drawers, update Recharts dark styling, and preserve all 21 frontend tests + 26 backend tests.

### Wave 2 — RBAC Expansion (`AGENT` Role), Teams, Permissions & Notifications
- Add `AGENT` role, `Team` model, `isActive` guard, permission matrix middleware, `/agent` workspace routes, `/admin/teams` management UI, and `Notification` model + header Notification Center.

### Wave 3 — SLA Management, Service Request Catalog & Tags/Custom Fields
- Add `SlaPolicy` + SLA timer/breach calculations on tickets, `CatalogItem` model + `/app/catalog` & `/admin/catalog` pages, and `tags`/`customFields` support on `Ticket` and `TicketListPage`.

### Wave 4 — Collaboration, Duplicate Detection, Saved Filters & Workflow Automation
- Add `isInternal` notes & `@mentions` on `Comment`, `SavedFilter` presets, security-scoped Duplicate Incident Detection (matching only own tickets for `USER`, all tickets for `AGENT`/`ADMIN`), and `AutomationRule` engine + `/admin/automation`.

### Wave 5 — Knowledge Base, Asset Management, Problem & Change Management
- Add `KnowledgeArticle` (`/kb`), `Asset` inventory (`/admin/assets`, ticket linking), `Problem` (`/admin/problems`), and `ChangeRequest` approval workflow (`/admin/changes`).

### Wave 6 — CSAT Feedback, Advanced Reporting, CSV Export, Audit Logs & Final QA
- Add `Feedback` (CSAT 1–5 rating on resolved/closed tickets), safe formula-escaped CSV export + SLA/CSAT analytics reports, system-wide `AuditLog` viewer (`/admin/audit-logs`), full integration/UI test expansion, and updated `README.md` / `TESTING.md` / `SECURITY.md`.

---

## 5. Risks & Backward Compatibility Mitigations

| Risk | Mitigation |
| --- | --- |
| **Breaking existing 26 backend / 21 frontend tests** | Keep existing endpoints (`/api/auth/*`, `/api/tickets/*`, `/api/admin/*`) and response shapes (`{ success, data, meta }`) backward-compatible; default `Ticket.type` to `"Incident"` so existing payloads continue passing without changes. |
| **Standalone MongoDB (`8.3.7`) vs. Replica Set Transactions** | Use topology-aware `runInTransaction()` helper so multi-document transactions run atomically on MongoDB Atlas / replica sets while remaining functional on standalone local MongoDB. |
| **Cross-Tenant Data Leak in Duplicate Detection & Internal Notes** | `USER` duplicate checks filter strictly by `createdBy: req.user._id` (plus published KB articles); `listComments` strips `isInternal: true` comments whenever `req.user.role === "USER"`. |
| **CSV Formula Injection on Export** | Prefix cells beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`) during CSV generation. |
| **Dark Mode Contrast & Electric Lime Overuse** | Enforce `#111418` text on `#C6F432` buttons, restrict `#C6F432` to primary CTAs/active states/key highlights, and verify contrast across all semantic badges. |
| **Route & UI Bloat on Sidebar** | Group sidebar navigation cleanly by role (`Workspace`, `Service Desk`, `Knowledge & Assets`, `Operations`, `Administration`) and lazy-load all new page chunks via `React.lazy`. |
