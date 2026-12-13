import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  TicketCheck,
  Users,
  Workflow,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const capabilities = [
  {
    icon: TicketCheck,
    title: "One queue for every request",
    body: "Capture incidents and service requests with the fields, categories, and ownership your support team needs.",
    label: "TICKETS & REQUESTS",
  },
  {
    icon: Clock3,
    title: "Keep service levels visible",
    body: "Track response and resolution targets against ticket priorities, business hours, and live deadlines.",
    label: "SLA MANAGEMENT",
  },
  {
    icon: Workflow,
    title: "Automate the repeatable work",
    body: "Use controlled rules to route, update, notify, and escalate tickets without arbitrary scripts.",
    label: "WORKFLOW AUTOMATION",
  },
  {
    icon: Users,
    title: "Give teams shared context",
    body: "Coordinate with team assignment, private staff notes, mentions, followers, and a durable activity history.",
    label: "TEAM COLLABORATION",
  },
  {
    icon: Activity,
    title: "Report from operational records",
    body: "Review workload, SLA outcomes, resolution trends, feedback, and inventory from saved database records.",
    label: "REPORTING & ANALYTICS",
  },
  {
    icon: BookOpen,
    title: "Turn fixes into shared knowledge",
    body: "Publish useful guidance, connect articles to tickets, and make relevant help easier to find.",
    label: "KNOWLEDGE BASE",
  },
];

