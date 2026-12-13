import { useCallback, useEffect, useState } from "react";
import { AlertOctagon, ArrowLeft, ArrowRight, ArrowUpCircle, CheckCircle2, Clock3, Link2, MessageSquare, PauseCircle, Pencil, PlayCircle, RotateCcw, Send, ShieldCheck, Sparkles, Timer, Unlink, UserRound, UserRoundPlus, X, XCircle } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApprovalBadge, Button, Card, ConfirmDialog, DetailSkeleton, EmptyState, ErrorState, Field, MajorIncidentBadge, Modal, PageHeader, PriorityBadge, SeverityBadge, SlaBadge, SlaCountdown, StatusBadge, TableSkeleton, formatDate } from "../components/ui";
import TicketForm from "../components/TicketForm";
import TicketFeedback from "../components/TicketFeedback";
import KnowledgeSuggestions from "../components/KnowledgeSuggestions";
import DuplicateSuggestions from "../components/DuplicateSuggestions";
import TicketTable from "../components/TicketTable";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import api, { cleanParams, getErrorMessage } from "../services/api";

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];
const severities = ["SEV-1", "SEV-2", "SEV-3", "SEV-4"];
const assessmentLevels = ["Low", "Medium", "High", "Critical"];
const statuses = ["Open", "In Progress", "Resolved", "Closed", "Cancelled"];

