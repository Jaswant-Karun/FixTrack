import { useCallback, useEffect, useState } from "react";
import { Activity, AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, Clock3, Plus, TicketCheck, Timer, Users } from "lucide-react";
import { Link } from "react-router-dom";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { Card, DashboardSkeleton, EmptyState, ErrorState, MajorIncidentBadge, PageHeader, SeverityBadge, SlaBadge, SlaCountdown, formatDate } from "../components/ui";
import TicketTable from "../components/TicketTable";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { chartColors } from "../theme";

function MetricCard({ label, value, icon: Icon, tone }) {
  const tones = {
    blue: "bg-blue-50 text-blue-700",
    amber: "bg-amber-50 text-amber-700",
    green: "bg-emerald-50 text-emerald-700",
    red: "bg-red-50 text-red-700",
    navy: "bg-slate-100 text-navy-900",
  };
  return (
    <Card className="h-full p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-navy-950 sm:text-3xl">{value}</p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

export function UserDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [summary, tickets] = await Promise.all([
        api.get("/tickets/summary"),
        api.get("/tickets", { params: { limit: 5, sortBy: "createdAt", order: "desc" } }),
      ]);
      setData({ summary: summary.data.data, tickets: tickets.data.data.tickets });
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message || "Unable to load your dashboard.");
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <DashboardSkeleton cards={4} />;

  const { summary, tickets } = data;
  const recentActivity = summary.recentActivity || [];
  const majorIncidents = summary.majorIncidents || [];
  return (
    <>
      <PageHeader
        eyebrow="Your workspace"
        title={user?.name ? `Welcome back, ${user.name}` : "Welcome back"}
        description="Monitor your submitted requests, track progress, and report new issues."
        action={<Link to="/app/tickets/new" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"><Plus className="h-4 w-4" /> New request</Link>}
      />
      {error && <div className="mb-5"><ErrorState message={error} onRetry={load} /></div>}
      {majorIncidents.length > 0 && (
        <Card className="mb-6 border-red-200 bg-red-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-900">
              <AlertOctagon className="h-5 w-5 text-red-600" />
              <h2 className="font-semibold">Active major incidents affecting your requests</h2>
            </div>
            <Link to="/app/incidents" className="text-xs font-semibold text-red-800 hover:underline">Open incident console</Link>
          </div>
          <div className="mt-3 space-y-2">
            {majorIncidents.map((incident) => (
              <Link
                key={incident._id}
                to={`/app/tickets/${incident._id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-4 py-3 transition hover:border-red-300"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950">{incident.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{incident.ticketNumber} · {incident.status}</p>
                </div>
                <div className="flex items-center gap-2">
                  <SeverityBadge severity={incident.severity} />
                  <MajorIncidentBadge />
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard label="Total requests" value={summary.total} icon={TicketCheck} tone="blue" />
        <MetricCard label="Open" value={summary.open} icon={Clock3} tone="amber" />
        <MetricCard label="In progress" value={summary.inProgress} icon={Activity} tone="navy" />
        <MetricCard label="Resolved" value={summary.resolved} icon={CheckCircle2} tone="green" />
      </div>
      <div className="mt-8 grid gap-5 xl:grid-cols-[1.5fr_0.8fr]">
        <div className="min-w-0">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-navy-950">Recent tickets</h2>
              <p className="mt-1 text-sm text-slate-500">Your latest service requests and their current status.</p>
            </div>
            <Link to="/app/tickets" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800">View all <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <TicketTable tickets={tickets} emptyTitle="Your workspace is clear" emptyDescription="Create a request when you need help with a service issue." />
        </div>
        <Card className="p-5">
          <h2 className="font-semibold text-navy-950">Recent activity</h2>
          <p className="mt-1 text-xs text-slate-500">Latest updates on your requests</p>
          <div className="mt-5 space-y-4">
            {recentActivity.length ? recentActivity.map((item) => (
              <div key={item._id} className="flex gap-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                <div className="min-w-0">
                  <p className="text-sm leading-5 text-slate-700">
                    <strong>{item.performedBy?.name || "Support"}</strong> {item.action.replaceAll("_", " ")}{" "}
                    {item.ticket ? (
                      <Link className="font-medium text-brand-700 hover:underline" to={`/app/tickets/${item.ticket._id}`}>
                        {item.ticket.ticketNumber}
                      </Link>
                    ) : "a request"}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
                </div>
              </div>
            )) : <p className="py-6 text-sm text-slate-400">Activity will appear when your tickets are created or updated.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

export function AdminDashboard() {
  const [data, setData] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [dashboard, latest] = await Promise.all([
        api.get("/admin/dashboard"),
        api.get("/tickets", { params: { limit: 5, sortBy: "updatedAt" } }),
      ]);
      setData(dashboard.data.data);
      setTickets(latest.data.data.tickets);
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message || "Unable to load the operations dashboard.");
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <DashboardSkeleton cards={6} />;

  const metrics = [
    ["Total tickets", data.summary.total, TicketCheck, "blue"],
    ["Open", data.summary.open, Clock3, "amber"],
    ["In progress", data.summary.inProgress, Activity, "navy"],
    ["Resolved", data.summary.resolved, CheckCircle2, "green"],
    ["Critical active", data.summary.critical, AlertTriangle, "red"],
    ["Registered users", data.summary.totalUsers ?? 0, Users, "blue"],
  ];
  const criticalAlerts = data.criticalAlerts || [];
  const majorIncidents = data.majorIncidents || [];
  const slaAlerts = data.slaAlerts || [];

  return (
    <>
      <PageHeader eyebrow="Administration" title="Operations overview" description="Live ticket metrics, major incident command, and recent service activity." />
      {error && <div className="mb-5"><ErrorState message={error} onRetry={load} /></div>}
      {majorIncidents.length > 0 && (
        <Card className="mb-6 border-red-200 bg-red-50/75 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-900">
              <AlertOctagon className="h-5 w-5 text-red-600" />
              <h2 className="font-semibold">Active major incidents ({majorIncidents.length})</h2>
            </div>
            <Link to="/admin/incidents" className="text-xs font-semibold text-red-800 hover:underline">Manage incident console</Link>
          </div>
          <div className="mt-3 divide-y divide-red-100 rounded-xl border border-red-200 bg-white">
            {majorIncidents.map((incident) => (
              <Link
                key={incident._id}
                to={`/admin/tickets/${incident._id}`}
                className="flex flex-col justify-between gap-2 px-4 py-3 transition hover:bg-red-50/40 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950">{incident.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {incident.ticketNumber} · {incident.category} · Declared by {incident.majorIncidentDeclaredBy?.name || "Admin"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={incident.severity} />
                  <MajorIncidentBadge />
                  <span className="text-xs font-medium text-slate-600">
                    {incident.assignedTo?.name ? `Owner: ${incident.assignedTo.name}` : "Unassigned"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {metrics.map(([label, value, icon, tone]) => <MetricCard key={label} label={label} value={value} icon={icon} tone={tone} />)}
      </div>
      {slaAlerts.length > 0 && (
        <Card className="mt-7 border-amber-200 bg-amber-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Timer className="h-5 w-5 text-amber-700" />
              <h2 className="font-semibold text-navy-950">
                SLA attention required ({data.summary.slaBreached || 0} breached · {data.summary.slaAtRisk || 0} at risk)
              </h2>
            </div>
            <Link to="/admin/sla" className="text-xs font-semibold text-brand-700 hover:underline">Open SLA console</Link>
          </div>
          <div className="mt-4 divide-y divide-amber-100 rounded-xl border border-amber-200 bg-white">
            {slaAlerts.map((item) => (
              <Link
                key={item._id}
                to={`/admin/tickets/${item._id}`}
                className="flex flex-col justify-between gap-2 px-4 py-3 transition hover:bg-amber-50/40 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.ticketNumber} · {item.priority} · {item.assignedTo?.name ? `Owner: ${item.assignedTo.name}` : "Unassigned"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <SlaBadge status={item.slaSnapshot?.overallStatus} />
                  <SlaCountdown metric={item.slaSnapshot?.resolution} evaluatedAt={item.slaSnapshot?.evaluatedAt} compact />
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}
      <Card className="mt-7 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-600" />
            <h2 className="font-semibold text-navy-950">Critical issue alerts</h2>
          </div>
          <Link to="/admin/tickets" className="text-xs font-semibold text-brand-700 hover:underline">Manage all tickets</Link>
        </div>
        {criticalAlerts.length ? (
          <div className="mt-4 divide-y divide-slate-100">
            {criticalAlerts.map((ticket) => (
              <Link
                key={ticket._id}
                to={`/admin/tickets/${ticket._id}`}
                className="flex flex-col justify-between gap-2 py-3 transition hover:bg-slate-50/70 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950">{ticket.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {ticket.ticketNumber} · {ticket.category} · Reported by {ticket.createdBy?.name || "Unknown"}
                  </p>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                  {ticket.status} · {ticket.assignedTo?.name ? `Assigned to ${ticket.assignedTo.name}` : "Unassigned"}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-500">No active critical alerts right now.</p>
        )}
      </Card>
      <div className="mt-7 grid gap-5 lg:grid-cols-2">
        <Card className="min-w-0 p-5">
          <div className="flex items-start justify-between">
            <div><h2 className="font-semibold text-navy-950">Tickets by status</h2><p className="mt-1 text-xs text-slate-500">Current distribution from MongoDB</p></div>
          </div>
          {data.statusDistribution.length ? (
            <div className="mt-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.statusDistribution} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={3}>
                    {data.statusDistribution.map((entry, index) => <Cell key={entry.name} fill={chartColors.series[index % chartColors.series.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No ticket data yet" description="Status distribution will appear after requests are created." />}
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {data.statusDistribution.map((entry, index) => (
              <span key={entry.name} className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: chartColors.series[index % chartColors.series.length] }} />
                {entry.name} <strong className="text-slate-700">{entry.value}</strong>
              </span>
            ))}
          </div>
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Tickets by category</h2>
          <p className="mt-1 text-xs text-slate-500">Distribution of all recorded requests</p>
          {data.categoryDistribution.length ? (
            <div className="mt-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.categoryDistribution} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={3}>
                    {data.categoryDistribution.map((entry, index) => <Cell key={entry.name} fill={chartColors.series[index % chartColors.series.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No category data yet" description="Category distribution will appear after requests are created." />}
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {data.categoryDistribution.map((entry, index) => (
              <span key={entry.name} className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: chartColors.series[index % chartColors.series.length] }} />
                {entry.name} <strong className="text-slate-700">{entry.value}</strong>
              </span>
            ))}
          </div>
        </Card>
      </div>
      <div className="mt-7 grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <div className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <div><h2 className="font-semibold text-navy-950">Recently updated tickets</h2><p className="mt-1 text-xs text-slate-500">Latest service work</p></div>
            <Link to="/admin/tickets" className="text-sm font-semibold text-brand-700">All tickets</Link>
          </div>
          <TicketTable tickets={tickets} admin emptyTitle="No tickets to manage" emptyDescription="New requests appear here when members submit them." />
        </div>
        <Card className="p-5">
          <h2 className="font-semibold text-navy-950">Recent activity</h2>
          <p className="mt-1 text-xs text-slate-500">Latest actions recorded on tickets</p>
          <div className="mt-5 space-y-4">
            {data.recentActivity.length ? data.recentActivity.map((item) => (
              <div key={item._id} className="flex gap-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                <div className="min-w-0">
                  <p className="text-sm leading-5 text-slate-700"><strong>{item.performedBy?.name || "A user"}</strong> {item.action.replaceAll("_", " ")} {item.ticket ? <Link className="font-medium text-brand-700 hover:underline" to={`/admin/tickets/${item.ticket._id}`}>{item.ticket.ticketNumber}</Link> : "a request"}</p>
                  <p className="mt-1 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
                </div>
              </div>
            )) : <p className="py-6 text-sm text-slate-400">Activity will appear when requests change.</p>}
          </div>
          {(data.workload.length > 0 || data.unassigned > 0) && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-semibold text-slate-800">Assigned workload</h3>
              <div className="mt-3 space-y-2.5">
                {data.unassigned > 0 && (
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate text-slate-600">Unassigned active tickets</span>
                    <span className="font-semibold text-navy-950">{data.unassigned}</span>
                  </div>
                )}
                {data.workload.map((entry) => (
                  <div key={entry.user._id} className="flex justify-between gap-3 text-sm">
                    <span className="truncate text-slate-600">{entry.user.name}</span>
                    <span className="font-semibold text-navy-950">{entry.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
