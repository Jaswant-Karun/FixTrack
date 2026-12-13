import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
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
import {
  Button,
  Card,
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
} from "../components/ui";
import api, { cleanParams, getErrorMessage } from "../services/api";
import { chartColors } from "../theme";
const emptyFilters = {
  from: "",
  to: "",
  category: "",
  priority: "",
  status: "",
  type: "",
  teamId: "",
  agentId: "",
  assetType: "",
  assetStatus: "",
};

function displayMetric(value, suffix = "") {
  return value === null || value === undefined ? "Unavailable" : `${value}${suffix}`;
}

function ReportPanel({ id, title, description, downloading, onExport, children }) {
  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-semibold text-navy-950">{title}</h2>
          <p className="mt-1 text-xs text-slate-500">{description}</p>
        </div>
        <Button
          variant="secondary"
          className="min-h-8 px-3 py-1 text-xs"
          disabled={Boolean(downloading)}
          loading={downloading === id}
          onClick={() => onExport(id)}
        >
          <Download className="h-3.5 w-3.5" />
          {downloading === id ? "Preparing CSV" : "Export CSV"}
        </Button>
      </div>
      <div className="p-5">{children}</div>
    </Card>
  );
}

function ChartEmpty({ title, description }) {
  return <EmptyState title={title} description={description} />;
}

async function exportErrorMessage(error) {
  const body = error.response?.data;
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    try {
      const parsed = JSON.parse(await body.text());
      return parsed.error?.message || getErrorMessage(error);
    } catch {
      return getErrorMessage(error);
    }
  }
  return getErrorMessage(error);
}

