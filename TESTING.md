# FixTrack Testing Guide

## Test commands

Run from the repository root in PowerShell:

```powershell
npm test
npm run test:server
npm run test:client
npm run build
```

The backend uses Vitest, Supertest, and `mongodb-memory-server`. The frontend uses Vitest, React Testing Library, jsdom, and a mocked API client. `npm run build` compiles the production Vite application.

## Latest verification

The complete suites and production build were run after the current integration and theme changes:

- Backend: 14 test files, 74 tests passed.
- Frontend: 15 test files, 50 tests passed.
- Production build: passed.

These are a point-in-time result; rerun the commands above after making changes.

## Backend coverage

The suites in `server/tests/` cover:

- Authentication, input validation, user/ticket ownership, role checks, and resource visibility.
- Team membership and leader validation, ticket assignment authorization, team workload, and assignment notifications.
- Internal-note filtering from user comment/activity APIs, mention access, and notification recipient isolation.
- Service-catalog request submission, approval permissions, custom field validation, and prevention of direct request-flow bypass.
- SLA policy evaluation, warnings and breaches, escalation, notification idempotency, and approval-paused requests.
- Automation triggers/actions, replay prevention, execution history, and unauthorized-action failures.
- Knowledge publication and ticket linking; asset permissions and assignment/history; problem and change lifecycles.
- Feedback eligibility and duplicate prevention; CSV query parity and spreadsheet formula neutralization.
- Audit event records, duplicate suggestions, saved filters, and configurable custom field definitions.

## Frontend coverage

The suites in `client/src/test/` cover:

- Authentication, restored sessions, protected routes, and role-based navigation.
- Ticket and incident creation, filtering, details, comments, internal-note presentation, activity, assignment, and linked knowledge.
- Service request submission and approvals; notifications; SLA controls; automation administration.
- Asset, problem, change, and feedback screens, including empty states and workflow permission handling.
- Reporting filters, landing page calls to action, and common UI/routing behavior.

## Scope and limitations

- Frontend workflow tests mock the HTTP client; backend API tests use an ephemeral MongoDB instance. A passing pair of suites does not constitute a production deployment test.
- Browser visual checks and responsive screenshot capture are separate from the automated test counts.
- Recharts may report zero-sized container warnings in jsdom because jsdom does not implement browser layout.