const activityLabels = {
  created: "Ticket created",
  updated: "Ticket details updated",
  priority_changed: "Priority updated",
  severity_changed: "Severity updated",
  status_changed: "Status changed",
  assigned: "Ticket assigned",
  resolved: "Ticket resolved",
  reopened: "Incident reopened",
  escalated: "Incident escalated",
  major_incident_declared: "Major incident declared",
  major_incident_cleared: "Major incident cleared",
  related_linked: "Related incident linked",
  related_unlinked: "Related incident unlinked",
  knowledge_article_linked: "Knowledge article linked",
  knowledge_article_unlinked: "Knowledge article unlinked",
  service_requested: "Service requested",
  approval_requested: "Approval requested",
  approved: "Request approved",
  rejected: "Request rejected",
  sla_warning: "SLA warning triggered",
  sla_breached: "SLA target breached",
  sla_paused: "SLA clock paused",
  sla_resumed: "SLA clock resumed",
  commented: "Comment added",
  internal_note_added: "Internal note added",
  followed: "Ticket followed",
  unfollowed: "Ticket unfollowed",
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
  const [savedViews, setSavedViews] = useState([]);
  const [selectedSavedView, setSelectedSavedView] = useState("");
  const [savedViewName, setSavedViewName] = useState("");
  const [savedViewDefault, setSavedViewDefault] = useState(false);
  const [savedViewBusy, setSavedViewBusy] = useState(false);
  const [savedViewError, setSavedViewError] = useState("");
  const [deleteView, setDeleteView] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/ticket-views")
      .then(({ data }) => {
        if (!active) return;
        const views = data.data.views || [];
        setSavedViews(views);
        const defaultView = views.find((view) => view.isDefault);
        if (defaultView) {
          setFilters({ ...defaultFilters, ...defaultView.filters });
          setSearchValue(defaultView.filters.search || "");
          setSelectedSavedView(defaultView._id);
          setSavedViewName(defaultView.name);
          setSavedViewDefault(true);
        }
      })
      .catch((requestError) => {
        if (active) setSavedViewError(getErrorMessage(requestError));
      });
    return () => { active = false; };
  }, []);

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
    setSelectedSavedView("");
    setSavedViewName("");
    setSavedViewDefault(false);
  };

  const applySavedView = (viewId) => {
    setSelectedSavedView(viewId);
    setSavedViewError("");
    const view = savedViews.find((item) => item._id === viewId);
    if (!view) {
      setFilters(defaultFilters);
      setSearchValue("");
      setSavedViewName("");
      setSavedViewDefault(false);
      return;
    }
    setFilters({ ...defaultFilters, ...view.filters });
    setSearchValue(view.filters.search || "");
    setSavedViewName(view.name);
    setSavedViewDefault(view.isDefault);
  };

  const storeSavedView = async (update = false) => {
    if (update && !selectedSavedView) return;
    setSavedViewBusy(true);
    setSavedViewError("");
    try {
      const payload = {
        name: savedViewName,
        filters: { ...filters, search: searchValue.trim() },
        isDefault: savedViewDefault,
      };
      const { data } = update
        ? await api.put(`/ticket-views/${selectedSavedView}`, payload)
        : await api.post("/ticket-views", payload);
      const view = data.data.view;
      setSavedViews((current) => [
        ...current
          .filter((item) => item._id !== view._id)
          .map((item) => ({ ...item, isDefault: view.isDefault ? false : item.isDefault })),
        view,
      ].sort((left, right) => Number(right.isDefault) - Number(left.isDefault) || right.updatedAt.localeCompare(left.updatedAt)));
      setSelectedSavedView(view._id);
      setSavedViewName(view.name);
      setSavedViewDefault(view.isDefault);
    } catch (requestError) {
      setSavedViewError(getErrorMessage(requestError));
    } finally {
      setSavedViewBusy(false);
    }
  };

  const removeSavedView = async () => {
    if (!deleteView) return;
    setSavedViewBusy(true);
    setSavedViewError("");
    try {
      await api.delete(`/ticket-views/${deleteView._id}`);
      setSavedViews((current) => current.filter((view) => view._id !== deleteView._id));
      if (selectedSavedView === deleteView._id) {
        setSelectedSavedView("");
        setSavedViewName("");
        setSavedViewDefault(false);
        setFilters(defaultFilters);
        setSearchValue("");
      }
      setDeleteView(null);
    } catch (requestError) {
      setSavedViewError(getErrorMessage(requestError));
    } finally {
      setSavedViewBusy(false);
    }
  };

  const search = (event) => {
    event.preventDefault();
    updateFilter("search", searchValue.trim());
  };

  const hasActiveFilters = Boolean(
    filters.status ||
      filters.category ||
      filters.priority ||
      filters.severity ||
      filters.type ||
      filters.assignedTo ||
      filters.team ||
      filters.createdFrom ||
      filters.createdTo ||
      filters.search ||
      filters.isMajorIncident !== undefined && filters.isMajorIncident !== "" ||
      filters.escalationLevel !== undefined && filters.escalationLevel !== "",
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
          <div className="grid gap-3 border-b border-slate-100 pb-4 md:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1fr)_auto] md:items-end">
            <Field
              as="select"
              label="Saved views"
              value={selectedSavedView}
              onChange={(event) => applySavedView(event.target.value)}
            >
              <option value="">Choose a saved view</option>
              {savedViews.map((view) => (
                <option key={view._id} value={view._id}>
                  {view.name}{view.isDefault ? " · Default" : ""}
                </option>
              ))}
            </Field>
            <Field
              label="View name"
              value={savedViewName}
              onChange={(event) => setSavedViewName(event.target.value)}
              maxLength={60}
              placeholder="e.g. Open hardware incidents"
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={savedViewBusy} onClick={() => storeSavedView(false)}>
                Save new
              </Button>
              <Button
                variant="secondary"
                disabled={savedViewBusy || !selectedSavedView}
                onClick={() => storeSavedView(true)}
              >
                Update view
              </Button>
              <Button
                variant="ghost"
                disabled={savedViewBusy || !selectedSavedView}
                onClick={() => setDeleteView(savedViews.find((view) => view._id === selectedSavedView) || null)}
              >
                Delete
              </Button>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600 md:col-span-3">
              <input
                type="checkbox"
                checked={savedViewDefault}
                onChange={(event) => setSavedViewDefault(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Use this view by default when I open tickets
            </label>
          </div>
          {savedViewError && <p role="alert" className="text-sm text-red-700">{savedViewError}</p>}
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
      {deleteView && (
        <ConfirmDialog
          title={`Delete "${deleteView.name}"?`}
          description="This saved view will be removed from your account. Your tickets and filters are not affected."
          confirmLabel="Delete saved view"
          loading={savedViewBusy}
          onCancel={() => !savedViewBusy && setDeleteView(null)}
          onConfirm={removeSavedView}
        />
      )}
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
        <TicketForm
          allowPriority
          enableAssetSelection
          showDuplicateSuggestions
          onSubmit={submit}
          submitting={submitting}
          submitLabel="Submit request"
        />
      </Card>
    </>
  );
}

export function TicketDetailPage({ admin = false, agent = false }) {
  const { id } = useParams();
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [comments, setComments] = useState([]);
  const [activity, setActivity] = useState([]);
  const [supportUsers, setSupportUsers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [selectedAssignee, setSelectedAssignee] = useState("");
  const [selectedTeam, setSelectedTeam] = useState("");
  const [suggestion, setSuggestion] = useState(null);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentVisibility, setCommentVisibility] = useState("public");
  const [isFollowing, setIsFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [duplicateSuggestions, setDuplicateSuggestions] = useState([]);
  const [duplicateLoading, setDuplicateLoading] = useState(false);
  const [duplicateError, setDuplicateError] = useState("");
  const [duplicateSavingId, setDuplicateSavingId] = useState("");
  const [followSaving, setFollowSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmMajor, setConfirmMajor] = useState(false);
  const [majorReason, setMajorReason] = useState("");
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [escalateLevel, setEscalateLevel] = useState("1");
  const [escalateReason, setEscalateReason] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkCandidates, setLinkCandidates] = useState([]);
  const [selectedRelatedId, setSelectedRelatedId] = useState("");
  const [knowledgeModalOpen, setKnowledgeModalOpen] = useState(false);
  const [knowledgeCandidates, setKnowledgeCandidates] = useState([]);
  const [selectedKnowledgeArticleId, setSelectedKnowledgeArticleId] = useState("");
  const [knowledgeSaving, setKnowledgeSaving] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");
  const [resolutionDetails, setResolutionDetails] = useState("");
  const [pendingResolve, setPendingResolve] = useState(false);
  const [slaPauseOpen, setSlaPauseOpen] = useState(false);
  const [slaPauseReason, setSlaPauseReason] = useState("");
  const detailBase = admin ? "/admin/tickets" : agent ? "/agent/tickets" : "/app/tickets";
  const isStaff = ["ADMIN", "AGENT"].includes(user?.role);
  const canEdit = ticket && (admin || (ticket.createdBy?._id === user._id && ticket.status === "Open"));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ticketResponse, commentsResponse, activityResponse, teamsResponse] = await Promise.all([
        api.get(`/tickets/${id}`),
        api.get(`/tickets/${id}/comments`),
        api.get(`/tickets/${id}/activity`),
        admin ? api.get("/teams/workload") : Promise.resolve(null),
      ]);
      const loadedTicket = ticketResponse.data.data.ticket;
      setTicket(loadedTicket);
      const canViewFeedback =
        ["Resolved", "Closed"].includes(loadedTicket.status) &&
        (admin || loadedTicket.createdBy?._id === user?._id);
      const feedbackResponse = canViewFeedback
        ? await api.get(`/tickets/${id}/feedback`)
        : null;
      setFeedback(feedbackResponse?.data.data.feedback || null);
      setSelectedAssignee(loadedTicket.assignedTo?._id || "");
      setSuggestion(null);
      setResolutionDetails(loadedTicket.resolutionDetails || "");
      setComments(commentsResponse.data.data.comments);
      setActivity(activityResponse.data.data.activity);
      setIsFollowing(ticketResponse.data.data.followState?.isFollowing || false);
      setFollowerCount(ticketResponse.data.data.followState?.followerCount || 0);
      if (teamsResponse) {
        setSupportUsers(teamsResponse.data.data.agents);
        setTeams(teamsResponse.data.data.teams);
        const activeTeam = teamsResponse.data.data.teams.find(
          (team) => team._id === loadedTicket.team?._id && team.isActive,
        );
        setSelectedTeam(activeTeam?._id || "");
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id, admin, user?._id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!ticket || ticket.type !== "Incident") {
      setDuplicateSuggestions([]);
      return undefined;
    }
    let active = true;
    setDuplicateLoading(true);
    setDuplicateError("");
    api.get(`/tickets/${ticket._id}/duplicates`)
      .then(({ data }) => {
        if (active) setDuplicateSuggestions(data.data.suggestions || []);
      })
      .catch((requestError) => {
        if (active) setDuplicateError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setDuplicateLoading(false);
      });
    return () => { active = false; };
  }, [ticket?._id, ticket?.type]);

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

  const assign = async () => {
    setAssignmentSaving(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/assign`, {
        assignedTo: selectedAssignee || null,
        team: selectedTeam || null,
      });
      setTicket(data.data.ticket);
      setSelectedAssignee(data.data.ticket.assignedTo?._id || "");
      setSelectedTeam(data.data.ticket.team?._id || "");
      setSuggestion(null);
      notify(selectedAssignee ? "Ticket assigned" : "Ticket assignment updated");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setAssignmentSaving(false);
    }
  };

  const loadAssignmentSuggestion = async () => {
    setSuggestionLoading(true);
    try {
      const { data } = await api.get("/teams/suggestions", {
        params: {
          ticketId: id,
          ...(selectedTeam ? { teamId: selectedTeam } : {}),
          category: ticket.category,
        },
      });
      const result = data.data;
      setSuggestion(result);
      if (result.recommended?.user?._id) {
        setSelectedAssignee(result.recommended.user._id);
        if (result.team?._id) setSelectedTeam(result.team._id);
      }
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSuggestionLoading(false);
    }
  };

  const addComment = async (event) => {
    event.preventDefault();
    if (!commentText.trim()) return;
    setSaving(true);
    try {
      await api.post(`/tickets/${id}/comments`, { content: commentText, visibility: commentVisibility });
      setCommentText("");
      await load();
      notify(commentVisibility === "internal" ? "Internal note added" : "Comment added");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleFollow = async () => {
    setFollowSaving(true);
    try {
      const { data } = isFollowing
        ? await api.delete(`/tickets/${id}/follow`)
        : await api.post(`/tickets/${id}/follow`);
      setIsFollowing(data.data.isFollowing);
      setFollowerCount(data.data.followerCount);
      notify(data.data.isFollowing ? "Following this ticket" : "Unfollowed this ticket");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setFollowSaving(false);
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

  const updateClassification = async (updates) => {
    try {
      const { data } = await api.patch(`/tickets/${id}/classification`, updates);
      setTicket(data.data.ticket);
      notify("Incident classification updated");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const toggleMajorIncident = async () => {
    setSaving(true);
    try {
      const nextMajor = !ticket.isMajorIncident;
      const { data } = await api.patch(`/tickets/${id}/major-incident`, {
        isMajorIncident: nextMajor,
        reason: majorReason.trim() || undefined,
      });
      setTicket(data.data.ticket);
      setConfirmMajor(false);
      setMajorReason("");
      notify(nextMajor ? "Major incident declared" : "Major incident status cleared");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const escalate = async (event) => {
    event.preventDefault();
    if (escalateReason.trim().length < 4) return;
    setSaving(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/escalate`, {
        escalationLevel: Number(escalateLevel),
        reason: escalateReason.trim(),
      });
      setTicket(data.data.ticket);
      setEscalateReason("");
      notify(`Escalated to L${escalateLevel}`);
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const submitReopen = async (event) => {
    event.preventDefault();
    if (reopenReason.trim().length < 4) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/tickets/${id}/reopen`, { reason: reopenReason.trim() });
      setTicket(data.data.ticket);
      setReopenOpen(false);
      setReopenReason("");
      notify("Incident reopened");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const openLinkModal = async () => {
    setLinkOpen(true);
    try {
      const { data } = await api.get("/incidents", { params: { limit: 30, sortBy: "updatedAt", order: "desc" } });
      const linkedIds = new Set((ticket.relatedIncidents || []).map((item) => item._id));
      setLinkCandidates(
        (data.data.tickets || []).filter((item) => item._id !== ticket._id && !linkedIds.has(item._id)),
      );
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const linkRelated = async (event) => {
    event.preventDefault();
    if (!selectedRelatedId) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/tickets/${id}/related`, { relatedTicketId: selectedRelatedId });
      setTicket(data.data.ticket);
      setSelectedRelatedId("");
      setLinkOpen(false);
      notify("Related incident linked");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const unlinkRelated = async (relatedId) => {
    try {
      const { data } = await api.delete(`/tickets/${id}/related/${relatedId}`);
      setTicket(data.data.ticket);
      notify("Related incident unlinked");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const openKnowledgeLinkModal = async () => {
    setKnowledgeModalOpen(true);
    setSelectedKnowledgeArticleId("");
    try {
      const { data } = await api.get("/knowledge/articles", {
        params: { category: ticket.category, limit: 30 },
      });
      const linkedIds = new Set((ticket.knowledgeArticles || []).map((article) => article._id));
      setKnowledgeCandidates((data.data.articles || []).filter((article) => !linkedIds.has(article._id)));
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const linkKnowledgeArticle = async (event) => {
    event.preventDefault();
    if (!selectedKnowledgeArticleId) return;
    setKnowledgeSaving(true);
    try {
      const { data } = await api.post(`/tickets/${id}/knowledge-articles`, {
        articleId: selectedKnowledgeArticleId,
      });
      setTicket(data.data.ticket);
      setKnowledgeModalOpen(false);
      notify("Knowledge article linked");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setKnowledgeSaving(false);
    }
  };

  const unlinkKnowledgeArticle = async (articleId) => {
    try {
      const { data } = await api.delete(`/tickets/${id}/knowledge-articles/${articleId}`);
      setTicket(data.data.ticket);
      notify("Knowledge article unlinked");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const decideDuplicate = async (candidateId, decision) => {
    setDuplicateSavingId(candidateId);
    try {
      const { data } = await api.post(`/tickets/${id}/duplicates/${candidateId}`, { decision });
      setDuplicateSuggestions((current) => current.map((suggestion) =>
        suggestion.candidateTicket?._id === candidateId
          ? { ...suggestion, ...data.data.suggestion }
          : suggestion,
      ));
      notify(decision === "confirmed" ? "Duplicate suggestion confirmed" : "Duplicate suggestion dismissed");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setDuplicateSavingId("");
    }
  };

  const decideApproval = async (decision) => {
    if (decision === "Rejected" && !approvalNote.trim()) {
      notify("Please provide a reason before rejecting", "error");
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.patch(`/service-requests/${id}/approval`, {
        decision,
        note: approvalNote.trim(),
      });
      setTicket(data.data.ticket);
      setApprovalNote("");
      notify(`Service request ${decision.toLowerCase()}`);
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const pauseSla = async (event) => {
    event.preventDefault();
    if (slaPauseReason.trim().length < 3) return;
    setSaving(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/sla/pause`, { reason: slaPauseReason.trim() });
      setTicket(data.data.ticket);
      setSlaPauseOpen(false);
      setSlaPauseReason("");
      notify("SLA timer paused");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const resumeSla = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/sla/resume`);
      setTicket(data.data.ticket);
      notify("SLA timer resumed");
      load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <DetailSkeleton />;
  if (error || !ticket) return <ErrorState message={error || "Ticket not found"} onRetry={load} />;

  const canCancel = ticket.status === "Open" && (admin || ticket.createdBy?._id === user._id);
  const canReopen =
    (admin && ["Resolved", "Closed"].includes(ticket.status)) ||
    (!admin && ticket.createdBy?._id === user._id && ticket.status === "Resolved");
  return (
    <>
      <div className="mb-5">
        <Link to={detailBase} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> Back to tickets</Link>
      </div>
      {ticket.isMajorIncident && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">Major Incident Active</p>
              <p className="text-xs text-red-700">
                Declared {ticket.majorIncidentDeclaredAt ? formatDate(ticket.majorIncidentDeclaredAt) : "recently"}
                {ticket.majorIncidentDeclaredBy?.name ? ` by ${ticket.majorIncidentDeclaredBy.name}` : ""}
              </p>
            </div>
          </div>
          <MajorIncidentBadge />
        </div>
      )}
      <PageHeader
        eyebrow={`${ticket.type || "Incident"} · ${ticket.ticketNumber}`}
        title={ticket.title}
        description={`Created by ${ticket.createdBy?.name || "Unknown"} · ${formatDate(ticket.createdAt)}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-1 text-xs text-slate-500">{followerCount} {followerCount === 1 ? "follower" : "followers"}</span>
            <Button variant="secondary" loading={followSaving} disabled={followSaving} aria-pressed={isFollowing} onClick={toggleFollow}>
              <UserRoundPlus className="h-4 w-4" /> {isFollowing ? "Following" : "Follow"}
            </Button>
            {canEdit && !editing && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit</Button>}
            {canReopen && <Button variant="secondary" onClick={() => setReopenOpen(true)}><RotateCcw className="h-4 w-4" /> Reopen incident</Button>}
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
                <TicketForm
                  initial={ticket}
                  admin={admin}
                  enableCustomFields={ticket.type !== "Service Request"}
                  onSubmit={saveTicket}
                  submitting={saving}
                />
                <Button variant="ghost" className="mt-2" onClick={() => setEditing(false)}>Cancel editing</Button>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {ticket.severity && <SeverityBadge severity={ticket.severity} />}
                  <StatusBadge status={ticket.status} />
                  <PriorityBadge priority={ticket.priority} />
                  <ApprovalBadge approvalStatus={ticket.approvalStatus} />
                  {ticket.isMajorIncident && <MajorIncidentBadge />}
                  {ticket.escalationLevel > 0 && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                      Escalated L{ticket.escalationLevel}
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{ticket.category}</span>
                  {ticket.tags?.map((tag) => (
                    <span key={tag} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{tag}</span>
                  ))}
                </div>
                <h2 className="mt-5 text-lg font-semibold text-navy-950">Issue description</h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">{ticket.description}</p>
                {ticket.asset && (
                  <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                    <h3 className="text-sm font-semibold text-navy-950">Related IT asset</h3>
                    <Link to={`/assets/${ticket.asset._id}`} className="mt-2 inline-flex flex-wrap items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
                      <span>{ticket.asset.assetTag} · {ticket.asset.name}</span>
                      <span className="text-xs text-slate-500">{ticket.asset.status}</span>
                    </Link>
                  </div>
                )}
                {ticket.customFields && Object.keys(ticket.customFields).length > 0 && (
                  <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <h3 className="text-sm font-semibold text-navy-950">Submitted request details</h3>
                    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                      {Object.entries(ticket.customFields).map(([key, val]) => {
                        const fieldDef = ticket.catalogItem?.formFields?.find((f) => f.name === key);
                        return (
                          <div key={key}>
                            <dt className="text-xs font-medium text-slate-500">{fieldDef?.label || key}</dt>
                            <dd className="mt-0.5 text-sm font-medium text-slate-800">{String(val)}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                )}
                {ticket.approvalNote && (
                  <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/70 p-4">
                    <h3 className="text-sm font-semibold text-navy-950">Approval note ({ticket.approvalStatus})</h3>
                    <p className="mt-1 text-sm text-slate-700">{ticket.approvalNote}</p>
                  </div>
                )}
                {ticket.resolutionDetails && (
                  <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50/70 p-4">
                    <h3 className="text-sm font-semibold text-emerald-900">Resolution</h3>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-emerald-800">{ticket.resolutionDetails}</p>
                  </div>
                )}
              </>
            )}
          </Card>
          <TicketFeedback
            ticket={ticket}
            feedback={feedback}
            canSubmit={ticket.createdBy?._id === user?._id}
            onFeedbackChange={setFeedback}
          />
          {(ticket.knowledgeArticles?.length > 0 || isStaff) && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold text-navy-950">Linked knowledge articles</h2>
                {isStaff && (
                  <Button variant="secondary" onClick={openKnowledgeLinkModal}>
                    <Link2 className="h-4 w-4" /> Link article
                  </Button>
                )}
              </div>
              {ticket.knowledgeArticles?.length ? (
                <ul className="mt-3 divide-y divide-slate-100">
                  {ticket.knowledgeArticles.map((article) => (
                    <li key={article._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <Link
                        to={`/knowledge/articles/${article.slug}`}
                        className="min-w-0 flex-1 text-sm font-medium text-brand-700 hover:underline"
                      >
                        <span className="block truncate">{article.title}</span>
                        <span className="mt-0.5 block truncate text-xs font-normal text-slate-500">{article.summary}</span>
                      </Link>
                      {isStaff && (
                        <Button
                          variant="ghost"
                          className="shrink-0"
                          aria-label={`Unlink ${article.title}`}
                          onClick={() => unlinkKnowledgeArticle(article._id)}
                        >
                          <Unlink className="h-4 w-4" /> Unlink
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No knowledge articles are linked to this ticket yet.</p>
              )}
            </Card>
          )}
          <KnowledgeSuggestions category={ticket.category} search={`${ticket.title} ${ticket.description}`} />
          {ticket.type === "Incident" && (
            <DuplicateSuggestions
              suggestions={duplicateSuggestions}
              loading={duplicateLoading}
              error={duplicateError}
              detailBase={detailBase}
              canDecide={isStaff}
              savingId={duplicateSavingId}
              onDecision={decideDuplicate}
            />
          )}
          {admin && ticket.type === "Service Request" && ticket.approvalStatus === "Pending Approval" && (
            <Card className="border-amber-200 bg-amber-50/50 p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-amber-700" />
                <h2 className="font-semibold text-navy-950">Approval decision required</h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">Review the submitted request details above before approving or rejecting.</p>
              <Field
                className="mt-4"
                as="textarea"
                label="Decision note (required to reject)"
                value={approvalNote}
                onChange={(event) => setApprovalNote(event.target.value)}
                maxLength={500}
                placeholder="Add approval conditions or rejection reason"
              />
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button variant="danger" disabled={saving} onClick={() => decideApproval("Rejected")}>
                  <XCircle className="h-4 w-4" /> Reject request
                </Button>
                <Button disabled={saving} loading={saving} onClick={() => decideApproval("Approved")}>
                  <CheckCircle2 className="h-4 w-4" /> Approve request
                </Button>
              </div>
            </Card>
          )}
          {admin && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Manage ticket</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field as="select" label="Update status" value={pendingResolve ? "Resolved" : ticket.status} onChange={(event) => updateStatus(event.target.value)}>
                  {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                </Field>
                <Field as="select" label="Priority" value={ticket.priority} onChange={(event) => updatePriority(event.target.value)}>
                  {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                </Field>
                {!["Closed", "Cancelled"].includes(ticket.status) ? (
                  <>
                    <Field
                      as="select"
                      label="Assign to team"
                      value={selectedTeam}
                      onChange={(event) => {
                        const nextTeamId = event.target.value;
                        setSelectedTeam(nextTeamId);
                        const nextTeam = teams.find((team) => team._id === nextTeamId);
                        if (
                          selectedAssignee &&
                          nextTeamId &&
                          !nextTeam?.members?.some((member) => member._id === selectedAssignee)
                        ) {
                          setSelectedAssignee("");
                        }
                        setSuggestion(null);
                      }}
                    >
                      <option value="">No team</option>
                      {teams.filter((team) => team.isActive).map((team) => (
                        <option key={team._id} value={team._id}>{team.name}</option>
                      ))}
                    </Field>
                    <Field
                      as="select"
                      label="Assign to agent"
                      value={selectedAssignee}
                      onChange={(event) => {
                        setSelectedAssignee(event.target.value);
                        setSuggestion(null);
                      }}
                    >
                      <option value="">Unassigned</option>
                      {supportUsers
                        .filter((person) => !selectedTeam || teams.find((team) => team._id === selectedTeam)?.members?.some((member) => member._id === person._id))
                        .map((person) => (
                          <option key={person._id} value={person._id}>{person.name} ({person.role === "ADMIN" ? "Admin" : "Agent"})</option>
                        ))}
                    </Field>
                    <div className="flex flex-wrap items-end gap-2">
                      <Button
                        variant="secondary"
                        onClick={loadAssignmentSuggestion}
                        loading={suggestionLoading}
                        disabled={suggestionLoading}
                      >
                        <Sparkles className="h-4 w-4" /> Suggest
                      </Button>
                      <Button
                        onClick={assign}
                        loading={assignmentSaving}
                        disabled={assignmentSaving || suggestionLoading}
                      >
                        Save assignment
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 self-end rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                    <UserRound className="h-4 w-4 text-slate-400" /> Assigned to {ticket.assignedTo?.name || "nobody"}
                  </div>
                )}
              </div>
              {suggestion && (
                <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">
                  {suggestion.recommended
                    ? `Suggested: ${suggestion.recommended.user.name} · ${suggestion.recommended.reason}`
                    : "No eligible support agents are available for this assignment."}
                  {suggestion.strategyUsed ? ` · Strategy: ${suggestion.strategyUsed.replaceAll("_", " ")}` : ""}
                </p>
              )}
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
              <div className="mt-5 border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-navy-950">Incident classification &amp; major incident</h3>
                  {!["Closed", "Cancelled"].includes(ticket.status) && (
                    <Button
                      variant={ticket.isMajorIncident ? "secondary" : "danger"}
                      className="min-h-9 px-3 py-1.5 text-xs"
                      onClick={() => setConfirmMajor(true)}
                    >
                      <AlertOctagon className="h-3.5 w-3.5" />
                      {ticket.isMajorIncident ? "Clear major incident" : "Declare major incident"}
                    </Button>
                  )}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Field as="select" label="Severity" value={ticket.severity || "SEV-3"} onChange={(event) => updateClassification({ severity: event.target.value })}>
                    {severities.map((sev) => <option key={sev} value={sev}>{sev}</option>)}
                  </Field>
                  <Field as="select" label="Impact" value={ticket.impact || "Medium"} onChange={(event) => updateClassification({ impact: event.target.value })}>
                    {assessmentLevels.map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
                  </Field>
                  <Field as="select" label="Urgency" value={ticket.urgency || "Medium"} onChange={(event) => updateClassification({ urgency: event.target.value })}>
                    {assessmentLevels.map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
                  </Field>
                </div>
              </div>
              {!["Resolved", "Closed", "Cancelled"].includes(ticket.status) && (
                <form onSubmit={escalate} className="mt-5 border-t border-slate-100 pt-5">
                  <h3 className="text-sm font-semibold text-navy-950">Escalate incident</h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
                    <Field as="select" label="Escalation tier" value={escalateLevel} onChange={(event) => setEscalateLevel(event.target.value)}>
                      <option value="1">Level 1 · Specialist</option>
                      <option value="2">Level 2 · Engineering</option>
                      <option value="3">Level 3 · Incident Bridge</option>
                    </Field>
                    <Field label="Escalation reason" value={escalateReason} onChange={(event) => setEscalateReason(event.target.value)} minLength={4} maxLength={500} placeholder="Why does this require escalation?" required />
                    <Button type="submit" variant="secondary" disabled={saving || escalateReason.trim().length < 4}>
                      <ArrowUpCircle className="h-4 w-4" /> Escalate
                    </Button>
                  </div>
                </form>
              )}
              <div className="mt-5 border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-navy-950">Related incidents</h3>
                  <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" onClick={openLinkModal}>
                    <Link2 className="h-3.5 w-3.5" /> Link related incident
                  </Button>
                </div>
                {ticket.relatedIncidents?.length ? (
                  <div className="mt-3 space-y-2">
                    {ticket.relatedIncidents.map((rel) => (
                      <div key={rel._id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                        <Link to={`/admin/tickets/${rel._id}`} className="min-w-0 flex-1 truncate font-medium text-brand-700 hover:underline">
                          {rel.ticketNumber} · {rel.title}
                        </Link>
                        <div className="flex items-center gap-2">
                          {rel.severity && <SeverityBadge severity={rel.severity} />}
                          <button type="button" onClick={() => unlinkRelated(rel._id)} aria-label={`Unlink ${rel.ticketNumber}`} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">No linked incidents yet.</p>
                )}
              </div>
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
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${comment.visibility === "internal" ? "bg-amber-100 text-amber-800" : "bg-brand-50 text-brand-700"}`}>{comment.author?.name?.slice(0, 1).toUpperCase() || "?"}</div>
                  <div className={`min-w-0 flex-1 rounded-xl border px-4 py-3 ${comment.visibility === "internal" ? "border-amber-200 bg-amber-50" : "border-slate-100 bg-slate-50"}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800">{comment.author?.name || "Unknown"} <span className="ml-1 text-xs font-normal text-slate-400">{["ADMIN", "AGENT"].includes(comment.author?.role) ? "Support" : "Member"}</span></p>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${comment.visibility === "internal" ? "bg-amber-200 text-amber-900" : "bg-white text-slate-500"}`}>
                          {comment.visibility === "internal" ? "Internal note" : "Public reply"}
                        </span>
                      </div>
                      <time className="text-xs text-slate-400" dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{comment.content}</p>
                  </div>
                </article>
              )) : <EmptyState title="No messages yet" description="Use the conversation to share helpful details and updates." />}
            </div>
            {!["Closed", "Cancelled"].includes(ticket.status) && (
              <form onSubmit={addComment} className="mt-5 border-t border-slate-100 pt-5">
                {isStaff && (
                  <Field
                    as="select"
                    label="Reply visibility"
                    value={commentVisibility}
                    onChange={(event) => setCommentVisibility(event.target.value)}
                    className="mb-3"
                  >
                    <option value="public">Public reply</option>
                    <option value="internal">Private internal note</option>
                  </Field>
                )}
                <Field as="textarea" label="Add a comment" aria-label="Add a comment" hint="Mention a ticket participant or teammate with @email to notify them." value={commentText} onChange={(event) => setCommentText(event.target.value)} maxLength={3000} placeholder="Write an update or ask a question..." />
                <div className="mt-3 flex justify-end"><Button type="submit" loading={saving} disabled={saving || !commentText.trim()}><Send className="h-4 w-4" /> {commentVisibility === "internal" ? "Add internal note" : "Send comment"}</Button></div>
              </form>
            )}
          </Card>
        </div>
        <aside className="min-w-0 space-y-5">
          {ticket.slaSnapshot && (
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Timer className="h-5 w-5 text-brand-600" />
                  <h2 className="font-semibold text-navy-950">SLA tracking</h2>
                </div>
                <SlaBadge status={ticket.slaSnapshot.overallStatus} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {ticket.slaSnapshot.policyName} · {ticket.slaSnapshot.businessHoursEnabled ? `Business hours (${ticket.slaSnapshot.timezone})` : "24/7 calendar"}
              </p>
              {ticket.slaSnapshot.isPaused && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <strong>Clock paused:</strong> {ticket.slaSnapshot.pauseReason || "On hold"}
                </div>
              )}
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">First response</span>
                    <SlaBadge status={ticket.slaSnapshot.response?.status} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <SlaCountdown
                      metric={ticket.slaSnapshot.response}
                      evaluatedAt={ticket.slaSnapshot.evaluatedAt}
                      isPaused={ticket.slaSnapshot.isPaused}
                    />
                    {ticket.slaSnapshot.response?.dueAt && (
                      <span className="text-[11px] text-slate-400">
                        Due {new Date(ticket.slaSnapshot.response.dueAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">Resolution</span>
                    <SlaBadge status={ticket.slaSnapshot.resolution?.status} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <SlaCountdown
                      metric={ticket.slaSnapshot.resolution}
                      evaluatedAt={ticket.slaSnapshot.evaluatedAt}
                      isPaused={ticket.slaSnapshot.isPaused}
                    />
                    {ticket.slaSnapshot.resolution?.dueAt && (
                      <span className="text-[11px] text-slate-400">
                        Due {new Date(ticket.slaSnapshot.resolution.dueAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {admin && ["Open", "In Progress"].includes(ticket.status) && ticket.approvalStatus !== "Pending Approval" && (
                <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
                  {ticket.slaSnapshot.isPaused ? (
                    <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" disabled={saving} onClick={resumeSla}>
                      <PlayCircle className="h-3.5 w-3.5" /> Resume SLA
                    </Button>
                  ) : (
                    <Button variant="secondary" className="min-h-8 px-3 py-1 text-xs" disabled={saving} onClick={() => setSlaPauseOpen(true)}>
                      <PauseCircle className="h-3.5 w-3.5" /> Pause SLA
                    </Button>
                  )}
                </div>
              )}
            </Card>
          )}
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
            <h2 className="pb-4 font-semibold text-navy-950">Incident information</h2>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Severity</span><span className="font-medium text-slate-700">{ticket.severity || "SEV-3"}</span></div>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Impact / Urgency</span><span className="font-medium text-slate-700">{ticket.impact || "Medium"} / {ticket.urgency || "Medium"}</span></div>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Escalation</span><span className="font-medium text-slate-700">{ticket.escalationLevel ? `Level ${ticket.escalationLevel}` : "Standard (L0)"}</span></div>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Created</span><span className="font-medium text-slate-700">{formatDate(ticket.createdAt)}</span></div>
            <div className="flex justify-between py-3 text-sm"><span className="text-slate-500">Last updated</span><span className="font-medium text-slate-700">{formatDate(ticket.updatedAt)}</span></div>
            <div className="flex justify-between gap-3 py-3 text-sm"><span className="text-slate-500">Assigned to</span><span className="text-right font-medium text-slate-700">{ticket.assignedTo?.name || "Unassigned"}</span></div>
          </Card>
          {!admin && ticket.relatedIncidents?.length > 0 && (
            <Card className="p-5">
              <h2 className="font-semibold text-navy-950">Related incidents</h2>
              <div className="mt-3 space-y-2">
                {ticket.relatedIncidents.map((rel) => (
                  <div key={rel._id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {rel.ticketNumber} · {rel.title} ({rel.status})
                  </div>
                ))}
              </div>
            </Card>
          )}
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
      {confirmMajor && (
        <Modal title={ticket.isMajorIncident ? "Clear major incident status?" : "Declare major incident?"} onClose={() => !saving && setConfirmMajor(false)} disableClose={saving}>
          <p className="text-sm leading-6 text-slate-500">
            {ticket.isMajorIncident
              ? "This will remove the active Major Incident flag while retaining all audit history."
              : "Declaring a Major Incident escalates severity to SEV-1 and priority to Critical, and highlights this incident across dashboards."}
          </p>
          <Field className="mt-4" label="Declaration note (optional)" value={majorReason} onChange={(event) => setMajorReason(event.target.value)} maxLength={500} placeholder="Impact scope or bridge reference" />
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setConfirmMajor(false)} disabled={saving}>Cancel</Button>
            <Button variant={ticket.isMajorIncident ? "primary" : "danger"} loading={saving} disabled={saving} onClick={toggleMajorIncident}>
              {ticket.isMajorIncident ? "Clear flag" : "Declare major incident"}
            </Button>
          </div>
        </Modal>
      )}
      {reopenOpen && (
        <Modal title="Reopen incident" onClose={() => !saving && setReopenOpen(false)} disableClose={saving}>
          <form onSubmit={submitReopen} className="space-y-4">
            <p className="text-sm text-slate-500">Provide a reason for reopening this incident. It will return to Open status and log an audit entry.</p>
            <Field as="textarea" label="Reopen reason" value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} minLength={4} maxLength={500} placeholder="Issue recurred after fix deployment" required />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setReopenOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving} disabled={saving || reopenReason.trim().length < 4}>Reopen incident</Button>
            </div>
          </form>
        </Modal>
      )}
      {linkOpen && (
        <Modal title="Link related incident" onClose={() => !saving && setLinkOpen(false)} disableClose={saving}>
          <form onSubmit={linkRelated} className="space-y-4">
            {linkCandidates.length ? (
              <Field as="select" label="Select incident" value={selectedRelatedId} onChange={(event) => setSelectedRelatedId(event.target.value)} required>
                <option value="">Choose an incident...</option>
                {linkCandidates.map((item) => (
                  <option key={item._id} value={item._id}>{item.ticketNumber} · {item.title} ({item.severity || "SEV-3"})</option>
                ))}
              </Field>
            ) : (
              <p className="text-sm text-slate-500">No other unlinked incidents found.</p>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setLinkOpen(false)} disabled={saving}>Close</Button>
              {linkCandidates.length > 0 && <Button type="submit" loading={saving} disabled={saving || !selectedRelatedId}>Link incident</Button>}
            </div>
          </form>
        </Modal>
      )}
      {knowledgeModalOpen && (
        <Modal
          title="Link knowledge article"
          onClose={() => !knowledgeSaving && setKnowledgeModalOpen(false)}
          disableClose={knowledgeSaving}
        >
          <form onSubmit={linkKnowledgeArticle} className="space-y-4">
            {knowledgeCandidates.length ? (
              <Field
                as="select"
                label="Published article"
                value={selectedKnowledgeArticleId}
                onChange={(event) => setSelectedKnowledgeArticleId(event.target.value)}
                required
              >
                <option value="">Choose an article...</option>
                {knowledgeCandidates.map((article) => (
                  <option key={article._id} value={article._id}>{article.title}</option>
                ))}
              </Field>
            ) : (
              <p className="text-sm text-slate-500">No additional published articles in this category can be linked.</p>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setKnowledgeModalOpen(false)} disabled={knowledgeSaving}>
                Cancel
              </Button>
              {knowledgeCandidates.length > 0 && (
                <Button
                  type="submit"
                  loading={knowledgeSaving}
                  disabled={knowledgeSaving || !selectedKnowledgeArticleId}
                >
                  Link article
                </Button>
              )}
            </div>
          </form>
        </Modal>
      )}
      {slaPauseOpen && (
        <Modal title="Pause SLA clock" onClose={() => !saving && setSlaPauseOpen(false)} disableClose={saving}>
          <form onSubmit={pauseSla} className="space-y-4">
            <p className="text-sm text-slate-500">
              Pause the SLA timer while awaiting customer feedback or external vendor action. Remaining budget is preserved until resumed.
            </p>
            <Field
              label="Pause reason"
              value={slaPauseReason}
              onChange={(event) => setSlaPauseReason(event.target.value)}
              minLength={3}
              maxLength={200}
              placeholder="e.g. Waiting for requester confirmation"
              required
            />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setSlaPauseOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving} disabled={saving || slaPauseReason.trim().length < 3}>Pause SLA</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
