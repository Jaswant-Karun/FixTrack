import { useCallback, useEffect, useState } from "react";
import { Bell, Check, ChevronLeft, ChevronRight, Circle, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Card, EmptyState, ErrorState, Field, PageHeader } from "../components/ui";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";

const TYPES = [
  ["approval_required", "Approval required"],
  ["request_approved", "Request approved"],
  ["request_rejected", "Request rejected"],
  ["sla_warning", "SLA warning"],
  ["sla_breach", "SLA breach"],
  ["ticket_assigned", "Ticket assigned"],
  ["ticket_reassigned", "Ticket reassigned"],
  ["ticket_status_changed", "Status changed"],
  ["new_comment", "New comment"],
  ["mention", "Mention"],
  ["major_incident_declared", "Major incident"],
  ["ticket_updated", "Ticket updated"],
  ["system", "System"],
];

function timestamp(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function NotificationPage() {
  const notify = useToast();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [savingAll, setSavingAll] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/notifications", {
        params: { page, limit: 20, status, ...(type ? { type } : {}) },
      });
      setNotifications(data.data.notifications);
      setUnreadCount(data.data.unreadCount);
      setMeta(data.meta);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [page, status, type]);

  useEffect(() => {
    load();
  }, [load]);

  const setReadState = async (item, isRead) => {
    setSavingId(item._id);
    try {
      await api.patch(`/notifications/${item._id}/${isRead ? "read" : "unread"}`);
      window.dispatchEvent(new CustomEvent("fixtrack:notifications-updated"));
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSavingId("");
    }
  };

  const markAllRead = async () => {
    setSavingAll(true);
    try {
      await api.patch("/notifications/read-all");
      window.dispatchEvent(new CustomEvent("fixtrack:notifications-updated"));
      await load();
      notify("All notifications marked as read");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSavingAll(false);
    }
  };

  const openNotification = async (item) => {
    if (!item.link) return;
    if (!item.isRead) {
      setSavingId(item._id);
      try {
        await api.patch(`/notifications/${item._id}/read`);
        window.dispatchEvent(new CustomEvent("fixtrack:notifications-updated"));
      } catch (requestError) {
        notify(getErrorMessage(requestError), "error");
        setSavingId("");
        return;
      }
    }
    navigate(item.link);
  };

  return (
    <>
      <PageHeader
        eyebrow="Your account"
        title="Notifications"
        description="Review ticket updates, mentions, approval decisions, and SLA alerts."
        action={
          unreadCount > 0 && (
            <Button variant="secondary" loading={savingAll} disabled={savingAll} onClick={markAllRead}>
              <Check className="h-4 w-4" /> Mark all read
            </Button>
          )
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Field
          as="select"
          label="Read status"
          value={status}
          onChange={(event) => {
            setPage(1);
            setStatus(event.target.value);
          }}
        >
          <option value="all">All notifications</option>
          <option value="unread">Unread</option>
          <option value="read">Read</option>
        </Field>
        <Field
          as="select"
          label="Notification type"
          value={type}
          onChange={(event) => {
            setPage(1);
            setType(event.target.value);
          }}
        >
          <option value="">All types</option>
          {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Field>
      </div>

      {error && <div className="mb-5"><ErrorState message={error} onRetry={load} /></div>}

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500">Loading notifications...</Card>
      ) : notifications.length ? (
        <>
          <div className="space-y-3">
            {notifications.map((item) => (
              <Card key={item._id} className={`p-4 sm:p-5 ${item.isRead ? "" : "border-brand-200 bg-brand-50/30"}`}>
                <div className="flex items-start gap-3">
                  <div className={`mt-0.5 rounded-lg p-2 ${item.isRead ? "bg-slate-100 text-slate-500" : "bg-brand-100 text-brand-700"}`}>
                    {item.isRead ? <Bell className="h-4 w-4" /> : <Circle className="h-4 w-4 fill-current" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="font-semibold text-navy-950">{item.title}</h2>
                      <time className="text-xs text-slate-500" dateTime={item.createdAt}>{timestamp(item.createdAt)}</time>
                    </div>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{item.message}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {item.link && (
                        <button
                          type="button"
                          disabled={savingId === item._id}
                          onClick={() => openNotification(item)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline disabled:opacity-60"
                        >
                          Open related ticket <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingId === item._id}
                        onClick={() => setReadState(item, !item.isRead)}
                        className="text-xs font-semibold text-slate-600 hover:text-navy-950 disabled:opacity-60"
                      >
                        {item.isRead ? "Mark unread" : "Mark read"}
                      </button>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Showing {notifications.length} of {meta.total} · {unreadCount} unread
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                className="min-h-9 px-3 py-1.5"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <span className="text-xs tabular-nums text-slate-500">{meta.page} / {Math.max(1, meta.pages)}</span>
              <Button
                variant="secondary"
                className="min-h-9 px-3 py-1.5"
                disabled={page >= meta.pages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <Card>
          <EmptyState
            title="No notifications found"
            description="New ticket activity and service updates will appear here."
          />
        </Card>
      )}
    </>
  );
}
