import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { LoadingState } from "./ui";

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Restoring your session..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RequireRole({ roles }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Loading your workspace..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) {
    const fallback = user.role === "ADMIN" ? "/admin" : user.role === "AGENT" ? "/agent" : "/app";
    return <Navigate to={fallback} replace />;
  }
  return <Outlet />;
}
