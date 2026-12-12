import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import AppLayout from "./layouts/AppLayout";
import { RequireAuth, RequireRole } from "./components/ProtectedRoutes";
import { LoadingState } from "./components/ui";
import LandingPage from "./pages/LandingPage";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { UserDashboard, AdminDashboard } from "./pages/DashboardPages";
import { TicketListPage, CreateTicketPage, TicketDetailPage } from "./pages/TicketPages";
import { ProfilePage } from "./pages/ProfilePage";
import { UserManagementPage, AnalyticsPage } from "./pages/AdminPages";

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  return <Navigate to={user ? (user.role === "ADMIN" ? "/admin" : "/app") : "/"} replace />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/home" element={<HomeRedirect />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route element={<RequireRole roles={["USER"]} />}>
            <Route path="/app" element={<UserDashboard />} />
            <Route path="/app/tickets" element={<TicketListPage />} />
            <Route path="/app/tickets/new" element={<CreateTicketPage />} />
            <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
            <Route path="/app/profile" element={<ProfilePage />} />
          </Route>
          <Route element={<RequireRole roles={["ADMIN"]} />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/tickets" element={<TicketListPage admin />} />
            <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
            <Route path="/admin/users" element={<UserManagementPage />} />
            <Route path="/admin/analytics" element={<AnalyticsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
