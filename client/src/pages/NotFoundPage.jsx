import { ArrowLeft, FileQuestion } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function NotFoundPage() {
  const { user } = useAuth();
  const homePath = user ? (user.role === "ADMIN" ? "/admin" : "/app") : "/";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-5 py-16 text-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <FileQuestion className="h-6 w-6" />
        </div>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-brand-600">404 · Page not found</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-navy-950">We couldn&apos;t find that page</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          The link you followed may be broken or the page may have moved.
        </p>
        <Link
          to={homePath}
          className="mt-6 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          <ArrowLeft className="h-4 w-4" />
          {user ? "Back to workspace" : "Back to FixTrack"}
        </Link>
      </div>
    </main>
  );
}
