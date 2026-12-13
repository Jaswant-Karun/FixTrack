# FixTrack API Reference

The Express API is mounted at `/api`. Request bodies and responses use JSON except for report exports, which return CSV. Authentication uses the `fixtrack_token` HttpOnly cookie in the browser or a bearer token for API clients.

## Conventions

- Protected routes require an authenticated account. The role shown below is the minimum route-level role; controllers also apply record ownership, team membership, and workflow-state checks.
- Validation errors return `422`, unauthenticated requests return `401`, forbidden actions return `403`, missing or inaccessible records return `404`, and conflicting state or duplicate records return `409`.
- Successful JSON responses use `{ "success": true, "data": ... }`; paginated endpoints may also include pagination metadata.
- Paginated list endpoints accept `page` and `limit` where documented by their route validators. Their default and maximum sizes may differ by resource.
- Public knowledge endpoints return published articles only. Draft management endpoints require `AGENT` or `ADMIN`.

## Authentication

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /auth/register` | Public, rate-limited | Create a `USER` account; submitted roles are not accepted. |
| `POST /auth/login` | Public, rate-limited | Authenticate and set the session cookie. |
| `POST /auth/logout` | Public | Clear the session cookie. |
| `GET /auth/me` | Authenticated | Read the current account. |
| `PATCH /auth/profile` | Authenticated | Update the current user's name or email. |

## Tickets and incidents

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET, POST /tickets` | Authenticated | List tickets in the caller's permitted scope or create a ticket. |
| `GET /tickets/summary` | Authenticated | Read ticket summary counts and recent activity. |
| `GET, PUT, DELETE /tickets/:id` | Authorized ticket reader; writes additionally check ownership and state | Read, update, or cancel a ticket. Delete is a soft cancellation, not record deletion. |
| `POST /tickets/duplicates/check` | Authenticated | Return deterministic duplicate suggestions before submission. |
| `GET /tickets/:id/duplicates` | Authorized ticket reader | Read duplicate suggestions for an existing ticket. |
| `POST /tickets/:id/duplicates/:candidateId` | `AGENT` or `ADMIN` | Confirm or dismiss a suggestion. |
| `GET, POST /tickets/:id/comments` | Authorized ticket reader | List visible comments or add a comment. Internal notes are limited to support staff. |
| `GET /tickets/:id/activity` | Authorized ticket reader | Read ticket collaboration and activity history, filtered by role. |
| `GET, POST, DELETE /tickets/:id/follow` | Authorized ticket reader | Read follow state or follow/unfollow a ticket. |
| `GET, POST /tickets/:id/feedback` | Ticket owner for submission; staff/admin visibility is controller-filtered | Read feedback permitted to the caller or submit the owner's single rating for an eligible resolved ticket. |
| `PATCH /tickets/:id/status` | `AGENT` or `ADMIN` | Change status under ticket workflow validation. |
| `PATCH /tickets/:id/assign` | `ADMIN` | Assign or unassign a valid support account and team. |
| `PATCH /tickets/:id/claim` | `AGENT` or `ADMIN` | Claim an eligible ticket for the current agent. |
| `PATCH /tickets/:id/approval` | `ADMIN` | Approve or reject a service-request ticket. |
| `PATCH /tickets/:id/classification`, `/major-incident`, `/escalate`, `/sla/pause`, `/sla/resume` | `ADMIN` | Perform incident classification, escalation, or SLA controls. |
| `POST, DELETE /tickets/:id/related` and `/tickets/:id/related/:relatedId` | `ADMIN` | Link or unlink related incident records. |
| `POST, DELETE /tickets/:id/knowledge-articles` and `/tickets/:id/knowledge-articles/:articleId` | `AGENT` or `ADMIN` | Link or unlink a knowledge article. |
| `GET /incidents`, `/incidents/summary`, `/incidents/:id` | Authenticated, ticket access applies | List and inspect incident tickets. |
| `POST /incidents` | Authenticated | Create an incident through the ticket workflow. |
| `POST /incidents/:id/reopen` | Authorized ticket reader, workflow checks apply | Reopen an eligible incident. |

## Saved views, custom fields, teams, and agent workspace

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET, POST /ticket-views` | Authenticated | List or save the current user's ticket filters. |
| `PUT, DELETE /ticket-views/:id` | Owner of the saved view | Update or remove a personal saved view. |
| `GET /ticket-fields?category=:category` | Authenticated | Read configured custom fields for a ticket category. |
| `PUT /ticket-fields/:category` | `ADMIN` | Configure validated category-specific custom field definitions. |
| `GET, POST /teams`, `GET /teams/workload`, `GET /teams/suggestions` | `ADMIN` | Manage teams and view ticket-backed workload or assignment suggestions. |
| `PUT /teams/:id`, `DELETE /teams/:id` | `ADMIN` | Update or delete a team. |
| `POST, DELETE /teams/:id/members`, `/teams/:id/members/:userId` | `ADMIN` | Add or remove support staff membership. |
| `PATCH /teams/:id/leader` | `ADMIN` | Set or clear a team leader. |
| `GET /agent/workspace` | `AGENT` or `ADMIN` | Read assigned/critical tickets, upcoming SLA deadlines, recent updates, and workload derived from ticket records. |

## Service catalog, notifications, and SLAs

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /catalog`, `GET /catalog/:id` | Authenticated | Browse service catalog items. |
| `POST /catalog`, `PATCH /catalog/:id` | `ADMIN` | Create or update catalog items. |
| `POST /catalog/:id/requests` | Authenticated | Submit a request that follows the ticket and approval workflow. |
| `GET /service-requests` | Authenticated, requester/staff scope applies | List service requests with pagination and filters. |
| `PATCH /service-requests/:id/approval` | `ADMIN` | Approve or reject a request. |
| `GET /notifications` | Authenticated, recipient-scoped | List notifications with `page`, `limit`, `status`, and `type` filters; includes unread count. |
| `PATCH /notifications/read-all`, `PATCH /notifications/:id/read`, `PATCH /notifications/:id/unread` | Authenticated, recipient-scoped | Change read state for the caller's notifications. |
| `GET /sla/policies` | Authenticated | Read SLA policies. |
| `PUT /sla/policies/:priority` | `ADMIN` | Update a priority SLA policy. |
| `GET /sla/report`, `GET /sla/breaches`, `PATCH /sla/breaches/:breachId/acknowledge`, `POST /sla/evaluate` | `ADMIN` | Review SLA performance and breaches or request an evaluation. |

