import { ArrowRight, BarChart3, CheckCircle2, ShieldCheck, TicketCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const benefits = [
  {
    icon: TicketCheck,
    title: "One clear place to ask",
    body: "Report an issue with the detail your support team needs to get started.",
  },
  {
    icon: CheckCircle2,
    title: "Know what happens next",
    body: "Follow status updates, comments, and a complete timeline for every request.",
  },
  {
    icon: BarChart3,
    title: "Better service visibility",
    body: "Give administrators live insight into ticket volume, priorities, and workload.",
  },
];

export default function LandingPage() {
  const { user, loading } = useAuth();
  const destination = user?.role === "ADMIN" ? "/admin" : "/app";

  return (
    <div className="min-h-screen overflow-x-clip bg-white text-slate-900">
      <header className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link to="/" className="text-xl font-bold tracking-tight text-navy-950">
          Fix<span className="text-brand-600">Track</span>
        </Link>
        <nav className="flex items-center gap-2 sm:gap-4">
          <Link to="/knowledge" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
            Knowledge base
          </Link>
          {!loading && user ? (
            <Link to={destination} className="rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
              Open workspace
            </Link>
          ) : (
            <>
              <Link to="/login" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                Sign in
              </Link>
              <Link to="/register" className="rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>
      <main>
        <section className="relative overflow-hidden bg-slate-50">
          <div className="absolute -right-36 -top-32 h-[30rem] w-[30rem] rounded-full bg-blue-100/70 blur-3xl" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 shadow-sm">
                <ShieldCheck className="h-4 w-4" /> Service requests, made clear
              </div>
              <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight text-navy-950 sm:text-5xl lg:text-6xl">
                A better way to get things <span className="text-brand-600">fixed.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
                Bring issue reporting, progress updates, and service insights into one reliable workspace.
                No lost requests. No wondering what comes next.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                {user ? (
                  <Link to={destination} className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700">
                    Go to your workspace <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link to="/register" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700">
                      Create your account <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/login" className="rounded-lg px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-white">
                      Sign in
                    </Link>
                  </>
                )}
              </div>
              <p className="mt-5 text-xs text-slate-500">A single place to report, track, and resolve service requests.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_24px_70px_rgba(16,28,58,0.12)] sm:p-7">
              <div className="flex items-start justify-between border-b border-slate-100 pb-5">
                <div>
                  <p className="text-sm font-semibold text-navy-950">Your service overview</p>
                  <p className="mt-1 text-xs text-slate-500">A simple view of every request</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Example preview</span>
              </div>
              <div className="grid grid-cols-3 gap-3 py-5">
                {[
                  ["Open", "Requests"],
                  ["In progress", "Being handled"],
                  ["Resolved", "Completed"],
                ].map(([label, hint], index) => (
                  <div key={label} className="rounded-xl bg-slate-50 p-3 sm:p-4">
                    <span className={`mb-3 block h-2 w-2 rounded-full ${["bg-blue-500", "bg-amber-500", "bg-emerald-500"][index]}`} />
                    <p className="text-sm font-semibold text-navy-950">{label}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-3">
                {[
                  ["Network access issue", "In Progress", "bg-amber-50 text-amber-700"],
                  ["Software installation", "Open", "bg-blue-50 text-blue-700"],
                ].map(([title, status, color]) => (
                  <div key={title} className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-blue-50 p-2 text-brand-600"><TicketCheck className="h-full w-full" /></div>
                      <div>
                        <p className="text-sm font-medium text-slate-800">{title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">Request status</p>
                      </div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${color}`}>{status}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-600">Built for better support</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-navy-950">From first report to final resolution.</h2>
          </div>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {benefits.map(({ icon: Icon, title, body }) => (
              <article key={title} className="rounded-xl border border-slate-200 p-6 transition hover:-translate-y-0.5 hover:shadow-card">
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon className="h-5 w-5" /></div>
                <h3 className="font-semibold text-navy-950">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-500">{body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-slate-100 py-6 text-center text-xs text-slate-400">
        FixTrack · Report. Track. Resolve. Improve.
      </footer>
    </div>
  );
}
