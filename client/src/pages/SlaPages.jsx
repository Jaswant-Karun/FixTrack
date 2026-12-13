import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Gauge,
  History,
  PauseCircle,
  Play,
  Settings2,
  ShieldAlert,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  PriorityBadge,
  SlaBadge,
  SlaCountdown,
  TableSkeleton,
  formatDate,
  formatDurationMs,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";
import { chartColors } from "../theme";

const WEEKDAYS = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 0, label: "Sun" },
];

const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function padTwo(value) {
  return String(Number(value) || 0).padStart(2, "0");
}

function toTimeInput(hour = 9, minute = 0) {
  return `${padTwo(hour)}:${padTwo(minute)}`;
}

function parseTimeInput(value, fallbackHour, fallbackMinute) {
  if (!value || !value.includes(":")) return { hour: fallbackHour, minute: fallbackMinute };
  const [h, m] = value.split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return { hour: fallbackHour, minute: fallbackMinute };
  return { hour: Math.min(23, Math.max(0, h)), minute: Math.min(59, Math.max(0, m)) };
}

function formatMinutesLabel(minutes) {
  if (!minutes && minutes !== 0) return "—";
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function SlaManagementPage() {
  const notify = useToast();
  const [tab, setTab] = useState("overview");
  const [policies, setPolicies] = useState([]);
  const [report, setReport] = useState(null);
  const [breaches, setBreaches] = useState([]);
  const [breachMeta, setBreachMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [admins, setAdmins] = useState([]);
  const [reportFilters, setReportFilters] = useState({ createdFrom: "", createdTo: "", priority: "" });
  const [breachFilters, setBreachFilters] = useState({ search: "", priority: "", breachType: "", acknowledged: "" });
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState("");
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const loadAll = useCallback(async (page = 1, activeReportFilters = reportFilters, activeBreachFilters = breachFilters) => {
    setError("");
    try {
      const [policiesRes, reportRes, breachesRes, adminsRes] = await Promise.all([
        api.get("/sla/policies"),
        api.get("/sla/report", { params: cleanParams(activeReportFilters) }),
        api.get("/sla/breaches", { params: cleanParams({ page, limit: 10, ...activeBreachFilters }) }),
        api.get("/admin/users", { params: { role: "ADMIN", limit: 100 } }),
      ]);
      setPolicies(policiesRes.data.data.policies || []);
      setReport(reportRes.data.data);
      setBreaches(breachesRes.data.data.breaches || []);
      setBreachMeta(breachesRes.data.meta || { page: 1, pages: 1, total: 0 });
      setAdmins(adminsRes.data.data.users || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [reportFilters, breachFilters]);

  useEffect(() => {
    loadAll(1);
  }, [loadAll]);

  const runSlaSweep = async () => {
    setEvaluating(true);
    try {
      const { data } = await api.post("/sla/evaluate");
      const { evaluatedCount, warningsTriggered, breachesDetected, escalationsTriggered } = data.data;
      notify(
        `Evaluated ${evaluatedCount} active tickets: ${warningsTriggered} warnings, ${breachesDetected} breaches, ${escalationsTriggered} escalations`,
      );
      await loadAll(breachMeta.page);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setEvaluating(false);
    }
  };

  const openEditor = (policy) => {
    setEditingPolicy({
      priority: policy.priority,
      name: policy.name,
      description: policy.description || "",
      firstResponseMinutes: policy.firstResponseMinutes,
      resolutionMinutes: policy.resolutionMinutes,
      warningThresholdPercent: policy.warningThresholdPercent,
      isActive: policy.isActive !== false,
      businessHours: {
        enabled: Boolean(policy.businessHours?.enabled),
        timezone: policy.businessHours?.timezone || "UTC",
        workingDays: policy.businessHours?.workingDays?.length ? [...policy.businessHours.workingDays] : [1, 2, 3, 4, 5],
        startTime: toTimeInput(policy.businessHours?.startHour ?? 9, policy.businessHours?.startMinute ?? 0),
        endTime: toTimeInput(policy.businessHours?.endHour ?? 17, policy.businessHours?.endMinute ?? 0),
      },
      escalationRules: {
        escalateOnWarning: Boolean(policy.escalationRules?.escalateOnWarning),
        escalateOnBreach: policy.escalationRules?.escalateOnBreach !== false,
        warningEscalationLevel: Number(policy.escalationRules?.warningEscalationLevel || 1),
        breachEscalationLevel: Number(policy.escalationRules?.breachEscalationLevel || 2),
        autoAssignAdmin: policy.escalationRules?.autoAssignAdmin?._id || "",
        notifyAdmins: policy.escalationRules?.notifyAdmins !== false,
        notifyAssignee: policy.escalationRules?.notifyAssignee !== false,
      },
    });
  };

  const toggleWorkingDay = (dayNumber) => {
    setEditingPolicy((prev) => {
      const current = prev.businessHours.workingDays;
      const exists = current.includes(dayNumber);
      if (exists && current.length === 1) return prev;
      const nextDays = exists ? current.filter((d) => d !== dayNumber) : [...current, dayNumber].sort((a, b) => a - b);
      return {
        ...prev,
        businessHours: { ...prev.businessHours, workingDays: nextDays },
      };
    });
  };

  const savePolicy = async (event) => {
    event.preventDefault();
    if (!editingPolicy) return;
    setSavingPolicy(true);
    try {
      const start = parseTimeInput(editingPolicy.businessHours.startTime, 9, 0);
      const end = parseTimeInput(editingPolicy.businessHours.endTime, 17, 0);
      const payload = {
        name: editingPolicy.name.trim(),
        description: editingPolicy.description.trim(),
        firstResponseMinutes: Number(editingPolicy.firstResponseMinutes),
        resolutionMinutes: Number(editingPolicy.resolutionMinutes),
        warningThresholdPercent: Number(editingPolicy.warningThresholdPercent),
        isActive: editingPolicy.isActive,
        businessHours: {
          enabled: editingPolicy.businessHours.enabled,
          timezone: editingPolicy.businessHours.timezone.trim() || "UTC",
          workingDays: editingPolicy.businessHours.workingDays,
          startHour: start.hour,
          startMinute: start.minute,
          endHour: end.hour,
          endMinute: end.minute,
        },
        escalationRules: {
          escalateOnWarning: editingPolicy.escalationRules.escalateOnWarning,
          escalateOnBreach: editingPolicy.escalationRules.escalateOnBreach,
          warningEscalationLevel: Number(editingPolicy.escalationRules.warningEscalationLevel),
          breachEscalationLevel: Number(editingPolicy.escalationRules.breachEscalationLevel),
          autoAssignAdmin: editingPolicy.escalationRules.autoAssignAdmin || null,
          notifyAdmins: editingPolicy.escalationRules.notifyAdmins,
          notifyAssignee: editingPolicy.escalationRules.notifyAssignee,
        },
      };
      const { data } = await api.put(`/sla/policies/${editingPolicy.priority}`, payload);
      notify(`${editingPolicy.priority} SLA policy updated (${data.data.syncedTickets || 0} active tickets synced)`);
      setEditingPolicy(null);
      await loadAll(breachMeta.page);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSavingPolicy(false);
    }
  };

  const acknowledgeBreach = async (breachId) => {
    try {
      await api.patch(`/sla/breaches/${breachId}/acknowledge`);
      notify("SLA breach acknowledged");
      await loadAll(breachMeta.page);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  if (loading) return <DashboardSkeleton cards={5} />;
  if (error && !report) return <ErrorState message={error} onRetry={() => loadAll(1)} />;

  const summary = report?.summary || {};
  const priorityChartData = (report?.byPriority || []).map((row) => ({
    name: row.priority,
    Met: row.responseMet + row.resolutionMet,
    Breached: row.responseBreached + row.resolutionBreached,
  }));

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="SLA management"
        description="Configure priority targets, business hours, automated escalations, and monitor SLA compliance."
        action={
          <Button onClick={runSlaSweep} loading={evaluating} disabled={evaluating}>
            <Play className="h-4 w-4" /> Run SLA check
          </Button>
        }
      />

      {error && (
        <div className="mb-5">
          <ErrorState message={error} onRetry={() => loadAll(1)} />
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 sm:gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Overall compliance</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">
            {summary.overallComplianceRate !== null && summary.overallComplianceRate !== undefined
              ? `${summary.overallComplianceRate}%`
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary.responseMetCount + summary.resolutionMetCount} met targets
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">First response SLA</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">
            {summary.firstResponseComplianceRate !== null && summary.firstResponseComplianceRate !== undefined
              ? `${summary.firstResponseComplianceRate}%`
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Avg {summary.avgFirstResponseMinutes !== null && summary.avgFirstResponseMinutes !== undefined ? formatMinutesLabel(summary.avgFirstResponseMinutes) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Resolution SLA</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">
            {summary.resolutionComplianceRate !== null && summary.resolutionComplianceRate !== undefined
              ? `${summary.resolutionComplianceRate}%`
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Avg {summary.avgResolutionMinutes !== null && summary.avgResolutionMinutes !== undefined ? formatMinutesLabel(summary.avgResolutionMinutes) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active at-risk</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">{summary.activeAtRiskCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">{summary.activePausedCount ?? 0} currently paused</p>
        </Card>
        <Card className="col-span-2 p-4 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">Active breached</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-red-600">{summary.activeBreachedCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">{summary.unacknowledgedBreaches ?? 0} unacknowledged log(s)</p>
        </Card>
      </div>

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="SLA management sections">
        {[
          { id: "overview", label: "Performance & alerts", icon: Gauge },
          { id: "policies", label: `SLA policies (${policies.length})`, icon: Settings2 },
          { id: "breaches", label: `Breach history (${breachMeta.total})`, icon: History },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === id
                ? "bg-brand-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
              <Field
                type="date"
                label="Created from"
                value={reportFilters.createdFrom}
                onChange={(event) => setReportFilters((prev) => ({ ...prev, createdFrom: event.target.value }))}
              />
              <Field
                type="date"
                label="Created to"
                value={reportFilters.createdTo}
                onChange={(event) => setReportFilters((prev) => ({ ...prev, createdTo: event.target.value }))}
              />
              <Field
                as="select"
                label="Priority"
                value={reportFilters.priority}
                onChange={(event) => setReportFilters((prev) => ({ ...prev, priority: event.target.value }))}
              >
                <option value="">All priorities</option>
                {["Critical", "High", "Medium", "Low"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </Field>
              <Button
                variant="secondary"
                onClick={() => setReportFilters({ createdFrom: "", createdTo: "", priority: "" })}
              >
                Reset filters
              </Button>
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="min-w-0 p-5">
              <h2 className="font-semibold text-navy-950">SLA met vs breached by priority</h2>
              <p className="mt-1 text-xs text-slate-500">Measured response and resolution checkpoints</p>
              {priorityChartData.some((d) => d.Met > 0 || d.Breached > 0) ? (
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={priorityChartData} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                      <CartesianGrid stroke={chartColors.grid} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="Met" fill={chartColors.success} radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Breached" fill={chartColors.critical} radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState title="No completed SLA measurements yet" description="Metrics populate as tickets receive responses, resolve, or breach targets." />
              )}
            </Card>

            <Card className="overflow-hidden p-5">
              <h2 className="font-semibold text-navy-950">Compliance breakdown by priority</h2>
              <p className="mt-1 text-xs text-slate-500">Live target compliance across tracked priorities</p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Priority</th>
                      <th className="px-3 py-2.5">Tickets</th>
                      <th className="px-3 py-2.5">Response Met/Breach</th>
                      <th className="px-3 py-2.5">Resolution Met/Breach</th>
                      <th className="px-3 py-2.5">Compliance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(report?.byPriority || []).map((row) => (
                      <tr key={row.priority}>
                        <td className="px-3 py-3"><PriorityBadge priority={row.priority} /></td>
                        <td className="px-3 py-3 font-medium text-slate-700">{row.total}</td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          <span className="font-semibold text-emerald-700">{row.responseMet}</span> / <span className="font-semibold text-red-600">{row.responseBreached}</span>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600">
                          <span className="font-semibold text-emerald-700">{row.resolutionMet}</span> / <span className="font-semibold text-red-600">{row.resolutionBreached}</span>
                        </td>
                        <td className="px-3 py-3 font-semibold text-navy-950">
                          {row.complianceRate !== null ? `${row.complianceRate}%` : "Unavailable"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <h2 className="font-semibold text-navy-950">At-risk active tickets ({report?.atRiskTickets?.length || 0})</h2>
              </div>
              {report?.atRiskTickets?.length ? (
                <div className="mt-4 divide-y divide-slate-100">
                  {report.atRiskTickets.map((item) => (
                    <Link key={item._id} to={`/admin/tickets/${item._id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50/70">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-950">{item.title}</p>
                        <p className="text-xs text-slate-500">{item.ticketNumber} · {item.priority}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <SlaBadge status={item.slaSnapshot?.overallStatus} />
                        <SlaCountdown metric={item.slaSnapshot?.resolution} evaluatedAt={item.slaSnapshot?.evaluatedAt} compact />
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">No active tickets are approaching warning thresholds.</p>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-red-600" />
                <h2 className="font-semibold text-navy-950">Currently breached tickets ({report?.breachedTickets?.length || 0})</h2>
              </div>
              {report?.breachedTickets?.length ? (
                <div className="mt-4 divide-y divide-slate-100">
                  {report.breachedTickets.map((item) => (
                    <Link key={item._id} to={`/admin/tickets/${item._id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-red-50/40">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-950">{item.title}</p>
                        <p className="text-xs text-slate-500">{item.ticketNumber} · {item.priority}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <SlaBadge status="Breached" />
                        <SlaCountdown metric={item.slaSnapshot?.resolution} evaluatedAt={item.slaSnapshot?.evaluatedAt} compact />
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">No active tickets are currently in SLA breach.</p>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "policies" && (
        <div className="grid gap-4 md:grid-cols-2">
          {policies.map((policy) => (
            <Card key={policy.priority} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <PriorityBadge priority={policy.priority} />
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${policy.businessHours?.enabled ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-700"}`}>
                        {policy.businessHours?.enabled ? `Business hours (${policy.businessHours.timezone})` : "24/7 Calendar"}
                      </span>
                    </div>
                    <h2 className="mt-2 text-lg font-semibold text-navy-950">{policy.name}</h2>
                    {policy.description && <p className="mt-1 text-xs text-slate-500">{policy.description}</p>}
                  </div>
                  <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => openEditor(policy)}>
                    Edit policy
                  </Button>
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <dt className="text-slate-500">First response</dt>
                    <dd className="mt-1 text-sm font-semibold text-navy-950">{formatMinutesLabel(policy.firstResponseMinutes)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Resolution</dt>
                    <dd className="mt-1 text-sm font-semibold text-navy-950">{formatMinutesLabel(policy.resolutionMinutes)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Warn at</dt>
                    <dd className="mt-1 text-sm font-semibold text-amber-700">{policy.warningThresholdPercent}%</dd>
                  </div>
                </dl>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  {policy.businessHours?.enabled && (
                    <p>
                      <strong className="text-slate-800">Schedule:</strong>{" "}
                      {toTimeInput(policy.businessHours.startHour, policy.businessHours.startMinute)} –{" "}
                      {toTimeInput(policy.businessHours.endHour, policy.businessHours.endMinute)} ({policy.businessHours.timezone})
                    </p>
                  )}
                  <p>
                    <strong className="text-slate-800">Escalation:</strong>{" "}
                    {policy.escalationRules?.escalateOnWarning ? `Warn → L${policy.escalationRules.warningEscalationLevel}` : "No warn escalation"}
                    {" · "}
                    {policy.escalationRules?.escalateOnBreach ? `Breach → L${policy.escalationRules.breachEscalationLevel}` : "No breach escalation"}
                    {policy.escalationRules?.autoAssignAdmin?.name ? ` · Auto-assign ${policy.escalationRules.autoAssignAdmin.name}` : ""}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "breaches" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field
                label="Search"
                value={breachFilters.search}
                onChange={(event) => setBreachFilters((prev) => ({ ...prev, search: event.target.value }))}
                placeholder="Ticket number or title"
              />
              <Field
                as="select"
                label="Priority"
                value={breachFilters.priority}
                onChange={(event) => setBreachFilters((prev) => ({ ...prev, priority: event.target.value }))}
              >
                <option value="">All priorities</option>
                {["Critical", "High", "Medium", "Low"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </Field>
              <Field
                as="select"
                label="Breach type"
                value={breachFilters.breachType}
                onChange={(event) => setBreachFilters((prev) => ({ ...prev, breachType: event.target.value }))}
              >
                <option value="">All types</option>
                <option value="First Response">First Response</option>
                <option value="Resolution">Resolution</option>
              </Field>
              <Field
                as="select"
                label="Status"
                value={breachFilters.acknowledged}
                onChange={(event) => setBreachFilters((prev) => ({ ...prev, acknowledged: event.target.value }))}
              >
                <option value="">All</option>
                <option value="false">Unacknowledged</option>
                <option value="true">Acknowledged</option>
              </Field>
            </div>
          </Card>

          {breaches.length ? (
            <Card className="overflow-hidden">
              <div className="divide-y divide-slate-100 md:hidden">
                {breaches.map((breach) => (
                  <div key={breach._id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/admin/tickets/${breach.ticket}`} className="font-semibold text-brand-700 hover:underline">
                        {breach.ticketNumber} · {breach.ticketTitle}
                      </Link>
                      <PriorityBadge priority={breach.priority} />
                    </div>
                    <p className="text-xs text-slate-600">
                      {breach.breachType} breach · Overdue {formatMinutesLabel(breach.overdueMinutes)} · {formatDate(breach.breachedAt)}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-slate-500">
                        {breach.escalationTriggered ? `Escalated L${breach.escalationLevel}` : "No escalation"}
                      </span>
                      {breach.acknowledged ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledged
                        </span>
                      ) : (
                        <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" onClick={() => acknowledgeBreach(breach._id)}>
                          Acknowledge
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Ticket</th>
                      <th className="px-5 py-3.5">Type</th>
                      <th className="px-5 py-3.5">Priority</th>
                      <th className="px-5 py-3.5">Due / Breached</th>
                      <th className="px-5 py-3.5">Overdue</th>
                      <th className="px-5 py-3.5">Escalation</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {breaches.map((breach) => (
                      <tr key={breach._id} className="hover:bg-slate-50/70">
                        <td className="max-w-[16rem] px-5 py-4">
                          <Link to={`/admin/tickets/${breach.ticket}`} className="block truncate font-semibold text-brand-700 hover:underline">
                            {breach.ticketNumber}
                          </Link>
                          <p className="truncate text-xs text-slate-500">{breach.ticketTitle}</p>
                        </td>
                        <td className="px-5 py-4 font-medium text-slate-700">{breach.breachType}</td>
                        <td className="px-5 py-4"><PriorityBadge priority={breach.priority} /></td>
                        <td className="px-5 py-4 text-xs text-slate-600">
                          <p>Due: {new Date(breach.dueAt).toLocaleString()}</p>
                          <p className="text-red-700">Breached: {new Date(breach.breachedAt).toLocaleString()}</p>
                        </td>
                        <td className="px-5 py-4 font-semibold text-red-700">{formatMinutesLabel(breach.overdueMinutes)}</td>
                        <td className="px-5 py-4 text-xs text-slate-600">
                          {breach.escalationTriggered ? `Escalated to L${breach.escalationLevel}` : "—"}
                        </td>
                        <td className="px-5 py-4 text-right">
                          {breach.acknowledged ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledged
                            </span>
                          ) : (
                            <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" onClick={() => acknowledgeBreach(breach._id)}>
                              Acknowledge
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <Card>
              <EmptyState title="No SLA breaches recorded" description="Breach history will appear here if any response or resolution target is missed." />
            </Card>
          )}
        </div>
      )}

      {editingPolicy && (
        <Modal
          title={`Configure ${editingPolicy.priority} SLA policy`}
          onClose={() => !savingPolicy && setEditingPolicy(null)}
          disableClose={savingPolicy}
        >
          <form onSubmit={savePolicy} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
            <Field
              label="Policy name"
              value={editingPolicy.name}
              onChange={(event) => setEditingPolicy((prev) => ({ ...prev, name: event.target.value }))}
              minLength={3}
              maxLength={80}
              required
            />
            <Field
              label="Description"
              value={editingPolicy.description}
              onChange={(event) => setEditingPolicy((prev) => ({ ...prev, description: event.target.value }))}
              maxLength={300}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field
                type="number"
                min={1}
                max={43200}
                label="First response (min)"
                value={editingPolicy.firstResponseMinutes}
                onChange={(event) => setEditingPolicy((prev) => ({ ...prev, firstResponseMinutes: event.target.value }))}
                required
              />
              <Field
                type="number"
                min={1}
                max={129600}
                label="Resolution (min)"
                value={editingPolicy.resolutionMinutes}
                onChange={(event) => setEditingPolicy((prev) => ({ ...prev, resolutionMinutes: event.target.value }))}
                required
              />
              <Field
                type="number"
                min={50}
                max={99}
                label="Warn threshold (%)"
                value={editingPolicy.warningThresholdPercent}
                onChange={(event) => setEditingPolicy((prev) => ({ ...prev, warningThresholdPercent: event.target.value }))}
                required
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-navy-950">
                <input
                  type="checkbox"
                  checked={editingPolicy.businessHours.enabled}
                  onChange={(event) =>
                    setEditingPolicy((prev) => ({
                      ...prev,
                      businessHours: { ...prev.businessHours, enabled: event.target.checked },
                    }))
                  }
                />
                Enforce business hours schedule (pause outside working hours)
              </label>

              {editingPolicy.businessHours.enabled && (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field
                      as="select"
                      label="Time zone"
                      value={COMMON_TIMEZONES.includes(editingPolicy.businessHours.timezone) ? editingPolicy.businessHours.timezone : ""}
                      onChange={(event) => {
                        if (event.target.value) {
                          setEditingPolicy((prev) => ({
                            ...prev,
                            businessHours: { ...prev.businessHours, timezone: event.target.value },
                          }));
                        }
                      }}
                    >
                      <option value="">Custom IANA zone</option>
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>{tz}</option>
                      ))}
                    </Field>
                    <Field
                      type="time"
                      label="Start time"
                      value={editingPolicy.businessHours.startTime}
                      onChange={(event) =>
                        setEditingPolicy((prev) => ({
                          ...prev,
                          businessHours: { ...prev.businessHours, startTime: event.target.value },
                        }))
                      }
                    />
                    <Field
                      type="time"
                      label="End time"
                      value={editingPolicy.businessHours.endTime}
                      onChange={(event) =>
                        setEditingPolicy((prev) => ({
                          ...prev,
                          businessHours: { ...prev.businessHours, endTime: event.target.value },
                        }))
                      }
                    />
                  </div>
                  <Field
                    label="IANA Time zone identifier"
                    value={editingPolicy.businessHours.timezone}
                    onChange={(event) =>
                      setEditingPolicy((prev) => ({
                        ...prev,
                        businessHours: { ...prev.businessHours, timezone: event.target.value },
                      }))
                    }
                    placeholder="UTC, America/New_York, Asia/Kolkata..."
                  />
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-600">Working days</span>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map(({ day, label }) => {
                        const active = editingPolicy.businessHours.workingDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => toggleWorkingDay(day)}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                              active ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-sm font-semibold text-navy-950">Escalation rules</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={editingPolicy.escalationRules.escalateOnWarning}
                    onChange={(event) =>
                      setEditingPolicy((prev) => ({
                        ...prev,
                        escalationRules: { ...prev.escalationRules, escalateOnWarning: event.target.checked },
                      }))
                    }
                  />
                  Auto-escalate on warning
                </label>
                <Field
                  as="select"
                  label="Warning level"
                  value={editingPolicy.escalationRules.warningEscalationLevel}
                  onChange={(event) =>
                    setEditingPolicy((prev) => ({
                      ...prev,
                      escalationRules: { ...prev.escalationRules, warningEscalationLevel: Number(event.target.value) },
                    }))
                  }
                >
                  <option value={1}>Level 1 · Specialist</option>
                  <option value={2}>Level 2 · Engineering</option>
                  <option value={3}>Level 3 · Incident Bridge</option>
                </Field>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={editingPolicy.escalationRules.escalateOnBreach}
                    onChange={(event) =>
                      setEditingPolicy((prev) => ({
                        ...prev,
                        escalationRules: { ...prev.escalationRules, escalateOnBreach: event.target.checked },
                      }))
                    }
                  />
                  Auto-escalate on breach
                </label>
                <Field
                  as="select"
                  label="Breach level"
                  value={editingPolicy.escalationRules.breachEscalationLevel}
                  onChange={(event) =>
                    setEditingPolicy((prev) => ({
                      ...prev,
                      escalationRules: { ...prev.escalationRules, breachEscalationLevel: Number(event.target.value) },
                    }))
                  }
                >
                  <option value={1}>Level 1 · Specialist</option>
                  <option value={2}>Level 2 · Engineering</option>
                  <option value={3}>Level 3 · Incident Bridge</option>
                </Field>
              </div>
              <Field
                as="select"
                label="Auto-assign admin on escalation (if unassigned)"
                value={editingPolicy.escalationRules.autoAssignAdmin}
                onChange={(event) =>
                  setEditingPolicy((prev) => ({
                    ...prev,
                    escalationRules: { ...prev.escalationRules, autoAssignAdmin: event.target.value },
                  }))
                }
              >
                <option value="">Keep current assignment</option>
                {admins.map((admin) => (
                  <option key={admin._id} value={admin._id}>{admin.name}</option>
                ))}
              </Field>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setEditingPolicy(null)} disabled={savingPolicy}>
                Cancel
              </Button>
              <Button type="submit" loading={savingPolicy} disabled={savingPolicy}>
                Save policy
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
