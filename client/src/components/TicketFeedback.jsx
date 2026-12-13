import { useState } from "react";
import { CheckCircle2, Star } from "lucide-react";
import { Button, Card, Field } from "./ui";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";

function FeedbackStars({ rating, interactive = false, onChange, disabled = false }) {
  return (
    <div className="flex items-center gap-1" role={interactive ? "group" : undefined} aria-label={interactive ? "Resolution satisfaction rating" : `${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <button
          key={value}
          type="button"
          aria-label={`Rate ${value} out of 5`}
          aria-pressed={interactive ? rating === value : undefined}
          disabled={!interactive || disabled}
          onClick={() => onChange(value)}
          className={interactive ? "rounded p-1 text-amber-500 transition hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:cursor-not-allowed" : "cursor-default text-amber-500"}
        >
          <Star className="h-6 w-6" fill={value <= rating ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export default function TicketFeedback({ ticket, feedback, canSubmit, onFeedbackChange }) {
  const notify = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const eligible = ["Resolved", "Closed"].includes(ticket.status);

  const submit = async (event) => {
    event.preventDefault();
    if (!rating || saving) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/tickets/${ticket._id}/feedback`, {
        rating,
        comment: comment.trim(),
      });
      onFeedbackChange(data.data.feedback);
      notify("Thank you for sharing your feedback");
    } catch (error) {
      notify(getErrorMessage(error), "error");
    } finally {
      setSaving(false);
    }
  };

  if (feedback) {
    return (
      <Card className="border-emerald-200 bg-emerald-50/50 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div className="min-w-0">
            <h2 className="font-semibold text-navy-950">Feedback received</h2>
            <p className="mt-1 text-sm text-slate-600">Thank you for helping us improve support.</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <FeedbackStars rating={feedback.rating} />
              <span className="text-sm font-medium text-slate-700">{feedback.rating} out of 5</span>
            </div>
            {feedback.comment && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{feedback.comment}</p>}
            <p className="mt-3 text-xs text-slate-500">
              Submitted {new Date(feedback.submittedAt).toLocaleString()}
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (!eligible || !canSubmit) return null;

  return (
    <Card className="border-brand-100 bg-gradient-to-br from-white to-blue-50/60 p-5 sm:p-6">
      <form onSubmit={submit}>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Resolved ticket</p>
          <h2 className="mt-1 text-lg font-semibold text-navy-950">How satisfied are you with the resolution?</h2>
          <p className="mt-1 text-sm text-slate-500">Your feedback helps us improve the support experience.</p>
        </div>
        <div className="mt-4">
          <FeedbackStars rating={rating} interactive onChange={setRating} disabled={saving} />
          <span className="sr-only" aria-live="polite">{rating ? `${rating} out of 5 selected` : "Choose a rating from 1 to 5"}</span>
        </div>
        <Field
          className="mt-3"
          as="textarea"
          label="Written feedback (optional)"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={2000}
          placeholder="Tell us what went well or what could be better."
        />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">One response per ticket. Feedback cannot be edited after submission.</p>
          <Button type="submit" loading={saving} disabled={saving || !rating}>Submit feedback</Button>
        </div>
      </form>
    </Card>
  );
}
