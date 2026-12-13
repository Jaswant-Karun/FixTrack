# FixTrack Database Design

FixTrack uses MongoDB with Mongoose ODM. Core support workflows use the `users`, `teams`, `tickets`, `comments`, `activities`, `feedback`, `assets`, `assethistories`, `problems`, `problemactivities`, `changerequests`, and `changeactivities` collections.

## Entity Relationships

```text
User (1) ────< creates (createdBy) ──── (N) Ticket
User (1) ────< assigned to (assignedTo) ─ (N) Ticket
Team (1) ────< routes (team) ──────────── (N) Ticket
Team (N) ────< has members (members) ─── (N) User
Team (1) ────< led by (leader) ───────── (1) User
User (1) ────< authors (author) ─────── (N) Comment
User (1) ────< performs (performedBy) ─ (N) Activity
Ticket (1) ──< has (ticket) ─────────── (N) Comment
Ticket (1) ──< logs (ticket) ────────── (N) Activity
User (1) ────< receives (recipient) ── (N) Notification
AutomationRule (1) ──< records (rule) ── (N) AutomationExecution
Ticket (1) ──< triggers (ticket) ────── (N) AutomationExecution
User (1) ────< authors (author) ─────── (N) KnowledgeArticle
KnowledgeArticle (1) ──< receives ───── (N) ArticleFeedback
User (1) ────< submits ───────────────── (N) ArticleFeedback
Ticket (1) ──< receives one ──────────── (0..1) Feedback
User (1) ────< submits ───────────────── (N) Feedback
User (1) ────< receives agent rating ─── (N) Feedback
User (1) ────< is assigned (assignedUser) (N) Asset
Asset (1) ────< records events ───────── (N) AssetHistory
Asset (1) ────< is linked to ─────────── (N) Ticket
User (1) ────< owns (owner) ──────────── (N) Problem
Problem (1) ──< links incidents ──────── (N) Ticket
Problem (1) ──< records (problem) ────── (N) ProblemActivity
User (1) ────< authors (actor) ───────── (N) ProblemActivity
User (1) ────< requests (requestedBy) ── (N) ChangeRequest
User (1) ────< owns (owner) ──────────── (N) ChangeRequest
ChangeRequest (1) ──< links incidents ── (N) Ticket
ChangeRequest (1) ──< links problems ─── (N) Problem
ChangeRequest (1) ──< records (change) ─ (N) ChangeActivity
User (1) ────< performs (actor) ──────── (N) ChangeActivity
```

- A **User** can create many **Tickets**, be assigned many **Tickets** (when `AGENT` or `ADMIN`), join multiple **Teams**, lead a team, author many **Comments**, and perform many **Activity** entries.
- A **Team** has support-user members and an optional leader, and can route many **Tickets**.
- A **Ticket** belongs to one creator (`createdBy`), optionally references one assignee (`assignedTo`) and one team (`team`), and owns chronological **Comments** and immutable **Activity** audit events.
- A **Notification** belongs to one recipient (`recipient`) and optionally links to a ticket; unique event keys make repeated event processing idempotent.
- An **AutomationRule** defines allowlisted triggers, equality conditions, and fixed actions. **AutomationExecution** stores the rule/ticket, unique source-event key, condition results, action results, status, and failure details.
- A **KnowledgeArticle** is written by a support user and is publicly readable only while published. **ArticleFeedback** stores one changeable helpful/not-helpful rating per authenticated user and article.
- An **Asset** may be assigned to one account and linked to many support **Tickets**. Each creation, edit, assignment, unassignment, or maintenance entry is recorded as an **AssetHistory** event.
- A **Problem** is owned by a support user and can link multiple incident **Tickets**. Investigation notes and every recorded state change are append-only **ProblemActivity** events. Similarity suggestions are never treated as confirmed links or root-cause findings.
- A **ChangeRequest** is submitted by a support user, may be assigned to an agent or administrator, and may reference multiple incident **Tickets** and **Problem** records. Every review, approval decision, schedule, implementation result, and related-record change is appended to **ChangeActivity**.
- A **Feedback** record belongs to one ticket and its requester, optionally captures the ticket's assigned agent at submission time, and stores one immutable 1–5 resolution rating with an optional comment and timestamp. The unique ticket index prevents duplicate submissions; admin analytics aggregate only saved feedback records.
- Advanced reports do not introduce duplicate metric collections. The administrator reports API aggregates the existing ticket, feedback, team, user, and asset records; CSV export uses the same filter semantics and MongoDB aggregation cursors, escaping spreadsheet-formula-leading string cells.
- Every change type requires administrator review and approval before scheduling. Requesters cannot approve their own changes. Emergency changes additionally require an administrator other than the requester and implementation actor to record a post-implementation review before the result becomes final.

