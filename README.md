# FixTrack

**Report. Track. Resolve. Improve.**

FixTrack is a full-stack issue and service request management platform built with the MERN stack. Members can report technical issues, monitor progress, collaborate with support staff through comments, and review an immutable activity timeline. Administrators can triage incoming tickets, update priorities and statuses, assign support owners, manage user roles, and analyze live database-backed metrics.

## Problem statement

Organizations and teams often rely on fragmented emails, chat threads, or spreadsheets to report technical issues and service requests. Without a centralized system, requests are easily lost, priorities are unclear, requesters lack visibility into progress, and support administrators have no reliable audit trail or real-time workload analytics. FixTrack solves this by providing role-based self-service issue reporting, structured triage workflows, immutable activity tracking, and MongoDB-backed operational analytics in a responsive web workspace.

## Features

- JWT authentication using an HttpOnly cookie; passwords are hashed with bcrypt.
- User/admin authorization enforced by the API.
- Ticket creation, search, filters, sorting, pagination, status and priority management.
- Ownership-protected ticket details, comments, assignment, and activity history.
- User cancellation retains the ticket and audit history with a `Cancelled` status.
- Admin role management with safeguards against removing the final administrator.
- MongoDB-backed dashboard counts and analytics.
- Responsive layouts for public, member, and administrator workflows.
- Backend API integration tests and focused frontend workflow tests.

## Technology

- Client: React 18, Vite, React Router, Tailwind CSS, Axios, Lucide, Recharts.
- Server: Node.js, Express, Mongoose, MongoDB, JWT, bcryptjs, express-validator.
- Tests: Vitest, Supertest, mongodb-memory-server, React Testing Library.

## Folder structure

```text
FixTrack/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── docs/
│   └── database-design.md
├── screenshots/
│   ├── landing.png
│   └── landing-mobile.png
├── client/
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── main.jsx
│       ├── styles.css
│       ├── components/   Shared UI, Modal, skeletons, navigation guards, ticket forms and tables
│       ├── context/      Authentication and toast providers
│       ├── layouts/      Responsive authenticated workspace shell
│       ├── pages/        Public (Landing, NotFound), Auth, Dashboards, Tickets, Profile, Admin
│       ├── services/     Axios API client, authService, and query parameter helpers
│       └── test/         React Testing Library workflow tests
└── server/
    ├── .env.example
    ├── .gitignore
    ├── app.js
    ├── server.js
    ├── package.json
    ├── vitest.config.js
    ├── config/           MongoDB connection and disconnect management
    ├── controllers/      Authentication, ticket and admin workflows
    ├── middleware/       Authentication, role checks, request logging, validation and errors
    ├── models/           User, Ticket, Comment and Activity
    ├── routes/           REST API routes
    ├── scripts/          Administrative maintenance commands
    ├── services/         Health status and shared service helpers
    ├── tests/            Supertest integration tests
    ├── utils/            Async wrapper and response/activity helpers
    └── validators/       express-validator request rules
```

## Architecture

FixTrack separates the React SPA client (`client/`) from the REST API (`server/`):
- **Authentication & Authorization**: `POST /api/auth/login` and `POST /api/auth/register` set an HttpOnly JWT cookie (`fixtrack_token`), with Bearer token header support as well. Middleware (`authenticate` and `requireRole`) derives identity and role solely from the verified JWT and persisted `User` record.
- **Data Integrity**: `Ticket` generates unique `FT-*` ticket numbers, `Activity` stores immutable audit events for ticket creation, edits, priority changes, assignments, status changes, comments, and resolutions, and `Comment` stores conversation entries.
- **Analytics**: All dashboard and analytics metrics are computed directly from MongoDB via Mongoose `countDocuments` and `aggregate` pipelines.

## Requirements

- Node.js 22 or newer and npm.
- MongoDB 7 or a MongoDB-compatible URI reachable from the API.

## Installation

```powershell
npm run install:all
Copy-Item .env.example server\.env
```

Edit `server\.env` and set `MONGODB_URI` and a long random `JWT_SECRET`. For production, set `NODE_ENV=production` and `COOKIE_SECURE=true`; serve the client and API over HTTPS.

Start MongoDB, then run both applications from the project root:

```powershell
npm run dev
```

The Vite client is available at `http://localhost:5173`; the API listens on `http://localhost:5000`. The Vite development server proxies `/api` requests to the API. To run either service separately, use `npm run dev:client` or `npm run dev:server` (or `npm --prefix server start` for non-nodemon startup).

### Administrator setup

Public registration always creates a member account. Create an account through the app first, then grant it administrator access from a trusted machine with the configured database:

```powershell
npm --prefix server run admin:promote -- admin@example.com
```

This command only promotes an existing account; it does not create credentials or expose a public administrator-registration endpoint.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | Runtime mode; use `production` for deployment. |
| `PORT` | No | API port (default `5000`). |
| `CLIENT_ORIGIN` | No | Allowed browser origin (default `http://localhost:5173`). |
| `MONGODB_URI` | Yes | MongoDB connection URI. |
| `JWT_SECRET` | Yes | Private signing secret; use a long random value. |
| `JWT_EXPIRES_IN` | No | JWT lifetime accepted by `jsonwebtoken` (default `1d`). |
| `COOKIE_SECURE` | No | Set `true` when the site uses HTTPS. |

Never commit `server\.env` or put production credentials in client-side environment variables.

## API

