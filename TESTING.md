# FixTrack Testing Report & QA Guide

## Testing Architecture

| Layer | Runner & Libraries | Database / Mocking Strategy |
| --- | --- | --- |
| Backend API & Models | `Vitest`, `Supertest` | Ephemeral `mongodb-memory-server` (`MongoDB 7.0.24`), zero mocked DB layers |
| Frontend Workflows | `Vitest`, `React Testing Library`, `@testing-library/user-event`, `jsdom` | Mocked Axios client (`client/src/services/api.js`) + real React Router, AuthContext, ToastContext, and component DOM |
| Live Integration | Node HTTP fetch suite via Vite proxy (`http://localhost:5173/api`) | Real Express API + local `MongoDB` Windows service |
| Production Bundle | `vite build` | Verifies module graph, CSS compilation, and asset bundling |

## Running Tests

```powershell
# Run both backend and frontend test suites
npm test

# Run individually
npm run test:server
npm run test:client

# Verify production build
npm run build
```

## Coverage Matrix

### Backend (`server/tests/`) — 26 Tests across 3 Files

| File | Test Case | Scope Verified |
| --- | --- | --- |
| `tests/health.test.js` | `reports API and database connection status without exposing secrets` | `GET /api/health` status, Mongoose state, no credential leakage |
| `tests/health.test.js` | `returns JSON 404 for unknown routes` | Centralized 404 JSON response |
| `tests/models.test.js` | `defaults User role to USER, hashes password, and excludes password from queries/JSON` | `User` defaults, bcrypt hashing, `select: false`, `toJSON` |
| `tests/models.test.js` | `enforces User email uniqueness and schema validation` | MongoDB `11000` duplicate key, `ValidationError` |
| `tests/models.test.js` | `generates unique FT-* ticket numbers and enforces Ticket enums and uniqueness` | Ticket number generator, enums, length rules, uniqueness |
| `tests/models.test.js` | `validates Comment and Activity references, enums, and timestamps` | Reference/enum/timestamp validation |
| `tests/api.test.js` | `registers users with a hashed password and prevents duplicate email` | `POST /api/auth/register`, bcrypt, `409` duplicate |
| `tests/api.test.js` | `rejects invalid credentials and returns the signed-in user` | `POST /api/auth/login` (`401` / `200`), `GET /api/auth/me` |
| `tests/api.test.js` | `validates malformed registration fields` | `422` validation details |
| `tests/api.test.js` | `ignores role elevation during public registration and never returns password hashes on login` | Privilege escalation prevention, password stripping |
| `tests/api.test.js` | `rejects unauthenticated, invalid, and expired tokens and clears session on logout` | JWT `401` handling, `POST /api/auth/logout` cookie clearing |
| `tests/api.test.js` | `creates tickets, filters results, and hides another user's ticket` | Ticket CRUD, cross-user isolation (`404` on `GET`/`PUT`/`DELETE`/comments/activity), empty filter params |
| `tests/api.test.js` | `calculates user summaries and admin dashboard metrics from database records` | User `/summary` + `recentActivity` scoping, admin `/dashboard` |
| `tests/api.test.js` | `allows members to edit only their own open tickets` | `PUT /api/tickets/:id` allowed on `Open`, `409` on `Resolved` |
| `tests/api.test.js` | `allows administrators to assign, resolve, and audit ticket changes` | `PATCH /assign`, `PATCH /status`, `Activity` logging |
| `tests/api.test.js` | `lets a creator cancel an open ticket without deleting its history` | `DELETE /api/tickets/:id` soft-cancels to `Cancelled` |
| `tests/api.test.js` | `records comments and activity while restricting admin endpoints` | Comments, activity log, `403` across admin endpoints |
| `tests/api.test.js` | `supports category filtering, pagination, and severity-ordered priority sorting` | Category filter, pagination meta, priority rank sort, `/admin/analytics` |
| `tests/api.test.js` | `enforces resolution details, admin priority updates, and blocks comments on closed tickets` | `422` missing resolution, priority `PUT`, `422` non-admin assignee, `409` closed comments |
| `tests/api.test.js` | `returns validation errors for malformed ticket input` | `422` field error details |
| `tests/api.test.js` | `handles missing resources, malformed IDs, unassignment, and resolution retention on close` | `404` missing IDs, `422` invalid ObjectIds, `assignedTo: null`, resolution retention |
| `tests/api.test.js` | `exposes admin user ticket counts, critical alerts, and role-management safeguards` | `totalUsers`, `criticalAlerts`, `ticketCount`, `409` self-demotion guard |
| `tests/api.test.js` | `rejects empty comments and direct activity manipulation while ordering comments chronologically` | `422` blank comment, chronological sort, `404` on `PUT /activity` |
| `tests/api.test.js` | `supports combined search, assignee, creation date range, sorting, and pagination` | Combined query filters + `createdFrom`/`createdTo` + `422` invalid date |
| `tests/api.test.js` | `calculates analytics metrics, average resolution hours, distributions, and handles missing resolvedAt` | Empty DB `null` avg, `4.5` hr avg excluding `resolvedAt: null`, workload, date range |
| `tests/api.test.js` | `enforces security headers, payload size limits, NoSQL-injection rejection, and safe regex search` | Helmet headers, `x-powered-by` hidden, `413` > 20kb, `422` object injection, `escapeRegex` |

