import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Link2,
  Plus,
  Search,
  ShieldCheck,
  Unlink,
  X,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  TableSkeleton,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";

const changeTypes = ["Standard", "Normal", "Emergency"];
const statuses = [
  "Submitted",
  "Under Review",
  "Approved",
  "Rejected",
  "Scheduled",
  "Implementing",
  "Post-Implementation Review",
  "Successful",
  "Failed",
];

function ChangeStatus({ status }) {
  const styles = {
    Submitted: "bg-blue-50 text-blue-700",
    "Under Review": "bg-amber-50 text-amber-800",
    Approved: "bg-emerald-50 text-emerald-700",
    Rejected: "bg-red-50 text-red-700",
    Scheduled: "bg-violet-50 text-violet-700",
    Implementing: "bg-cyan-50 text-cyan-800",
    "Post-Implementation Review": "bg-orange-50 text-orange-800",
    Successful: "bg-emerald-50 text-emerald-700",
    Failed: "bg-red-50 text-red-700",
  };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || "bg-slate-100 text-slate-700"}`}>{status}</span>;
}

function TypeBadge({ type }) {
  const styles = type === "Emergency"
    ? "bg-red-100 text-red-800"
    : type === "Standard"
      ? "bg-slate-100 text-slate-700"
      : "bg-blue-50 text-blue-700";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles}`}>{type}</span>;
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function toLocalDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function toIsoDateTime(value) {
  return new Date(value).toISOString();
}

function ChangeCard({ change, base }) {
  return (
    <Link
      to={`${base}/${change._id}`}
      className="block rounded-xl border border-slate-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-brand-700">{change.changeNumber}</p>
          <h2 className="mt-1 break-words font-semibold text-navy-950">{change.title}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <TypeBadge type={change.type} />
          <ChangeStatus status={change.status} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
        <span>Approval: <strong className="text-slate-700">{change.approvalStatus}</strong></span>
        <span>Window: {formatDate(change.plannedStart)} – {formatDate(change.plannedEnd)}</span>
        <span>Owner: {change.owner?.name || "Unassigned"}</span>
        <span className="ml-auto">{change.linkedIncidents?.length || 0} incidents · {change.linkedProblems?.length || 0} problems</span>
      </div>
    </Link>
  );
}

