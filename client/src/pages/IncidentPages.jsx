import { useCallback, useEffect, useState } from "react";
import { AlertOctagon, ArrowLeft, ArrowRight, Plus, ShieldAlert } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, ErrorState, Field, MajorIncidentBadge, PageHeader, SeverityBadge, TableSkeleton } from "../components/ui";
import TicketForm from "../components/TicketForm";
import TicketTable from "../components/TicketTable";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";

const severities = ["SEV-1", "SEV-2", "SEV-3", "SEV-4"];

export function IncidentsPage({ admin = false }) {
  const [incidents, setIncidents] = useState([]);
  const [summary, setSummary] = useState({ total: 0, sev1Active: 0, escalatedActive: 0, majorIncidents: [] });
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({
    severity: "",
    isMajorIncident: "",
    status: "",
    search: "",
    sortBy: "severity",
    order: "desc",
  });
  const [searchValue, setSearchValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const trimmed = searchValue.trim();
    if (trimmed === filters.search) return undefined;
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.search === trimmed ? current : { ...current, search: trimmed }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchValue, filters.search]);

  const load = useCallback(async (page = 1, activeFilters = filters) => {
    setLoading(true);
    setError("");
    try {
      const [listRes, summaryRes] = await Promise.all([
        api.get("/incidents", { params: cleanParams({ page, limit: 10, ...activeFilters }) }),
        api.get("/incidents/summary"),
      ]);
      setIncidents(listRes.data.data.tickets);
      setMeta(listRes.data.meta);
      setSummary(summaryRes.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(1); }, [load]);

  const clearFilters = () => {
    setSearchValue("");
    setFilters({ severity: "", isMajorIncident: "", status: "", search: "", sortBy: "severity", order: "desc" });
  };

  const hasActiveFilters = Boolean(filters.severity || filters.isMajorIncident || filters.status || filters.search);
  const detailBase = admin ? "/admin/tickets" : "/app/tickets";

  return (
    <>
      <PageHeader
        eyebrow={admin ? "Incident command" : "Incident center"}
        title={admin ? "Incident management" : "My incidents"}
        description={admin ? "Classify severity, declare major incidents, escalate tiers, and link related outages." : "Report technical incidents and track severity, escalation, and lifecycle updates."}
        action={!admin && (
          <Link to="/app/incidents/new" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            <Plus className="h-4 w-4" /> Report incident
          </Link>
        )}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total incidents</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">SEV-1 active</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-red-600">{summary.sev1Active || 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Major incidents</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{summary.majorIncidents?.length || 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Escalated active</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">{summary.escalatedActive || 0}</p>
        </Card>
      </div>

      {summary.majorIncidents?.length > 0 && (
        <Card className="mb-5 border-red-200 bg-red-50/75 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-red-900">
            <AlertOctagon className="h-5 w-5 text-red-600" />
            <h2 className="font-semibold">Active major incidents</h2>
          </div>
          <div className="mt-3 space-y-2">
            {summary.majorIncidents.map((incident) => (
              <Link
                key={incident._id}
                to={`${detailBase}/${incident._id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm transition hover:border-red-300"
              >
                <span className="font-semibold text-navy-950">{incident.ticketNumber} · {incident.title}</span>
                <div className="flex items-center gap-2">
                  <SeverityBadge severity={incident.severity} />
                  <MajorIncidentBadge />
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <button
            type="button"
            onClick={() => setFilters((current) => ({ ...current, severity: "" }))}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${!filters.severity ? "bg-navy-950 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            All severities
          </button>
          {severities.map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setFilters((current) => ({ ...current, severity: current.severity === sev ? "" : sev }))}
              className={`rounded-full px-3 py-1 font-mono text-xs font-semibold transition ${filters.severity === sev ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
            >
              {sev}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFilters((current) => ({ ...current, isMajorIncident: current.isMajorIncident === "true" ? "" : "true" }))}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${filters.isMajorIncident === "true" ? "bg-red-600 text-white" : "bg-red-50 text-red-700 hover:bg-red-100"}`}
          >
            <ShieldAlert className="h-3.5 w-3.5" /> Major only
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="Search incidents"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder="Ticket ID or incident title"
          />
          <Field as="select" label="Status" value={filters.status} onChange={(event) => setFilters((c) => ({ ...c, status: event.target.value }))}>
            <option value="">All statuses</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </Field>
          <Field as="select" label="Sort by" value={filters.sortBy} onChange={(event) => setFilters((c) => ({ ...c, sortBy: event.target.value }))}>
            <option value="severity">Severity (SEV-1 first)</option>
            <option value="updatedAt">Last updated</option>
            <option value="createdAt">Date created</option>
          </Field>
          <div className="flex items-end justify-between gap-2">
            <span className="pb-2 text-xs text-slate-500">{meta.total} {meta.total === 1 ? "incident" : "incidents"}</span>
            {hasActiveFilters && (
              <Button variant="secondary" onClick={clearFilters}>Clear filters</Button>
            )}
          </div>
        </div>
      </Card>

      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => load(meta.page)} /></div>}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : (
        <TicketTable
          tickets={incidents}
          admin={admin}
          emptyTitle={hasActiveFilters ? "No matching incidents" : "No incidents reported"}
          emptyDescription={hasActiveFilters ? "Try adjusting severity or status filters." : "Reported incidents will appear here with severity classification."}
          emptyAction={hasActiveFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : null}
        />
      )}
      <div className="mt-4 flex items-center justify-between">
        <p className="text-xs text-slate-500">Page {meta.page} of {Math.max(1, meta.pages)}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={loading || meta.page <= 1} onClick={() => load(meta.page - 1)}><ArrowLeft className="h-4 w-4" /> Previous</Button>
          <Button variant="secondary" disabled={loading || meta.page >= meta.pages} onClick={() => load(meta.page + 1)}>Next <ArrowRight className="h-4 w-4" /></Button>
        </div>
      </div>
    </>
  );
}

export function CreateIncidentPage() {
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const notify = useToast();

  const submit = async (payload) => {
    setSubmitting(true);
    try {
      const { data } = await api.post("/incidents", { ...payload, type: "Incident" });
      const created = data.data.ticket;
      notify(`Incident ${created.ticketNumber} (${created.severity}) reported`);
      navigate(`/app/tickets/${created._id}`);
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Report incident"
        title="Log an IT incident"
        description="Assess impact and urgency so support teams can classify severity and respond promptly."
      />
      <Card className="max-w-3xl p-5 sm:p-7">
        <TicketForm
          allowAssessment
          enableAssetSelection
          showDuplicateSuggestions
          onSubmit={submit}
          submitting={submitting}
          submitLabel="Submit incident"
        />
      </Card>
    </>
  );
}