## Schemas & Constraints

### 1. `User` (`server/models/User.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `name` | String | `required`, `trim`, `minlength: 2`, `maxlength: 80` | Display name |
| `email` | String | `required`, `unique`, `lowercase`, `trim`, `maxlength: 254`, email regex | Normalized & uniquely indexed |
| `password` | String | `required`, `minlength: 8`, `select: false` | Hashed via `bcryptjs` (`cost = 12`) in `pre("save")` |
| `role` | String | `enum: ["USER", "AGENT", "ADMIN"]`, `default: "USER"` | Public signup always defaults to `USER` |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Automatic Mongoose timestamps |

- **Password Protection**: `select: false` excludes `password` from normal queries (`find`, `findOne`, `findById`). Both `toJSON` and `toObject` transforms strip `password` and `__v`.
- **Mass Assignment Protection**: Registration (`POST /api/auth/register`) and profile updates (`PATCH /api/auth/profile`) explicitly whitelist allowed fields (`name`, `email`, `password`) and never accept `role` from public endpoints.

### 2. `Ticket` (`server/models/Ticket.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `ticketNumber` | String | `required`, `unique`, `index: true` | Auto-generated in `pre("validate")` |
| `title` | String | `required`, `trim`, `minlength: 4`, `maxlength: 120` | Concise issue summary |
| `description` | String | `required`, `trim`, `minlength: 10`, `maxlength: 5000` | Full issue details |
| `category` | String | `enum: ["Hardware", "Software", "Network", "Account Access", "Other"]`, `required` | Service category |
| `priority` | String | `enum: ["Low", "Medium", "High", "Critical"]`, `default: "Medium"` | Issue severity |
| `status` | String | `enum: ["Open", "In Progress", "Resolved", "Closed", "Cancelled"]`, `default: "Open"` | Lifecycle state |
| `createdBy` | ObjectId | `ref: "User"`, `required`, `index: true` | Derived from `req.user._id` |
| `assignedTo` | ObjectId | `ref: "User"`, `default: null`, `index: true` | Assigned `AGENT` or `ADMIN` user |
| `team` | ObjectId | `ref: "Team"`, `default: null`, `index: true` | Optional support team; assigned staff must be a team member |
| `asset` | ObjectId | `ref: "Asset"`, nullable, indexed | Optional related equipment; end users may link only assets assigned to them |
| `followers` | `[ObjectId]` | `ref: "User"`, `default: []`, `select: false` | Authorized ticket readers following collaboration updates; identities are not included in ticket responses |
| `resolutionDetails` | String | `trim`, `maxlength: 3000`, `default: ""` | Required when resolving |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Automatic Mongoose timestamps |

- **Safe Ticket Number Generation**: `pre("validate")` sets `FT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}` when absent, combining base-36 millisecond time with 32 bits of cryptographic randomness so concurrent inserts do not collide on a shared counter.
- **Indexes**:
  - Unique: `ticketNumber`
  - Single-field: `createdBy`, `assignedTo`
  - Compound: `{ status: 1, createdAt: -1 }`, `{ createdBy: 1, status: 1, updatedAt: -1 }`, `{ category: 1, priority: 1 }`
  - Text: `{ title: "text", description: "text", ticketNumber: "text" }`

### 3. `Team` (`server/models/Team.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `name` | String | `required`, `unique`, `trim`, `minlength: 2`, `maxlength: 80` | Team display name |
| `description` | String | `maxlength: 300` | Team scope |
| `categories` | `[String]` | Ticket category enum | Team specializations |
| `leader` | ObjectId | `ref: "User"`, nullable | Must reference an `AGENT` or `ADMIN` team member |
| `members` | `[ObjectId]` | `ref: "User"` | Only `AGENT` and `ADMIN` accounts may join |
| `assignmentStrategy` | String | `least_loaded`, `round_robin`, or `category_specialist` | Configures assignment suggestions |
| `isActive` | Boolean | `default: true` | Inactive teams cannot receive new ticket assignments |

- Team and agent workload/resolution metrics are aggregated from actual ticket records; metrics without source data are reported as unavailable.

### 4. `Comment` (`server/models/Comment.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `ticket` | ObjectId | `ref: "Ticket"`, `required`, `index: true` | Parent ticket |
| `author` | ObjectId | `ref: "User"`, `required` | Derived from authenticated user |
| `content` | String | `required`, `trim`, `minlength: 1`, `maxlength: 3000` | Message body |
| `visibility` | String | `public` or `internal`, `default: "public"` | Internal notes are restricted to staff and omitted from user-facing comment APIs |
| `mentions` | `[ObjectId]` | `ref: "User"` | Ticket participants or support-team members explicitly mentioned |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Automatic Mongoose timestamps |

