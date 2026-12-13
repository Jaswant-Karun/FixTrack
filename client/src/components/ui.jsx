import { useEffect, useState } from "react";
import { LoaderCircle, Search, X } from "lucide-react";

export function Button({ children, variant = "primary", className = "", type = "button", loading = false, ...props }) {
  const styles = {
    primary: "bg-brand-600 text-white hover:bg-brand-700 focus:ring-brand-500",
    secondary: "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus:ring-brand-500",
    danger: "bg-red-600 text-white hover:bg-red-700 focus:ring-red-500",
    ghost: "text-slate-600 hover:bg-slate-100 focus:ring-brand-500",
  };
  return (
    <button
      type={type}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]} ${className}`}
      {...props}
    >
      {loading && <LoaderCircle className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ children, className = "" }) {
  return <section className={`rounded-xl border border-slate-200 bg-white shadow-card ${className}`}>{children}</section>;
}

export function Field({ label, className = "", hint = "", error = "", ...props }) {
  const { as, inputClassName = "", ...fieldProps } = props;
  const borderClass = error
    ? "border-red-300 focus:border-red-500 focus:ring-red-100"
    : "border-slate-300 focus:border-brand-500 focus:ring-brand-100";
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      {as === "textarea" ? (
        <textarea
          {...fieldProps}
          className={`min-h-28 w-full rounded-lg border px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${borderClass} ${inputClassName}`}
        />
      ) : as === "select" ? (
        <select
          {...fieldProps}
          className={`min-h-10 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:ring-2 ${borderClass} ${inputClassName}`}
        />
      ) : (
        <input
          {...fieldProps}
          className={`min-h-10 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${borderClass} ${inputClassName}`}
        />
      )}
      {error ? (
        <span className="mt-1 block text-xs text-red-600">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

export function StatusBadge({ status }) {
  const styles = {
    Open: { pill: "bg-blue-50 text-blue-700 ring-blue-600/15", dot: "bg-blue-500" },
    "In Progress": { pill: "bg-amber-50 text-amber-800 ring-amber-600/20", dot: "bg-amber-500" },
    Resolved: { pill: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", dot: "bg-emerald-500" },
    Closed: { pill: "bg-slate-100 text-slate-700 ring-slate-500/20", dot: "bg-slate-400" },
    Cancelled: { pill: "bg-red-50 text-red-700 ring-red-600/15", dot: "bg-red-500" },
  };
  const current = styles[status] || styles.Open;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${current.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${current.dot}`} aria-hidden="true" />
      {status}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const styles = {
    Low: "bg-slate-100 text-slate-700 ring-slate-500/15",
    Medium: "bg-blue-50 text-blue-700 ring-blue-600/15",
    High: "bg-orange-50 text-orange-700 ring-orange-600/20",
    Critical: "bg-red-50 text-red-700 ring-red-600/20",
  };
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${styles[priority] || styles.Medium}`}>
      {priority}
    </span>
  );
}

export function SeverityBadge({ severity }) {
  const styles = {
    "SEV-1": "bg-red-600 text-white ring-red-700/20",
    "SEV-2": "bg-orange-50 text-orange-700 ring-orange-600/25",
    "SEV-3": "bg-blue-50 text-blue-700 ring-blue-600/20",
    "SEV-4": "bg-slate-100 text-slate-700 ring-slate-500/20",
  };
  if (!severity) return null;
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11px] font-bold ring-1 ring-inset ${styles[severity] || styles["SEV-3"]}`}>
      {severity}
    </span>
  );
}

export function MajorIncidentBadge() {
  return (
    <span className="inline-flex whitespace-nowrap items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-red-800 ring-1 ring-inset ring-red-600/25">
      Major incident
    </span>
  );
}

export function ApprovalBadge({ approvalStatus }) {
  if (!approvalStatus || approvalStatus === "Not Required") return null;
  const styles = {
    "Pending Approval": "bg-amber-50 text-amber-800 ring-amber-600/20",
    Approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    Rejected: "bg-red-50 text-red-700 ring-red-600/20",
  };
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${styles[approvalStatus] || styles["Pending Approval"]}`}>
      {approvalStatus}
    </span>
  );
}

export function formatDurationMs(ms) {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) return "—";
  const abs = Math.abs(Number(ms));
  if (abs < 60_000) return "< 1m";
  const totalMinutes = Math.round(abs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

export function SlaBadge({ status }) {
  if (!status) return null;
  const styles = {
    "On Track": "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    Met: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    "At Risk": "bg-amber-50 text-amber-800 ring-amber-600/25",
    Breached: "bg-red-50 text-red-700 ring-red-600/25",
    Paused: "bg-slate-100 text-slate-700 ring-slate-500/20",
    Stopped: "bg-slate-100 text-slate-600 ring-slate-400/20",
  };
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${styles[status] || styles["On Track"]}`}>
      {status}
    </span>
  );
}

