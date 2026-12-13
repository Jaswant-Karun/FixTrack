import { useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button, Card, ErrorState, Field, PageHeader } from "../components/ui";
import api, { getErrorMessage } from "../services/api";

const categories = ["Hardware", "Software", "Network", "Account Access", "Other"];
const types = ["text", "number", "dropdown", "date", "boolean"];
const newField = () => ({ key: "", label: "", type: "text", required: false, options: [] });

export default function TicketFieldConfigPage() {
  const [category, setCategory] = useState(categories[0]);
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSaved(false);
    api.get("/ticket-fields", { params: { category } })
      .then(({ data }) => {
        if (active) setFields(data.data.fields || []);
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [category]);

  const updateField = (index, key, value) => {
    setSaved(false);
    setFields((current) => current.map((field, fieldIndex) =>
      fieldIndex === index ? { ...field, [key]: value } : field,
    ));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const { data } = await api.put(`/ticket-fields/${encodeURIComponent(category)}`, { fields });
      setFields(data.data.fields || []);
      setSaved(true);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Ticket custom fields"
        description="Configure category-specific fields for incident and ticket forms. Submitted values are validated against these definitions."
        action={
          <Button variant="secondary" disabled={loading || saving} onClick={() => setFields((current) => [...current, newField()])}>
            <Plus className="h-4 w-4" /> Add field
          </Button>
        }
      />
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(14rem,24rem)_auto] sm:items-end">
          <Field as="select" label="Ticket category" value={category} onChange={(event) => setCategory(event.target.value)}>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </Field>
          <p className="text-xs leading-5 text-slate-500">
            Field keys are stable identifiers used to store answers. Changing or removing a key affects future form submissions.
          </p>
        </div>
      </Card>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Field configuration saved.</p>}
      {loading ? (
        <Card className="p-6 text-sm text-slate-500">Loading {category} fields…</Card>
      ) : (
        <div className="space-y-3">
          {fields.map((field, index) => (
            <Card key={`${field.key}-${index}`} className="p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.2fr_1fr_auto]">
                <Field
                  label="Field key"
                  value={field.key}
                  onChange={(event) => updateField(index, "key", event.target.value)}
                  maxLength={40}
                  placeholder="deviceModel"
                />
                <Field
                  label="Label"
                  value={field.label}
                  onChange={(event) => updateField(index, "label", event.target.value)}
                  maxLength={80}
                  placeholder="Device model"
                />
                <Field
                  as="select"
                  label="Type"
                  value={field.type}
                  onChange={(event) => updateField(index, "type", event.target.value)}
                >
                  {types.map((type) => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
                </Field>
                <div className="flex items-end justify-between gap-3">
                  <label className="flex min-h-10 items-center gap-2 text-sm text-slate-600">
                    <input
                      type="checkbox"
                      checked={Boolean(field.required)}
                      onChange={(event) => updateField(index, "required", event.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    Required
                  </label>
                  <Button
                    variant="ghost"
                    aria-label={`Remove ${field.label || "custom field"}`}
                    onClick={() => {
                      setSaved(false);
                      setFields((current) => current.filter((_, fieldIndex) => fieldIndex !== index));
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
                {field.type === "dropdown" && (
                  <Field
                    as="textarea"
                    className="sm:col-span-2 lg:col-span-4"
                    label="Dropdown options (one per line)"
                    value={(field.options || []).join("\n")}
                    onChange={(event) => updateField(
                      index,
                      "options",
                      event.target.value.split(/\r?\n/).map((option) => option.trim()).filter(Boolean),
                    )}
                    placeholder={"Hardware failure\nAccidental damage\nOther"}
                  />
                )}
              </div>
            </Card>
          ))}
          {!fields.length && (
            <Card className="p-6 text-sm text-slate-500">
              No additional fields are configured for {category}. Add fields above to show them on matching ticket forms.
            </Card>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-slate-500">{fields.length} of 30 fields configured</p>
            <Button loading={saving} disabled={loading || saving} onClick={save}>
              <Save className="h-4 w-4" /> Save configuration
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
