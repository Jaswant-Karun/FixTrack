import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import AppLayout from "./layouts/AppLayout";
import { RequireAuth, RequireRole } from "./components/ProtectedRoutes";
import { LoadingState } from "./components/ui";

const LandingPage = lazy(() => import("./pages/LandingPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const LoginPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("./pages/AuthPages").then((module) => ({ default: module.RegisterPage })));
const UserDashboard = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.UserDashboard })));
const AdminDashboard = lazy(() => import("./pages/DashboardPages").then((module) => ({ default: module.AdminDashboard })));
const TicketListPage = lazy(() => import("./pages/TicketPages").then((module) => ({ default: module.TicketListPage })));
const CreateTicketPage = lazy(() => import("./pages/TicketPages").then((module) => ({ default: module.CreateTicketPage })));
const TicketDetailPage = lazy(() => import("./pages/TicketPages").then((module) => ({ default: module.TicketDetailPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const UserManagementPage = lazy(() => import("./pages/AdminPages").then((module) => ({ default: module.UserManagementPage })));
const AnalyticsPage = lazy(() => import("./pages/AdminPages").then((module) => ({ default: module.AnalyticsPage })));
const FeedbackPage = lazy(() => import("./pages/FeedbackPage"));
const ReportingPage = lazy(() => import("./pages/ReportingPage"));
const AuditLogPage = lazy(() => import("./pages/AuditLogPage"));
const TicketFieldConfigPage = lazy(() => import("./pages/TicketFieldConfigPage"));
const IncidentsPage = lazy(() => import("./pages/IncidentPages").then((module) => ({ default: module.IncidentsPage })));
const CreateIncidentPage = lazy(() => import("./pages/IncidentPages").then((module) => ({ default: module.CreateIncidentPage })));
const CatalogPage = lazy(() => import("./pages/CatalogPages").then((module) => ({ default: module.CatalogPage })));
const CatalogRequestPage = lazy(() => import("./pages/CatalogPages").then((module) => ({ default: module.CatalogRequestPage })));
const ServiceRequestsPage = lazy(() => import("./pages/CatalogPages").then((module) => ({ default: module.ServiceRequestsPage })));
const SlaManagementPage = lazy(() => import("./pages/SlaPages").then((module) => ({ default: module.SlaManagementPage })));
const TeamManagementPage = lazy(() => import("./pages/TeamPages").then((module) => ({ default: module.TeamManagementPage })));
const AgentWorkspacePage = lazy(() => import("./pages/TeamPages").then((module) => ({ default: module.AgentWorkspacePage })));
const NotificationPage = lazy(() => import("./pages/NotificationPage"));
const AutomationPage = lazy(() => import("./pages/AutomationPage"));
const KnowledgeBasePage = lazy(() => import("./pages/KnowledgePages").then((module) => ({ default: module.KnowledgeBasePage })));
const KnowledgeArticlePage = lazy(() => import("./pages/KnowledgePages").then((module) => ({ default: module.KnowledgeArticlePage })));
const KnowledgeManagementPage = lazy(() => import("./pages/KnowledgePages").then((module) => ({ default: module.KnowledgeManagementPage })));
const AssetInventoryPage = lazy(() => import("./pages/AssetPages").then((module) => ({ default: module.AssetInventoryPage })));
const AssetDetailPage = lazy(() => import("./pages/AssetPages").then((module) => ({ default: module.AssetDetailPage })));
const ProblemManagementPage = lazy(() => import("./pages/ProblemPages").then((module) => ({ default: module.ProblemManagementPage })));
const CreateProblemPage = lazy(() => import("./pages/ProblemPages").then((module) => ({ default: module.CreateProblemPage })));
const ProblemDetailPage = lazy(() => import("./pages/ProblemPages").then((module) => ({ default: module.ProblemDetailPage })));
const ChangeManagementPage = lazy(() => import("./pages/ChangePages").then((module) => ({ default: module.ChangeManagementPage })));
const CreateChangePage = lazy(() => import("./pages/ChangePages").then((module) => ({ default: module.CreateChangePage })));
const ChangeDetailPage = lazy(() => import("./pages/ChangePages").then((module) => ({ default: module.ChangeDetailPage })));

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  const target = !user ? "/" : user.role === "ADMIN" ? "/admin" : user.role === "AGENT" ? "/agent" : "/app";
  return <Navigate to={target} replace />;
}

export function PublicKnowledgeLayout() {
  const { user, loading } = useAuth();
  const workspacePath = user?.role === "ADMIN" ? "/admin" : user?.role === "AGENT" ? "/agent" : "/app";
  const managementPath = user?.role === "ADMIN" ? "/admin/knowledge" : "/agent/knowledge";

  return (
    <div className="min-h-screen bg-canvas text-cloud">
      <header className="border-b border-edge bg-surface">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-7">
          <Link to="/" className="text-xl font-bold tracking-tight text-white">Fix<span className="text-brand-600">Track</span></Link>
          <nav aria-label="Knowledge base navigation" className="flex items-center gap-3 text-xs sm:gap-4 sm:text-sm">
            <Link to="/knowledge" className="whitespace-nowrap font-semibold text-brand-600">Knowledge base</Link>
            {!loading && (user ? (
              <>
                {["AGENT", "ADMIN"].includes(user.role) && (
                  <Link to={managementPath} className="whitespace-nowrap font-semibold text-white transition hover:text-brand-600">Manage articles</Link>
                )}
                <Link to={workspacePath} className="whitespace-nowrap font-semibold text-white transition hover:text-brand-600">Workspace</Link>
              </>
            ) : (
              <Link to="/login" className="whitespace-nowrap font-semibold text-white transition hover:text-brand-600">Sign in</Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-7 lg:px-9"><Outlet /></main>
      <footer className="mt-10 border-t border-edge bg-surface px-4 py-5 text-center text-xs text-white">FixTrack · Helpful answers from your support team</footer>
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<PublicKnowledgeLayout />}>
        <Route path="/knowledge" element={<KnowledgeBasePage />} />
        <Route path="/knowledge/articles/:slug" element={<KnowledgeArticlePage />} />
      </Route>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/home" element={<HomeRedirect />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/notifications" element={<NotificationPage />} />
          <Route path="/assets" element={<AssetInventoryPage />} />
          <Route path="/assets/:id" element={<AssetDetailPage />} />
          <Route element={<RequireRole roles={["USER"]} />}>
            <Route path="/app" element={<UserDashboard />} />
            <Route path="/app/incidents" element={<IncidentsPage />} />
            <Route path="/app/incidents/new" element={<CreateIncidentPage />} />
            <Route path="/app/catalog" element={<CatalogPage />} />
            <Route path="/app/catalog/:id" element={<CatalogRequestPage />} />
            <Route path="/app/requests" element={<ServiceRequestsPage />} />
            <Route path="/app/tickets" element={<TicketListPage />} />
            <Route path="/app/tickets/new" element={<CreateTicketPage />} />
            <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
            <Route path="/app/profile" element={<ProfilePage />} />
          </Route>
          <Route element={<RequireRole roles={["AGENT", "ADMIN"]} />}>
            <Route path="/agent" element={<AgentWorkspacePage />} />
            <Route path="/agent/tickets" element={<TicketListPage agent />} />
            <Route path="/agent/tickets/:id" element={<TicketDetailPage agent />} />
            <Route path="/agent/profile" element={<ProfilePage />} />
            <Route path="/agent/knowledge" element={<KnowledgeManagementPage />} />
            <Route path="/agent/problems" element={<ProblemManagementPage base="/agent/problems" />} />
            <Route path="/agent/problems/new" element={<CreateProblemPage base="/agent/problems" />} />
            <Route path="/agent/problems/:id" element={<ProblemDetailPage base="/agent/problems" ticketBase="/agent/tickets" />} />
            <Route path="/agent/changes" element={<ChangeManagementPage base="/agent/changes" />} />
            <Route path="/agent/changes/new" element={<CreateChangePage base="/agent/changes" />} />
            <Route path="/agent/changes/:id" element={<ChangeDetailPage base="/agent/changes" ticketBase="/agent/tickets" problemBase="/agent/problems" />} />
          </Route>
          <Route element={<RequireRole roles={["ADMIN"]} />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/incidents" element={<IncidentsPage admin />} />
            <Route path="/admin/catalog" element={<CatalogPage admin />} />
            <Route path="/admin/catalog/:id" element={<CatalogRequestPage admin />} />
            <Route path="/admin/requests" element={<ServiceRequestsPage admin />} />
            <Route path="/admin/tickets" element={<TicketListPage admin />} />
            <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
            <Route path="/admin/teams" element={<TeamManagementPage />} />
            <Route path="/admin/automations" element={<AutomationPage />} />
            <Route path="/admin/problems" element={<ProblemManagementPage base="/admin/problems" />} />
            <Route path="/admin/problems/new" element={<CreateProblemPage base="/admin/problems" />} />
            <Route path="/admin/problems/:id" element={<ProblemDetailPage base="/admin/problems" ticketBase="/admin/tickets" />} />
            <Route path="/admin/changes" element={<ChangeManagementPage base="/admin/changes" />} />
            <Route path="/admin/changes/new" element={<CreateChangePage base="/admin/changes" />} />
            <Route path="/admin/changes/:id" element={<ChangeDetailPage base="/admin/changes" ticketBase="/admin/tickets" problemBase="/admin/problems" />} />
            <Route path="/admin/knowledge" element={<KnowledgeManagementPage />} />
            <Route path="/admin/sla" element={<SlaManagementPage />} />
            <Route path="/admin/users" element={<UserManagementPage />} />
            <Route path="/admin/analytics" element={<AnalyticsPage />} />
            <Route path="/admin/feedback" element={<FeedbackPage />} />
            <Route path="/admin/reports" element={<ReportingPage />} />
            <Route path="/admin/audit-logs" element={<AuditLogPage />} />
            <Route path="/admin/ticket-fields" element={<TicketFieldConfigPage />} />
            <Route path="/admin/profile" element={<ProfilePage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={<LoadingState />}>
            <AppRoutes />
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