All responses use JSON. Validation errors return HTTP 422 with field details; unauthenticated requests return 401 and role/ownership failures return 403 or 404 as appropriate.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public, rate-limited | Create a member account |
| `POST` | `/api/auth/login` | Public, rate-limited | Start an HttpOnly-cookie session |
| `POST` | `/api/auth/logout` | Public | Clear the session cookie |
| `GET` | `/api/auth/me` | Authenticated | Return the current profile |
| `PATCH` | `/api/auth/profile` | Authenticated | Update name/email |
| `POST` | `/api/tickets` | Authenticated | Create a ticket |
| `GET` | `/api/tickets` | Authenticated | List owned/assigned tickets or all tickets for admins; supports `page`, `limit`, `search`, `status`, `category`, `priority`, `assignedTo`, `sortBy`, and `order` |
| `GET` | `/api/tickets/summary` | Authenticated | Return database-backed status counts |
| `GET` | `/api/tickets/:id` | Owner, assignee, or admin | Read ticket details |
| `PUT` | `/api/tickets/:id` | Owner (open only) or admin | Update eligible ticket fields |
| `DELETE` | `/api/tickets/:id` | Owner (open only) or admin | Cancel an open ticket without erasing its history |
| `PATCH` | `/api/tickets/:id/status` | Admin | Change status and resolution details |
| `PATCH` | `/api/tickets/:id/assign` | Admin | Assign/unassign an administrator |
| `GET` / `POST` | `/api/tickets/:id/comments` | Owner, assignee, or admin | Read or add comments |
| `GET` | `/api/tickets/:id/activity` | Owner, assignee, or admin | Read immutable activity history |
| `GET` | `/api/admin/dashboard` | Admin | Summary, category/status distribution, workload and recent activity |
| `GET` | `/api/admin/analytics` | Admin | Metrics (`total`, `open`, `inProgress`, `resolved`, `closed`, `critical`, `avgResolutionHours`), trends, distributions, and workload; supports `createdFrom` & `createdTo` |
| `GET` | `/api/admin/users` | Admin | Search and paginate users |
| `PATCH` | `/api/admin/users/:id/role` | Admin | Grant/revoke administrator role |
| `GET` | `/api/health` | Public | API health check |

Ticket categories are Hardware, Software, Network, Account Access, and Other. Priorities are Low, Medium, High, and Critical. Statuses are Open, In Progress, Resolved, Closed, and Cancelled. Resolution details are required when an administrator resolves a ticket.

### Example payloads

Create ticket (`POST /api/tickets`):

```json
{
  "title": "Office Wi-Fi disconnects after sleep",
  "description": "Laptop drops wireless connection after waking from sleep.",
  "category": "Network",
  "priority": "High"
}
```

Successful response (`201 Created`):

```json
{
  "success": true,
  "data": {
    "ticket": {
      "_id": "6760...",
      "ticketNumber": "FT-MXLIE7IW-F328918C",
      "title": "Office Wi-Fi disconnects after sleep",
      "category": "Network",
      "priority": "High",
      "status": "Open"
    }
  }
}
```

### Analytics calculations

`GET /api/admin/analytics` computes all metrics and chart series directly from MongoDB using Mongoose `countDocuments` and `aggregate` pipelines (filtered by optional ISO-8601 `createdFrom` and `createdTo` dates):
- **Status & Priority Counts**: Exact document counts grouped by `status` (`Open`, `In Progress`, `Resolved`, `Closed`) and `priority` (`Critical`), plus `category` breakdown.
- **Creation & Resolution Trends**: Daily UTC buckets (`$dateToString` `%Y-%m-%d`) over `createdAt` and `resolvedAt` (defaulting to the trailing 30 days when no date range is supplied).
- **Average Resolution Time (`avgResolutionHours`)**: Mean of `(resolvedAt - createdAt)` in hours rounded to 1 decimal place across tickets with valid `resolvedAt >= createdAt`. Returns `null` (rendered as `Unavailable` in the UI, distinct from `0`) when no valid resolution timestamps exist.
- **Support Staff Workload**: Active `Open` and `In Progress` tickets grouped by `assignedTo`, plus the count of unassigned active tickets.

## Tests and build

```powershell
npm test
npm run build
```

Verified test and build coverage:
- **Backend (`npm run test:server`)**: 25 passed across 3 test files (`tests/api.test.js` with 19 tests, `tests/models.test.js` with 4 tests, and `tests/health.test.js` with 2 tests) using `mongodb-memory-server` (MongoDB 7.0.24) and Supertest.
- **Frontend (`npm run test:client`)**: 20 passed across 3 test files (`src/test/UiAndRouting.test.jsx` with 2 tests, `src/test/AuthPages.test.jsx` with 8 tests, and `src/test/TicketWorkflows.test.jsx` with 10 tests) using Vitest and React Testing Library (with mocked Axios client).
- **Production build (`npm run build`)**: Vite production bundle builds cleanly (`client/dist/`).

## Screenshots and demo

![FixTrack Landing Desktop](screenshots/landing.png)
![FixTrack Landing Mobile](screenshots/landing-mobile.png)

Screenshots are stored under `screenshots/`. Additional authenticated workspace views can be captured once the app is running locally via `npm run dev`.

## Code0 development experience

This workspace does not contain Code0 session exports or usage records. To avoid presenting invented interactions as genuine usage examples, Code0-specific examples are not claimed here. Add verified prompts/output from actual Code0 sessions before publishing this section.

## Known limitations

- Email verification, password reset, and outbound notifications are not implemented.
- Session authentication is cookie-based and intended to be deployed behind HTTPS in production; CSRF protections beyond SameSite cookie behavior are not included.
- Ticket/activity writes are separate MongoDB document writes; deployments requiring strict cross-document atomicity should use a replica set and transactions.
- The administrator workload view counts active assigned/unassigned tickets; it is not an SLA or time-to-resolution report.