export function SlaCountdown({ metric, evaluatedAt, isPaused = false, compact = false }) {
  const [tickNow, setTickNow] = useState(() => Date.now());

  useEffect(() => {
    if (!metric || isPaused || ["Met", "Stopped", "Paused"].includes(metric.status) || !metric.dueAt) {
      return undefined;
    }
    const timer = window.setInterval(() => setTickNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [metric, isPaused]);

  if (!metric) return null;
  if (metric.status === "Met") {
    return (
      <span className="text-xs font-medium text-emerald-700">
        {compact ? `Met (${formatDurationMs(metric.elapsedMs)})` : `Met in ${formatDurationMs(metric.elapsedMs)}`}
      </span>
    );
  }
  if (metric.status === "Stopped") {
    return <span className="text-xs font-medium text-slate-500">Stopped</span>;
  }
  if (isPaused || metric.status === "Paused") {
    return (
      <span className="text-xs font-medium text-slate-600">
        Paused · {formatDurationMs(Math.max(0, metric.remainingMs))} left
      </span>
    );
  }

  let displayRemainingMs = metric.remainingMs;
  if (evaluatedAt && typeof metric.remainingMs === "number") {
    const serverTime = new Date(evaluatedAt).getTime();
    if (Number.isFinite(serverTime)) {
      const elapsedSinceSnapshot = Math.max(0, tickNow - serverTime);
      displayRemainingMs = metric.remainingMs - elapsedSinceSnapshot;
    }
  }

  if (metric.status === "Breached" || displayRemainingMs < 0) {
    return (
      <span className="text-xs font-semibold text-red-700">
        {compact ? `-${formatDurationMs(displayRemainingMs)}` : `Overdue by ${formatDurationMs(displayRemainingMs)}`}
      </span>
    );
  }

  return (
    <span className={`text-xs font-semibold ${metric.status === "At Risk" ? "text-amber-800" : "text-slate-700"}`}>
      {compact ? `${formatDurationMs(displayRemainingMs)} left` : `${formatDurationMs(displayRemainingMs)} remaining`}
    </span>
  );
}

export function LoadingState({ label = "Loading..." }) {
  return (
    <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-slate-500" role="status">
      <LoaderCircle className="h-5 w-5 animate-spin text-brand-600" />
      {label}
    </div>
  );
}

export function Skeleton({ className = "" }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} aria-hidden="true" />;
}

export function DashboardSkeleton({ cards = 4 }) {
  return (
    <div className="space-y-6" role="status" aria-label="Loading dashboard">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-10 w-36" />
      </div>
      <div className={`grid gap-4 sm:grid-cols-2 ${cards === 6 ? "lg:grid-cols-3 xl:grid-cols-6" : cards === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
        {Array.from({ length: cards }).map((_, index) => (
          <Card key={index} className="p-5">
            <div className="flex items-start justify-between">
              <div className="space-y-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-14" />
              </div>
              <Skeleton className="h-10 w-10 rounded-xl" />
            </div>
          </Card>
        ))}
      </div>
      <Card className="p-5">
        <Skeleton className="h-5 w-40" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      </Card>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <Card className="p-5" role="status" aria-label="Loading list">
      <div className="space-y-4">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4 last:border-b-0 last:pb-0">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function DetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading ticket details">
      <Skeleton className="h-4 w-28" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <div className="space-y-5">
          <Card className="space-y-4 p-6">
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-3/4" />
          </Card>
          <Card className="space-y-4 p-6">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-16 w-full" />
          </Card>
        </div>
        <Card className="space-y-4 p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  titleClassName = "text-navy-950",
  descriptionClassName = "text-slate-500",
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <Search className="h-5 w-5" />
      </div>
      <h3 className={`font-semibold ${titleClassName}`}>{title}</h3>
      <p className={`mt-1 max-w-md text-sm ${descriptionClassName}`}>{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="rounded-xl border border-red-100 bg-red-50 px-5 py-5">
      <p className="text-sm font-semibold text-red-800">Something went wrong</p>
      <p className="mt-1 text-sm text-red-700">{message}</p>
      {onRetry && <button onClick={onRetry} className="mt-3 text-sm font-semibold text-red-800 underline">Try again</button>}
    </div>
  );
}

export function Modal({ title, onClose, children, maxWidth = "max-w-md", disableClose = false }) {
  useEffect(() => {
    if (!onClose || disableClose) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, disableClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[1px]"
      role="presentation"
      onClick={() => { if (!disableClose && onClose) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(event) => event.stopPropagation()}
        className={`max-h-[90vh] w-full overflow-y-auto ${maxWidth} rounded-xl bg-white p-6 shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="modal-title" className="text-lg font-semibold text-navy-950">{title}</h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              disabled={disableClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="mt-2">{children}</div>
      </section>
    </div>
  );
}

export function ConfirmDialog({ title, description, confirmLabel = "Confirm", onConfirm, onCancel, loading = false }) {
  return (
    <Modal title={title} onClose={onCancel} disableClose={loading}>
      <p className="text-sm leading-6 text-slate-500">{description}</p>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={loading}>Keep it</Button>
        <Button variant="danger" onClick={onConfirm} loading={loading} disabled={loading}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  titleClassName = "text-navy-950",
  descriptionClassName = "text-slate-500",
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-brand-600">{eyebrow}</p>}
        <h1 className={`text-2xl font-semibold tracking-tight sm:text-3xl ${titleClassName}`}>{title}</h1>
        {description && <p className={`mt-2 max-w-2xl text-sm ${descriptionClassName}`}>{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export function errorText(error) {
  return error.response?.data?.error?.message || "We couldn't load this information. Please try again.";
}
