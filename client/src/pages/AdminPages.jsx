import { useCallback, useEffect, useState } from "react";
import { Button, Card, ConfirmDialog, DashboardSkeleton, EmptyState, ErrorState, Field, PageHeader, TableSkeleton, formatDate } from "../components/ui";
import api, { cleanParams, getErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import {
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

const colors = ["#3978e8", "#f59e0b", "#10b981", "#94a3b8", "#ef4444"];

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

  return (
    <>
      <PageHeader eyebrow="Administration" title="People" description="Review FixTrack accounts and manage administrator access." />
      <Card className="mb-4 p-4">
        <form onSubmit={search} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <Field label="Search people" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Name or email address" />
          <Field as="select" label="Role" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">All roles</option><option value="USER">Member</option><option value="ADMIN">Administrator</option>
          </Field>
          <Button type="submit">Apply filters</Button>
        </form>
        <p className="mt-3 text-xs text-slate-500">{meta.total} accounts</p>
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
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${person.role === "ADMIN" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>
                    {person.role === "ADMIN" ? "Administrator" : "Member"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    {person.ticketCount ?? 0} {person.ticketCount === 1 ? "ticket" : "tickets"} · Joined {formatDate(person.createdAt)}
                  </span>
                  <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setPending({ user: person, role: person.role === "ADMIN" ? "USER" : "ADMIN" })}>
                    {person.role === "ADMIN" ? "Remove admin" : "Make administrator"}
                  </Button>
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
                    <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${person.role === "ADMIN" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>{person.role === "ADMIN" ? "Administrator" : "Member"}</span></td>
                    <td className="px-5 py-4 font-medium text-slate-700">{person.ticketCount ?? 0}</td>
                    <td className="px-5 py-4 text-slate-500">{formatDate(person.createdAt)}</td>
                    <td className="px-5 py-4">
                      <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => setPending({ user: person, role: person.role === "ADMIN" ? "USER" : "ADMIN" })}>
                        {person.role === "ADMIN" ? "Remove admin" : "Make administrator"}
                      </Button>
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
          title={pending.role === "ADMIN" ? "Grant administrator access?" : "Remove administrator access?"}
          description={pending.role === "ADMIN" ? `${pending.user.name} will be able to manage tickets, people, and analytics.` : `${pending.user.name} will lose access to administrator tools.`}
          confirmLabel={pending.role === "ADMIN" ? "Grant access" : "Remove access"}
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
  const load = useCallback(async () => {
    setError("");
    try {
      const response = await api.get("/admin/analytics");
      setData(response.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <DashboardSkeleton cards={3} />;

  return (
    <>
      <PageHeader eyebrow="Administration" title="Analytics" description="Ticket trends and distributions calculated from FixTrack records." />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={load} /></div>}
      <div className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]">
        <Card className="p-5">
          <h2 className="font-semibold text-navy-950">Tickets created per day</h2>
          <p className="mt-1 text-xs text-slate-500">Last 30 days · actual ticket creation counts</p>
          {data.ticketsByDay.length ? (
            <div className="mt-5 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.ticketsByDay} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke="#eef2f7" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" name="Tickets" stroke="#3978e8" strokeWidth={3} dot={{ fill: "#3978e8", r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No tickets in the last 30 days" description="Daily ticket trends will appear when requests are created." />}
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold text-navy-950">Priority distribution</h2>
          <p className="mt-1 text-xs text-slate-500">All tickets by recorded priority</p>
          {data.priorities.length ? (
            <div className="mt-3 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.priorities} dataKey="value" nameKey="name" innerRadius={55} outerRadius={92} paddingAngle={3}>
                    {data.priorities.map((entry, index) => <Cell key={entry.name} fill={colors[index % colors.length]} />)}
                  </Pie>
                  <Tooltip /><Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No priority data yet" description="Priority breakdown will appear after tickets are created." />}
        </Card>
      </div>
      <Card className="mt-5 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-navy-950">Status totals</h2>
          <p className="mt-1 text-xs text-slate-500">Current ticket counts grouped by status</p>
        </div>
        {data.statuses.length ? (
          <div className="grid divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5">
            {data.statuses.map((item) => (
              <div key={item.name} className="px-5 py-5 sm:border-r sm:border-slate-100">
                <p className="text-xs font-medium text-slate-500">{item.name}</p>
                <p className="mt-2 text-2xl font-semibold text-navy-950">{item.value}</p>
              </div>
            ))}
          </div>
        ) : <EmptyState title="No ticket status data" description="There is nothing to report yet." />}
      </Card>
    </>
  );
}