- **Index**: `{ ticket: 1, createdAt: 1 }` supports chronological conversation reads.

### 5. `Activity` (`server/models/Activity.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `ticket` | ObjectId | `ref: "Ticket"`, `required`, `index: true` | Parent ticket |
| `performedBy` | ObjectId | `ref: "User"`, `required` | Authenticated actor |
| `action` | String | Enumerated ticket event, required | Includes comments, internal notes, and follow/unfollow events; internal-note activity is staff-only |
| `previousValue` | String | `default: ""` | Prior state summary |
| `newValue` | String | `default: ""` | Updated state summary |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Audit timestamps |

- **Indexes**: `{ ticket: 1, createdAt: -1 }` for ticket history timelines and `{ createdAt: -1 }` for recent admin dashboard activity.

### 6. `Notification` (`server/models/Notification.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `recipient` | ObjectId | `ref: "User"`, required, indexed | Notification is visible only to this user |
| `type` | String | Enumerated event type | Assignment, status, comment/mention, SLA, approval, and major-incident events |
| `title`, `message` | String | Required, length-limited | Notification display content |
| `link` | String | `maxlength: 200` | In-app route to the related ticket |
| `isRead` | Boolean | `default: false`, indexed | Read/unread state |
| `eventKey` | String | Unique, sparse | Prevents duplicate persisted records for the same event |
| `createdAt` | Date | Timestamp | Event display and ordering |

### 7. `AutomationRule` (`server/models/AutomationRule.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `name`, `description` | String | Length-limited | Administrator-managed display text |
| `trigger` | String | Fixed enum | Ticket create, priority/status change, category match, or SLA threshold |
| `slaThreshold` | String | `warning` or `breach` | Required only for SLA threshold triggers |
| `conditions` | Array | Field/operator/value allowlist | Priority, category, status, or assigned team equals; all conditions must match |
| `actions` | Array | Fixed action enum and validated values | Team assignment, priority, tag, recipient-scoped notification, or escalation |
| `enabled` | Boolean | `default: true`, indexed | Disabled rules are not evaluated |
| `createdBy`, `updatedBy` | ObjectId | `ref: "User"`, required | Authenticated administrator |

### 8. `AutomationExecution` (`server/models/AutomationExecution.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `rule`, `ticket` | ObjectId | Required references | Rule and affected ticket |
| `eventKey` | String | Required, unique with `rule` | Prevents replaying the same rule for one source event |
| `status` | String | `running`, `succeeded`, `failed`, or `skipped` | Execution lifecycle |
| `conditionResults`, `actionResults` | Array | Typed result records | Records evaluation and individual allowlisted action outcomes |
| `error` | String | `maxlength: 1000` | Failure detail surfaced to administrators |
| `startedAt`, `finishedAt` | Date | Timestamp fields | Execution timing |

- Automation action handlers do not recursively emit their own field-change triggers. SLA warning/breach events remain guarded by the SLA service's atomic event claims.

### 9. `KnowledgeArticle` (`server/models/KnowledgeArticle.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `title`, `summary`, `content` | String | Required, trimmed, length-limited | Article title, search summary, and plain-text body |
| `slug` | String | Required, unique, lowercase | Stable public article URL |
| `category` | String | Required, trimmed, indexed | Used for category browse and ticket suggestions |
| `tags` | `[String]` | Trimmed, lowercase, maximum 10 through API | Search and related-article discovery |
| `status` | String | `Draft` or `Published`, indexed | Draft records never appear in public endpoints |
| `author`, `updatedBy` | ObjectId | `ref: "User"`, required | Staff authorship and last editor |
| `publishedAt` | Date | Nullable | Set when published; cleared when returned to draft |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Creation and latest edit times |

- **Indexes**: unique `slug`; `{ status: 1, category: 1, updatedAt: -1 }`; text index across title, summary, content, and tags.
- **Access**: article listing, search, categories, suggestions, and published detail are public. Create/edit/management routes require `AGENT` or `ADMIN`.

### 10. `ArticleFeedback` (`server/models/ArticleFeedback.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `article` | ObjectId | `ref: "KnowledgeArticle"`, required, indexed | Feedback target; only published articles accept feedback |
| `user` | ObjectId | `ref: "User"`, required | Derived from authenticated session |
| `helpful` | Boolean | Required | User's current helpful/not-helpful rating |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Rating creation and update |

