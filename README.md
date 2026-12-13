# FixTrack — Smart Issue & Service Request Management Platform

**Report. Track. Resolve. Improve.**

## 1. Project title
**FixTrack** — Centralized MERN Issue & Service Request Management Platform.

## 2. Problem statement
Teams and organizations frequently track technical issues and internal service requests across scattered emails, chat threads, and spreadsheets. Requests get lost without unique tracking numbers, users lack visibility into ownership and resolution progress, and administrators lack a reliable audit trail or real-time operational analytics.

## 3. Solution overview
FixTrack provides a role-based web workspace built on MongoDB, Express, React, and Node.js. Members submit structured service requests, track live progress, collaborate with support staff through comments, and view immutable activity histories. Administrators triage incoming tickets, assign owners, update priorities and statuses with resolution notes, manage user roles, and monitor real MongoDB-backed operational analytics.

## 4. Key features
- **Authentication & RBAC**: Registration, login, logout, session restoration (`HttpOnly` JWT cookies), `bcryptjs` password hashing, rate-limited auth endpoints, and strict backend role enforcement (`USER` / `AGENT` / `ADMIN`).
- **Ticket Lifecycle**: Unique `FT-*` ticket numbers, categories (`Hardware`, `Software`, `Network`, `Account Access`, `Other`), priorities (`Low`, `Medium`, `High`, `Critical`), statuses (`Open`, `In Progress`, `Resolved`, `Closed`, `Cancelled`), ownership isolation, and resolution retention.
- **Discovery & Search**: Server-side search (ticket number, title, description), multi-filter combinations (status, category, priority, assignee, creation date range), severity-ordered priority sorting, pagination, and 300ms debounced frontend search.
- **Team Collaboration**: Chronological public replies and staff-only internal notes, participant/team `@email` mentions, ticket followers, and activity timelines with private-note visibility filtering.
- **Workflow Automation**: Administrator-managed rules use allowlisted ticket/SLA triggers, equality conditions, fixed supported actions, idempotent event processing, and persistent success/failure history; arbitrary user code is never executed.
- **Knowledge Base**: Public published-article browsing and search, category filters, related guides, staff authoring and publishing, user feedback, and article suggestions on ticket forms and details.
- **IT Asset Management**: Real-record inventory, staff-controlled asset edits and assignments, asset maintenance/history, warranty-expiry alerts, and links between assigned assets and support tickets.
- **Problem Management**: Staff-owned investigations for recurring incidents, confirmed incident links, evidence notes, verified root cause, workaround and permanent resolution tracking, closure details, and audit history. Category/keyword matches are suggestions only and never infer root cause.
- **Change Management**: Staff-submitted Standard, Normal, and Emergency changes with risk/impact review, administrator approval, scheduling, controlled implementation outcomes, incident/problem links, and immutable history. Emergency changes require an independent administrator post-implementation review before final outcome.
- **Customer Feedback**: Ticket creators can submit one five-star resolution rating and optional comment after resolution. Administrators can review paginated responses, actual rating trends/distributions, and agent satisfaction without fabricated scores.
- **Advanced Reporting**: Administrator-only date- and dimension-filtered reports cover ticket volume/resolution, recorded SLA outcomes, priority/category, live team/agent workload, submitted satisfaction, incident trends, and asset inventory. Each report can be streamed as CSV with spreadsheet-formula neutralization.
- **Notification Center**: Persistent, recipient-scoped ticket, comment/mention, SLA, approval, and major-incident notifications with read/unread controls, filters, pagination, and in-app navigation.
- **Dashboards & Real Analytics**: User summary/activity dashboard, administrator operations overview with critical alerts, user management with per-user ticket counts, and MongoDB-aggregated Recharts analytics (including average resolution time and missing-timestamp handling).
- **Responsive UI**: Navy/blue SaaS workspace with desktop sidebar, collapsible mobile drawer, mobile ticket/user cards, skeleton loaders, confirmation dialogs, and toast notifications.

