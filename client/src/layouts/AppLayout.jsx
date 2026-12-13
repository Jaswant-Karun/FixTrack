import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  BarChart3,
  CircleHelp,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export default function AppLayout() {
  const { user, logout } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = user?.role === "ADMIN";

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  if (!user) return null;
  const links = isAdmin
    ? [
        { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
        { to: "/admin/incidents", label: "Incidents", icon: AlertOctagon },
        { to: "/admin/tickets", label: "All tickets", icon: ClipboardList },
        { to: "/admin/users", label: "People", icon: Users },
        { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
        { to: "/admin/profile", label: "My profile", icon: Settings },
      ]
    : [
        { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
        { to: "/app/incidents", label: "Incidents", icon: AlertOctagon },
        { to: "/app/tickets", label: "My tickets", icon: ClipboardList },
        { to: "/app/tickets/new", label: "New request", icon: Plus },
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
        <NavLink to={isAdmin ? "/admin" : "/app"} className="text-xl font-bold tracking-tight">
          Fix<span className="text-blue-300">Track</span>
        </NavLink>
        <button className="rounded-md p-2 text-slate-300 md:hidden" onClick={() => setMenuOpen(false)} aria-label="Close navigation">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="px-5 py-5">
        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="mt-0.5 text-xs text-slate-400">{isAdmin ? "Administrator" : "Member"}</p>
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
            <NavLink to={isAdmin ? "/admin" : "/app"} className="text-lg font-bold tracking-tight text-navy-950">
              Fix<span className="text-brand-600">Track</span>
            </NavLink>
          </div>
          <div className="hidden items-center gap-2 text-sm text-slate-500 md:flex">
            <Activity className="h-4 w-4 text-brand-600" />
            {isAdmin ? "Service operations" : "Your service workspace"}
          </div>
          <div className="ml-auto flex items-center gap-3">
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
