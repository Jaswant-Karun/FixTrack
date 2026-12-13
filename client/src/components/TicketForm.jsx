import { useEffect, useState } from "react";
import { Button, Field, PriorityBadge, SeverityBadge } from "./ui";
import KnowledgeSuggestions from "./KnowledgeSuggestions";
import DuplicateSuggestions from "./DuplicateSuggestions";
import api, { getErrorMessage } from "../services/api";

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];
const assessmentLevels = ["Low", "Medium", "High", "Critical"];

const IMPACT_URGENCY_MATRIX = {
  Critical: { Critical: "Critical", High: "Critical", Medium: "High", Low: "High" },
  High: { Critical: "Critical", High: "Critical", Medium: "High", Low: "Medium" },
  Medium: { Critical: "High", High: "High", Medium: "Medium", Low: "Low" },
  Low: { Critical: "Medium", High: "Medium", Medium: "Low", Low: "Low" },
};
const PRIORITY_TO_SEVERITY = { Critical: "SEV-1", High: "SEV-2", Medium: "SEV-3", Low: "SEV-4" };

export default function TicketForm({
  initial = {},
  admin = false,
  allowPriority = false,
  allowAssessment = false,
  enableAssetSelection = false,
  showDuplicateSuggestions = false,
  onSubmit,
  submitting = false,
  submitLabel = "Save changes",
}) {
  const [impact, setImpact] = useState(initial.impact || "Medium");
  const [urgency, setUrgency] = useState(initial.urgency || "Medium");
  const [title, setTitle] = useState(initial.title || "");
  const [description, setDescription] = useState(initial.description || "");
  const [category, setCategory] = useState(initial.category || "Hardware");
  const [assets, setAssets] = useState([]);
  const [assetId, setAssetId] = useState(initial.asset?._id || "");
  const [assetLoadError, setAssetLoadError] = useState("");
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [duplicateLoading, setDuplicateLoading] = useState(false);
  const [duplicateError, setDuplicateError] = useState("");
  const [duplicateChecked, setDuplicateChecked] = useState(false);
  const derivedPriority = IMPACT_URGENCY_MATRIX[impact]?.[urgency] || "Medium";
  const derivedSeverity = PRIORITY_TO_SEVERITY[derivedPriority] || "SEV-3";

  useEffect(() => {
    if (!enableAssetSelection) return undefined;
    let active = true;
    api.get("/assets/options")
      .then(({ data }) => { if (active) setAssets(data.data.assets || []); })
      .catch((error) => { if (active) setAssetLoadError(getErrorMessage(error)); });
    return () => { active = false; };
  }, [enableAssetSelection]);

  useEffect(() => {
    if (!showDuplicateSuggestions) return undefined;
    if (title.trim().length < 4 || description.trim().length < 10) {
      setDuplicateMatches([]);
      setDuplicateError("");
      setDuplicateLoading(false);
      setDuplicateChecked(false);
      return undefined;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setDuplicateLoading(true);
      setDuplicateError("");
      try {
        const { data } = await api.post("/tickets/duplicates/check", {
          title,
          description,
          category,
          ...(assetId ? { assetId } : {}),
        });
        if (active) {
          setDuplicateMatches((data.data.matches || []).map((match) => ({
            ...match,
            candidateTicket: match.ticket,
            status: "suggested",
          })));
          setDuplicateChecked(true);
        }
      } catch (error) {
        if (active) setDuplicateError(getErrorMessage(error));
      } finally {
        if (active) setDuplicateLoading(false);
      }
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [showDuplicateSuggestions, title, description, category, assetId]);

  const submit = (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (!form.assetId) delete form.assetId;
    if (allowAssessment) {
      form.priority = derivedPriority;
    }
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Title" name="title" value={title} onChange={(event) => setTitle(event.target.value)} minLength={4} maxLength={120} placeholder="Summarize the issue" required />
      <Field
        as="textarea"
        label="Description"
        name="description"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        minLength={10}
        maxLength={5000}
        placeholder="What happened? Include any steps that might help us reproduce the issue."
        required
      />
      <div className={`grid gap-4 ${admin ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <Field as="select" label="Category" name="category" value={category} onChange={(event) => setCategory(event.target.value)} required>
          {categories.map((category) => <option key={category} value={category}>{category}</option>)}
        </Field>
        {!allowAssessment && (admin || allowPriority) && (
          <Field as="select" label={admin ? "Priority" : "Requested priority"} name="priority" defaultValue={initial.priority || "Medium"}>
            {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
          </Field>
        )}
        {allowAssessment && (
          <>
            <Field as="select" label="Impact" name="impact" value={impact} onChange={(event) => setImpact(event.target.value)}>
              {assessmentLevels.map((level) => <option key={level} value={level}>{level}</option>)}
            </Field>
            <Field as="select" label="Urgency" name="urgency" value={urgency} onChange={(event) => setUrgency(event.target.value)}>
              {assessmentLevels.map((level) => <option key={level} value={level}>{level}</option>)}
            </Field>
          </>
        )}
        {admin && (
          <Field as="textarea" label="Resolution details" name="resolutionDetails" defaultValue={initial.resolutionDetails || ""} maxLength={3000} placeholder="Resolution summary (optional)" />
        )}
      </div>
      {enableAssetSelection && (
        <div>
          <Field as="select" label="Related IT asset (optional)" name="assetId" value={assetId} onChange={(event) => setAssetId(event.target.value)}>
            <option value="">No asset linked</option>
            {assets.map((asset) => (
              <option key={asset._id} value={asset._id}>{asset.assetTag} · {asset.name}</option>
            ))}
          </Field>
          {assetLoadError ? (
            <p className="mt-1 text-xs text-red-600">{assetLoadError}</p>
          ) : !assets.length ? (
            <p className="mt-1 text-xs text-slate-500">No assignable assets are available for this account.</p>
          ) : null}
        </div>
      )}
      <KnowledgeSuggestions category={category} search={`${title} ${description}`} />
      {showDuplicateSuggestions && (duplicateChecked || duplicateLoading || duplicateError) && (
        <DuplicateSuggestions
          suggestions={duplicateMatches}
          loading={duplicateLoading}
          error={duplicateError}
        />
      )}
      {allowAssessment && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span>Calculated classification from Impact × Urgency assessment</span>
          <div className="flex items-center gap-2">
            <SeverityBadge severity={derivedSeverity} />
            <PriorityBadge priority={derivedPriority} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
        <Button type="submit" loading={submitting} disabled={submitting}>{submitting ? "Saving..." : submitLabel}</Button>
      </div>
    </form>
  );
}
