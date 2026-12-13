import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button, Card, EmptyState, ErrorState, Field, PageHeader, TableSkeleton } from "../components/ui";
import api, { cleanParams, getErrorMessage } from "../services/api";
import { chartColors } from "../theme";

function displayMonth(month) {
  return new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function StarRating({ rating }) {
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`h-3.5 w-3.5 ${value <= rating ? "text-amber-500" : "text-slate-200"}`}
          fill={value <= rating ? "currentColor" : "none"}
          aria-hidden="true"
        />
      ))}
      <span className="ml-1 text-xs font-semibold text-slate-700">{rating}</span>
    </span>
  );
}

export default function FeedbackPage() {
  const [data, setData] = useState(null);
  const [agents, setAgents] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [draftFilters, setDraftFilters] = useState({ from: "", to: "", agent: "" });
  const [filters, setFilters] = useState({ from: "", to: "", agent: "" });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [feedbackResponse, agentsResponse] = await Promise.all([
        api.get("/admin/feedback", {
          params: cleanParams({ ...filters, page, limit: 20 }),
        }),
        api.get("/admin/users", { params: { role: "AGENT", limit: 100 } }),
      ]);
      setData(feedbackResponse.data.data);
      setMeta(feedbackResponse.data.meta || { page: 1, pages: 1, total: 0 });
      setAgents(agentsResponse.data.data.users || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const applyFilters = (event) => {
    event.preventDefault();
    setPage(1);
    setFilters({ ...draftFilters });
  };

  const clearFilters = () => {
    const empty = { from: "", to: "", agent: "" };
    setDraftFilters(empty);
    setFilters(empty);
    setPage(1);
  };

  if (loading && !data) return <TableSkeleton rows={8} />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;

  const summary = data?.summary || { count: 0, averageRating: null };
  const trends = (data?.trends || []).map((item) => ({
    ...item,
    monthLabel: displayMonth(item.month),
  }));
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Customer feedback"
        description="Resolution ratings, comments, and agent satisfaction based on feedback submitted for real tickets."
      />
      <Card className="mb-5 p-4">
        <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr_auto_auto] lg:items-end">
          <Field
            type="date"
            label="Submitted from"
            value={draftFilters.from}
            onChange={(event) => setDraftFilters((current) => ({ ...current, from: event.target.value }))}
          />
          <Field
            type="date"
            label="Submitted to"
            value={draftFilters.to}
            onChange={(event) => setDraftFilters((current) => ({ ...current, to: event.target.value }))}
          />
          <Field
            as="select"
            label="Agent"
            value={draftFilters.agent}
            onChange={(event) => setDraftFilters((current) => ({ ...current, agent: event.target.value }))}
          >
            <option value="">All agents</option>
            {agents.map((agent) => <option key={agent._id} value={agent._id}>{agent.name}</option>)}
          </Field>
          <Button type="submit">Apply filters</Button>
          {hasFilters && <Button type="button" variant="secondary" onClick={clearFilters}>Clear</Button>}
        </form>
      </Card>
      {error && <div className="mb-4"><ErrorState message={error} onRetry={load} /></div>}

      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <p className="text-sm font-medium text-slate-500">Average satisfaction</p>
          <p className={`mt-2 text-3xl font-semibold tracking-tight ${summary.averageRating === null ? "text-slate-400" : "text-navy-950"}`}>
            {summary.averageRating === null ? "No ratings yet" : `${summary.averageRating} / 5`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary.count ? `Based on ${summary.count} submitted ${summary.count === 1 ? "rating" : "ratings"}` : "Ratings will appear when customers submit ticket feedback."}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-sm font-medium text-slate-500">Feedback responses</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-navy-950">{summary.count}</p>
          <p className="mt-1 text-xs text-slate-500">Unique resolved tickets with submitted feedback</p>
        </Card>
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Satisfaction trend</h2>
          <p className="mt-1 text-xs text-slate-500">Monthly average and response count from submitted feedback</p>
          {trends.length ? (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="rating" domain={[0, 5]} allowDecimals tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="count" orientation="right" allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip />
                  <Line yAxisId="rating" type="monotone" dataKey="averageRating" name="Average rating" stroke={chartColors.info} strokeWidth={3} dot={{ fill: chartColors.info, r: 3 }} />
                  <Line yAxisId="count" type="monotone" dataKey="count" name="Responses" stroke={chartColors.success} strokeWidth={2} dot={{ fill: chartColors.success, r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No feedback trend yet" description="Monthly satisfaction appears after customers submit feedback." />}
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-semibold text-navy-950">Rating distribution</h2>
          <p className="mt-1 text-xs text-slate-500">Counts for ratings present in the selected results</p>
          {data?.distribution?.length ? (
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.distribution} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                  <CartesianGrid stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="rating" tickFormatter={(value) => `${value} star${value === 1 ? "" : "s"}`} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Responses" radius={[6, 6, 0, 0]}>
                    {data.distribution.map((item) => <Cell key={item.rating} fill={chartColors.rating[item.rating - 1]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No ratings to display" description="A rating distribution will appear once feedback is submitted." />}
        </Card>
      </div>

      <Card className="mb-5 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-navy-950">Agent satisfaction</h2>
          <p className="mt-1 text-xs text-slate-500">Only agents linked to submitted ticket feedback are shown.</p>
        </div>
        {data?.agentReports?.length ? (
          <div className="divide-y divide-slate-100">
            {data.agentReports.map((report) => (
              <div key={report.agent._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="font-medium text-slate-800">{report.agent.name}</p>
                  <p className="text-xs text-slate-500">{report.count} {report.count === 1 ? "response" : "responses"}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StarRating rating={report.averageRating} />
                  <span className="font-semibold tabular-nums text-navy-950">{report.averageRating} / 5</span>
                </div>
              </div>
            ))}
          </div>
        ) : <div className="p-5"><EmptyState title="No agent ratings yet" description="Agent satisfaction is shown only when feedback exists for an assigned agent." /></div>}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-navy-950">Recent responses</h2>
              <p className="mt-1 text-xs text-slate-500">{meta.total} saved {meta.total === 1 ? "response" : "responses"}</p>
            </div>
          </div>
        </div>
        {data?.feedback?.length ? (
          <>
            <div className="divide-y divide-slate-100">
              {data.feedback.map((item) => (
                <article key={item._id} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(12rem,1fr)_minmax(10rem,0.8fr)_minmax(12rem,1.3fr)_auto] md:items-start">
                  <div className="min-w-0">
                    {item.ticket ? (
                      <Link to={`/admin/tickets/${item.ticket._id}`} className="font-medium text-brand-700 hover:underline">
                        {item.ticket.ticketNumber} · {item.ticket.title}
                      </Link>
                    ) : <p className="font-medium text-slate-600">Ticket unavailable</p>}
                    <p className="mt-1 text-xs text-slate-500">From {item.submittedBy?.name || "Unknown customer"}</p>
                  </div>
                  <div>
                    <StarRating rating={item.rating} />
                    <p className="mt-1 text-xs text-slate-500">Agent: {item.agent?.name || "Unassigned"}</p>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-600">{item.comment || "No written comment"}</p>
                  <time className="text-xs text-slate-400" dateTime={item.submittedAt}>{new Date(item.submittedAt).toLocaleString()}</time>
                </article>
              ))}
            </div>
            {meta.pages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
                <p className="text-xs text-slate-500">Page {meta.page} of {meta.pages}</p>
                <div className="flex gap-2">
                  <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button>
                  <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" disabled={page >= meta.pages || loading} onClick={() => setPage((current) => current + 1)}>Next</Button>
                </div>
              </div>
            )}
          </>
        ) : <div className="p-5"><EmptyState title="No feedback received" description="Submitted customer ratings and comments will appear here." /></div>}
      </Card>
    </>
  );
}