## 5. Technology stack
- **Frontend**: React 18, Vite 8, React Router DOM 7, Tailwind CSS 3, Axios, Lucide React, Recharts.
- **Backend**: Node.js 22+, Express 4, MongoDB, Mongoose 9, `jsonwebtoken`, `bcryptjs`, `express-validator`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`.
- **Testing & QA**: Vitest, Supertest, `mongodb-memory-server`, React Testing Library, `jsdom`.

## 6. Architecture diagram

```mermaid
flowchart LR
    U["Browser (React + Vite SPA)"] -->|Axios + HttpOnly Cookie /api/*| P["Vite Proxy (dev) / Vercel (prod)"]
    P -->|REST + CORS + Helmet| E["Express API (server/)"]
    E -->|JWT verify + RBAC| M["Auth & Role Middleware"]
    M --> C["Controllers & Validators"]
    C -->|Mongoose ODM| DB[("MongoDB / Atlas")]
```

## 7. Folder structure

```text
FixTrack/
├── .env.example
├── .gitignore
├── render.yaml
├── package.json
├── README.md
├── SECURITY.md
├── TESTING.md
├── docs/
│   ├── database-design.md
│   └── deployment.md
├── screenshots/
│   ├── landing.png
│   └── landing-mobile.png
├── client/
│   ├── .env.example
│   ├── vercel.json
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── main.jsx
│       ├── styles.css
│       ├── components/   Shared UI primitives, Modal, skeletons, guards, TicketForm, TicketTable, KnowledgeSuggestions
│       ├── context/      AuthContext, ToastContext
│       ├── layouts/      AppLayout (desktop sidebar + mobile drawer)
│       ├── pages/        Landing, NotFound, AuthPages, DashboardPages, TicketPages, KnowledgePages, AssetPages, ProblemPages, ChangePages, ProfilePage, AdminPages
│       ├── services/     Axios client, authService, cleanParams
│       └── test/         React Testing Library workflow tests
└── server/
    ├── .env.example
    ├── .gitignore
    ├── app.js
    ├── server.js
    ├── package.json
    ├── vitest.config.js
    ├── config/           MongoDB connect & disconnect management
    ├── controllers/      authController, ticketController, assetController, problemController, changeController, adminController
    ├── middleware/       auth, errorHandler, requestLogger, validate
    ├── models/           User, Ticket, Asset, AssetHistory, Problem, ProblemActivity, ChangeRequest, ChangeActivity, Comment, Activity
    ├── routes/           authRoutes, ticketRoutes, assetRoutes, problemRoutes, changeRoutes, adminRoutes
    ├── scripts/          promoteAdmin CLI
    ├── services/         healthService
    ├── tests/            Supertest & Mongoose integration suites
    ├── utils/            asyncHandler, sendSuccess, recordActivity
    └── validators/       express-validator rule sets
```

## 8. Database models
Full schema definitions, relationships, and indexes are documented in [docs/database-design.md](docs/database-design.md):
- **`User`**: `name`, unique lowercase `email`, hashed `password` (`select: false`), `role` (`USER` | `ADMIN`, default `USER`), `timestamps`.
- **`Ticket`**: unique `ticketNumber` (`FT-*`), `title`, `description`, `category`, `priority`, `status`, `createdBy`, `assignedTo`, optional related `asset`, `resolutionDetails`, `resolvedAt`, `timestamps`.
- **`Asset` / `AssetHistory`**: real inventory and assignment records, warranty dates, maintenance notes, and immutable actor-attributed change history.
- **`Problem` / `ProblemActivity`**: support investigations, staff-confirmed incident links, owner and lifecycle fields, verified cause/resolution notes, and append-only investigation history.
- **`ChangeRequest` / `ChangeActivity`**: typed change plans, approval/review decisions, planned windows, implementation outcomes, emergency post-review, related records, and append-only audit entries.
- **`Comment`**: `ticket`, `author`, `content`, `timestamps`.
- **`Activity`**: `ticket`, `performedBy`, `action`, `previousValue`, `newValue`, `timestamps`.

## 9. API documentation

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public (rate-limited) | Register a member account (`USER`) |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate and set `fixtrack_token` cookie |
| `POST` | `/api/auth/logout` | Public | Clear session cookie |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile |
| `PATCH` | `/api/auth/profile` | Authenticated | Update name and email |
| `POST` | `/api/tickets` | Authenticated | Create a new ticket |
| `GET` | `/api/tickets` | Authenticated | List scoped tickets with `page`, `limit`, `search`, `status`, `category`, `priority`, `assignedTo`, `createdFrom`, `createdTo`, `sortBy`, `order` |
| `GET` | `/api/tickets/summary` | Authenticated | User status counts and recent activity |
| `GET` | `/api/tickets/:id` | Owner, assignee, or admin | Retrieve ticket details |
| `PUT` | `/api/tickets/:id` | Owner (`Open` only) or admin | Update ticket fields (admins may update `priority` & `resolutionDetails`) |
| `DELETE` | `/api/tickets/:id` | Owner (`Open` only) or admin | Cancel open ticket without deleting history |
| `PATCH` | `/api/tickets/:id/status` | Admin | Transition status & record resolution details |
| `PATCH` | `/api/tickets/:id/assign` | Admin | Assign or unassign an administrator |
| `GET` / `POST` | `/api/tickets/:id/comments` | Authorized ticket readers; only `AGENT`/`ADMIN` may post internal notes | Read visible chronological comments or post a public reply/private note |
| `GET` | `/api/tickets/:id/activity` | Authorized ticket readers | Read collaboration history; internal-note activity is hidden from `USER` |
| `GET` / `POST` / `DELETE` | `/api/tickets/:id/follow` | Authorized ticket readers | Read follow state, follow, or unfollow a ticket |
| `GET` / `POST` | `/api/tickets/:id/feedback` | Ticket creator; admin may read | Read existing ticket feedback or submit one rating after resolution |
| `GET` / `POST` | `/api/automations` | Admin | List or create validated automation rules |
| `GET` / `PUT` | `/api/automations/:id` | Admin | Read or edit an automation rule |
| `PATCH` | `/api/automations/:id/enabled` | Admin | Enable or disable a rule |
| `POST` | `/api/automations/:id/test` | Admin | Evaluate rule conditions against a ticket without running actions |
| `GET` | `/api/automations/:id/executions` | Admin | View paginated execution history, including failures |
| `GET` | `/api/knowledge/articles` | Public | Search and paginate published articles by category and query |
| `GET` | `/api/knowledge/categories` | Public | List categories containing published articles |
| `GET` | `/api/knowledge/articles/:slug` | Public | Read a published article, feedback counts, and related articles |
| `GET` | `/api/knowledge/suggestions` | Public | Find published articles relevant to a ticket category and text |
| `GET` | `/api/knowledge/manage/articles` | `AGENT`/`ADMIN` | List articles for staff authoring |
| `POST` / `PATCH` | `/api/knowledge/articles` and `/api/knowledge/articles/:id` | `AGENT`/`ADMIN` | Create, edit, draft, or publish articles |
| `POST` | `/api/knowledge/articles/:id/feedback` | Authenticated | Add or update the signed-in user's helpful/not-helpful rating |
| `GET` | `/api/assets` | Authenticated | Search, filter, and paginate assets; members see assigned assets only |
| `GET` | `/api/assets/:id` | Authorized viewer | View an asset and related tickets |
| `GET` | `/api/assets/:id/history` | `AGENT`/`ADMIN` | View paginated asset audit and maintenance history |
| `GET` | `/api/assets/options` | Authenticated | List eligible assets visible to the user for ticket linking |
| `GET` | `/api/assets/assignees` | `AGENT`/`ADMIN` | List existing accounts available for asset assignment |
| `GET` | `/api/assets/warranty-alerts` | `AGENT`/`ADMIN` | List actual assets with expired or soon-to-expire warranties |
| `POST` / `PATCH` | `/api/assets` and `/api/assets/:id` | `AGENT`/`ADMIN` | Create or update asset details |
| `PATCH` | `/api/assets/:id/assignment` | `AGENT`/`ADMIN` | Assign or unassign an asset to an existing account |
| `GET` | `/api/problems` and `/api/problems/summary` | `AGENT`/`ADMIN` | Search and paginate investigations; view live status and unlinked-incident counts |
| `GET` | `/api/problems/owners` | `AGENT`/`ADMIN` | List valid support-user owners |
| `GET` | `/api/problems/suggestions` | `AGENT`/`ADMIN` | Find historical incidents by category and shared text keywords; suggestions remain unconfirmed |
| `GET` | `/api/problems/incidents` | `AGENT`/`ADMIN` | Search incidents available to the signed-in support user for explicit linking |
| `POST` / `GET` / `PATCH` | `/api/problems` and `/api/problems/:id` | `AGENT`/`ADMIN` | Create, retrieve, and update investigations; closure requires closure details |
| `POST` | `/api/problems/:id/notes` | `AGENT`/`ADMIN` | Append a timestamped investigation note |
| `POST` / `DELETE` | `/api/problems/:id/incidents` and `/api/problems/:id/incidents/:incidentId` | `AGENT`/`ADMIN` | Explicitly confirm or remove incident links; agents are scoped to incidents they can access |
| `GET` | `/api/changes` and `/api/changes/summary` | `AGENT`/`ADMIN` | Filter and paginate change requests; load current workflow dashboard counts |
| `GET` | `/api/changes/owners`, `/api/changes/incidents`, `/api/changes/problems` | `AGENT`/`ADMIN` | List valid owners and searchable link targets; incident search respects agent ticket access |
| `POST` / `GET` / `PATCH` | `/api/changes` and `/api/changes/:id` | `AGENT`/`ADMIN` | Submit, retrieve, or edit a request before administrator review |
| `POST` | `/api/changes/:id/review` | `ADMIN` (not requester) | Record review notes and move a submitted change into review |
| `POST` | `/api/changes/:id/approval` | `ADMIN` (not requester) | Approve or reject a reviewed change; rejection requires a reason |
| `POST` | `/api/changes/:id/schedule` | `AGENT`/`ADMIN` | Schedule only an approved change with an assigned owner |
| `PATCH` | `/api/changes/:id/owner` | `ADMIN` | Assign or clear the support change owner before scheduling |
| `POST` | `/api/changes/:id/implementation/start` and `/implementation/outcome` | Assigned owner or `ADMIN` | Start implementation and record its successful/failed result |
| `POST` | `/api/changes/:id/post-implementation-review` | `ADMIN` (not requester or implementation actor) | Complete the mandatory emergency retrospective before final outcome |
| `POST` / `DELETE` | `/api/changes/:id/incidents` and `/api/changes/:id/problems` | `AGENT`/`ADMIN` | Explicitly link or unlink related records before implementation is scheduled |
| `POST` | `/api/assets/:id/maintenance` | `AGENT`/`ADMIN` | Record maintenance in the asset history |
| `POST` | `/api/tickets` | Authenticated | Optionally link a ticket to an asset assigned to the requester |
| `GET` | `/api/admin/dashboard` | Admin | Summary counts, `totalUsers`, `criticalAlerts`, distributions, workload, recent activity |
| `GET` | `/api/admin/analytics` | Admin | MongoDB-aggregated KPIs (`avgResolutionHours`), trends, distributions, workload (`createdFrom`, `createdTo`) |
| `GET` | `/api/admin/feedback` | Admin | Paginated feedback, date/agent filters, actual rating trends/distribution, and agent satisfaction aggregates |
| `GET` | `/api/admin/reports` | Admin | MongoDB-backed reporting summary and filtered ticket, resolution, SLA, workload, satisfaction, incident, and asset aggregates |
| `GET` | `/api/admin/reports/export?report=:type` | Admin | Stream a filtered report CSV; exports use allowlisted report types and neutralize formula-leading cell values |
| `GET` | `/api/admin/users` | Admin | Search, filter, and paginate users with `ticketCount` |
| `PATCH` | `/api/admin/users/:id/role` | Admin | Grant or revoke `ADMIN` role (with self/last-admin safeguards) |
| `GET` | `/api/health` | Public | API and MongoDB connection status |

## 10. Local installation

```powershell
npm run install:all
Copy-Item server\.env.example server\.env
```

Edit `server\.env` and set `MONGODB_URI` and a random `JWT_SECRET` (at least 32 characters). Start MongoDB locally (or point `MONGODB_URI` to MongoDB Atlas).

### Administrator setup
Public registration always assigns `USER`. To promote an existing account to `ADMIN` from a trusted environment:

```powershell
npm --prefix server run admin:promote -- admin@example.com
```

## 11. Environment variables

### Backend (`server/.env`)
| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | `development` or `production` |
| `PORT` | No | API port (default `5000`) |
| `CLIENT_ORIGIN` | No | Comma-separated allowed frontend origins (default `http://localhost:5173`) |
| `MONGODB_URI` | Yes | Local MongoDB or MongoDB Atlas connection URI |
| `JWT_SECRET` | Yes | Private signing secret (32+ characters) |
| `JWT_EXPIRES_IN` | No | JWT lifetime (default `1d`) |
| `COOKIE_SECURE` | Production | Must be `true` in production (`HTTPS`) |
| `COOKIE_SAME_SITE` | No | `lax` (same-site/dev) or `none` (cross-origin Vercel + Render with `COOKIE_SECURE=true`) |

### Frontend (`client/.env`)
| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Prod | Backend API base URL (e.g. `https://your-api.onrender.com/api`; defaults to `/api` for Vite proxy) |

## 12. Frontend startup

```powershell
npm run dev:client
```

Runs Vite on `http://localhost:5173` and proxies `/api` requests to `http://localhost:5000`. To build the production SPA bundle (`client/dist/`):

```powershell
npm run build
```

## 13. Backend startup

```powershell
npm run dev:server       # Development with nodemon
npm --prefix server start # Production Node server
```

Listens on `http://localhost:5000` (or `PORT`) and validates required environment variables and MongoDB connectivity before accepting traffic.

## 14. Testing instructions
See [TESTING.md](TESTING.md) and [SECURITY.md](SECURITY.md) for the full QA and security audit reports.

```powershell
npm test         # Runs all server (26) and client (21) tests
npm run build    # Verifies production Vite bundle
```

- **Backend (`npm run test:server`)**: 26 passed across 3 files (`api.test.js`, `models.test.js`, `health.test.js`) using `mongodb-memory-server` and Supertest.
- **Frontend (`npm run test:client`)**: 21 passed across 3 files (`UiAndRouting.test.jsx`, `AuthPages.test.jsx`, `TicketWorkflows.test.jsx`) using Vitest and React Testing Library (with mocked Axios client).

## 15. Screenshots

![FixTrack Landing Desktop](screenshots/landing.png)
![FixTrack Landing Mobile](screenshots/landing-mobile.png)

Landing page screenshots are included under `screenshots/`. Additional authenticated page screenshots can be captured once running locally or deployed.

## 16. Live demo links
- **Frontend (Vercel)**: Pending deployment (configured via [client/vercel.json](client/vercel.json) and `VITE_API_URL`; see [docs/deployment.md](docs/deployment.md)).
- **Backend API (Render)**: Pending deployment (configured via [render.yaml](render.yaml)).

## 17. Code0 AI development experience
This repository does not contain exported Code0 session transcripts or usage logs. No fabricated Code0 interaction narrative is claimed here; add verified notes from actual Code0 sessions if applicable before publishing.

## 18. Three to five genuine Code0 usage activities
No Code0 activity records exist in this workspace, so genuine Code0 prompts/outputs are not invented here. Replace this section only with real verified prompts and outcomes from actual Code0 usage.

## 19. Known limitations
- Email verification, password reset, and outbound email/push notifications are not implemented.
- Cross-origin cookie sessions (`COOKIE_SAME_SITE=none`) rely on HTTPS and do not include separate synchronized CSRF tokens.
- JWTs remain valid until expiry (`JWT_EXPIRES_IN`) without a server-side token revocation list.
- Ticket/comment mutations and `Activity` writes execute as separate Mongoose document operations on standalone MongoDB (replica set transactions are not enabled).

## 20. Future enhancements
- Automated email/webhook notifications for ticket assignment and status updates.
- File/screenshot attachments on tickets and comments.
- SLA response/resolution targets and breach alerting.
- Password reset and email verification flows.
- Full Playwright browser E2E suite in CI.