export default function ReportingPage() {
  const [data, setData] = useState(null);
  const [draftFilters, setDraftFilters] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [downloading, setDownloading] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/admin/reports", { params: cleanParams(filters) });
      setData(response.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { loadReports(); }, [loadReports]);

  const applyFilters = (event) => {
    event.preventDefault();
    setFilters({ ...draftFilters });
  };

  const clearFilters = () => {
    setDraftFilters(emptyFilters);
    setFilters(emptyFilters);
  };

  const exportCsv = async (report) => {
    setDownloading(report);
    setExportError("");
    try {
      const response = await api.get("/admin/reports/export", {
        params: cleanParams({ ...filters, report }),
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `fixtrack-${report}-${filters.from || "all"}-${filters.to || "all"}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setExportError(await exportErrorMessage(requestError));
    } finally {
      setDownloading("");
    }
  };

  if (loading && !data) return <DashboardSkeleton cards={7} />;
  if (error && !data) return <ErrorState message={error} onRetry={loadReports} />;

  const summary = data?.summary || {};
  const options = data?.options || {};
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Advanced reports"
        description="Operational reporting generated from live ticket, SLA, feedback, team, agent, and asset records."
      />
      <Card className="mb-5 p-4">
        <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            type="date"
            label="From (UTC)"
            value={draftFilters.from}
            onChange={(event) => setDraftFilters((current) => ({ ...current, from: event.target.value }))}
          />
          <Field
            type="date"
            label="To (UTC)"
            value={draftFilters.to}
            onChange={(event) => setDraftFilters((current) => ({ ...current, to: event.target.value }))}
          />
          <Field
            as="select"
            label="Category"
            value={draftFilters.category}
            onChange={(event) => setDraftFilters((current) => ({ ...current, category: event.target.value }))}
          >
            <option value="">All categories</option>
            {(options.categories || []).map((category) => <option key={category} value={category}>{category}</option>)}
          </Field>
          <Field
            as="select"
            label="Priority"
            value={draftFilters.priority}
            onChange={(event) => setDraftFilters((current) => ({ ...current, priority: event.target.value }))}
          >
            <option value="">All priorities</option>
            {(options.priorities || []).map((priority) => <option key={priority} value={priority}>{priority}</option>)}
          </Field>
          <Field
            as="select"
            label="Status"
            value={draftFilters.status}
            onChange={(event) => setDraftFilters((current) => ({ ...current, status: event.target.value }))}
          >
            <option value="">All statuses</option>
            {(options.statuses || []).map((status) => <option key={status} value={status}>{status}</option>)}
          </Field>
          <Field
            as="select"
            label="Ticket type"
            value={draftFilters.type}
            onChange={(event) => setDraftFilters((current) => ({ ...current, type: event.target.value }))}
          >
            <option value="">All ticket types</option>
            {(options.ticketTypes || []).map((type) => <option key={type} value={type}>{type}</option>)}
          </Field>
          <Field
            as="select"
            label="Team"
            value={draftFilters.teamId}
            onChange={(event) => setDraftFilters((current) => ({ ...current, teamId: event.target.value }))}
          >
            <option value="">All teams</option>
            {(options.teams || []).map((team) => <option key={team._id} value={team._id}>{team.name}</option>)}
          </Field>
          <Field
            as="select"
            label="Agent"
            value={draftFilters.agentId}
            onChange={(event) => setDraftFilters((current) => ({ ...current, agentId: event.target.value }))}
          >
            <option value="">All agents</option>
            {(options.agents || []).map((agent) => <option key={agent._id} value={agent._id}>{agent.name}</option>)}
          </Field>
          <Field
            as="select"
            label="Asset type"
            value={draftFilters.assetType}
            onChange={(event) => setDraftFilters((current) => ({ ...current, assetType: event.target.value }))}
          >
            <option value="">All asset types</option>
            {(options.assetTypes || []).map((type) => <option key={type} value={type}>{type}</option>)}
          </Field>
          <Field
            as="select"
            label="Asset status"
            value={draftFilters.assetStatus}
            onChange={(event) => setDraftFilters((current) => ({ ...current, assetStatus: event.target.value }))}
          >
            <option value="">All asset statuses</option>
            {(options.assetStatuses || []).map((status) => <option key={status} value={status}>{status}</option>)}
          </Field>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <Button type="submit" loading={loading} disabled={loading}>Generate reports</Button>
            {hasFilters && <Button type="button" variant="secondary" disabled={loading} onClick={clearFilters}>Clear filters</Button>}
            <p className="self-center text-xs text-slate-500">Ticket measures use ticket creation dates, resolution uses resolution dates, feedback uses submission dates, and inventory uses record creation dates.</p>
          </div>
        </form>
      </Card>
      {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {exportError && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{exportError}</div>}
      {loading && data && <p className="mb-4 text-sm text-slate-500" role="status">Refreshing reports…</p>}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {[
          ["Tickets created", summary.ticketsCreated],
          ["Tickets resolved", summary.ticketsResolved],
          ["Active workload", summary.activeTickets],
          ["Avg resolution", displayMetric(summary.averageResolutionHours, " hrs")],
          ["SLA compliance", displayMetric(summary.slaComplianceRate, "%")],
          ["Customer satisfaction", displayMetric(summary.averageSatisfaction, " / 5")],
          ["Assets tracked", summary.assetsTracked],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-xl font-semibold tabular-nums tracking-tight text-navy-950">{value ?? 0}</p>
            {label === "SLA compliance" && <p className="mt-1 text-[11px] text-slate-400">{summary.slaMeasuredOutcomes || 0} recorded outcomes</p>}
            {label === "Customer satisfaction" && <p className="mt-1 text-[11px] text-slate-400">{summary.satisfactionResponses || 0} responses</p>}
          </Card>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <ReportPanel
          id="ticket-volume"
          title="Ticket volume"
          description="Tickets created in each period (UTC)."
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.ticketVolume?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.ticketVolume} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Line type="monotone" dataKey="count" name="Tickets" stroke={chartColors.info} strokeWidth={3} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No ticket volume" description="There are no ticket records for these filters." />}
        </ReportPanel>

        <ReportPanel
          id="resolution-performance"
          title="Resolution performance"
          description={`Average elapsed time for ${data?.resolutionPerformance?.summary?.count || 0} tickets resolved in the selected period.`}
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.resolutionPerformance?.trend?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.resolutionPerformance.trend} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="hours" allowDecimals tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="count" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Line yAxisId="hours" type="monotone" dataKey="averageHours" name="Average hours" stroke={chartColors.success} strokeWidth={3} dot={{ r: 3 }} />
                  <Line yAxisId="count" type="monotone" dataKey="count" name="Resolved tickets" stroke={chartColors.info} strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No resolution data" description="Resolved tickets with valid timestamps will appear here." />}
        </ReportPanel>

        <ReportPanel
          id="sla-compliance"
          title="SLA compliance"
          description={`Pass rate across recorded first-response and resolution outcomes (${data?.slaCompliance?.summary?.measured || 0} measurements). Unmeasured targets are excluded.`}
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.slaCompliance?.summary?.measured > 0 && data?.slaCompliance?.byPriority?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.slaCompliance.byPriority} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="priority" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip formatter={(value) => value === null ? "Unavailable" : `${value}%`} /><Legend />
                  <Bar dataKey="responseCompliance" name="First response" fill={chartColors.info} />
                  <Bar dataKey="resolutionCompliance" name="Resolution" fill={chartColors.success} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No measured SLA outcomes" description="SLA compliance appears after response or resolution outcomes are recorded." />}
        </ReportPanel>

        <ReportPanel
          id="priority-distribution"
          title="Priority distribution"
          description="Ticket counts by priority from matching ticket records."
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.priorityDistribution?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.priorityDistribution} dataKey="count" nameKey="priority" innerRadius={55} outerRadius={95} paddingAngle={3}>
                    {data.priorityDistribution.map((item, index) => <Cell key={item.priority} fill={chartColors.series[index % chartColors.series.length]} />)}
                  </Pie>
                  <Tooltip /><Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No priority data" description="Priority counts appear when matching tickets exist." />}
        </ReportPanel>

        <ReportPanel
          id="category-distribution"
          title="Category distribution"
          description="Ticket counts by support category."
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.categoryDistribution?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.categoryDistribution} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Tickets" fill={chartColors.info} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No category data" description="Category counts appear when matching tickets exist." />}
        </ReportPanel>

        <ReportPanel
          id="team-workload"
          title="Team workload"
          description="Current open and in-progress tickets created in the selected window."
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.teamWorkload?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr><th className="pb-2 font-medium">Team</th><th className="pb-2 font-medium">Active</th><th className="pb-2 font-medium">Open</th><th className="pb-2 font-medium">In progress</th><th className="pb-2 font-medium">Critical</th><th className="pb-2 font-medium">SLA breached</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.teamWorkload.map((team) => (
                    <tr key={team.teamId}>
                      <td className="py-2.5 font-medium text-slate-800">{team.teamName}</td>
                      <td className="py-2.5 tabular-nums">{team.activeTickets}</td>
                      <td className="py-2.5 tabular-nums">{team.open}</td>
                      <td className="py-2.5 tabular-nums">{team.inProgress}</td>
                      <td className="py-2.5 tabular-nums">{team.criticalActive}</td>
                      <td className="py-2.5 tabular-nums">{team.slaBreachedActive}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <ChartEmpty title="No active team workload" description="Teams appear when their matching tickets are open or in progress." />}
        </ReportPanel>

        <ReportPanel
          id="agent-workload"
          title="Agent workload"
          description="Active tickets assigned to support agents and administrators."
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.agentWorkload?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr><th className="pb-2 font-medium">Assignee</th><th className="pb-2 font-medium">Role</th><th className="pb-2 font-medium">Active</th><th className="pb-2 font-medium">Open</th><th className="pb-2 font-medium">In progress</th><th className="pb-2 font-medium">SLA breached</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.agentWorkload.map((agent) => (
                    <tr key={agent.agentId}>
                      <td className="py-2.5 font-medium text-slate-800">{agent.agentName}</td>
                      <td className="py-2.5 text-xs text-slate-500">{agent.role}</td>
                      <td className="py-2.5 tabular-nums">{agent.activeTickets}</td>
                      <td className="py-2.5 tabular-nums">{agent.open}</td>
                      <td className="py-2.5 tabular-nums">{agent.inProgress}</td>
                      <td className="py-2.5 tabular-nums">{agent.slaBreachedActive}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <ChartEmpty title="No active agent workload" description="Assigned active tickets appear here." />}
        </ReportPanel>

        <ReportPanel
          id="customer-satisfaction"
          title="Customer satisfaction"
          description={`Actual responses only · ${data?.customerSatisfaction?.summary?.count || 0} ratings · average ${displayMetric(data?.customerSatisfaction?.summary?.averageRating, " / 5")}.`}
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.customerSatisfaction?.trend?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.customerSatisfaction.trend} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 5]} allowDecimals tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Line type="monotone" dataKey="averageRating" name="Average rating" stroke={chartColors.warning} strokeWidth={3} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No customer ratings" description="Satisfaction trends appear when feedback is submitted." />}
          {data?.customerSatisfaction?.distribution?.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {data.customerSatisfaction.distribution.map((item) => (
                <span key={item.rating} className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                  {item.rating} star{item.rating === 1 ? "" : "s"} · {item.count}
                </span>
              ))}
            </div>
          )}
        </ReportPanel>

        <ReportPanel
          id="incident-trends"
          title="Incident trends"
          description="Incidents created by period, including records currently flagged as major incidents."
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.incidentTrends?.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.incidentTrends} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip /><Legend />
                  <Line type="monotone" dataKey="incidents" name="Incidents" stroke={chartColors.info} strokeWidth={3} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="majorIncidents" name="Major incidents" stroke={chartColors.critical} strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty title="No incident trends" description="Incident records appear when matching incidents exist." />}
        </ReportPanel>

        <ReportPanel
          id="asset-inventory"
          title="Asset inventory"
          description={`${data?.assetInventory?.total || 0} real asset records in the selected creation window.`}
          downloading={downloading}
          onExport={exportCsv}
        >
          {data?.assetInventory?.byType?.length || data?.assetInventory?.byStatus?.length ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">By type</h3>
                <div className="space-y-2">
                  {data.assetInventory.byType.map((item) => (
                    <div key={item.assetType} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-600">{item.assetType}</span><span className="font-semibold tabular-nums text-navy-950">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">By status</h3>
                <div className="space-y-2">
                  {data.assetInventory.byStatus.map((item, index) => (
                    <div key={item.status} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: chartColors.series[index % chartColors.series.length] }} />{item.status}</span>
                      <span className="font-semibold tabular-nums text-navy-950">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : <ChartEmpty title="No assets found" description="Assets matching these date and inventory filters will appear here." />}
        </ReportPanel>
      </div>
    </>
  );
}
