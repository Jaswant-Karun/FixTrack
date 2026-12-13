import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Clock3, MessageSquare, Pencil, Send, UserRound, X } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, Card, ConfirmDialog, DetailSkeleton, EmptyState, ErrorState, Field, PageHeader, PriorityBadge, StatusBadge, TableSkeleton, formatDate } from "../components/ui";
import TicketForm from "../components/TicketForm";
import TicketTable from "../components/TicketTable";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];
const statuses = ["Open", "In Progress", "Resolved", "Closed", "Cancelled"];

const activityLabels = {
  created: "Ticket created",
  updated: "Ticket details updated",
  priority_changed: "Priority updated",
  status_changed: "Status changed",
  assigned: "Ticket assigned",
  resolved: "Ticket resolved",
  commented: "Comment added",
};

function activitySummary(item) {
  if (item.previousValue && item.newValue) {
    return `${item.previousValue} → ${item.newValue}`;
  }
  return item.newValue || "";
}

const defaultFilters = {
  status: "",
  category: "",
  priority: "",
  assignedTo: "",
  createdFrom: "",
  createdTo: "",
  search: "",
  sortBy: "updatedAt",
  order: "desc",
  limit: 10,
};

export function TicketListPage({ admin = false }) {
  const [tickets, setTickets] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState(defaultFilters);
  const [searchValue, setSearchValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!admin) return;
    api.get("/admin/users", { params: { role: "ADMIN", limit: 100 } })
      .then(({ data }) => setAdmins(data.data.users))
      .catch(() => {});
  }, [admin]);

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
      const { data } = await api.get("/tickets", {
        params: cleanParams({ page, limit: activeFilters.limit, sortBy: "updatedAt", ...activeFilters }),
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

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const clearFilters = () => {
    setSearchValue("");
    setFilters(defaultFilters);
  };

  const search = (event) => {
    event.preventDefault();
    updateFilter("search", searchValue.trim());
  };

  const hasActiveFilters = Boolean(
    filters.status ||
      filters.category ||
      filters.priority ||
      filters.assignedTo ||
      filters.createdFrom ||
      filters.createdTo ||
      filters.search,
  );

  return (
    <>
      <PageHeader
        eyebrow={admin ? "Administration" : "Your workspace"}
        title={admin ? "All tickets" : "My tickets"}
        description={admin ? "Search, review, and manage requests across your organization." : "Review request status, updates, and support conversations."}
        action={!admin && <Link to="/app/tickets/new" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"><span className="text-lg leading-none">+</span> New request</Link>}
      />
      <Card className="mb-4 p-4">
        <div className="space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row">
            <form onSubmit={search} className="flex flex-1 flex-col gap-2 sm:flex-row">
              <Field label="Search tickets" name="search" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Ticket number, title, or description" className="flex-1" />
              <Button type="submit" className="sm:mt-[1.65rem]">Search</Button>
            </form>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:w-[min(45rem,68%)] xl:grid-cols-5">
              <Field as="select" label="Status" value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
                <option value="">All statuses</option>
                {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
              </Field>
              <Field as="select" label="Category" value={filters.category} onChange={(event) => updateFilter("category", event.target.value)}>
                <option value="">All categories</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </Field>
              <Field as="select" label="Priority" value={filters.priority} onChange={(event) => updateFilter("priority", event.target.value)}>
                <option value="">All priorities</option>
                {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
              </Field>
              <Field as="select" label="Sort by" value={filters.sortBy} onChange={(event) => updateFilter("sortBy", event.target.value)}>
                <option value="updatedAt">Recently updated</option>
                <option value="createdAt">Date created</option>
                <option value="priority">Highest priority</option>
                <option value="title">Title</option>
              </Field>
              <Field as="select" label="Order" value={filters.order} onChange={(event) => updateFilter("order", event.target.value)}>
                <option value="desc">Newest / highest first</option>
                <option value="asc">Oldest / lowest first</option>
              </Field>
            </div>
          </div>
          <div className={`grid gap-3 sm:grid-cols-2 ${admin ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            <Field type="date" label="Created from" value={filters.createdFrom} onChange={(event) => updateFilter("createdFrom", event.target.value)} />
            <Field type="date" label="Created to" value={filters.createdTo} onChange={(event) => updateFilter("createdTo", event.target.value)} />
            {admin && (
              <Field as="select" label="Assigned to" value={filters.assignedTo} onChange={(event) => updateFilter("assignedTo", event.target.value)}>
                <option value="">All assignees</option>
                <option value="unassigned">Unassigned</option>
                {admins.map((person) => <option key={person._id} value={person._id}>{person.name}</option>)}
              </Field>
            )}
            <Field as="select" label="Per page" value={filters.limit} onChange={(event) => updateFilter("limit", Number(event.target.value))}>
              <option value={10}>10 per page</option>
              <option value={20}>20 per page</option>
              <option value={50}>50 per page</option>
            </Field>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{meta.total} {meta.total === 1 ? "ticket" : "tickets"} found</p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              Clear filters
            </button>
          )}
        </div>
      </Card>
      {error && <div className="mb-4"><ErrorState message={error} onRetry={() => load(meta.page)} /></div>}
      {loading ? (
        <TableSkeleton rows={6} />
      ) : (
        <TicketTable
          tickets={tickets}
          admin={admin}
          emptyTitle={hasActiveFilters ? "No matching tickets" : "No requests yet"}
          emptyDescription={hasActiveFilters ? "Try adjusting your search query or clearing active filters." : "New requests will appear here."}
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
      <span className="sr-only" aria-live="polite">{loading ? "Loading" : `${tickets.length} tickets loaded`}</span>
    </>
  );
}

export function CreateTicketPage() {
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const notify = useToast();
  const submit = async (payload) => {
    setSubmitting(true);
    try {
      const { data } = await api.post("/tickets", payload);
      notify(`Request ${data.data.ticket.ticketNumber} created`);
      navigate(`/app/tickets/${data.data.ticket._id}`);
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="New request" title="Tell us what needs attention" description="Share a few details so the support team can get to work." />
      <Card className="max-w-3xl p-5 sm:p-7">
        <TicketForm allowPriority onSubmit={submit} submitting={submitting} submitLabel="Submit request" />
      </Card>
    </>
  );
}

export function TicketDetailPage({ admin = false }) {
  const { id } = useParams();
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState(null);
  const [comments, setComments] = useState([]);
  const [activity, setActivity] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [resolutionDetails, setResolutionDetails] = useState("");
  const [pendingResolve, setPendingResolve] = useState(false);
  const detailBase = admin ? "/admin/tickets" : "/app/tickets";
  const canEdit = ticket && (admin || (ticket.createdBy?._id === user._id && ticket.status === "Open"));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ticketResponse, commentsResponse, activityResponse] = await Promise.all([
        api.get(`/tickets/${id}`),
        api.get(`/tickets/${id}/comments`),
        api.get(`/tickets/${id}/activity`),
      ]);
      setTicket(ticketResponse.data.data.ticket);
      setResolutionDetails(ticketResponse.data.data.ticket.resolutionDetails || "");
      setComments(commentsResponse.data.data.comments);
      setActivity(activityResponse.data.data.activity);
      if (admin) {
        const users = await api.get("/admin/users", { params: { role: "ADMIN", limit: 100 } });
        setAdmins(users.data.data.users);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id, admin]);

  useEffect(() => { load(); }, [load]);

  const saveTicket = async (payload) => {
    setSaving(true);
    try {
      const { data } = await api.put(`/tickets/${id}`, payload);
      setTicket(data.data.ticket);
      setEditing(false);
      notify("Ticket details updated");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (status) => {
    if (status === "Resolved" && !resolutionDetails.trim()) {
      setPendingResolve(true);
      return;
    }
    setPendingResolve(false);
    try {
      const payload = { status };
      if (status === "Resolved") payload.resolutionDetails = resolutionDetails.trim();
      const { data } = await api.patch(`/tickets/${id}/status`, payload);
      setTicket(data.data.ticket);
      notify(`Ticket marked ${status.toLowerCase()}`);
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const updatePriority = async (priority) => {
    try {
      const { data } = await api.put(`/tickets/${id}`, { priority });
      setTicket(data.data.ticket);
      notify(`Priority updated to ${priority}`);
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const assign = async (assignedTo) => {
    try {
      const { data } = await api.patch(`/tickets/${id}/assign`, { assignedTo: assignedTo || null });
      setTicket(data.data.ticket);
      notify(assignedTo ? "Ticket assigned" : "Ticket unassigned");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const addComment = async (event) => {
    event.preventDefault();
    if (!commentText.trim()) return;
    setSaving(true);
    try {
      await api.post(`/tickets/${id}/comments`, { content: commentText });
      setCommentText("");
      await load();
      notify("Comment added");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const cancelTicket = async () => {
    setSaving(true);
    try {
      await api.delete(`/tickets/${id}`);
      notify("Ticket cancelled");
      setConfirmCancel(false);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <DetailSkeleton />;
  if (error || !ticket) return <ErrorState message={error || "Ticket not found"} onRetry={load} />;

  const canCancel = ticket.status === "Open" && (admin || ticket.createdBy?._id === user._id);
  return (
    <>
      <div className="mb-5">
        <Link to={detailBase} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> Back to tickets</Link>
      </div>
      <PageHeader
        eyebrow={ticket.ticketNumber}
        title={ticket.title}
        description={`Created by ${ticket.createdBy?.name || "Unknown"} · ${formatDate(ticket.createdAt)}`}
        action={
          <div className="flex flex-wrap gap-2">
            {canEdit && !editing && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit</Button>}
            {canCancel && <Button variant="danger" onClick={() => setConfirmCancel(true)}><X className="h-4 w-4" /> Cancel ticket</Button>}
          </div>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <div className="min-w-0 space-y-5">
          <Card className="p-5 sm:p-7">
            {editing ? (
              <>
                <div className="mb-5"><h2 className="font-semibold text-navy-950">Edit ticket details</h2><p className="mt-1 text-sm text-slate-500">Keep the request concise and helpful.</p></div>
                <TicketForm initial={ticket} admin={admin} onSubmit={saveTicket} submitting={saving} />
                <Button variant="ghost" className="mt-2" onClick={() => setEditing(false)}>Cancel editing</Button>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={ticket.status} /><PriorityBadge priority={ticket.priority} />
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{ticket.category}</span>
                </div>
                <h2 className="mt-5 text-lg font-semibold text-navy-950">Issue description</h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">{ticket.description}</p>
                {ticket.resolutionDetails && (
                  <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50/70 p-4">
                    <h3 className="text-sm font-semibold text-emerald-900">Resolution</h3>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-emerald-800">{ticket.resolutionDetails}</p>
                  </div>
                )}
              </>
            )}
          </Card>
          {admin && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Manage ticket</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Field as="select" label="Update status" value={pendingResolve ? "Resolved" : ticket.status} onChange={(event) => updateStatus(event.target.value)}>
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </Field>
                <Field as="select" label="Priority" value={ticket.priority} onChange={(event) => updatePriority(event.target.value)}>
                  {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                </Field>
                {!["Closed", "Cancelled"].includes(ticket.status) ? (
                  <Field as="select" label="Assign to administrator" value={ticket.assignedTo?._id || ""} onChange={(event) => assign(event.target.value)}>
                    <option value="">Unassigned</option>
                    {admins.map((person) => <option key={person._id} value={person._id}>{person.name}</option>)}
                  </Field>
                ) : (
                  <div className="flex items-center gap-2 self-end rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                    <UserRound className="h-4 w-4 text-slate-400" /> Assigned to {ticket.assignedTo?.name || "nobody"}
                  </div>
                )}
              </div>
              {ticket.status !== "Resolved" && ticket.status !== "Closed" && ticket.status !== "Cancelled" && (
                <div className="mt-4 space-y-3">
                  <Field as="textarea" label="Resolution details (required to resolve)" value={resolutionDetails} onChange={(event) => setResolutionDetails(event.target.value)} maxLength={3000} placeholder="Describe the fix or next steps" />
                  {pendingResolve && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                      <span>Enter resolution details above, then confirm to mark this ticket resolved.</span>
                      <div className="flex gap-2">
                        <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" onClick={() => setPendingResolve(false)}>Cancel</Button>
                        <Button className="min-h-8 px-3 py-1 text-xs" disabled={!resolutionDetails.trim()} onClick={() => updateStatus("Resolved")}>Resolve ticket</Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-brand-600" />
              <h2 className="font-semibold text-navy-950">Conversation</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{comments.length}</span>
            </div>
            <div className="mt-5 space-y-4">
              {comments.length ? comments.map((comment) => (
                <article key={comment._id} className="flex gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">{comment.author?.name?.slice(0, 1).toUpperCase() || "?"}</div>
                  <div className="min-w-0 flex-1 rounded-xl bg-slate-50 px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-800">{comment.author?.name || "Unknown"} <span className="ml-1 text-xs font-normal text-slate-400">{comment.author?.role === "ADMIN" ? "Support" : "Member"}</span></p>
                      <time className="text-xs text-slate-400">{new Date(comment.createdAt).toLocaleString()}</time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{comment.content}</p>
                  </div>
                </article>
              )) : <EmptyState title="No messages yet" description="Use the conversation to share helpful details and updates." />}
            </div>
            {!["Closed", "Cancelled"].includes(ticket.status) && (
              <form onSubmit={addComment} className="mt-5 border-t border-slate-100 pt-5">
                <Field as="textarea" label="Add a comment" value={commentText} onChange={(event) => setCommentText(event.target.value)} maxLength={3000} placeholder="Write an update or ask a question..." />
                <div className="mt-3 flex justify-end"><Button type="submit" loading={saving} disabled={saving || !commentText.trim()}><Send className="h-4 w-4" /> Send comment</Button></div>
              </form>
            )}
          </Card>
        </div>
        <aside className="min-w-0 space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-2"><Clock3 className="h-5 w-5 text-brand-600" /><h2 className="font-semibold text-navy-950">Activity history</h2></div>
            <div className="mt-5 space-y-0">
              {activity.map((item, index) => (
                <div key={item._id} className="relative flex gap-3 pb-5 last:pb-0">
                  {index !== activity.length - 1 && <span className="absolute left-[7px] top-4 h-full w-px bg-slate-200" />}
                  <span className="relative mt-1 h-4 w-4 shrink-0 rounded-full border-4 border-brand-100 bg-brand-600" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-700">{activityLabels[item.action] || item.action.replaceAll("_", " ")}</p>
                    {activitySummary(item) && <p className="mt-1 text-xs text-slate-500">{activitySummary(item)}</p>}
                    <p className="mt-1 text-xs text-slate-400">{item.performedBy?.name || "System"} · {new Date(item.createdAt).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="divide-y divide-slate-100 p-5">
            <h2 className="pb-4 font-semibold text-navy-950">Request information</h2>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Created</span><span className="font-medium text-slate-700">{formatDate(ticket.createdAt)}</span></div>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Last updated</span><span className="font-medium text-slate-700">{formatDate(ticket.updatedAt)}</span></div>
            <div className="flex justify-between gap-3 py-3 text-sm"><span className="text-slate-500">Assigned to</span><span className="text-right font-medium text-slate-700">{ticket.assignedTo?.name || "Unassigned"}</span></div>
          </Card>
        </aside>
      </div>
      {confirmCancel && (
        <ConfirmDialog
          title="Cancel this request?"
          description="The request and its activity history will be retained, but it will no longer be active."
          confirmLabel="Cancel request"
          loading={saving}
          onCancel={() => setConfirmCancel(false)}
          onConfirm={cancelTicket}
        />
      )}
    </>
  );
}
