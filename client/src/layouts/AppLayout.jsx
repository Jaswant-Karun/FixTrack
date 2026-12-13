import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  BookOpen,
  Bug,
  CircleHelp,
  ClipboardList,
  FileCheck2,
  Gauge,
  GitPullRequest,
  Layers,
  LayoutDashboard,
  Laptop,
  LogOut,
  Menu,
  Plus,
  Settings,
  Star,
  UserCheck,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";

function notificationTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationError, setNotificationError] = useState("");
  const isAdmin = user?.role === "ADMIN";
  const isAgent = user?.role === "AGENT";
  const homePath = isAdmin ? "/admin" : isAgent ? "/agent" : "/app";

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    setNotificationError("");
    try {
      const response = await api.get("/notifications", { params: { limit: 6 } });
      if (response?.data?.data) {
        setNotifications(response.data.data.notifications || []);
        setUnreadCount(response.data.data.unreadCount || 0);
      }
    } catch (error) {
      setNotificationError(getErrorMessage(error));
    }
  }, [user]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const refresh = () => loadNotifications();
    window.addEventListener("fixtrack:notifications-updated", refresh);
    return () => window.removeEventListener("fixtrack:notifications-updated", refresh);
  }, [loadNotifications]);

  useEffect(() => {
    if (!menuOpen && !notifOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, notifOpen]);

  if (!user) return null;

  const markNotificationRead = async (item) => {
    if (!item.isRead) {
      try {
        await api.patch(`/notifications/${item._id}/read`);
        setNotifications((prev) => prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch (error) {
        notify(getErrorMessage(error), "error");
        return;
      }
    }
    setNotifOpen(false);
    if (item.link) navigate(item.link);
  };

  const markAllRead = async () => {
    try {
      await api.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (error) {
      notify(getErrorMessage(error), "error");
    }
  };

  const links = isAdmin
    ? [
        { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/notifications", label: "Notifications", icon: Bell },
        { to: "/admin/incidents", label: "Incidents", icon: AlertOctagon },
        { to: "/admin/problems", label: "Problems", icon: Bug },
        { to: "/admin/changes", label: "Changes", icon: GitPullRequest },
        { to: "/admin/catalog", label: "Service Catalog", icon: Layers },
        { to: "/admin/requests", label: "Service Requests", icon: FileCheck2 },
        { to: "/admin/tickets", label: "All tickets", icon: ClipboardList },
        { to: "/admin/teams", label: "Teams & Agents", icon: UserCheck },
        { to: "/admin/automations", label: "Workflow automation", icon: Workflow },
        { to: "/admin/knowledge", label: "Knowledge base", icon: BookOpen },
        { to: "/assets", label: "Asset inventory", icon: Laptop },
        { to: "/admin/sla", label: "SLA & Policies", icon: Gauge },
        { to: "/admin/users", label: "People", icon: Users },
        { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
        { to: "/admin/feedback", label: "Customer feedback", icon: Star },
        { to: "/admin/reports", label: "Advanced reports", icon: BarChart3 },
        { to: "/admin/audit-logs", label: "Audit log", icon: Activity },
        { to: "/admin/ticket-fields", label: "Ticket fields", icon: ClipboardList },
        { to: "/admin/profile", label: "My profile", icon: Settings },
      ]
    : isAgent
      ? [
          { to: "/agent", label: "Agent workspace", icon: LayoutDashboard, end: true },
          { to: "/notifications", label: "Notifications", icon: Bell },
          { to: "/agent/tickets", label: "Ticket queue", icon: ClipboardList },
          { to: "/agent/problems", label: "Problems", icon: Bug },
          { to: "/agent/changes", label: "Changes", icon: GitPullRequest },
          { to: "/agent/knowledge", label: "Knowledge base", icon: BookOpen },
          { to: "/assets", label: "Asset inventory", icon: Laptop },
          { to: "/agent/profile", label: "My profile", icon: Settings },
        ]
      : [
          { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
          { to: "/notifications", label: "Notifications", icon: Bell },
          { to: "/app/incidents", label: "Incidents", icon: AlertOctagon },
          { to: "/app/catalog", label: "Service Catalog", icon: Layers },
          { to: "/app/requests", label: "Service Requests", icon: FileCheck2 },
          { to: "/app/tickets", label: "My tickets", icon: ClipboardList },
          { to: "/app/tickets/new", label: "New request", icon: Plus },
          { to: "/knowledge", label: "Knowledge base", icon: BookOpen },
          { to: "/assets", label: "My assets", icon: Laptop },
          { to: "/app/profile", label: "My profile", icon: Settings },
        ];

  const signOut = async () => {
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      notify(error.response?.data?.error?.message || "Could not sign out. Please try again.", "error");
    }
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-950 text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <NavLink to={homePath} className="text-xl font-bold tracking-tight">
          Fix<span className="text-blue-300">Track</span>
        </NavLink>
        <button className="rounded-md p-2 text-slate-300 md:hidden" onClick={() => setMenuOpen(false)} aria-label="Close navigation">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="px-5 py-5">
        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="mt-0.5 text-xs text-slate-400">{isAdmin ? "Administrator" : isAgent ? "Support Agent" : "Member"}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3" aria-label="Main navigation">
        <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Workspace</p>
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                isActive ? "bg-brand-600 text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white"
              }`
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 px-3 py-4">
        <div className="mb-3 flex items-center gap-2 px-3 text-xs text-slate-400">
          <CircleHelp className="h-4 w-4" /> Need help? Open a request
        </div>
        <button
          onClick={signOut}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-[18px] w-[18px]" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 md:block">{sidebar}</aside>
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button className="absolute inset-0 bg-slate-950/40" onClick={() => setMenuOpen(false)} aria-label="Close navigation overlay" />
          <aside className="relative h-full w-[min(18rem,85vw)] shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="md:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-7">
          <div className="flex items-center gap-2 md:hidden">
            <button className="min-h-10 min-w-10 rounded-lg p-2 text-slate-600 hover:bg-slate-100" onClick={() => setMenuOpen(true)} aria-label="Open navigation">
              <Menu className="h-5 w-5" />
            </button>
            <NavLink to={homePath} className="text-lg font-bold tracking-tight text-navy-950">
              Fix<span className="text-brand-600">Track</span>
            </NavLink>
          </div>
          <div className="hidden items-center gap-2 text-sm text-slate-500 md:flex">
            <Activity className="h-4 w-4 text-brand-600" />
            {isAdmin ? "Service operations" : isAgent ? "Agent support desk" : "Your service workspace"}
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const opening = !notifOpen;
                  setNotifOpen(opening);
                  if (opening) loadNotifications();
                }}
                aria-label="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-navy-950">Notifications</span>
                    {unreadCount > 0 && (
                      <button type="button" onClick={markAllRead} className="text-xs font-semibold text-brand-700 hover:underline">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                    {notificationError ? (
                      <p className="py-4 text-center text-xs text-red-600">{notificationError}</p>
                    ) : notifications.length ? notifications.map((item) => (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => markNotificationRead(item)}
                        className={`w-full rounded-lg px-3 py-2 text-left transition hover:bg-slate-50 ${item.isRead ? "opacity-70" : "bg-brand-50/50"}`}
                      >
                        <p className="text-xs font-semibold text-navy-950">{item.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{item.message}</p>
                        <time className="mt-1 block text-[10px] text-slate-400" dateTime={item.createdAt}>
                          {notificationTime(item.createdAt)}
                        </time>
                      </button>
                    )) : (
                      <p className="py-6 text-center text-xs text-slate-400">No notifications yet.</p>
                    )}
                  </div>
                  <Link
                    to="/notifications"
                    onClick={() => setNotifOpen(false)}
                    className="mt-2 block border-t border-slate-100 pt-2 text-center text-xs font-semibold text-brand-700 hover:underline"
                  >
                    View all notifications
                  </Link>
                </div>
              )}
            </div>
            <span className="hidden text-right sm:block">
              <span className="block text-sm font-semibold text-slate-800">{user.name}</span>
              <span className="block text-xs text-slate-500">{user.email}</span>
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-7 lg:px-9">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
