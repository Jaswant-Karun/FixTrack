import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Bug, Check, Clock3, Link2, Plus, Search, Unlink } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  PriorityBadge,
  TableSkeleton,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];
const statuses = ["Open", "Investigating", "Known Error", "Resolved", "Closed", "Cancelled"];

function ProblemStatus({ status }) {
  const styles = {
    Open: "bg-blue-50 text-blue-700",
    Investigating: "bg-amber-50 text-amber-800",
    "Known Error": "bg-violet-50 text-violet-700",
    Resolved: "bg-emerald-50 text-emerald-700",
    Closed: "bg-slate-100 text-slate-700",
    Cancelled: "bg-red-50 text-red-700",
  };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || styles.Open}`}>{status}</span>;
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function ProblemCard({ problem, base }) {
  return (
    <Link
      to={`${base}/${problem._id}`}
      className="block rounded-xl border border-slate-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-brand-700">{problem.problemNumber}</p>
          <h2 className="mt-1 break-words font-semibold text-navy-950">{problem.title}</h2>
        </div>
        <ProblemStatus status={problem.status} />
      </div>
      <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{problem.description}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="rounded-full bg-slate-100 px-2.5 py-1">{problem.category}</span>
        <PriorityBadge priority={problem.priority} />
        <span>{problem.linkedIncidents?.length || 0} linked incidents</span>
        <span className="ml-auto">{problem.owner?.name || "Unassigned"} · Updated {formatDate(problem.updatedAt)}</span>
      </div>
    </Link>
  );
}

export function ProblemManagementPage({ base = "/agent/problems" }) {
  const [problems, setProblems] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    investigating: 0,
    knownErrors: 0,
    unlinkedIncidentCount: 0,
  });
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ search: "", status: "", category: "" });
  const [searchValue, setSearchValue] = useState("");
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
        api.get("/problems", { params: cleanParams({ page, limit: 10, ...filters }) }),
        api.get("/problems/summary"),
      ]);
      setProblems(listResponse.data.data.problems);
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
    setFilters({ search: "", status: "", category: "" });
  };
  const hasFilters = Boolean(filters.search || filters.status || filters.category);

  return (
    <>
      <PageHeader
        eyebrow="Problem management"
        title="Recurring issue investigations"
        description="Investigate trends across incidents, document confirmed findings, and track workarounds through permanent resolution."
        action={
          <Link to={`${base}/new`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            <Plus className="h-4 w-4" /> Create problem
          </Link>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {[
          ["All problems", summary.total],
          ["Open", summary.open],
          ["Investigating", summary.investigating],
          ["Known errors", summary.knownErrors],
          ["Incidents without a problem", summary.unlinkedIncidentCount],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{value}</p>
          </Card>
        ))}
      </div>
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
          <Field
            label="Search problems"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder="Problem number, title, or description"
          />
          <Field as="select" label="Status" value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}>
            <option value="">All statuses</option>
            {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </Field>
          <Field as="select" label="Category" value={filters.category} onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))}>
            <option value="">All categories</option>
            {categories.map((category) => <option key={category} value={category}>{category}</option>)}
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
      ) : problems.length ? (
        <div className="space-y-3">
          {problems.map((problem) => <ProblemCard key={problem._id} problem={problem} base={base} />)}
        </div>
      ) : (
        <Card>
          <EmptyState
            title={hasFilters ? "No matching problems" : "No problem records yet"}
            description={hasFilters ? "Adjust the filters or clear them to see other investigations." : "Create a problem when incident history suggests a recurring issue worth investigating."}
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

export function CreateProblemPage({ base = "/agent/problems" }) {
  const [owners, setOwners] = useState([]);
  const [loadingOwners, setLoadingOwners] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const navigate = useNavigate();
  const notify = useToast();

  useEffect(() => {
    api.get("/problems/owners")
      .then(({ data }) => setOwners(data.data.owners))
      .catch((error) => setLoadError(getErrorMessage(error)))
      .finally(() => setLoadingOwners(false));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (!form.owner) delete form.owner;
    try {
      const { data } = await api.post("/problems", form);
      notify(`Problem ${data.data.problem.problemNumber} created`);
      navigate(`${base}/${data.data.problem._id}`);
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Link to={base} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> Problem dashboard
      </Link>
      <PageHeader
        eyebrow="Problem record"
        title="Start an investigation"
        description="Create a record to investigate a suspected recurring issue. Root cause is documented only after investigation."
      />
      {loadError && <div className="mb-4"><ErrorState message={loadError} /></div>}
      <Card className="max-w-3xl p-5 sm:p-7">
        <form className="space-y-5" onSubmit={submit}>
          <Field label="Problem title" name="title" minLength={4} maxLength={120} placeholder="Summarize the recurring issue to investigate" required />
          <Field
            as="textarea"
            label="Problem description"
            name="description"
            minLength={10}
            maxLength={5000}
            placeholder="Describe the observed pattern and its impact. Do not enter an unverified root cause here."
            required
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field as="select" label="Category" name="category" defaultValue="Hardware" required>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </Field>
            <Field as="select" label="Priority" name="priority" defaultValue="Medium">
              {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
            </Field>
            <Field as="select" label="Owner (optional)" name="owner" defaultValue="" disabled={loadingOwners}>
              <option value="">Unassigned</option>
              {owners.map((owner) => <option key={owner._id} value={owner._id}>{owner.name} · {owner.role}</option>)}
            </Field>
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button type="submit" loading={submitting} disabled={submitting || Boolean(loadError)}>Create problem</Button>
          </div>
        </form>
      </Card>
    </>
  );
}

export function ProblemDetailPage({ base = "/agent/problems", ticketBase = "/agent/tickets" }) {
  const { id } = useParams();
  const [problem, setProblem] = useState(null);
  const [activity, setActivity] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [incidentSearch, setIncidentSearch] = useState("");
  const [incidentResults, setIncidentResults] = useState(null);
  const [searchingIncidents, setSearchingIncidents] = useState(false);
  const [owners, setOwners] = useState([]);
  const [form, setForm] = useState(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const notify = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/problems/${id}`);
      const loadedProblem = data.data.problem;
      setProblem(loadedProblem);
      setActivity(data.data.activity);
      setForm({
        title: loadedProblem.title,
        description: loadedProblem.description,
        category: loadedProblem.category,
        priority: loadedProblem.priority,
        status: loadedProblem.status,
        owner: loadedProblem.owner?._id || "",
        rootCause: loadedProblem.rootCause || "",
        workaround: loadedProblem.workaround || "",
        permanentResolution: loadedProblem.permanentResolution || "",
        closureDetails: loadedProblem.closureDetails || "",
      });
      const [suggestionResponse, ownerResponse] = await Promise.all([
        api.get("/problems/suggestions", {
          params: {
            problemId: id,
            category: loadedProblem.category,
            title: loadedProblem.title,
            description: loadedProblem.description,
          },
        }),
        api.get("/problems/owners"),
      ]);
      setSuggestions(suggestionResponse.data.data.suggestions);
      setOwners(ownerResponse.data.data.owners);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const updateField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/problems/${id}`, { ...form, owner: form.owner || null });
      notify("Problem record updated");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const addNote = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/problems/${id}/notes`, { note });
      setNote("");
      notify("Investigation note added");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const confirmLink = async (incident) => {
    setSaving(true);
    try {
      await api.post(`/problems/${id}/incidents`, { incidentId: incident._id });
      setIncidentResults((current) => current?.filter((item) => item._id !== incident._id) ?? null);
      notify(`${incident.ticketNumber} linked to this problem`);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const searchIncidents = async (event) => {
    event.preventDefault();
    const search = incidentSearch.trim();
    if (search.length < 2) return;
    setSearchingIncidents(true);
    try {
      const { data } = await api.get("/problems/incidents", {
        params: { problemId: id, search, limit: 10 },
      });
      setIncidentResults(data.data.incidents);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSearchingIncidents(false);
    }
  };

  const removeLink = async (incident) => {
    setSaving(true);
    try {
      await api.delete(`/problems/${id}/incidents/${incident._id}`);
      notify(`${incident.ticketNumber} unlinked`);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <TableSkeleton rows={4} />;
  if (error || !problem || !form) return <ErrorState message={error || "Problem record not found"} onRetry={load} />;

  return (
    <>
      <Link to={base} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> Problem dashboard
      </Link>
      <PageHeader
        eyebrow={problem.problemNumber}
        title={problem.title}
        description={`${problem.category} · Created ${formatDate(problem.createdAt)} by ${problem.createdBy?.name || "support"}`}
        action={<ProblemStatus status={problem.status} />}
      />
      {error && <div className="mb-4"><ErrorState message={error} onRetry={load} /></div>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(19rem,0.65fr)]">
        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Bug className="h-5 w-5 text-brand-600" />
              <h2 className="font-semibold text-navy-950">Investigation record</h2>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{problem.description}</p>
            <form className="mt-5 space-y-4 border-t border-slate-100 pt-5" onSubmit={save}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Problem title" name="title" value={form.title} onChange={updateField} minLength={4} maxLength={120} required />
                <Field as="select" label="Status" name="status" value={form.status} onChange={updateField}>
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </Field>
                <Field as="select" label="Category" name="category" value={form.category} onChange={updateField}>
                  {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                </Field>
                <Field as="select" label="Priority" name="priority" value={form.priority} onChange={updateField}>
                  {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                </Field>
                <Field as="select" label="Problem owner" name="owner" value={form.owner} onChange={updateField}>
                  <option value="">Unassigned</option>
                  {owners.map((owner) => <option key={owner._id} value={owner._id}>{owner.name} · {owner.role}</option>)}
                </Field>
              </div>
              <Field
                as="textarea"
                label="Problem description"
                name="description"
                value={form.description}
                onChange={updateField}
                minLength={10}
                maxLength={5000}
                required
              />
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Confirmed findings</p>
                <p className="mt-1 text-xs leading-5 text-amber-800">Only enter findings supported by investigation. Similar incident suggestions below are not evidence of a shared root cause.</p>
              </div>
              <Field as="textarea" label="Root cause" name="rootCause" value={form.rootCause} onChange={updateField} maxLength={3000} placeholder="Document the verified cause when known" />
              <Field as="textarea" label="Workaround" name="workaround" value={form.workaround} onChange={updateField} maxLength={3000} placeholder="Temporary mitigation for affected users" />
              <Field as="textarea" label="Permanent resolution" name="permanentResolution" value={form.permanentResolution} onChange={updateField} maxLength={3000} placeholder="Permanent corrective action" />
              <Field as="textarea" label="Closure details" name="closureDetails" value={form.closureDetails} onChange={updateField} maxLength={2000} placeholder="Required before closing this problem" />
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button type="submit" loading={saving} disabled={saving}>Save investigation</Button>
              </div>
            </form>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Clock3 className="h-5 w-5 text-brand-600" />
              <h2 className="font-semibold text-navy-950">Investigation notes & activity</h2>
            </div>
            <form className="mt-4 space-y-3" onSubmit={addNote}>
              <Field
                as="textarea"
                label="Add investigation note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={5000}
                placeholder="Record evidence, tests performed, and next investigation steps"
                required
              />
              <div className="flex justify-end"><Button type="submit" loading={saving} disabled={saving || !note.trim()}>Add note</Button></div>
            </form>
            <ol className="mt-5 space-y-3 border-l border-slate-200 pl-4">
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
              {!activity.length && <li className="text-sm text-slate-500">No investigation activity recorded.</li>}
            </ol>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5 text-brand-600" />
              <h2 className="font-semibold text-navy-950">Confirmed related incidents</h2>
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-500">Only incidents explicitly linked by support staff appear here.</p>
            <form className="mt-4 flex items-end gap-2" onSubmit={searchIncidents}>
              <Field
                label="Find another incident"
                value={incidentSearch}
                onChange={(event) => setIncidentSearch(event.target.value)}
                minLength={2}
                maxLength={120}
                placeholder="Ticket number or keywords"
                required
              />
              <Button type="submit" variant="secondary" loading={searchingIncidents} disabled={searchingIncidents || incidentSearch.trim().length < 2}>
                <Search className="h-4 w-4" /><span className="sr-only">Search incidents</span>
              </Button>
            </form>
            {incidentResults && (
              <div className="mt-3 space-y-2">
                {incidentResults.map((incident) => (
                  <div key={incident._id} className="rounded-lg border border-slate-200 p-3">
                    <p className="text-sm font-semibold text-slate-800">{incident.ticketNumber} · {incident.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{incident.status} · {incident.category} · {incident.priority}</p>
                    <Button className="mt-2 w-full" onClick={() => confirmLink(incident)} disabled={saving}>
                      <Link2 className="h-4 w-4" /> Confirm incident link
                    </Button>
                  </div>
                ))}
                {!incidentResults.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No unlinked incidents match your search.</p>}
              </div>
            )}
            <div className="mt-4 space-y-2">
              {problem.linkedIncidents?.map((incident) => (
                <div key={incident._id} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`${ticketBase}/${incident._id}`} className="min-w-0 text-sm font-semibold text-brand-700 hover:underline">
                      {incident.ticketNumber} · {incident.title}
                    </Link>
                    <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-label="Confirmed link" />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{incident.status} · {incident.category} · {incident.priority}</p>
                  <Button variant="ghost" className="mt-2 min-h-8 px-2 text-xs" onClick={() => removeLink(incident)} disabled={saving}>
                    <Unlink className="h-3.5 w-3.5" /> Remove confirmed link
                  </Button>
                </div>
              ))}
              {!problem.linkedIncidents?.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No incidents have been confirmed as related.</p>}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold text-navy-950">Possible recurring incidents</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Suggestions use historical incidents in the same category with overlapping title or description keywords. They are not confirmed links and do not establish root cause.
            </p>
            <div className="mt-4 space-y-3">
              {suggestions.map((incident) => (
                <div key={incident._id} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`${ticketBase}/${incident._id}`} className="min-w-0 text-sm font-semibold text-brand-700 hover:underline">
                      {incident.ticketNumber} · {incident.title}
                    </Link>
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold uppercase text-amber-900">Suggested · not linked</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{incident.status} · {incident.category} · {incident.priority}</p>
                  <p className="mt-2 text-xs text-amber-900">{incident.matchReasons[1]}</p>
                  <Button className="mt-3 w-full" onClick={() => confirmLink(incident)} disabled={saving}>
                    <Link2 className="h-4 w-4" /> Confirm and link incident
                  </Button>
                </div>
              ))}
              {!suggestions.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No historical incidents match the current category and keywords.</p>}
            </div>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Problem record</p>
            <p className="mt-2 text-sm text-slate-700">Owner: <span className="font-semibold">{problem.owner?.name || "Unassigned"}</span></p>
            <p className="mt-1 text-sm text-slate-700">Created: <span className="font-medium">{formatDate(problem.createdAt)}</span></p>
            {problem.closedAt && <p className="mt-1 text-sm text-slate-700">Closed: <span className="font-medium">{formatDate(problem.closedAt)}</span> by {problem.closedBy?.name || "support"}</p>}
          </Card>
          <Button variant="secondary" className="w-full" onClick={() => navigate(base)}>
            <ArrowLeft className="h-4 w-4" /> Back to problem dashboard
          </Button>
        </aside>
      </div>
    </>
  );
}
