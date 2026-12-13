# FixTrack Security Audit & Controls

## Security Controls Implemented

### 1. Authentication & Token Handling
- **Password Hashing**: Passwords are hashed using `bcryptjs` (`cost = 12`) in `User` `pre("save")` hooks ([User.js](server/models/User.js)). Plain-text passwords are never stored.
- **Password Exclusion**: `password` has `select: false` on `User`, and both `toJSON` and `toObject` schema transforms delete `password` and `__v` before serialization.
- **JWT Signing & Storage**: Tokens are signed using `process.env.JWT_SECRET` (validated `>= 32` characters at startup in [server.js](server/server.js) and on token creation in [authController.js](server/controllers/authController.js)) with configurable expiration (`JWT_EXPIRES_IN`, default `1d`).
- **HttpOnly Cookies**: Browser sessions use the `fixtrack_token` cookie (`httpOnly: true`, `sameSite: "lax"`, `secure: true` in `NODE_ENV=production`), preventing client-side JavaScript (`document.cookie`) from reading the JWT in XSS scenarios. `Authorization: Bearer <token>` is also accepted for API clients/tests.
- **Session Expiration Handling**: Expired or tampered tokens return HTTP `401`; the frontend Axios interceptor ([api.js](client/src/services/api.js)) clears client session state via `fixtrack:unauthorized` so `RequireAuth` redirects to `/login`.

### 2. Authorization & Privilege Escalation Prevention
- **Server-Side Identity Derivation**: [auth.js](server/middleware/auth.js) verifies the JWT signature and loads the live `User` document from MongoDB into `req.user`. Controllers never trust client-supplied user IDs or roles.
- **Role-Based Access Control (`requireRole`)**: All `/api/admin/*` routes and ticket status/assignment endpoints (`PATCH /api/tickets/:id/status`, `PATCH /api/tickets/:id/assign`) require `req.user.role === "ADMIN"`.
- **Resource Ownership Isolation**: Ordinary users (`USER`) can only list, view, edit (`Open` only), cancel (`Open` only), comment on, or read activity for tickets where they are `createdBy` or `assignedTo`. Unauthorized ticket lookups return `404` to avoid leaking ticket existence.
- **Mass Assignment & Role Safeguards**:
  - `POST /api/auth/register` explicitly whitelists `{ name, email, password }`, ignoring any `role` field and always defaulting to `"USER"`.
  - Admin accounts can only be created via the local maintenance script ([promoteAdmin.js](server/scripts/promoteAdmin.js)) or by an existing `ADMIN` via `PATCH /api/admin/users/:id/role`.
  - `updateUserRole` blocks self-demotion (`409`) and blocks removing the final `ADMIN` (`409`).
  - Ordinary users cannot modify `priority`, `status`, `assignedTo`, or `resolutionDetails` via `PUT /api/tickets/:id`.
- **Immutable Audit History**: `Activity` records have read-only access (`GET /api/tickets/:id/activity`); no `POST`/`PUT`/`PATCH`/`DELETE` endpoints exist to alter history directly.

### 3. Input Validation, Injection & Transport Hardening
- **Validation**: All auth, ticket, comment, and admin routes validate params, query strings, and bodies using `express-validator` ([validate.js](server/middleware/validate.js)), returning structured HTTP `422` errors.
- **NoSQL Injection & ReDoS Protection**: Query/body fields enforce strict string/enum/ObjectId/ISO-date validators (rejecting MongoDB operator objects such as `{ $gt: "" }` with `422`). Search strings pass through `escapeRegex` before building `RegExp` filters.
- **HTTP Headers & Body Limits**: [app.js](server/app.js) disables `x-powered-by`, enables `helmet()`, restricts CORS to `CLIENT_ORIGIN` with `credentials: true`, and caps JSON request bodies at `20kb` (returning `413` for oversized payloads).
- **Rate Limiting**: Auth endpoints (`/api/auth/register`, `/api/auth/login`) enforce `express-rate-limit` (default `10` requests per 15-minute window).
- **Error Hygiene**: [errorHandler.js](server/middleware/errorHandler.js) logs `500` stack traces server-side only and returns generic `"An unexpected error occurred"` to clients without leaking stack traces, database URIs, or secrets.
- **Secrets Management**: `.env` and `.env.*` (except `.env.example`) are excluded in root and `server/` `.gitignore` files; no secrets are stored in client environment variables.

## Known Security Limitations

- **CSRF Defense**: Cookie sessions rely on `SameSite=Lax` rather than synchronized CSRF tokens; if deployed across different origin domains, `SameSite=None` would require explicit CSRF tokens.
- **JWT Revocation**: Tokens remain valid until expiry (`JWT_EXPIRES_IN`) if extracted before logout, as no server-side token denylist/revocation store is maintained (though deleted user accounts fail `authenticate` immediately).
- **Account Recovery & Verification**: Email verification, password reset, and multi-factor authentication are not implemented.
- **Reverse Proxy Rate Limiting**: If deployed behind a load balancer or reverse proxy, `app.set("trust proxy", 1)` should be configured so `express-rate-limit` keys on client IP rather than proxy IP.
- **Standalone MongoDB Atomicity**: Ticket/comment mutations and `Activity` writes execute as separate document operations; deployments requiring strict multi-document atomicity should run a MongoDB replica set with transactions.