### Frontend (`client/src/test/`) — 21 Tests across 3 Files

| File | Workflow Coverage | Scope Notes |
| --- | --- | --- |
| `UiAndRouting.test.jsx` (2 tests) | `NotFoundPage` (`404`) link routing and reusable `Modal` close interaction | Uses `MemoryRouter`, `AuthProvider` |
| `AuthPages.test.jsx` (8 tests) | Login success/error, password visibility toggle, admin `/admin` redirect, registration validation/submission, `RequireAuth` redirect, `RequireRole` member block + logout, expired-session event redirect | Mocked `api`; exercises real `AuthContext`, `ToastContext`, `AppLayout`, `ProtectedRoutes` |
| `TicketWorkflows.test.jsx` (11 tests) | `UserDashboard` counts/activity + post-refresh ticket visibility, `CreateTicketPage`, `TicketListPage` debounced search/filters/pagination/empty state/clear filters, `TicketDetailPage` edit/comment/cancel/refresh persistence, `ProfilePage` update, `AppLayout` navigation, `AdminDashboard` alerts/users, `UserManagementPage` counts/promotion, `AnalyticsPage` `Unavailable` avg + date range | Mocked `api`; exercises real React state, forms, dialogs, and Recharts rendering (`ResizeObserver` polyfilled in `setup.js`) |

## Bugs Caught & Fixed During QA Audit

1. **Empty Filter Query Params (`422` in Live App)**: `TicketListPage` and `UserManagementPage` initially sent empty strings (`status=""`, `role=""`), failing `express-validator` `.optional()` checks. Fixed via `.optional({ values: "falsy" })` on the backend and `cleanParams` on the client.
2. **Cookie Clearing Attributes**: `logout` cleared `fixtrack_token` without `secure: process.env.COOKIE_SECURE === "true"`. Unified via `cookieOptions()`.
3. **`AppLayout` Null User Guard**: Rendering `AppLayout` while `user` was `null` threw `Cannot read properties of null (reading 'role')`. Added `if (!user) return null;` in `AppLayout.jsx`.
4. **Test Isolation Cleanup & Recharts JSDOM Polyfill**: Added `afterEach(cleanup)` and `ResizeObserver` stub in `client/src/test/setup.js`.

## Known Testing Limitations

- **Frontend API Mocking**: Vitest component workflow tests mock `client/src/services/api.js` rather than spinning up Express in-process; end-to-end HTTP + MongoDB persistence was verified separately via live proxy scripts and the `Supertest` suite.
- **Live Browser Screenshots**: Automated Chrome DevTools browser driving could not connect on this host because Chrome remote debugging (`DevToolsActivePort`) was not active, so desktop/tablet/mobile browser rendering beyond `screenshots/landing.png` and `screenshots/landing-mobile.png` was not visually captured in Chrome.
- **Recharts JSDOM Warning**: Recharts `ResponsiveContainer` logs `width(0) and height(0)` warnings to stderr in `jsdom` because `jsdom` has no layout engine.
