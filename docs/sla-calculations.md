# FixTrack SLA Calculation & Lifecycle Specification

FixTrack evaluates all Service-Level Agreements (SLAs) authoritatively on the backend (`server/services/slaService.js`). Browser components only render visual countdowns anchored to the server's `dueAt` and `evaluatedAt` snapshot timestamps and never determine breaches or escalations.

---

## 1. Priority Policies & Targets

Each ticket priority (`Critical`, `High`, `Medium`, `Low`) maps to an `SLAPolicy` document (`server/models/SLAPolicy.js`) defining:

- **`firstResponseMinutes`**: Target active time until an administrator first responds (assigns the ticket to an admin, adds an admin comment, or transitions status away from `Open`).
- **`resolutionMinutes`**: Target active time until the ticket reaches `Resolved` (`resolutionMinutes >= firstResponseMinutes`).
- **`warningThresholdPercent`** (`50–99%`, default `75%` or `80%`): Percentage of active SLA target consumed before an **At Risk** warning fires.
- **`businessHours`**:
  - `enabled` (`true` for business-hours schedule, `false` for 24/7 calendar time)
  - `timezone`: Valid IANA timezone (e.g., `UTC`, `America/New_York`, `Asia/Kolkata`)
  - `workingDays`: Array of weekday indices (`0` = Sun .. `6` = Sat, default `[1, 2, 3, 4, 5]`)
  - `startHour` / `startMinute` to `endHour` / `endMinute`
- **`escalationRules`**:
  - `escalateOnWarning` + `warningEscalationLevel` (`1..3`)
  - `escalateOnBreach` + `breachEscalationLevel` (`1..3`)
  - Optional `autoAssignAdmin`, plus `notifyAdmins` / `notifyAssignee` flags.

---

## 2. Time Zone & Business Hours Calculation

All timestamps in MongoDB are stored in **UTC**. When `businessHours.enabled` is `true`:

1. **Wall-Clock Resolution**: Local calendar dates and daily working windows `[startTime, endTime]` are converted to exact UTC instants using `Intl.DateTimeFormat` for the policy's IANA timezone, handling non-hour offsets (e.g., `Asia/Kolkata`) and Daylight Saving Time (DST) transitions cleanly.
2. **Active Elapsed Time (`calculateActiveElapsedMs`)**:
   - In **24/7 mode**, elapsed active time between `start` and `end` is `(end - start)` minus any overlapping pause intervals in `ticket.sla.pauseHistory`.
   - In **Business Hours mode**, FixTrack sums only the intersection of `[start, end]` with each active day's working window in `businessHours.timezone`, excluding any overlapping pause intervals.
3. **Deadline Projection (`calculateDueDate`)**:
   - When the SLA clock is running (no open pause interval), FixTrack walks forward from `createdAt` across active working windows (skipping weekends, outside-hours gaps, and completed pause intervals) until `targetMinutes * 60,000` active milliseconds are allocated.
   - When a ticket is currently paused (`isPaused === true`), `dueAt` is `null` because the active clock is suspended.

---

## 3. Lifecycle Behavior: Paused, Resolved, Closed & Reopened

| Ticket State / Event | First Response SLA | Resolution SLA |
| --- | --- | --- |
| **Created (`Open`)** | Starts ticking from `createdAt` | Starts ticking from `createdAt` |
| **Service Request `Pending Approval`** | Paused (`Pending Approval`) until approved | Paused (`Pending Approval`) until approved |
| **Admin Manual Pause** (`PATCH /api/tickets/:id/sla/pause`) | Paused with reason; budget preserved | Paused with reason; budget preserved |
| **Admin Manual Resume** (`PATCH /api/tickets/:id/sla/resume`) | Resumes; `responseDueAt` shifts forward | Resumes; `resolutionDueAt` shifts forward |
| **First Admin Action** (comment, assign, move to `In Progress`/`Resolved`) | Sets `firstResponseAt` and locks `Met` / `Breached` | Continues running |
| **Resolved** | Stops if still open; preserves `Met`/`Breached` | Evaluates `Met` vs `Breached` at `resolvedAt` and opens a `Resolved` pause interval |
| **Closed** | Stops permanently at `closedAt` | Stops permanently at `closedAt`; preserves prior `Met`/`Breached` outcome |
| **Cancelled** | Stops cleanly (`Stopped`) | Stops cleanly (`Stopped`) |
| **Reopened** (from `Resolved` or `Closed`) | Remains satisfied if `firstResponseAt` was set | Closes the `Resolved`/`Closed` pause interval (`resumedAt = now`), clears `resolvedAt`/`closedAt`, and resumes remaining SLA budget |

---

## 4. Server-Side Evaluation, Notifications & Duplicate Prevention

- **Authoritative Sweep**: `evaluateActiveTicketSlas()` runs periodically in the Express server process (`startSlaScheduler`, default interval `60000ms`), on ticket reads/mutations, and on-demand via `POST /api/sla/evaluate`.
- **Atomic Idempotency**: Warning and breach transitions claim an atomic conditional update on `Ticket` (`findOneAndUpdate` checking `sla.*WarningSentAt: null` or `sla.*Breached: { $ne: true }`). Combined with a unique compound index `{ ticket, breachType, cycle }` on `SLABreach`, warnings, breach records, activity logs, notifications, and escalations cannot fire twice per cycle even under concurrent sweeps.
