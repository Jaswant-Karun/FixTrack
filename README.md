# FixTrack

**Report. Track. Resolve. Improve.**

FixTrack is a full-stack issue and service request management application. Members can create and follow their requests; administrators can triage tickets, assign support owners, manage accounts, and review database-backed service analytics.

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

## Architecture

```text
client/
  src/
    components/   Shared UI, navigation guards, ticket forms and tables
    context/      Authentication and toast providers
    layouts/      Responsive authenticated workspace shell
    pages/        Public, member and administrator pages
    services/     Axios API client
server/
  config/         MongoDB connection
  controllers/    Authentication, ticket and admin workflows
  middleware/     Authentication, role checks, validation and errors
  models/         User, Ticket, Comment and Activity
  routes/         REST API routes
  scripts/        Administrative maintenance commands
  tests/          Supertest integration tests
  validators/     Request validation rules
```

Ticket list endpoints return `{ success, data, meta }`; individual mutations return `{ success, data }`. Dates and analytics are computed from persisted MongoDB documents. The client never supplies the authenticated identity or role as an authorization source.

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

The Vite client is available at `http://localhost:5173`; the API listens on `http://localhost:5000`. The Vite development server proxies `/api` requests to the API. To run either service separately, use `npm run dev:client` or `npm run dev:server`.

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
| `GET` | `/api/admin/analytics` | Admin | Daily ticket creation and priority/status totals |
| `GET` | `/api/admin/users` | Admin | Search and paginate users |
| `PATCH` | `/api/admin/users/:id/role` | Admin | Grant/revoke administrator role |
| `GET` | `/api/health` | Public | API health check |

Ticket categories are Hardware, Software, Network, Account Access, and Other. Priorities are Low, Medium, High, and Critical. Statuses are Open, In Progress, Resolved, Closed, and Cancelled. Resolution details are required when an administrator resolves a ticket.

## Tests and build

```powershell
npm test
npm run build
```

The backend tests use an ephemeral MongoDB 7.0.24 server (downloaded by mongodb-memory-server on first run) and cover authentication, duplicate registration, invalid input, ticket ownership, filtering, admin authorization, assignment, status transitions, comments, activity records, and cancellation retention. The frontend tests exercise successful and failed login behavior.

## Screenshots and demo

Screenshots are stored under `screenshots/`. The public landing page and live member/admin workspaces are rendered from the application; dashboard metrics require MongoDB data and are never replaced with hardcoded analytics.

## Code0 development experience

This workspace does not contain Code0 session exports or usage records. To avoid presenting invented interactions as genuine usage examples, Code0-specific examples are not claimed here. Add verified prompts/output from actual Code0 sessions before publishing this section.

## Known limitations

- Email verification, password reset, and outbound notifications are not implemented.
- Session authentication is cookie-based and intended to be deployed behind HTTPS in production; CSRF protections beyond SameSite cookie behavior are not included.
- Ticket/activity writes are separate MongoDB document writes; deployments requiring strict cross-document atomicity should use a replica set and transactions.
- The administrator workload view counts active assigned/unassigned tickets; it is not an SLA or time-to-resolution report.
