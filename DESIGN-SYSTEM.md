# FixTrack Design System

**Product**: FixTrack — Intelligent IT Service Management Platform  
**Tagline**: Report. Track. Resolve. Improve.

## 1. Mandatory Color Palette

| Token | Hex | Usage |
| --- | --- | --- |
| `--bg-canvas` (`surface.canvas`) | `#111418` | Primary Slate dark canvas background |
| `--bg-surface` (`surface.card`) | `#1C2127` | Cards, panels, drawers, tables, modals |
| `--bg-elevated` (`surface.elevated`) | `#232931` | Subtle hover rows, table headers, input backgrounds |
| `--text-primary` (`ink.primary`) | `#ECEFF3` | Cloud primary text and headings |
| `--text-secondary` (`ink.secondary`) | `#929BA6` | Secondary labels, timestamps, metadata |
| `--border-subtle` (`border.subtle`) | `#303841` | 1px card/table/input borders and dividers |
| `--accent-lime` (`lime.400`) | `#C6F432` | Selective Electric Lime accent (primary CTAs, active nav, selected states, key KPIs, focus rings) |
| `--accent-lime-hover` (`lime.500`) | `#B4E31F` | Hover state for primary Electric Lime buttons (dark `#111418` text on lime for WCAG AAA contrast) |
| `--status-success` | `#35C98B` | Resolved / SLA met / healthy / approved states |
| `--status-warning` | `#F5B942` | In Progress / SLA at-risk / pending states |
| `--status-critical` | `#FF626B` | Critical priority / SLA breached / destructive actions |
| `--status-info` | `#65A9FF` | Open / informational badges / links / creation trend lines |

### Selective Electric Lime (`#C6F432`) Rules
- **Always pair `#C6F432` backgrounds with `#111418` dark text** (contrast ratio > 13:1). Never put `#ECEFF3` white text on `#C6F432`.
- Reserve `#C6F432` strictly for:
  1. Primary CTA buttons (`Create Ticket`, `Submit Request`, `Save Changes`)
  2. Active sidebar navigation item indicator / highlight
  3. Selected tabs, filter chips, and toggle controls
  4. Highlighted key operational KPIs (e.g., SLA compliance %, active priority highlight)
  5. Keyboard focus rings (`focus:ring-[#C6F432]`)
- Avoid decorative neon gradients or multi-color glow bloat.

## 2. CSS Variables & Tailwind Integration

### CSS Custom Properties (`client/src/styles.css`)
```css
:root {
  --bg-canvas: #111418;
  --bg-surface: #1C2127;
  --bg-elevated: #232931;
  --text-primary: #ECEFF3;
  --text-secondary: #929BA6;
  --border-subtle: #303841;
  --accent-lime: #C6F432;
  --accent-lime-hover: #B4E31F;
  --status-success: #35C98B;
  --status-warning: #F5B942;
  --status-critical: #FF626B;
  --status-info: #65A9FF;
}
```

### Tailwind Theme Tokens (`client/tailwind.config.js`)
- `colors.canvas`, `colors.surface`, `colors.elevated`, `colors.cloud`, `colors.muted`, `colors.edge`, and `colors.lime` are backed by the CSS variables above.
- `colors.semantic` exposes success, warning, critical, and informational states; legacy slate/brand/status utility aliases map to the same palette to keep existing screens consistent.
- Shared chart colors are defined in `client/src/theme.js`; chart series and gridlines use the semantic and border tokens rather than per-page hex values.

## 3. Typography & Spacing

- **Font Family**: `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif`; `JetBrains Mono` / monospace for ticket IDs (`FT-*`), SLA timers, and asset tags.
- **Scale**:
  - Page H1: `24px–30px` (`text-2xl sm:text-3xl font-semibold tracking-tight text-[#ECEFF3]`)
  - Section H2: `18px` (`text-lg font-semibold text-[#ECEFF3]`)
  - Card title: `15px–16px` (`font-semibold text-[#ECEFF3]`)
  - Body / Table cells: `14px` (`text-sm text-[#ECEFF3]`)
  - Metadata / Captions: `12px` (`text-xs text-[#929BA6]`)
  - Numeric KPIs: `tabular-nums` for clean column alignment.
- **Spacing**: `16px–24px` (`p-4 sm:p-6`) internal card padding, `16px–20px` (`gap-4 sm:gap-5`) grid gutters, `min-h-10` (`40px`) minimum interactive control height for touch friendliness.

## 4. Responsive Architecture (1440px/1920px Desktop & Mobile)

- **Desktop (`>= 1024px` / `1440px` / `1920px`)**:
  - Persistent `256px` (`w-64`) dark sidebar (`#1C2127` with `1px` `#303841` right border) with role-aware sections (Workspace, Service Desk, Operations, Knowledge & Assets, Governance).
  - Expanded fluid container (`max-w-[1600px]`) so 1440px and 1920px displays use horizontal space efficiently instead of leaving wide empty margins.
  - Multi-column KPI grids (`grid-cols-2 lg:grid-cols-4 xl:grid-cols-6`) and contextual right-side panels on detail views (`xl:grid-cols-[minmax(0,1.45fr)_minmax(20rem,0.65fr)]`).
- **Tablet (`768px–1023px`) & Mobile (`< 768px`)**:
  - Collapsible off-canvas navigation drawer with backdrop and `Escape` close.
  - Single-column page flow, stacked filter bars, card-based ticket/asset/catalog lists (`md:hidden`) replacing wide horizontal tables, full-width touch buttons, and `max-h-[90vh] overflow-y-auto` modals.
  - `overflow-x: hidden` on `html, body` and `min-w-0` on all grid/flex containers wrapping Recharts.

## 5. Two Distinct Product Experiences

1. **Public Landing & Auth Experience (`/`, `/login`, `/register`)**:
   - Dark `#111418` hero with crisp `#ECEFF3` headline, selective `#C6F432` primary CTA, clearly labeled illustrative product interface, live capability showcase, Report → Triage → Resolve → Improve workflow, and a clean footer.
   - Split-panel Login/Register screens on `#111418`/`#1C2127` surfaces with password visibility toggles and `#C6F432` focus rings.
2. **Authenticated Workspace (`/app/*`, `/agent/*`, `/admin/*`)**:
   - **Member (`USER`)**: Dashboard, Report Incident, Service Catalog, My Requests, Knowledge Base, Notifications, Feedback, Settings/Profile.
   - **Support Agent (`AGENT`)**: Agent Queue & Assigned Tickets, Team Collaboration (internal notes + comments), SLA Watchlist, Knowledge Base authoring, Asset/Problem/Change visibility, Notifications.
   - **Administrator (`ADMIN`)**: Operations Overview, Incidents & Service Requests, SLA Policies, Teams & Agents, Workflow Automation, Knowledge Base, Assets, Problems, Changes, Feedback Analytics, Reporting & CSV Export, Audit Logs, User & Permission Management.

## 6. Component & Chart Styling

- **Status & Priority Badges**: Translucent semantic tints (`12–15%` alpha) on `#1C2127` with `1px` matching semantic border (`ring-1 ring-inset`) and crisp readable labels:
  - Open: `#65A9FF` | In Progress: `#F5B942` | Resolved: `#35C98B` | Closed: `#929BA6` | Cancelled/Critical: `#FF626B`
- **Recharts Dark Mode**: Gridlines `#303841` dashed, axis ticks `#929BA6`, tooltip surface `#1C2127` with `#303841` border and `#ECEFF3` text, series palette strictly drawn from `#C6F432`, `#65A9FF`, `#35C98B`, `#F5B942`, `#FF626B`.