const workflow = [
  ["01", "Report", "Capture an incident or request with useful detail."],
  ["02", "Triage", "Route work to the right owner and service target."],
  ["03", "Resolve", "Collaborate, document decisions, and close the loop."],
  ["04", "Improve", "Use real activity and outcomes to refine support."],
];

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-2xl">
      <div className="absolute -inset-5 rounded-[2rem] bg-lime-tint blur-2xl" aria-hidden="true" />
      <div className="relative overflow-hidden rounded-2xl border border-edge bg-surface shadow-panel">
        <div className="flex items-center justify-between border-b border-edge px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-lime text-canvas">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-cloud">Operations workspace</p>
              <p className="text-xs text-muted">Role-aware support queue</p>
            </div>
          </div>
          <span className="rounded-full border border-edge px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Interface preview
          </span>
        </div>

        <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1.35fr)_minmax(12rem,0.65fr)] sm:p-5">
          <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-lime">My queue</p>
                <p className="mt-1 text-lg font-semibold text-cloud">Work with context</p>
              </div>
              <span className="rounded-lg border border-edge p-2 text-muted" aria-hidden="true">
                <Bell className="h-4 w-4" />
              </span>
            </div>
            <div className="space-y-2">
              {[
                { label: "Critical incident", detail: "Priority · ownership · SLA deadline", tone: "bg-semantic-critical" },
                { label: "Service request", detail: "Approval status · requested item", tone: "bg-semantic-warning" },
                { label: "Recent update", detail: "Public reply · internal staff note", tone: "bg-semantic-success" },
              ].map((item) => (
                <div key={item.label} className="flex items-start gap-3 rounded-xl border border-edge bg-elevated p-3">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.tone}`} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-cloud">{item.label}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">{item.detail}</p>
                  </div>
                  <ArrowUpRight className="ml-auto mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-muted">Illustrative interface. Signed-in workspaces use your saved records.</p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-edge bg-canvas p-4">
              <p className="text-xs font-medium text-muted">A single ticket record</p>
              <div className="mt-4 space-y-3">
                {[
                  ["Ownership", "Agent and team"],
                  ["Service target", "Live SLA state"],
                  ["History", "Comments and activity"],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-2 border-b border-edge pb-2 last:border-0 last:pb-0">
                    <span className="text-xs text-muted">{label}</span>
                    <span className="text-right text-xs font-medium text-cloud">{value}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-1 items-center gap-3 rounded-xl border border-lime/30 bg-lime-tint p-4">
              <ShieldCheck className="h-5 w-5 shrink-0 text-lime" />
              <p className="text-xs leading-5 text-cloud">Permissions and private notes are enforced by the API.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { user, loading } = useAuth();
  const destination = user?.role === "ADMIN" ? "/admin" : user?.role === "AGENT" ? "/agent" : "/app";
  const workspaceLink = !loading && user;

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas text-cloud">
      <header className="sticky top-0 z-30 border-b border-edge/80 bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
          <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="FixTrack home">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime text-canvas">
              <Activity className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight text-cloud">Fix<span className="text-lime">Track</span></span>
          </Link>
          <nav aria-label="Public navigation" className="hidden items-center gap-6 md:flex">
            <a href="#capabilities" className="text-sm text-muted transition hover:text-cloud">Capabilities</a>
            <a href="#workflow" className="text-sm text-muted transition hover:text-cloud">How it works</a>
            <Link to="/knowledge" className="text-sm text-muted transition hover:text-cloud">Knowledge base</Link>
          </nav>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {workspaceLink ? (
              <Link to={destination} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-lime px-3.5 text-sm font-semibold text-canvas transition hover:bg-lime-hover sm:px-4">
                Open workspace <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden rounded-lg px-3 py-2.5 text-sm font-semibold text-muted transition hover:text-cloud sm:inline-flex">
                  Sign in
                </Link>
                <Link to="/register" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-lime px-3.5 text-sm font-semibold text-canvas transition hover:bg-lime-hover sm:px-4">
                  Get started <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden border-b border-edge">
          <div className="pointer-events-none absolute -right-36 -top-32 -z-10 h-[34rem] w-[34rem] rounded-full bg-lime-tint blur-3xl" />
          <div className="mx-auto grid max-w-[1600px] items-center gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16 lg:px-12 lg:py-28">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-edge bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-lime" aria-hidden="true" />
                IT service management, in one workspace
              </div>
              <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight text-cloud sm:text-5xl lg:text-6xl">
                IT operations,
                <br />
                <span className="text-lime">under control.</span>
              </h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
                One intelligent workspace to manage incidents, automate support workflows, monitor SLAs, and resolve technical issues faster.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                {workspaceLink ? (
                  <Link to={destination} className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-lime px-5 text-sm font-semibold text-canvas transition hover:bg-lime-hover">
                    Go to your workspace <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/register" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-lime px-5 text-sm font-semibold text-canvas transition hover:bg-lime-hover">
                      Create your workspace <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/login" className="inline-flex min-h-12 items-center rounded-lg border border-edge px-5 text-sm font-semibold text-cloud transition hover:bg-elevated">
                      Sign in
                    </Link>
                  </>
                )}
              </div>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-semantic-success" /> Role-aware access</span>
                <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-semantic-success" /> Database-backed reporting</span>
              </div>
            </div>
            <ProductPreview />
          </div>
        </section>

        <section id="capabilities" className="mx-auto max-w-[1600px] px-5 py-16 sm:px-8 sm:py-20 lg:px-12 lg:py-24">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-lime">One connected service desk</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-cloud sm:text-4xl">From first report to lasting resolution.</h2>
            </div>
            <p className="max-w-md text-sm leading-6 text-muted">
              Ticket ownership, service targets, collaboration, and operational history stay connected instead of scattered across tools.
            </p>
          </div>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {capabilities.map(({ icon: Icon, title, body, label }) => (
              <article key={title} className="group rounded-2xl border border-edge bg-surface p-5 transition hover:border-muted/60 hover:bg-elevated sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-lime/20 bg-lime-tint text-lime">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-[10px] font-bold tracking-[0.14em] text-muted">{label}</span>
                </div>
                <h3 className="mt-5 text-base font-semibold text-cloud">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="workflow" className="border-y border-edge bg-surface">
          <div className="mx-auto max-w-[1600px] px-5 py-16 sm:px-8 sm:py-20 lg:px-12">
            <div className="max-w-xl">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-lime">A clear operating rhythm</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-cloud sm:text-4xl">Make every handoff count.</h2>
            </div>
            <ol className="mt-9 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {workflow.map(([number, title, body], index) => (
                <li key={number} className="relative min-w-0 rounded-xl border border-edge bg-canvas p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-lime">{number}</span>
                    {index < workflow.length - 1 && <ArrowRight className="hidden h-4 w-4 text-muted xl:block" aria-hidden="true" />}
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-cloud">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1600px] gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center lg:px-12 lg:py-24">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-lime">Built for accountable support</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-cloud sm:text-4xl">Clear ownership. Useful history. Better decisions.</h2>
            <p className="mt-5 max-w-xl text-sm leading-7 text-muted">
              Keep work traceable from intake to outcome. FixTrack ties approvals, assets, problems, changes, feedback, and audit history to the service work they support.
            </p>
            <Link to="/knowledge" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-lime hover:text-cloud">
              Explore the knowledge base <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ["Control", "Role-based permissions and auditable actions.", ShieldCheck],
              ["Coordinate", "Teams, followers, mentions, and staff-only notes.", Users],
              ["Learn", "Published guidance connected to service work.", BookOpen],
              ["Improve", "Reports based on saved operational records.", Activity],
            ].map(([title, body, Icon]) => (
              <div key={title} className="flex gap-4 rounded-xl border border-edge bg-surface p-5">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-lime" />
                <div>
                  <h3 className="text-sm font-semibold text-cloud">{title}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-edge bg-surface">
          <div className="mx-auto flex max-w-[1600px] flex-col gap-5 px-5 py-12 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-12">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-lime">Make support easier to follow</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-cloud sm:text-3xl">Bring your service work into focus.</h2>
            </div>
            <Link to={workspaceLink ? destination : "/register"} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-lg bg-lime px-5 text-sm font-semibold text-canvas transition hover:bg-lime-hover">
              {workspaceLink ? "Open FixTrack" : "Get started"} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-edge bg-canvas">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-5 py-6 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-12">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-cloud">
            <Activity className="h-4 w-4 text-lime" /> FixTrack
          </Link>
          <p className="text-xs text-muted">Report. Track. Resolve. Improve.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
            <Link to="/knowledge" className="hover:text-cloud">Knowledge base</Link>
            <Link to="/login" className="inline-flex items-center gap-1 hover:text-cloud">Sign in <ArrowUpRight className="h-3 w-3" /></Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