export function ChangeManagementPage({ base = "/agent/changes" }) {
  const [changes, setChanges] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    pendingApproval: 0,
    scheduled: 0,
    implementing: 0,
    emergencyReviewDue: 0,
  });
  const [filters, setFilters] = useState({ search: "", status: "", type: "" });
  const [searchValue, setSearchValue] = useState("");
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const trimmed = searchValue.trim();
    if (trimmed === filters.search) return undefined;
    const timer = window.setTimeout(() => setFilters((current) => ({ ...current, search: trimmed })), 300);
    return () => window.clearTimeout(timer);
  }, [searchValue, filters.search]);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError("");
    try {
      const [listResponse, summaryResponse] = await Promise.all([
        api.get("/changes", { params: cleanParams({ page, limit: 10, ...filters }) }),
        api.get("/changes/summary"),
      ]);
      setChanges(listResponse.data.data.changes);
      setMeta(listResponse.data.meta);
      setSummary(summaryResponse.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(1); }, [load]);

  const clearFilters = () => {
    setSearchValue("");
    setFilters({ search: "", status: "", type: "" });
  };
  const hasFilters = Boolean(filters.search || filters.status || filters.type);

  return (
    <>
      <PageHeader
        eyebrow="Change management"
        title="Controlled change requests"
        description="Review risk and impact, enforce approval gates, schedule implementation, and keep an auditable outcome for every change."
        action={
          <Link to={`${base}/new`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            <Plus className="h-4 w-4" /> Submit change
          </Link>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {[
          ["All changes", summary.total],
          ["Pending approval", summary.pendingApproval],
          ["Scheduled", summary.scheduled],
          ["Implementing", summary.implementing],
          ["Emergency reviews due", summary.emergencyReviewDue],
        ].map(([label, value]) => (
          <Card key={label} className={`p-4 ${label === "Emergency reviews due" && value ? "border-orange-300 bg-orange-50" : ""}`}>
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{value}</p>
          </Card>
        ))}
      </div>
      {summary.emergencyReviewDue > 0 && (
        <Card className="mb-5 flex items-start gap-3 border-orange-200 bg-orange-50 p-4 text-orange-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-orange-700" />
          <p className="text-sm leading-6"><strong>{summary.emergencyReviewDue} emergency change(s)</strong> are awaiting mandatory post-implementation review.</p>
        </Card>
      )}
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
          <Field label="Search changes" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Change number, title, or description" />
          <Field as="select" label="Status" value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}>
            <option value="">All statuses</option>
            {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </Field>
          <Field as="select" label="Type" value={filters.type} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}>
            <option value="">All types</option>
            {changeTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </Field>
          <div className="flex items-end justify-between gap-2">
            <span className="pb-2 text-xs text-slate-500">{meta.total} records</span>
            {hasFilters && <Button variant="secondary" onClick={clearFilters}>Clear</Button>}
          </div>
        </div>
      </Card>
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => load(meta.page)} /></div>}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : changes.length ? (
        <div className="space-y-3">{changes.map((change) => <ChangeCard key={change._id} change={change} base={base} />)}</div>
      ) : (
        <Card>
          <EmptyState
            title={hasFilters ? "No matching changes" : "No change requests yet"}
            description={hasFilters ? "Try another status, type, or search term." : "Submit a change request to begin its controlled review and approval lifecycle."}
            action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : null}
          />
        </Card>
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

export function CreateChangePage({ base = "/agent/changes" }) {
  const [owners, setOwners] = useState([]);
  const [type, setType] = useState("Normal");
  const [loadingOwners, setLoadingOwners] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const notify = useToast();

  useEffect(() => {
    api.get("/changes/owners")
      .then(({ data }) => setOwners(data.data.owners))
      .catch((error) => setLoadError(getErrorMessage(error)))
      .finally(() => setLoadingOwners(false));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    form.plannedStart = toIsoDateTime(form.plannedStart);
    form.plannedEnd = toIsoDateTime(form.plannedEnd);
    if (!form.owner) delete form.owner;
    setSubmitting(true);
    try {
      const { data } = await api.post("/changes", form);
      notify(`Change ${data.data.change.changeNumber} submitted for review`);
      navigate(`${base}/${data.data.change._id}`);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Link to={base} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> Change dashboard</Link>
      <PageHeader
        eyebrow="Change request"
        title="Submit a controlled change"
        description="All change types require administrator review and approval before scheduling."
      />
      {loadError && <div className="mb-4"><ErrorState message={loadError} /></div>}
      <Card className="max-w-4xl p-5 sm:p-7">
        <form className="space-y-5" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field as="select" label="Change type" name="type" value={type} onChange={(event) => setType(event.target.value)}>
              {changeTypes.map((item) => <option key={item} value={item}>{item}</option>)}
            </Field>
            <Field as="select" label="Assigned owner (optional)" name="owner" defaultValue="" disabled={loadingOwners}>
              <option value="">Unassigned</option>
              {owners.map((owner) => <option key={owner._id} value={owner._id}>{owner.name} · {owner.role}</option>)}
            </Field>
          </div>
          {type === "Emergency" && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <div className="flex items-center gap-2 text-red-900"><ShieldCheck className="h-5 w-5" /><p className="font-semibold">Emergency change control</p></div>
              <p className="mt-2 text-sm leading-6 text-red-800">
                An administrator other than the requester must document a review and approve this request before it can be scheduled. After implementation, an administrator other than the implementation actor must complete a post-implementation review before the change can be marked successful or failed.
              </p>
            </div>
          )}
          <Field label="Change title" name="title" minLength={4} maxLength={120} placeholder="Summarize the planned change" required />
          <Field as="textarea" label="Description" name="description" minLength={10} maxLength={5000} placeholder="Describe the planned technical steps and scope" required />
          <Field as="textarea" label="Business justification" name="businessJustification" minLength={10} maxLength={3000} placeholder="Why is this change needed?" required />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field as="textarea" label="Risk assessment" name="riskAssessment" minLength={10} maxLength={3000} placeholder="Describe likelihood and risk controls" required />
            <Field as="textarea" label="Impact assessment" name="impactAssessment" minLength={10} maxLength={3000} placeholder="Describe services, users, and expected disruption" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field as="input" type="datetime-local" label="Planned start" name="plannedStart" required />
            <Field as="input" type="datetime-local" label="Planned end" name="plannedEnd" required />
          </div>
          <Field as="textarea" label="Rollback plan" name="rollbackPlan" minLength={10} maxLength={3000} placeholder="Explain how to restore service if the change fails" required />
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button type="submit" loading={submitting} disabled={submitting || Boolean(loadError)}>Submit change request</Button>
          </div>
        </form>
      </Card>
    </>
  );
}

export function ChangeDetailPage({
  base = "/agent/changes",
  ticketBase = "/agent/tickets",
  problemBase = "/agent/problems",
}) {
  const { id } = useParams();
  const { user } = useAuth();
  const notify = useToast();
  const [change, setChange] = useState(null);
  const [activity, setActivity] = useState([]);
  const [owners, setOwners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [scheduleStart, setScheduleStart] = useState("");
  const [scheduleEnd, setScheduleEnd] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [implementationResult, setImplementationResult] = useState("Successful");
  const [implementationDetails, setImplementationDetails] = useState("");
  const [postReviewNotes, setPostReviewNotes] = useState("");
  const [incidentSearch, setIncidentSearch] = useState("");
  const [incidentResults, setIncidentResults] = useState(null);
  const [problemSearch, setProblemSearch] = useState("");
  const [problemResults, setProblemResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [changeResponse, ownerResponse] = await Promise.all([
        api.get(`/changes/${id}`),
        api.get("/changes/owners"),
      ]);
      const loaded = changeResponse.data.data.change;
      setChange(loaded);
      setActivity(changeResponse.data.data.activity);
      setOwners(ownerResponse.data.data.owners);
      setOwnerId(loaded.owner?._id || "");
      setScheduleStart(toLocalDateTime(loaded.plannedStart));
      setScheduleEnd(toLocalDateTime(loaded.plannedEnd));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const mutate = async (action, successMessage) => {
    setSaving(true);
    try {
      await action();
      notify(successMessage);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const submitReview = (event) => {
    event.preventDefault();
    void mutate(() => api.post(`/changes/${id}/review`, { notes: reviewNotes }), "Change review recorded");
  };

  const decide = (decision) => {
    if (decision === "Rejected" && !decisionNote.trim()) {
      notify("Add a reason before rejecting this change", "error");
      return;
    }
    void mutate(
      () => api.post(`/changes/${id}/approval`, { decision, note: decisionNote }),
      `Change ${decision.toLowerCase()}`,
    );
  };

  const schedule = (event) => {
    event.preventDefault();
    void mutate(
      () => api.post(`/changes/${id}/schedule`, {
        plannedStart: toIsoDateTime(scheduleStart),
        plannedEnd: toIsoDateTime(scheduleEnd),
      }),
      "Change scheduled",
    );
  };

  const assignOwner = (event) => {
    event.preventDefault();
    void mutate(() => api.patch(`/changes/${id}/owner`, { owner: ownerId || null }), "Change owner updated");
  };

  const startImplementation = () => {
    void mutate(() => api.post(`/changes/${id}/implementation/start`), "Implementation started");
  };

  const submitOutcome = (event) => {
    event.preventDefault();
    void mutate(
      () => api.post(`/changes/${id}/implementation/outcome`, {
        result: implementationResult,
        details: implementationDetails,
      }),
      change.type === "Emergency" ? "Implementation recorded; emergency review is required" : "Implementation outcome recorded",
    );
  };

  const submitPostReview = (event) => {
    event.preventDefault();
    void mutate(
      () => api.post(`/changes/${id}/post-implementation-review`, { notes: postReviewNotes }),
      "Emergency post-implementation review completed",
    );
  };

  const searchRelated = async (event, kind) => {
    event.preventDefault();
    const search = kind === "incident" ? incidentSearch.trim() : problemSearch.trim();
    if (search.length < 2) return;
    setSearching(true);
    try {
      const path = kind === "incident" ? "/changes/incidents" : "/changes/problems";
      const { data } = await api.get(path, { params: { changeId: id, search, limit: 10 } });
      if (kind === "incident") setIncidentResults(data.data.incidents);
      else setProblemResults(data.data.problems);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSearching(false);
    }
  };

  const linkRecord = (kind, record) => {
    const isIncident = kind === "incident";
    void mutate(
      () => api.post(`/changes/${id}/${isIncident ? "incidents" : "problems"}`, {
        [isIncident ? "incidentId" : "problemId"]: record._id,
      }),
      `${isIncident ? record.ticketNumber : record.problemNumber} linked`,
    );
    if (isIncident) setIncidentResults((current) => current?.filter((item) => item._id !== record._id) ?? null);
    else setProblemResults((current) => current?.filter((item) => item._id !== record._id) ?? null);
  };

  const unlinkRecord = (kind, record) => {
    const isIncident = kind === "incident";
    const route = isIncident ? "incidents" : "problems";
    const relatedId = isIncident ? record._id : record._id;
    void mutate(() => api.delete(`/changes/${id}/${route}/${relatedId}`), `${isIncident ? record.ticketNumber : record.problemNumber} unlinked`);
  };

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !change) return <ErrorState message={error || "Change request not found"} onRetry={load} />;

  const isAdmin = user?.role === "ADMIN";
  const isRequester = change.requestedBy?._id === user?._id;
  const isAssignedOwner = change.owner?._id === user?._id;
  const canImplement = isAdmin || isAssignedOwner;
  const canEditRelations = ["Submitted", "Under Review", "Approved"].includes(change.status);
  const canAssignOwner = isAdmin && ["Submitted", "Under Review", "Approved"].includes(change.status);

  return (
    <>
      <Link to={base} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> Change dashboard</Link>
      <PageHeader
        eyebrow={change.changeNumber}
        title={change.title}
        description={`${change.type} change · Requested by ${change.requestedBy?.name || "support"} · Created ${formatDate(change.createdAt)}`}
        action={<div className="flex flex-wrap gap-2"><TypeBadge type={change.type} /><ChangeStatus status={change.status} /></div>}
      />
      {change.type === "Emergency" && (
        <Card className="mb-5 border-red-200 bg-red-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
            <div>
              <p className="font-semibold text-red-950">Emergency change control</p>
              <p className="mt-1 text-sm leading-6 text-red-900">
                An administrator must record a review and approve before scheduling. After implementation, an administrator other than the implementation actor must complete the post-implementation review before this change reaches a final outcome.
              </p>
            </div>
          </div>
        </Card>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.7fr)]">
        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <h2 className="font-semibold text-navy-950">Change plan and assessments</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {[
                ["Business justification", change.businessJustification],
                ["Risk assessment", change.riskAssessment],
                ["Impact assessment", change.impactAssessment],
                ["Rollback plan", change.rollbackPlan],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                  <dd className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 rounded-lg border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{change.description}</p>
              <p className="mt-3 text-xs text-slate-500">Planned window: {formatDate(change.plannedStart)} – {formatDate(change.plannedEnd)}</p>
            </div>
            {change.reviewNotes && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Review notes · {change.reviewedBy?.name || "Administrator"} · {formatDate(change.reviewedAt)}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-amber-950">{change.reviewNotes}</p>
              </div>
            )}
            {change.approvalNotes && (
              <div className={`mt-4 rounded-lg border p-3 ${change.approvalStatus === "Rejected" ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">{change.approvalStatus === "Rejected" ? "Rejection reason" : "Approval note"}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{change.approvalNotes}</p>
              </div>
            )}
          </Card>

          {isAdmin && change.status === "Submitted" && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Administrator review</h2>
              {isRequester ? (
                <p className="mt-2 text-sm text-amber-800">You requested this change. A different administrator must perform the review and approval.</p>
              ) : (
                <form className="mt-4 space-y-3" onSubmit={submitReview}>
                  <Field as="textarea" label="Review findings" value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} minLength={10} maxLength={3000} placeholder="Review justification, risk, impact, timing, and rollback plan" required />
                  <div className="flex justify-end"><Button type="submit" loading={saving} disabled={saving}>Record review and continue</Button></div>
                </form>
              )}
            </Card>
          )}

          {isAdmin && change.status === "Under Review" && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Approval decision</h2>
              {isRequester ? (
                <p className="mt-2 text-sm text-amber-800">The requester cannot approve or reject their own change.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  <Field as="textarea" label="Decision note (required for rejection)" value={decisionNote} onChange={(event) => setDecisionNote(event.target.value)} maxLength={1500} placeholder="Document the approval conditions or rejection reason" />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="danger" onClick={() => decide("Rejected")} loading={saving} disabled={saving || !decisionNote.trim()}><X className="h-4 w-4" /> Reject</Button>
                    <Button onClick={() => decide("Approved")} loading={saving} disabled={saving}><Check className="h-4 w-4" /> Approve</Button>
                  </div>
                </div>
              )}
            </Card>
          )}

          {change.status === "Approved" && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Schedule approved change</h2>
              <form className="mt-4 space-y-4" onSubmit={schedule}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field as="input" type="datetime-local" label="Planned start" value={scheduleStart} onChange={(event) => setScheduleStart(event.target.value)} required />
                  <Field as="input" type="datetime-local" label="Planned end" value={scheduleEnd} onChange={(event) => setScheduleEnd(event.target.value)} required />
                </div>
                {!change.owner && <p className="text-sm text-amber-800">An administrator must assign an owner before scheduling.</p>}
                <div className="flex justify-end"><Button type="submit" loading={saving} disabled={saving || !change.owner}>Schedule change</Button></div>
              </form>
            </Card>
          )}

          {change.status === "Scheduled" && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Implementation</h2>
              {canImplement ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">Owner: {change.owner?.name || "Unassigned"}</p>
                  <Button onClick={startImplementation} loading={saving} disabled={saving}>Start implementation</Button>
                </div>
              ) : <p className="mt-2 text-sm text-slate-600">Only the assigned owner or an administrator can start this change.</p>}
            </Card>
          )}

          {change.status === "Implementing" && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Record implementation outcome</h2>
              <p className="mt-1 text-xs text-slate-500">Started by {change.implementationBy?.name || "support"} · {formatDate(change.implementationStartedAt)}</p>
              {canImplement ? (
                <form className="mt-4 space-y-3" onSubmit={submitOutcome}>
                  <Field as="select" label="Outcome" value={implementationResult} onChange={(event) => setImplementationResult(event.target.value)}>
                    <option value="Successful">Successful</option>
                    <option value="Failed">Failed</option>
                  </Field>
                  <Field as="textarea" label="Implementation results" value={implementationDetails} onChange={(event) => setImplementationDetails(event.target.value)} minLength={10} maxLength={3000} placeholder="Record work completed, verification, and any issues" required />
                  <div className="flex justify-end"><Button type="submit" loading={saving} disabled={saving}>Record outcome</Button></div>
                </form>
              ) : <p className="mt-2 text-sm text-slate-600">Only the assigned owner or an administrator can record the implementation result.</p>}
            </Card>
          )}

          {change.implementationResult && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Implementation result: {change.implementationResult}</h2>
              <p className="mt-1 text-xs text-slate-500">Recorded by {change.implementationBy?.name || "support"} · {formatDate(change.implementedAt)}</p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{change.implementationDetails}</p>
            </Card>
          )}

          {change.status === "Post-Implementation Review" && (
            <Card className="border-orange-200 bg-orange-50/40 p-5">
              <h2 className="font-semibold text-orange-950">Emergency post-implementation review required</h2>
              <p className="mt-1 text-sm leading-6 text-orange-900">The implementation outcome is not final until an administrator reviews monitoring, impact, and follow-up. The implementation actor cannot review their own emergency change.</p>
              {isAdmin && change.implementationBy?._id !== user?._id && !isRequester ? (
                <form className="mt-4 space-y-3" onSubmit={submitPostReview}>
                  <Field as="textarea" label="Post-implementation review" value={postReviewNotes} onChange={(event) => setPostReviewNotes(event.target.value)} minLength={10} maxLength={3000} placeholder="Record verification, impact, incidents, and follow-up actions" required />
                  <div className="flex justify-end"><Button type="submit" loading={saving} disabled={saving}>Complete emergency review</Button></div>
                </form>
              ) : (
                <p className="mt-3 text-sm font-medium text-orange-900">A different administrator who did not request or implement this change must complete the review.</p>
              )}
            </Card>
          )}

          {change.postImplementationReview && (
            <Card className="border-orange-200 bg-orange-50/40 p-5">
              <h2 className="font-semibold text-orange-950">Post-implementation review</h2>
              <p className="mt-1 text-xs text-orange-800">{change.postImplementationReviewedBy?.name || "Administrator"} · {formatDate(change.postImplementationReviewedAt)}</p>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-orange-950">{change.postImplementationReview}</p>
            </Card>
          )}

          <Card className="p-5">
            <div className="flex items-center gap-2"><Clock3 className="h-5 w-5 text-brand-600" /><h2 className="font-semibold text-navy-950">Change history</h2></div>
            <ol className="mt-4 space-y-3 border-l border-slate-200 pl-4">
              {activity.map((entry) => (
                <li key={entry._id} className="relative rounded-lg bg-slate-50 p-3 before:absolute before:-left-[1.35rem] before:top-4 before:h-2 before:w-2 before:rounded-full before:bg-brand-500">
                  <div className="flex flex-wrap justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">{entry.summary}</p>
                    <time className="text-xs text-slate-400" dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
                  </div>
                  {entry.details && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{entry.details}</p>}
                  <p className="mt-1 text-xs text-slate-500">{entry.actor?.name || "System"}</p>
                </li>
              ))}
              {!activity.length && <li className="text-sm text-slate-500">No change history recorded.</li>}
            </ol>
          </Card>
        </div>

        <aside className="space-y-5">
          {canAssignOwner && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Assigned owner</h2>
              <form className="mt-3 flex items-end gap-2" onSubmit={assignOwner}>
                <Field as="select" label="Owner" value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
                  <option value="">Unassigned</option>
                  {owners.map((owner) => <option key={owner._id} value={owner._id}>{owner.name} · {owner.role}</option>)}
                </Field>
                <Button type="submit" variant="secondary" loading={saving} disabled={saving}>Save</Button>
              </form>
            </Card>
          )}

          <Card className="p-5">
            <div className="flex items-center gap-2"><Link2 className="h-5 w-5 text-brand-600" /><h2 className="font-semibold text-navy-950">Related incidents</h2></div>
            {change.linkedIncidents?.length ? (
              <div className="mt-3 space-y-2">
                {change.linkedIncidents.map((incident) => (
                  <div key={incident._id} className="rounded-lg border border-slate-200 p-3">
                    <Link to={`${ticketBase}/${incident._id}`} className="text-sm font-semibold text-brand-700 hover:underline">{incident.ticketNumber} · {incident.title}</Link>
                    <p className="mt-1 text-xs text-slate-500">{incident.status} · {incident.category}</p>
                    {canEditRelations && <Button variant="ghost" className="mt-1 min-h-8 px-2 text-xs" onClick={() => unlinkRecord("incident", incident)} disabled={saving}><Unlink className="h-3.5 w-3.5" /> Unlink</Button>}
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-slate-500">No incidents linked.</p>}
            {canEditRelations && (
              <form className="mt-4 space-y-2 border-t border-slate-100 pt-4" onSubmit={(event) => searchRelated(event, "incident")}>
                <Field label="Search incidents" value={incidentSearch} onChange={(event) => setIncidentSearch(event.target.value)} minLength={2} maxLength={120} placeholder="Ticket number or keywords" required />
                <Button type="submit" variant="secondary" className="w-full" loading={searching} disabled={searching || incidentSearch.trim().length < 2}><Search className="h-4 w-4" /> Find incidents</Button>
                {incidentResults && <div className="space-y-2">
                  {incidentResults.map((incident) => (
                    <div key={incident._id} className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <p className="text-sm font-semibold text-slate-800">{incident.ticketNumber} · {incident.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{incident.status} · {incident.category}</p>
                      <Button className="mt-2 w-full" onClick={() => linkRecord("incident", incident)} disabled={saving}><Link2 className="h-4 w-4" /> Confirm incident link</Button>
                    </div>
                  ))}
                  {!incidentResults.length && <p className="text-sm text-slate-500">No unlinked incidents match.</p>}
                </div>}
              </form>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2"><Link2 className="h-5 w-5 text-brand-600" /><h2 className="font-semibold text-navy-950">Related problems</h2></div>
            {change.linkedProblems?.length ? (
              <div className="mt-3 space-y-2">
                {change.linkedProblems.map((problem) => (
                  <div key={problem._id} className="rounded-lg border border-slate-200 p-3">
                    <Link to={`${problemBase}/${problem._id}`} className="text-sm font-semibold text-brand-700 hover:underline">{problem.problemNumber} · {problem.title}</Link>
                    <p className="mt-1 text-xs text-slate-500">{problem.status} · {problem.category}</p>
                    {canEditRelations && <Button variant="ghost" className="mt-1 min-h-8 px-2 text-xs" onClick={() => unlinkRecord("problem", problem)} disabled={saving}><Unlink className="h-3.5 w-3.5" /> Unlink</Button>}
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-slate-500">No problem records linked.</p>}
            {canEditRelations && (
              <form className="mt-4 space-y-2 border-t border-slate-100 pt-4" onSubmit={(event) => searchRelated(event, "problem")}>
                <Field label="Search problems" value={problemSearch} onChange={(event) => setProblemSearch(event.target.value)} minLength={2} maxLength={120} placeholder="Problem number or keywords" required />
                <Button type="submit" variant="secondary" className="w-full" loading={searching} disabled={searching || problemSearch.trim().length < 2}><Search className="h-4 w-4" /> Find problems</Button>
                {problemResults && <div className="space-y-2">
                  {problemResults.map((problem) => (
                    <div key={problem._id} className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <p className="text-sm font-semibold text-slate-800">{problem.problemNumber} · {problem.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{problem.status} · {problem.category}</p>
                      <Button className="mt-2 w-full" onClick={() => linkRecord("problem", problem)} disabled={saving}><Link2 className="h-4 w-4" /> Link problem</Button>
                    </div>
                  ))}
                  {!problemResults.length && <p className="text-sm text-slate-500">No unlinked problem records match.</p>}
                </div>}
              </form>
            )}
          </Card>

          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approval record</p>
            <p className="mt-2 text-sm text-slate-700">Status: <strong>{change.approvalStatus}</strong></p>
            <p className="mt-1 text-sm text-slate-700">Requested by: <strong>{change.requestedBy?.name || "—"}</strong></p>
            <p className="mt-1 text-sm text-slate-700">Owner: <strong>{change.owner?.name || "Unassigned"}</strong></p>
            {change.approvedBy && <p className="mt-1 text-sm text-slate-700">Approved by: <strong>{change.approvedBy.name}</strong> · {formatDate(change.approvedAt)}</p>}
            {change.rejectedBy && <p className="mt-1 text-sm text-slate-700">Rejected by: <strong>{change.rejectedBy.name}</strong> · {formatDate(change.rejectedAt)}</p>}
          </Card>
        </aside>
      </div>
    </>
  );
}
