# FixTrack — IT Service Management Platform

**Report. Track. Resolve. Improve.**

## 1. Project title
**FixTrack** — A centralized MERN IT service-management platform for incidents, service requests, support teams, assets, knowledge, changes, problems, and operational reporting.

## 2. Problem statement
Teams and organizations frequently track technical issues and internal service requests across scattered emails, chat threads, and spreadsheets. Requests get lost without unique tracking numbers, users lack visibility into ownership and resolution progress, and administrators lack a reliable audit trail or real-time operational analytics.

## 3. Solution overview
FixTrack provides a role-based web workspace built on MongoDB, Express, React, and Node.js. Members submit structured service requests, track live progress, collaborate with support staff through comments, and view immutable activity histories. Administrators triage incoming tickets, assign owners, update priorities and statuses with resolution notes, manage user roles, and monitor real MongoDB-backed operational analytics.

## 4. Key features
- **Authentication & RBAC**: Registration, login, logout, session restoration (`HttpOnly` JWT cookies), `bcryptjs` password hashing, rate-limited auth endpoints, and strict backend role enforcement (`USER` / `AGENT` / `ADMIN`).
- **Ticket Lifecycle**: Unique `FT-*` ticket numbers, categories (`Hardware`, `Software`, `Network`, `Account Access`, `Other`), priorities (`Low`, `Medium`, `High`, `Critical`), statuses (`Open`, `In Progress`, `Resolved`, `Closed`, `Cancelled`), ownership isolation, and resolution retention.
- **Incident & Request Workflows**: Incidents use the ticket lifecycle; catalog requests create tickets and follow their approval lifecycle instead of bypassing normal ticket controls.
- **Discovery & Search**: Server-side search (ticket number, title, description), multi-filter combinations (status, category, priority, assignee, creation date range), severity-ordered priority sorting, pagination, and 300ms debounced frontend search.
- **Team Collaboration**: Chronological public replies and staff-only internal notes, participant/team `@email` mentions, ticket followers, and activity timelines with private-note visibility filtering.
- **Team & Agent Workspaces**: Admin-managed teams and leaders, ticket-backed workload and assignment suggestions, plus an agent workspace for assigned, critical, recently updated, and SLA-due tickets.
- **Workflow Automation**: Administrator-managed rules use allowlisted ticket/SLA triggers, equality conditions, fixed supported actions, idempotent event processing, and persistent success/failure history; arbitrary user code is never executed.
- **Knowledge Base**: Public published-article browsing and search, category filters, related guides, staff authoring and publishing, user feedback, and article suggestions on ticket forms and details.
- **IT Asset Management**: Real-record inventory, staff-controlled asset edits and assignments, asset maintenance/history, warranty-expiry alerts, and links between assigned assets and support tickets.
- **Problem Management**: Staff-owned investigations for recurring incidents, confirmed incident links, evidence notes, verified root cause, workaround and permanent resolution tracking, closure details, and audit history. Category/keyword matches are suggestions only and never infer root cause.
- **Change Management**: Staff-submitted Standard, Normal, and Emergency changes with risk/impact review, administrator approval, scheduling, controlled implementation outcomes, incident/problem links, and immutable history. Emergency changes require an independent administrator post-implementation review before final outcome.
- **Customer Feedback**: Ticket creators can submit one five-star resolution rating and optional comment after resolution. Administrators can review paginated responses, actual rating trends/distributions, and agent satisfaction without fabricated scores.
- **Advanced Reporting**: Administrator-only date- and dimension-filtered reports cover ticket volume/resolution, recorded SLA outcomes, priority/category, live team/agent workload, submitted satisfaction, incident trends, and asset inventory. Each report can be streamed as CSV with spreadsheet-formula neutralization.
- **Saved Views & Custom Fields**: Users save private ticket filters; administrators configure category-specific text, number, dropdown, date, and boolean fields that are validated by the API.
- **Duplicate Suggestions & Audit Logs**: Deterministic ticket similarity suggestions are reviewable and never auto-merge records. Important operations are recorded in append-only audit history.
- **Notification Center**: Persistent, recipient-scoped ticket, comment/mention, SLA, approval, and major-incident notifications with read/unread controls, filters, pagination, and in-app navigation.
- **Dashboards & Real Analytics**: User summary/activity dashboard, administrator operations overview with critical alerts, user management with per-user ticket counts, and MongoDB-aggregated Recharts analytics (including average resolution time and missing-timestamp handling).
- **Responsive UI**: Dark, lime-accented workspace, desktop sidebar, collapsible mobile drawer, mobile ticket/user cards, skeleton loaders, confirmation dialogs, and toast notifications.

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
├── CODE0-LOG.md
├── DESIGN-SYSTEM.md
├── SECURITY.md
├── TESTING.md
├── docs/
│   ├── api.md
│   ├── database-design.md
│   ├── integration-audit.md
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
│       ├── theme.js
│       ├── components/   Shared UI primitives, Modal, skeletons, guards, TicketForm, TicketTable, KnowledgeSuggestions
│       ├── context/      AuthContext, ToastContext
│       ├── layouts/      AppLayout (desktop sidebar + mobile drawer)
│       ├── pages/        Landing, ticket/workspace, team, incident, catalog, notification, SLA, knowledge, asset, problem, change, reporting, and admin screens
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
    ├── models/           User, Ticket, Team, Comment, Activity, Notification, SLA, automation, knowledge, asset, problem, change, feedback, audit, duplicate, and saved-view models
    ├── routes/           Auth, ticket/incident, catalog/request, notification, SLA, team/agent, automation, knowledge, asset, problem, change, and admin routes
    ├── scripts/          promoteAdmin CLI
    ├── services/         healthService
    ├── tests/            Supertest & Mongoose integration suites
    ├── utils/            asyncHandler, sendSuccess, recordActivity
    └── validators/       express-validator rule sets
