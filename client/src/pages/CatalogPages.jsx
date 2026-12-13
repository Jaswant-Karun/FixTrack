import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, Layers, Plus, ShieldCheck } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApprovalBadge, Button, Card, EmptyState, ErrorState, Field, LoadingState, Modal, PageHeader, PriorityBadge, TableSkeleton } from "../components/ui";
import TicketTable from "../components/TicketTable";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";

const serviceCategories = [
  "Hardware",
  "Software installation",
  "Account access",
  "Network access",
  "Email services",
  "Equipment replacement",
  "General IT support",
];

const ticketCategories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];

export function CatalogPage({ admin = false }) {
  const notify = useToast();
  const [items, setItems] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [approvalOnly, setApprovalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const trimmed = searchValue.trim();
    if (trimmed === search) return undefined;
    const timer = window.setTimeout(() => setSearch(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [searchValue, search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/catalog", {
        params: cleanParams({
          category,
          search,
          approvalRequired: approvalOnly ? "true" : "",
        }),
      });
      setItems(data.data.items);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [category, search, approvalOnly]);

  useEffect(() => { load(); }, [load]);

  const createItem = async (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    try {
      await api.post("/catalog", {
        ...form,
        approvalRequired: form.approvalRequired === "true",
      });
      notify("Catalog service added");
      setCreateOpen(false);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const base = admin ? "/admin/catalog" : "/app/catalog";
  const hasFilters = Boolean(category || search || approvalOnly);

  return (
    <>
      <PageHeader
        eyebrow={admin ? "Service administration" : "Self-service"}
        title="Service request catalog"
        description="Browse standard IT services, view approval requirements, and submit structured requests."
        action={admin && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add catalog item
          </Button>
        )}
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap gap-2 pb-3">
          <button
            type="button"
            onClick={() => setCategory("")}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${!category ? "bg-navy-950 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            All services
          </button>
          {serviceCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(category === cat ? "" : cat)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${category === cat ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <Field
            label="Search catalog"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder="Search hardware, VPN, email, software..."
            className="flex-1"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setApprovalOnly((prev) => !prev)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${approvalOnly ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
            >
              <ShieldCheck className="h-4 w-4" /> Approval required
            </button>
            {hasFilters && (
              <Button variant="secondary" onClick={() => { setSearchValue(""); setSearch(""); setCategory(""); setApprovalOnly(false); }}>
                Clear
              </Button>
            )}
          </div>
        </div>
      </Card>

      {error && <div className="mb-4"><ErrorState message={error} onRetry={load} /></div>}

      {loading ? (
        <TableSkeleton rows={4} />
      ) : items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item._id} className="flex h-full flex-col justify-between p-5 transition hover:border-brand-300">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                    <Layers className="h-3.5 w-3.5" /> {item.category}
                  </span>
                  {item.approvalRequired ? (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                      Approval required
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                      Standard fulfillment
                    </span>
                  )}
                </div>
                <h2 className="mt-4 text-base font-semibold text-navy-950">{item.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">{item.description}</p>
              </div>
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock3 className="h-3.5 w-3.5 text-slate-400" />
                  <span>{item.estimatedFulfillment}</span>
                </div>
                <Link
                  to={`${base}/${item.slug || item._id}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-700"
                >
                  Request service <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            title="No matching catalog services"
            description="Try a different keyword or clear the category filter."
            action={hasFilters && <Button variant="secondary" onClick={() => { setSearchValue(""); setSearch(""); setCategory(""); setApprovalOnly(false); }}>Clear filters</Button>}
          />
        </Card>
      )}

      {createOpen && (
        <Modal title="Add service catalog item" onClose={() => !saving && setCreateOpen(false)} disableClose={saving} maxWidth="max-w-lg">
          <form onSubmit={createItem} className="space-y-4">
            <Field label="Service title" name="title" minLength={4} maxLength={120} required placeholder="e.g. Cloud Sandbox Provisioning" />
            <Field as="textarea" label="Description" name="description" minLength={10} maxLength={1000} required placeholder="Describe what this service delivers." />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field as="select" label="Service category" name="category" defaultValue="Hardware">
                {serviceCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </Field>
              <Field as="select" label="Ticket mapping" name="ticketCategory" defaultValue="Hardware">
                {ticketCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field as="select" label="Default priority" name="defaultPriority" defaultValue="Medium">
                {priorities.map((p) => <option key={p} value={p}>{p}</option>)}
              </Field>
              <Field as="select" label="Approval workflow" name="approvalRequired" defaultValue="false">
                <option value="false">No approval required</option>
                <option value="true">Requires admin approval</option>
              </Field>
            </div>
            <Field label="Estimated fulfillment" name="estimatedFulfillment" defaultValue="1–2 business days" />
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving} disabled={saving}>Create service</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function CatalogRequestPage({ admin = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useToast();
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [customFields, setCustomFields] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/catalog/${id}`);
      const loaded = data.data.item;
      setItem(loaded);
      setTitle(loaded.title);
      setDescription(loaded.description);
      const defaults = {};
      for (const field of loaded.formFields || []) {
        defaults[field.name] = field.type === "select" ? (field.options?.[0] || "") : "";
      }
      setCustomFields(defaults);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const { data } = await api.post(`/catalog/${item._id}/requests`, {
        title: title.trim(),
        description: description.trim(),
        customFields,
      });
      const created = data.data.ticket;
      notify(`Service request ${created.ticketNumber} submitted`);
      navigate(`${admin ? "/admin/tickets" : "/app/tickets"}/${created._id}`);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState label="Loading service form..." />;
  if (error || !item) return <ErrorState message={error || "Service item not found"} onRetry={load} />;

  const catalogBase = admin ? "/admin/catalog" : "/app/catalog";

  return (
    <>
      <div className="mb-5">
        <Link to={catalogBase} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" /> Back to service catalog
        </Link>
      </div>
      <PageHeader
        eyebrow={item.category}
        title={item.title}
        description={item.description}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.6fr)]">
        <Card className="p-5 sm:p-7">
          <form onSubmit={submit} className="space-y-5">
            <Field label="Request summary" value={title} onChange={(event) => setTitle(event.target.value)} minLength={4} maxLength={120} required />
            <Field as="textarea" label="Request context" value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} maxLength={5000} required />
            {(item.formFields || []).map((field) => (
              <Field
                key={field.name}
                as={field.type === "textarea" ? "textarea" : field.type === "select" ? "select" : "input"}
                type={field.type === "number" || field.type === "date" ? field.type : undefined}
                label={field.required ? `${field.label} *` : field.label}
                name={field.name}
                value={customFields[field.name] ?? ""}
                onChange={(event) => setCustomFields((prev) => ({ ...prev, [field.name]: event.target.value }))}
                placeholder={field.placeholder}
                required={field.required}
              >
                {field.type === "select" ? (field.options || []).map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                )) : undefined}
              </Field>
            ))}
            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <Button type="submit" loading={submitting} disabled={submitting}>
                {submitting ? "Submitting..." : "Submit service request"}
              </Button>
            </div>
          </form>
        </Card>
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold text-navy-950">Service overview</h2>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">Default priority</span>
            <PriorityBadge priority={item.defaultPriority} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">Fulfillment estimate</span>
            <span className="font-medium text-slate-700">{item.estimatedFulfillment}</span>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
            {item.approvalRequired ? (
              <span className="flex items-start gap-2 text-amber-800">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                This request requires administrator approval before fulfillment begins.
              </span>
            ) : (
              <span className="flex items-start gap-2 text-emerald-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                Standard request routed directly to the fulfillment queue without approval hold.
              </span>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

export function ServiceRequestsPage({ admin = false }) {
  const [tickets, setTickets] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ approvalStatus: "", serviceCategory: "", status: "", search: "" });
  const [searchValue, setSearchValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const trimmed = searchValue.trim();
    if (trimmed === filters.search) return undefined;
    const timer = window.setTimeout(() => setFilters((c) => ({ ...c, search: trimmed })), 300);
    return () => window.clearTimeout(timer);
  }, [searchValue, filters.search]);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/service-requests", {
        params: cleanParams({ page, limit: 10, ...filters }),
      });
      setTickets(data.data.tickets);
      setMeta(data.meta);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(1); }, [load]);

  const clear = () => {
    setSearchValue("");
    setFilters({ approvalStatus: "", serviceCategory: "", status: "", search: "" });
  };
  const hasFilters = Boolean(filters.approvalStatus || filters.serviceCategory || filters.status || filters.search);

  return (
    <>
      <PageHeader
        eyebrow={admin ? "Service fulfillment" : "Your requests"}
        title={admin ? "Service requests & approvals" : "My service requests"}
        description={admin ? "Review pending approvals and fulfill service catalog submissions." : "Track approval decisions and fulfillment status for your catalog requests."}
        action={!admin && (
          <Link to="/app/catalog" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            <Plus className="h-4 w-4" /> Browse catalog
          </Link>
        )}
      />
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search requests" value={searchValue} onChange={(e) => setSearchValue(e.target.value)} placeholder="Request ID or title" />
          <Field as="select" label="Approval status" value={filters.approvalStatus} onChange={(e) => setFilters((c) => ({ ...c, approvalStatus: e.target.value }))}>
            <option value="">All approvals</option>
            <option value="Pending Approval">Pending Approval</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="Not Required">Not Required</option>
          </Field>
          <Field as="select" label="Service category" value={filters.serviceCategory} onChange={(e) => setFilters((c) => ({ ...c, serviceCategory: e.target.value }))}>
            <option value="">All categories</option>
            {serviceCategories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </Field>
          <Field as="select" label="Status" value={filters.status} onChange={(e) => setFilters((c) => ({ ...c, status: e.target.value }))}>
            <option value="">All statuses</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
            <option value="Cancelled">Cancelled</option>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{meta.total} {meta.total === 1 ? "service request" : "service requests"}</span>
            {filters.approvalStatus && <ApprovalBadge approvalStatus={filters.approvalStatus} />}
          </div>
          {hasFilters && <button type="button" onClick={clear} className="text-xs font-semibold text-brand-700 hover:text-brand-800">Clear filters</button>}
        </div>
      </Card>
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => load(meta.page)} /></div>}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : (
        <TicketTable
          tickets={tickets}
          admin={admin}
          emptyTitle={hasFilters ? "No matching service requests" : "No service requests yet"}
          emptyDescription={hasFilters ? "Try clearing or changing filters." : "Browse the service catalog to submit your first service request."}
          emptyAction={hasFilters ? <Button variant="secondary" onClick={clear}>Clear filters</Button> : null}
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
