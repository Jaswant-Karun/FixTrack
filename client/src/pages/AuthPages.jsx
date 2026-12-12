import { useState } from "react";
import { ArrowLeft, LifeBuoy } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Field, Button } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getErrorMessage } from "../services/api";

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

export function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const notify = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const user = await login(Object.fromEntries(new FormData(event.currentTarget)));
      notify(`Welcome back, ${user.name}`);
      navigate(user.role === "ADMIN" ? "/admin" : location.state?.from || "/app", { replace: true });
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
        <Field label="Password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
        <Button type="submit" loading={loading} className="w-full">{loading ? "Signing in..." : "Sign in"}</Button>
      </form>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    const formData = Object.fromEntries(new FormData(event.currentTarget));
    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      setLoading(false);
      return;
    }
    delete formData.confirmPassword;
    try {
      const user = await register(formData);
      notify("Your account is ready");
      navigate(user.role === "ADMIN" ? "/admin" : "/app", { replace: true });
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
        <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="At least 8 characters" required />
        <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} placeholder="Enter your password again" required />
        <Button type="submit" loading={loading} className="mt-2 w-full">{loading ? "Creating account..." : "Create account"}</Button>
        <p className="text-center text-xs leading-5 text-slate-400">Your account is created with member access. Administrator access is managed by your FixTrack administrator.</p>
      </form>
    </AuthFrame>
  );
}