```

## 8. Database models
Full schema definitions, relationships, and indexes are documented in [docs/database-design.md](docs/database-design.md):
- **`User`**: `name`, unique lowercase `email`, hashed `password` (`select: false`), `role` (`USER` | `AGENT` | `ADMIN`, default `USER`), `timestamps`.
- **`Ticket`**: unique `ticketNumber` (`FT-*`), `title`, `description`, `category`, `priority`, `status`, `createdBy`, `assignedTo`, optional related `asset`, `resolutionDetails`, `resolvedAt`, `timestamps`.
- **`Asset` / `AssetHistory`**: real inventory and assignment records, warranty dates, maintenance notes, and immutable actor-attributed change history.
- **`Problem` / `ProblemActivity`**: support investigations, staff-confirmed incident links, owner and lifecycle fields, verified cause/resolution notes, and append-only investigation history.
- **`ChangeRequest` / `ChangeActivity`**: typed change plans, approval/review decisions, planned windows, implementation outcomes, emergency post-review, related records, and append-only audit entries.
- **`Comment`**: `ticket`, `author`, `content`, `timestamps`.
- **`Activity`**: `ticket`, `performedBy`, `action`, `previousValue`, `newValue`, `timestamps`.

## 9. API documentation

The API reference lists the route groups, permission boundaries, pagination, and error conventions: [docs/api.md](docs/api.md). All endpoints use the `/api` prefix. Authenticated browser calls use the `fixtrack_token` HttpOnly cookie; API clients may use a bearer token. Role checks and per-record access rules are enforced server-side. The completed module relationship and regression summary is in [docs/integration-audit.md](docs/integration-audit.md).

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
npm test         # Runs the backend and client test suites
npm run build    # Verifies the production Vite bundle
```

- **Backend (`npm run test:server`)**: 74 tests passed across 14 files in the latest verification run, using Vitest, Supertest, and `mongodb-memory-server`.
- **Frontend (`npm run test:client`)**: 45 tests passed across 14 files in the latest verification run, using Vitest and React Testing Library with an API mock.

## 15. Screenshots

![FixTrack Landing Desktop](screenshots/landing.png)
![FixTrack Landing Mobile](screenshots/landing-mobile.png)

Landing page screenshots are included under `screenshots/`. Additional authenticated page screenshots can be captured once running locally or deployed.

## 16. Live demo links
- **Frontend (Vercel)**: Pending deployment (configured via [client/vercel.json](client/vercel.json) and `VITE_API_URL`; see [docs/deployment.md](docs/deployment.md)).
- **Backend API (Render)**: Pending deployment (configured via [render.yaml](render.yaml)).

## 17. Code0 AI development experience
See [CODE0-LOG.md](CODE0-LOG.md). No Code0 interaction narrative is claimed without verifiable session evidence.

## 18. Three to five genuine Code0 usage activities
No Code0 activity records exist in this workspace, so genuine prompts and outcomes are not invented. Add only verified records to [CODE0-LOG.md](CODE0-LOG.md).

## 19. Known limitations
- Email verification, password reset, and outbound email/push notifications are not implemented.
- Cross-origin cookie sessions (`COOKIE_SAME_SITE=none`) rely on HTTPS and do not include separate synchronized CSRF tokens.
- JWTs remain valid until expiry (`JWT_EXPIRES_IN`) without a server-side token revocation list.
- Ticket/comment mutations and `Activity` writes execute as separate Mongoose document operations on standalone MongoDB (replica set transactions are not enabled).

## 20. Future enhancements
- Automated email/webhook notifications for ticket assignment and status updates.
- File/screenshot attachments on tickets and comments.
- Password reset and email verification flows.
- Outbound email and push delivery for in-app notification events.
- Full browser end-to-end coverage across the supported viewport matrix.
