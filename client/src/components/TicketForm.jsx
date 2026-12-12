import { Button, Field } from "./ui";

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const priorities = ["Low", "Medium", "High", "Critical"];

export default function TicketForm({ initial = {}, admin = false, allowPriority = false, onSubmit, submitting = false, submitLabel = "Save changes" }) {
  const submit = (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit(form);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Title" name="title" defaultValue={initial.title || ""} minLength={4} maxLength={120} placeholder="Summarize the issue" required />
      <Field
        as="textarea"
        label="Description"
        name="description"
        defaultValue={initial.description || ""}
        minLength={10}
        maxLength={5000}
        placeholder="What happened? Include any steps that might help us reproduce the issue."
        required
      />
      <div className={`grid gap-4 ${admin ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <Field as="select" label="Category" name="category" defaultValue={initial.category || "Hardware"} required>
          {categories.map((category) => <option key={category} value={category}>{category}</option>)}
        </Field>
        {(admin || allowPriority) && (
          <Field as="select" label={admin ? "Priority" : "Requested priority"} name="priority" defaultValue={initial.priority || "Medium"}>
            {priorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}
          </Field>
        )}
        {admin && (
          <Field as="textarea" label="Resolution details" name="resolutionDetails" defaultValue={initial.resolutionDetails || ""} maxLength={3000} placeholder="Resolution summary (optional)" />
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
        <Button type="submit" loading={submitting} disabled={submitting}>{submitting ? "Saving..." : submitLabel}</Button>
      </div>
    </form>
  );
}