- **Index**: unique `{ article: 1, user: 1 }` ensures a user's rating updates instead of duplicating.

- **Indexes**: unique sparse `eventKey`; `{ recipient: 1, isRead: 1, createdAt: -1 }` and `{ recipient: 1, type: 1, createdAt: -1 }` for scoped feeds and filters.

### 11. `Asset` (`server/models/Asset.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `assetTag` | String | Required, unique, trimmed, uppercase, indexed | Organization inventory identifier |
| `name`, `category` | String | Required, trimmed, length-limited | Human-readable asset name and category |
| `assetType` | String | Required enum | Laptop, Desktop, Monitor, Printer, Network device, Software license, or Other |
| `serialNumber`, `manufacturer`, `model` | String | Optional, length-limited | Manufacturer identification |
| `purchaseDate`, `warrantyExpiration` | Date | Nullable, warranty indexed | Purchase and warranty dates |
| `assignedUser` | ObjectId | `ref: "User"`, nullable, indexed | Only an existing account may be assigned |
| `status` | String | Available, Assigned, In Maintenance, Retired, or Lost | Assignment/status consistency is enforced in controller operations |
| `createdBy`, `updatedBy` | ObjectId | `ref: "User"`, required | Staff record authorship |

- **Indexes**: unique `assetTag`; `{ status: 1, assetType: 1, updatedAt: -1 }`; `{ assignedUser: 1, status: 1 }`.
- **Access**: `AGENT` and `ADMIN` manage inventory. A `USER` may view only assets assigned to them or linked to their own ticket. No asset records are seeded.

### 12. `AssetHistory` (`server/models/AssetHistory.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `asset` | ObjectId | `ref: "Asset"`, required, indexed | Parent asset |
| `actor` | ObjectId | `ref: "User"`, required | Authenticated staff member |
| `action` | String | created, updated, assigned, unassigned, or maintenance_logged | Immutable inventory event |
| `details`, `changes` | String / Array | Length-limited | Maintenance notes or field-level before/after values |
| `maintenanceType`, `maintenanceDate` | String / Date | Optional | Maintenance event detail |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | History ordering |

- **Index**: `{ asset: 1, createdAt: -1 }` supports asset audit timelines.

### 13. `Problem` (`server/models/Problem.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `problemNumber` | String | Required, unique, indexed | Automatically generated `PRB-*` identifier |
| `title`, `description` | String | Required, trimmed, length-limited | Investigation summary and observed pattern |
| `category`, `priority`, `status` | String | Enumerated | Category/priority reuse ticket enums; statuses are Open, Investigating, Known Error, Resolved, Closed, or Cancelled |
| `rootCause`, `workaround`, `permanentResolution`, `closureDetails` | String | Optional, length-limited | Findings are manually recorded; Known Error requires root cause, Resolved requires permanent resolution, and Closed requires closure details |
| `linkedIncidents` | `[ObjectId]` | `ref: "Ticket"` | Explicitly confirmed incident links; service requests cannot be linked |
| `owner`, `createdBy`, `closedBy` | ObjectId | `ref: "User"` | Owner must be an existing AGENT or ADMIN; creator/closer are authenticated actors |
| `closedAt`, `createdAt`, `updatedAt` | Date | Nullable / timestamps | Closure time and record lifecycle timestamps |

- **Indexes**: unique `problemNumber`; `{ status: 1, updatedAt: -1 }`; `{ owner: 1, status: 1, updatedAt: -1 }`; `{ category: 1, status: 1, updatedAt: -1 }`; `linkedIncidents`; text index on title, description, and problem number.
- **Access and suggestions**: only `AGENT` and `ADMIN` can use problem APIs. Agents can see/link only incidents they created, are assigned, or can access through a team; administrators can access all incidents. Historical suggestions use the same category and overlapping title/description keywords and are never auto-linked or used to infer root cause.

### 14. `ProblemActivity` (`server/models/ProblemActivity.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `problem` | ObjectId | `ref: "Problem"`, required, indexed | Parent problem record |
| `actor` | ObjectId | `ref: "User"`, nullable | Authenticated staff member who made the change |
| `action`, `summary` | String | Required, enumerated / length-limited | Creation, field/status changes, incident links, notes, findings, and closure |
| `details`, `previousValue`, `newValue` | String | Optional, length-limited | Investigation-note text and before/after values |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Chronological audit ordering |

- **Index**: `{ problem: 1, createdAt: -1 }` supports the problem activity timeline.

