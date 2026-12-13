import { useCallback, useEffect, useState } from "react";
import { Button, Card, EmptyState, ErrorState, Field, PageHeader } from "../components/ui";
import api, { cleanParams, getErrorMessage } from "../services/api";

const resourceTypes = [
  ["", "All resources"],
  ["authentication", "Authentication"],
  ["ticket", "Ticket"],
  ["user", "User"],
  ["sla_policy", "SLA policy"],
  ["automation_rule", "Automation rule"],
  ["change_request", "Change request"],
  ["asset", "Asset"],
  ["duplicate_suggestion", "Duplicate suggestion"],
  ["ticket_field_config", "Ticket field configuration"],
];
const emptyFilters = { action: "", resourceType: "", actor: "", from: "", to: "" };

function timestamp(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function Snapshot({ label, value }) {
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</h4>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
        {value === null || value === undefined ? "—" : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

export default function AuditLogPage() {
  const [filtersDraft, setFiltersDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [logs, setLogs] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/admin/audit-logs", {
        params: cleanParams({ ...filters, page: nextPage, limit: 25 }),
      });
      setLogs(data.data.logs || []);
      setMeta(data.meta);
      setPage(nextPage);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(1); }, [load]);

  const applyFilters = (event) => {
    event.preventDefault();
    setFilters({ ...filtersDraft });
    setPage(1);
  };

  const clearFilters = () => {
    setFiltersDraft(emptyFilters);
    setFilters(emptyFilters);
    setPage(1);
  };

  if (loading && !logs.length && !error) {
    return (
      <>
        <PageHeader eyebrow="Administration" title="Audit log" description="Append-only records of important account and operational changes." />
        <Card className="p-6 text-sm text-slate-500">Loading audit records…</Card>
      </>
    );
  }
  if (error && !logs.length) return <ErrorState message={error} onRetry={() => load(1)} />;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Audit log"
        description="Review who changed important records and compare the recorded before/after values. Audit entries are read-only."
      />
      <Card className="mb-5 p-4">
        <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            label="Action"
            value={filtersDraft.action}
            onChange={(event) => setFiltersDraft((current) => ({ ...current, action: event.target.value }))}
            placeholder="e.g. ticket.assignment_changed"
            maxLength={100}
          />
          <Field
            as="select"
            label="Resource type"
            value={filtersDraft.resourceType}
            onChange={(event) => setFiltersDraft((current) => ({ ...current, resourceType: event.target.value }))}
          >
            {resourceTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Field>
          <Field
            label="Actor user ID"
            value={filtersDraft.actor}
            onChange={(event) => setFiltersDraft((current) => ({ ...current, actor: event.target.value }))}
            placeholder="MongoDB user ID"
          />
          <Field
            type="date"
            label="From (UTC)"
            value={filtersDraft.from}
            onChange={(event) => setFiltersDraft((current) => ({ ...current, from: event.target.value }))}
          />
          <Field
            type="date"
            label="To (UTC)"
            value={filtersDraft.to}
            onChange={(event) => setFiltersDraft((current) => ({ ...current, to: event.target.value }))}
          />
          <div className="flex items-end gap-2">
            <Button type="submit" disabled={loading}>Apply filters</Button>
            <Button variant="secondary" onClick={clearFilters}>Clear</Button>
          </div>
        </form>
      </Card>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading ? (
        <Card className="p-6 text-sm text-slate-500">Loading audit records…</Card>
      ) : logs.length ? (
        <div className="space-y-3">
          {logs.map((log) => (
            <Card key={log._id} className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <p className="break-all font-semibold text-navy-950">{log.action}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {log.resourceType} · {log.resourceId || "No resource ID"} · {timestamp(log.createdAt)}
                  </p>
                </div>
                <div className="text-left text-sm sm:text-right">
                  <p className="font-medium text-slate-800">{log.actor?.name || "System"}</p>
                  <p className="text-xs text-slate-500">{log.actor?.email || "No actor account"}</p>
                </div>
              </div>
              <details className="px-4 py-3 sm:px-5">
                <summary className="cursor-pointer text-sm font-medium text-brand-700">View before and after values</summary>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <Snapshot label="Before" value={log.before} />
                  <Snapshot label="After" value={log.after} />
                </div>
              </details>
            </Card>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <p className="text-xs text-slate-500">
              {meta.total} records · Page {meta.page} of {Math.max(1, meta.pages)}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={loading || page <= 1} onClick={() => load(page - 1)}>Previous</Button>
              <Button variant="secondary" disabled={loading || page >= meta.pages} onClick={() => load(page + 1)}>Next</Button>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          title="No audit records found"
          description="Important changes will appear here as they are made."
          action={Object.values(filters).some(Boolean) ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : null}
        />
      )}
    </>
  );
}
