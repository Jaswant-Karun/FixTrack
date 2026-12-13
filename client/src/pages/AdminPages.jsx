import { useCallback, useEffect, useState } from "react";
import { Button, Card, ConfirmDialog, DashboardSkeleton, EmptyState, ErrorState, Field, PageHeader, TableSkeleton, formatDate } from "../components/ui";
import api, { cleanParams, getErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import { chartColors } from "../theme";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function UserManagementPage() {
  const notify = useToast();
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [searchValue, setSearchValue] = useState("");
  const [role, setRole] = useState("");
  const [query, setQuery] = useState({ search: "", role: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(null);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/admin/users", { params: cleanParams({ page, limit: 15, ...query }) });
      setUsers(data.data.users);
      setMeta(data.meta);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { load(1); }, [load]);

  const search = (event) => {
    event.preventDefault();
    setQuery({ search: searchValue.trim(), role });
  };

  const changeRole = async () => {
    if (!pending) return;
    try {
      const { data } = await api.patch(`/admin/users/${pending.user._id}/role`, { role: pending.role });
      setUsers((current) => current.map((user) => user._id === data.data.user._id ? data.data.user : user));
      notify(`${pending.user.name}'s role updated`);
      setPending(null);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const resetFilters = () => {
    setSearchValue("");
    setRole("");
    setQuery({ search: "", role: "" });
  };

  return (
    <>
      <PageHeader eyebrow="Administration" title="People" description="Review FixTrack accounts and manage administrator access." />
      <Card className="mb-4 p-4">
        <form onSubmit={search} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <Field label="Search people" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Name or email address" />
          <Field as="select" label="Role" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">All roles</option><option value="USER">Member</option><option value="AGENT">Support Agent</option><option value="ADMIN">Administrator</option>
          </Field>
          <Button type="submit">Apply filters</Button>
        </form>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{meta.total} {meta.total === 1 ? "account" : "accounts"}</p>
          {(query.search || query.role) && (
            <button type="button" onClick={resetFilters} className="text-xs font-semibold text-brand-700 hover:text-brand-800">
              Clear filters
            </button>
          )}
        </div>
      </Card>
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => load(meta.page)} /></div>}
      {loading ? <TableSkeleton rows={6} /> : users.length ? (
        <Card className="overflow-hidden">
          <div className="divide-y divide-slate-100 md:hidden">
            {users.map((person) => (
              <div key={person._id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy-950">{person.name}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{person.email}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${person.role === "ADMIN" ? "bg-violet-50 text-violet-700" : person.role === "AGENT" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>
                    {person.role === "ADMIN" ? "Administrator" : person.role === "AGENT" ? "Support Agent" : "Member"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">
                    {person.ticketCount ?? 0} {person.ticketCount === 1 ? "ticket" : "tickets"} · Joined {formatDate(person.createdAt)}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setPending({ user: person, role: person.role === "AGENT" ? "USER" : "AGENT" })}>
                      {person.role === "AGENT" ? "Set member" : "Make agent"}
                    </Button>
                    <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setPending({ user: person, role: person.role === "ADMIN" ? "USER" : "ADMIN" })}>
                      {person.role === "ADMIN" ? "Remove admin" : "Make administrator"}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3.5">Person</th><th className="px-5 py-3.5">Role</th><th className="px-5 py-3.5">Tickets</th><th className="px-5 py-3.5">Joined</th><th className="px-5 py-3.5">Manage access</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((person) => (
                  <tr key={person._id}>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-navy-950">{person.name}</p>
                      <p className="mt-1 text-xs text-slate-500">{person.email}</p>
                    </td>
                    <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${person.role === "ADMIN" ? "bg-violet-50 text-violet-700" : person.role === "AGENT" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{person.role === "ADMIN" ? "Administrator" : person.role === "AGENT" ? "Support Agent" : "Member"}</span></td>
                    <td className="px-5 py-4 font-medium text-slate-700">{person.ticketCount ?? 0}</td>
                    <td className="px-5 py-4 text-slate-500">{formatDate(person.createdAt)}</td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setPending({ user: person, role: person.role === "AGENT" ? "USER" : "AGENT" })}>
                          {person.role === "AGENT" ? "Set member" : "Make agent"}
                        </Button>
                        <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setPending({ user: person, role: person.role === "ADMIN" ? "USER" : "ADMIN" })}>
                          {person.role === "ADMIN" ? "Remove admin" : "Make administrator"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!users.length && <EmptyState title="No people found" description="Try a different search or role filter." />}
        </Card>
      ) : <Card><EmptyState title="No people found" description="Try a different search or role filter." /></Card>}
      <div className="mt-4 flex items-center justify-between">
        <p className="text-xs text-slate-500">Page {meta.page} of {Math.max(1, meta.pages)}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={loading || meta.page <= 1} onClick={() => load(meta.page - 1)}>Previous</Button>
          <Button variant="secondary" disabled={loading || meta.page >= meta.pages} onClick={() => load(meta.page + 1)}>Next</Button>
        </div>
      </div>
      {pending && (
        <ConfirmDialog
          title={
            pending.role === "ADMIN"
              ? "Grant administrator access?"
              : pending.role === "AGENT"
                ? "Assign Support Agent role?"
                : "Set role to Member?"
          }
          description={
            pending.role === "ADMIN"
              ? `${pending.user.name} will be able to manage tickets, teams, people, and analytics.`
              : pending.role === "AGENT"
                ? `${pending.user.name} will be able to join support teams and work assigned tickets in the Agent Workspace.`
                : `${pending.user.name} will lose staff access to administrator/agent tools.`
          }
          confirmLabel={pending.role === "ADMIN" ? "Grant access" : pending.role === "AGENT" ? "Assign agent role" : "Confirm"}
          onCancel={() => setPending(null)}
          onConfirm={changeRole}
        />
      )}
    </>
  );
}

export function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [draftRange, setDraftRange] = useState({ createdFrom: "", createdTo: "" });
  const [activeRange, setActiveRange] = useState({ createdFrom: "", createdTo: "" });

  const load = useCallback(async (range = activeRange) => {
    setError("");
    try {
      const response = await api.get("/admin/analytics", { params: cleanParams(range) });
      setData(response.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, [activeRange]);

  useEffect(() => { load(); }, [load]);
  if (error && !data) return <ErrorState message={error} onRetry={() => load()} />;
  if (!data) return <DashboardSkeleton cards={6} />;

  const summary = data.summary || {
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    closed: 0,
    critical: 0,
    avgResolutionHours: null,
    resolvedWithDurationCount: 0,
  };
  const avgResolutionDisplay =
    summary.avgResolutionHours !== null && summary.avgResolutionHours !== undefined
      ? `${summary.avgResolutionHours} hrs`
      : "Unavailable";
  const avgResolutionHint =
    summary.avgResolutionHours !== null && summary.avgResolutionHours !== undefined
      ? `Based on ${summary.resolvedWithDurationCount} resolved ${summary.resolvedWithDurationCount === 1 ? "ticket" : "tickets"}`
      : "No resolved timestamps yet";

  const applyRange = (event) => {
    event.preventDefault();
    setActiveRange({ ...draftRange });
  };

  const resetRange = () => {
    const cleared = { createdFrom: "", createdTo: "" };
    setDraftRange(cleared);
    setActiveRange(cleared);
  };

  const kpis = [
    ["Total tickets", summary.total],
    ["Open", summary.open],
    ["In progress", summary.inProgress],
    ["Resolved", summary.resolved],
    ["Closed", summary.closed],
    ["Critical priority", summary.critical],
  ];

  return (
    <>
      <PageHeader eyebrow="Administration" title="Analytics" description="Live metrics, trends, and workload calculated directly from MongoDB aggregations." />
      <Card className="mb-5 p-4">
        <form onSubmit={applyRange} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <Field
            type="date"
            label="Created from"
            value={draftRange.createdFrom}
            onChange={(event) => setDraftRange((current) => ({ ...current, createdFrom: event.target.value }))}
          />
          <Field
            type="date"
            label="Created to"
            value={draftRange.createdTo}
            onChange={(event) => setDraftRange((current) => ({ ...current, createdTo: event.target.value }))}
          />
          <Button type="submit">Apply range</Button>
          {(activeRange.createdFrom || activeRange.createdTo) && (
            <Button type="button" variant="secondary" onClick={resetRange}>Reset</Button>
          )}
        </form>
      </Card>
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => load()} /></div>}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-7">
        {kpis.map(([label, value]) => (
          <Card key={label} className="h-full p-4">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-navy-950">{value}</p>
          </Card>
        ))}
        <Card className="col-span-2 h-full p-4 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">Avg resolution time</p>
          <p className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight ${summary.avgResolutionHours === null ? "text-slate-400" : "text-navy-950"}`}>
            {avgResolutionDisplay}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{avgResolutionHint}</p>
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Ticket creation trends</h2>
          <p className="mt-1 text-xs text-slate-500">Tickets created per day from MongoDB</p>
          {data.ticketsByDay?.length ? (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.ticketsByDay} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Line type="monotone" dataKey="count" name="Created" stroke={chartColors.info} strokeWidth={3} dot={{ fill: chartColors.info, r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No creation data" description="Daily creation trends appear once tickets exist in this range." />}
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Resolution trends</h2>
          <p className="mt-1 text-xs text-slate-500">Tickets resolved per day (with resolution timestamps)</p>
          {data.resolutionsByDay?.length ? (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.resolutionsByDay} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Line type="monotone" dataKey="count" name="Resolved" stroke={chartColors.success} strokeWidth={3} dot={{ fill: chartColors.success, r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No resolution trend data" description="Resolution trends appear after tickets are resolved." />}
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Tickets by status</h2>
          <p className="mt-1 text-xs text-slate-500">Distribution across workflow states</p>
          {data.statuses?.length ? (
            <div className="mt-3 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.statuses} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>
                    {data.statuses.map((entry, index) => <Cell key={entry.name} fill={chartColors.series[index % chartColors.series.length]} />)}
                  </Pie>
                  <Tooltip /><Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No status data" description="Status distribution will appear after tickets are created." />}
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Tickets by priority</h2>
          <p className="mt-1 text-xs text-slate-500">Distribution by severity level</p>
          {data.priorities?.length ? (
            <div className="mt-3 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.priorities} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>
                    {data.priorities.map((entry, index) => <Cell key={entry.name} fill={chartColors.series[index % chartColors.series.length]} />)}
                  </Pie>
                  <Tooltip /><Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No priority data" description="Priority breakdown will appear after tickets are created." />}
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Tickets by category</h2>
          <p className="mt-1 text-xs text-slate-500">Volume across service categories</p>
          {data.categories?.length ? (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.categories} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Bar dataKey="value" name="Tickets" fill={chartColors.info} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No category data" description="Category counts will appear after tickets are created." />}
        </Card>
        <Card className="min-w-0 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-semibold text-navy-950">Support staff workload</h2>
              <p className="mt-1 text-xs text-slate-500">Active Open and In Progress tickets per assignee</p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
              Unassigned active: {data.unassigned ?? 0}
            </span>
          </div>
          {data.workload?.length ? (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.workload} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Bar dataKey="count" name="Active tickets" fill={chartColors.lime} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No assigned active workload" description="Assigned Open or In Progress tickets appear here." />}
        </Card>
      </div>
    </>
  );
}
