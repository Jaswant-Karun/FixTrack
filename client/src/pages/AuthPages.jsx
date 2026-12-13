import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, LifeBuoy } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Field, Button } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getErrorMessage } from "../services/api";

function PasswordField({ label, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      <div className="relative">
        <input
          {...props}
          type={visible ? "text" : "password"}
          className="w-full rounded-lg border border-slate-300 py-2.5 pl-3 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 transition hover:text-slate-600"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </label>
  );
}

function AuthFrame({ title, description, children, footer }) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-navy-950">
            <ArrowLeft className="h-4 w-4" /> Back to FixTrack
          </Link>
          <div className="mt-10 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <LifeBuoy className="h-6 w-6" />
          </div>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight text-navy-950">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-slate-500">{footer}</div>
        </div>
      </section>
      <aside className="relative hidden overflow-hidden bg-navy-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full border-[70px] border-white/[0.04]" />
        <Link to="/" className="relative text-xl font-bold">Fix<span className="text-blue-300">Track</span></Link>
        <div className="relative max-w-lg">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-300">Your support workspace</p>
          <p className="mt-5 text-4xl font-semibold leading-tight tracking-tight">Every request deserves a clear path to resolution.</p>
          <p className="mt-5 max-w-md leading-7 text-slate-300">Keep your issue details, updates, and support conversation together from start to finish.</p>
        </div>
        <p className="relative text-xs text-slate-400">Report. Track. Resolve. Improve.</p>
      </aside>
    </main>
  );
}

function homeRouteForRole(role) {
  if (role === "ADMIN") return "/admin";
  if (role === "AGENT") return "/agent";
  return "/app";
}

export function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const notify = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!authLoading && user) {
    return <Navigate to={homeRouteForRole(user.role)} replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    const formData = Object.fromEntries(new FormData(event.currentTarget));
    if (!formData.email?.trim() || !formData.password) {
      setError("Enter both your email address and password");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const signedInUser = await login({ email: formData.email.trim(), password: formData.password });
      notify(`Welcome back, ${signedInUser.name}`);
      const defaultPath = homeRouteForRole(signedInUser.role);
      navigate(signedInUser.role === "USER" ? (location.state?.from || defaultPath) : defaultPath, { replace: true });
    } catch (requestError) {
      const message = getErrorMessage(requestError);
      setError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      description="Sign in to follow your requests and pick up where you left off."
      footer={<>New to FixTrack? <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">Create an account</Link></>}
    >
      <form className="space-y-5" onSubmit={submit}>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Field label="Email address" name="email" type="email" autoComplete="email" placeholder="you@company.com" required />
        <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="Enter your password" required />
        <Button type="submit" loading={loading} disabled={loading} className="w-full">{loading ? "Signing in..." : "Sign in"}</Button>
      </form>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { user, loading: authLoading, register } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!authLoading && user) {
    return <Navigate to={user.role === "ADMIN" ? "/admin" : "/app"} replace />;
  }

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    const formData = Object.fromEntries(new FormData(event.currentTarget));
    if (!formData.name || formData.name.trim().length < 2) {
      setError("Name must be at least 2 characters");
      return;
    }
    if (formData.password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setLoading(true);
    try {
      const createdUser = await register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
      });
      notify("Your account is ready");
      navigate(createdUser.role === "ADMIN" ? "/admin" : "/app", { replace: true });
    } catch (requestError) {
      const message = getErrorMessage(requestError);
      setError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Create your account"
      description="Get a clear view of your service requests and their progress."
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">Sign in</Link></>}
    >
      <form className="space-y-4" onSubmit={submit}>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Field label="Full name" name="name" autoComplete="name" placeholder="Your name" minLength={2} maxLength={80} required />
        <Field label="Email address" name="email" type="email" autoComplete="email" placeholder="you@company.com" required />
        <PasswordField label="Password" name="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="At least 8 characters" required />
        <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" minLength={8} placeholder="Enter your password again" required />
        <Button type="submit" loading={loading} disabled={loading} className="mt-2 w-full">{loading ? "Creating account..." : "Create account"}</Button>
        <p className="text-center text-xs leading-5 text-slate-400">Your account is created with member access. Administrator access is managed by your FixTrack administrator.</p>
      </form>
    </AuthFrame>
  );
}