### 15. `ChangeRequest` (`server/models/ChangeRequest.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `changeNumber` | String | Required, unique, indexed | Automatically generated `CHG-*` identifier |
| `type`, `status`, `approvalStatus` | String | Enumerated | Standard/Normal/Emergency; controlled workflow state; Pending/Approved/Rejected |
| `title`, `description`, `businessJustification` | String | Required, trimmed, length-limited | Change proposal and business need |
| `riskAssessment`, `impactAssessment`, `rollbackPlan` | String | Required, trimmed, length-limited | Required review material for each change type |
| `plannedStart`, `plannedEnd` | Date | Required; end must follow start | Requested and administrator-confirmed change window |
| `requestedBy`, `owner` | ObjectId | `ref: "User"` | Requester is derived from the session; owner must be an existing AGENT or ADMIN |
| `reviewNotes`, `reviewedBy`, `reviewedAt` | String / ObjectId / Date | Review audit | Administrator review must precede approval |
| `approvalNotes`, `approvedBy`, `approvedAt`, `rejectedBy`, `rejectedAt` | String / ObjectId / Date | Decision audit | Only an administrator other than the requester may approve or reject |
| `implementationStartedAt`, `implementationBy`, `implementationResult`, `implementationDetails`, `implementedAt` | Date / ObjectId / String | Nullable until implementation | Owner or administrator starts and records the result |
| `postImplementationReview`, `postImplementationReviewedBy`, `postImplementationReviewedAt` | String / ObjectId / Date | Required to finalize emergency outcomes | Administrator reviewer must differ from requester and implementation actor |
| `linkedIncidents`, `linkedProblems` | `[ObjectId]` | `ref: "Ticket"` / `ref: "Problem"` | Explicitly confirmed related records; agent incident links respect ticket access |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Change record lifecycle |

- **Indexes**: unique `changeNumber`; `{ status: 1, updatedAt: -1 }`; `{ type: 1, approvalStatus: 1, createdAt: -1 }`; `{ owner: 1, status: 1, plannedStart: 1 }`; indexes on linked record arrays; text index on title, description, and change number.
- **Workflow**: Submitted → Under Review → Approved/Rejected → Scheduled → Implementing → Successful/Failed. Emergency implementation outcomes enter `Post-Implementation Review` and cannot become final until an administrator records the retrospective review. All change types require approval.

### 16. `ChangeActivity` (`server/models/ChangeActivity.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `change` | ObjectId | `ref: "ChangeRequest"`, required, indexed | Parent change record |
| `actor` | ObjectId | `ref: "User"`, nullable | Authenticated staff member who performed the action |
| `relatedIncident` | ObjectId | `ref: "Ticket"`, nullable | Allows incident-link audit entries to be visibility-filtered for agents |
| `action`, `summary` | String | Required, enumerated / length-limited | Submission, review, decision, schedule, implementation, outcome, or link event |
| `details`, `previousValue`, `newValue` | String | Optional, length-limited | Review/decision/outcome notes and before/after values |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Chronological audit ordering |

- **Index**: `{ change: 1, createdAt: -1 }` supports the change history timeline.

### 17. `Feedback` (`server/models/Feedback.js`)
| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `ticket` | ObjectId | `ref: "Ticket"`, required, unique | Enforces one feedback response per ticket |
| `submittedBy` | ObjectId | `ref: "User"`, required, indexed | Ticket creator who submitted the response |
| `agent` | ObjectId | `ref: "User"`, nullable, indexed | Assigned support user captured at submission time |
| `rating` | Number | Required integer, minimum 1, maximum 5 | Resolution satisfaction rating |
| `comment` | String | Optional, trimmed, maximum 2000 characters | Customer's written feedback |
| `submittedAt` | Date | Required, indexed | Submission timestamp used for trends and date filters |
| `createdAt`, `updatedAt` | Date | `timestamps: true` | Record timestamps; no update endpoint is exposed |

- **Index**: unique `ticket` prevents a second submission; `{ submittedAt: -1 }` and `{ agent: 1, submittedAt: -1 }` support admin filtering and reports.
- **Access**: only the ticket creator may submit or read their response; administrators may read responses and aggregate actual records. Agent reports omit agents with no associated feedback.

## Duplicate Key & Validation Error Handling

[errorHandler.js](../server/middleware/errorHandler.js) maps Mongoose/MongoDB errors into consistent JSON API responses:
- MongoDB `11000` duplicate key errors -> HTTP `409 Conflict` with specific field-aware messages (`email`, `ticketNumber`).
- Mongoose `ValidationError` & `CastError` -> HTTP `422 Unprocessable Entity`.