## Automation and knowledge

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET, POST /automations` | `ADMIN` | List or create validated automation rules. |
| `GET, PUT /automations/:id` | `ADMIN` | Read or update a rule. |
| `PATCH /automations/:id/enabled` | `ADMIN` | Enable or disable a rule. |
| `POST /automations/:id/test` | `ADMIN` | Test rule conditions without executing actions. |
| `GET /automations/:id/executions` | `ADMIN` | Read execution history and failures. |
| `GET /knowledge/articles`, `/knowledge/categories`, `/knowledge/suggestions`, `/knowledge/articles/:slug` | Public | Search and read published knowledge articles and suggestions. |
| `GET /knowledge/manage/articles`, `/knowledge/manage/articles/:id` | `AGENT` or `ADMIN` | List and inspect managed articles, including drafts. |
| `POST /knowledge/articles`, `PATCH /knowledge/articles/:id` | `AGENT` or `ADMIN` | Create, edit, publish, or draft an article. |
| `POST /knowledge/articles/:id/feedback` | Authenticated | Submit the caller's article helpfulness feedback. |

## Assets, problems, changes, and feedback

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /assets`, `/assets/:id`, `/assets/options` | Authenticated, asset visibility is scoped | Search inventory, view an accessible asset, or get ticket-form options. |
| `GET /assets/assignees`, `/assets/warranty-alerts`, `/assets/:id/history` | `AGENT` or `ADMIN` | Get eligible assignees, warranty alerts, or asset history. |
| `POST /assets`, `PATCH /assets/:id`, `/assets/:id/assignment`, `POST /assets/:id/maintenance` | `AGENT` or `ADMIN` | Manage inventory, assignment, and maintenance history. |
| `GET, POST /problems`, `GET /problems/:id`, `PATCH /problems/:id` | `AGENT` or `ADMIN`, incident scope applies | Search, create, inspect, or update problem investigations. |
| `GET /problems/summary`, `/problems/owners`, `/problems/suggestions`, `/problems/incidents` | `AGENT` or `ADMIN` | Read problem metrics, eligible owners, deterministic suggestions, and linkable incidents. Suggestions do not assert root cause or create confirmed links. |
| `POST /problems/:id/notes`, `POST /problems/:id/incidents`, `DELETE /problems/:id/incidents/:incidentId` | `AGENT` or `ADMIN` | Add investigation history or confirm/remove incident links. |
| `GET, POST /changes`, `GET /changes/:id`, `PATCH /changes/:id` | `AGENT` or `ADMIN` | List, submit, inspect, or edit change requests subject to workflow state. |
| `GET /changes/summary`, `/changes/owners`, `/changes/incidents`, `/changes/problems` | `AGENT` or `ADMIN` | Read change metrics and searchable owners/link targets. |
| `POST /changes/:id/review`, `/changes/:id/approval`, `/changes/:id/post-implementation-review` | `ADMIN` | Review and approve/reject changes, including emergency post-implementation review. |
| `POST /changes/:id/schedule`, `/changes/:id/implementation/start`, `/changes/:id/implementation/outcome` | Authorized support user; workflow/owner checks apply | Schedule approved work and record implementation results. |
| `PATCH /changes/:id/owner`, `POST, DELETE /changes/:id/incidents`, `/changes/:id/problems` | `ADMIN` for owner assignment; support roles for links | Assign an owner or manage related incident/problem links. |

## Administration and reporting

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /admin/dashboard`, `/admin/analytics` | `ADMIN` | Read live dashboard and database-aggregated analytics. |
| `GET /admin/users`, `PATCH /admin/users/:id/role` | `ADMIN` | Search users and change roles subject to last-admin/self-demotion safeguards. |
| `GET /admin/audit-logs` | `ADMIN` | Search append-only audit entries; there are no audit-log mutation routes. |
| `GET /admin/feedback` | `ADMIN` | Read actual customer feedback and performance aggregates. |
| `GET /admin/reports` | `ADMIN` | Get MongoDB-backed reports with date and dimension filters. |
| `GET /admin/reports/export?report=:type` | `ADMIN` | Stream one allowlisted CSV report; user-generated cells are neutralized against spreadsheet formula injection. |
| `GET /health` | Public | Read API and database connection status. |
