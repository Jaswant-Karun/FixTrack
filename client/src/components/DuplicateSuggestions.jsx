import { CheckCircle2, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card } from "./ui";

function formatScore(score) {
  return `${Math.round(score * 100)}%`;
}

export default function DuplicateSuggestions({
  suggestions = [],
  loading = false,
  error = "",
  detailBase = "/app/tickets",
  canDecide = false,
  savingId = "",
  onDecision,
}) {
  return (
    <Card className="border-amber-200 bg-amber-50/40 p-4 sm:p-5">
      <div>
        <h2 className="font-semibold text-navy-950">Possible duplicate incidents</h2>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          Suggestions use normalized token Jaccard similarity (title 60%, description 40%), with category
          and asset matches as additional signals, within a 90-day window. They are not merged automatically.
        </p>
      </div>
      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Checking visible incidents…</p>
      ) : error ? (
        <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
      ) : suggestions.length ? (
        <div className="mt-4 space-y-3">
          {suggestions.map((suggestion) => {
            const candidate = suggestion.candidateTicket;
            if (!candidate) return null;
            return (
              <article key={suggestion._id || candidate._id} className="rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`${detailBase}/${candidate._id}`}
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      {candidate.ticketNumber} · {candidate.title}
                    </Link>
                    <p className="mt-1 text-xs text-slate-500">
                      {candidate.category} · {candidate.status} · {formatScore(suggestion.score)} match
                    </p>
                    {suggestion.reasons?.length > 0 && (
                      <p className="mt-2 text-xs text-slate-600">{suggestion.reasons.join(" · ")}</p>
                    )}
                  </div>
                  {suggestion.status && suggestion.status !== "suggested" && (
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      suggestion.status === "confirmed"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-600"
                    }`}>
                      {suggestion.status === "confirmed" ? "Confirmed duplicate" : "Dismissed"}
                    </span>
                  )}
                </div>
                {canDecide && suggestion.status === "suggested" && onDecision && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      className="min-h-8 px-3 py-1 text-xs"
                      disabled={Boolean(savingId)}
                      loading={savingId === candidate._id}
                      onClick={() => onDecision(candidate._id, "confirmed")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirm duplicate
                    </Button>
                    <Button
                      variant="secondary"
                      className="min-h-8 px-3 py-1 text-xs"
                      disabled={Boolean(savingId)}
                      onClick={() => onDecision(candidate._id, "dismissed")}
                    >
                      <XCircle className="h-3.5 w-3.5" /> Dismiss
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          {loading ? "Checking visible incidents…" : "No similar incidents found in your accessible 90-day history."}
        </p>
      )}
    </Card>
  );
}
