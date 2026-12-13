import { useCallback, useEffect, useState } from "react";
import { Activity, Check, Clock3, FlaskConical, Pencil, Plus, Save, ToggleLeft, Trash2, Workflow, X } from "lucide-react";
import { Button, Card, EmptyState, ErrorState, Field, PageHeader } from "../components/ui";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";

const TRIGGERS = [
  ["ticket_created", "Ticket created"],
  ["priority_changed", "Ticket priority changed"],
  ["status_changed", "Ticket status changed"],
  ["category_matched", "Ticket category matched"],
  ["sla_threshold_reached", "SLA threshold reached"],
];
const CONDITION_FIELDS = [
  ["priority", "Priority equals"],
  ["category", "Category equals"],
  ["status", "Status equals"],
  ["team", "Assigned team equals"],
];
const ACTION_TYPES = [
  ["assign_team", "Assign to team"],
  ["set_priority", "Set priority"],
  ["add_tag", "Add tag"],
  ["send_notification", "Send notification"],
  ["escalate_ticket", "Escalate ticket"],
];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];
const CATEGORIES = ["Hardware", "Software", "Network", "Account Access", "Other"];
const STATUSES = ["Open", "In Progress", "Resolved", "Closed", "Cancelled"];
const RECIPIENTS = [
  ["ticket_creator", "Ticket creator"],
  ["assigned_agent", "Assigned agent"],
  ["team_members", "Team members"],
];

function emptyDraft() {
  return {
    name: "",
    description: "",
    trigger: "ticket_created",
    slaThreshold: "warning",
    conditions: [],
    actions: [{ type: "add_tag", value: "", recipient: "" }],
  };
}

function conditionOptions(field, teams) {
  if (field === "priority") return PRIORITIES.map((value) => [value, value]);
  if (field === "category") return CATEGORIES.map((value) => [value, value]);
  if (field === "status") return STATUSES.map((value) => [value, value]);
  if (field === "team") {
    return [["unassigned", "Unassigned"], ...teams.map((team) => [team._id, team.name])];
  }
  return [];
}

function actionSummary(action, teams) {
  if (action.type === "assign_team") return teams.find((team) => team._id === action.value)?.name || "Selected team";
  if (action.type === "send_notification") return `${action.recipient?.replaceAll("_", " ")} · ${action.value}`;
  if (action.type === "escalate_ticket") return `Level ${action.value}`;
  return action.value;
}

export default function AutomationPage() {
  const notify = useToast();
  const [rules, setRules] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingRule, setTestingRule] = useState("");
  const [testTicketIds, setTestTicketIds] = useState({});
  const [testResults, setTestResults] = useState({});
  const [historyRule, setHistoryRule] = useState("");
  const [history, setHistory] = useState([]);
  const [historyStatus, setHistoryStatus] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [rulesResponse, teamsResponse] = await Promise.all([
        api.get("/automations"),
        api.get("/teams/workload"),
      ]);
      setRules(rulesResponse.data.data.rules);
      setTeams(teamsResponse.data.data.teams);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const closeForm = () => {
    setDraft(emptyDraft());
    setEditingId("");
    setShowForm(false);
  };

  const editRule = (rule) => {
    setEditingId(rule._id);
    setDraft({
      name: rule.name,
      description: rule.description || "",
      trigger: rule.trigger,
      slaThreshold: rule.slaThreshold || "warning",
      conditions: rule.conditions.map((condition) => ({ ...condition })),
      actions: rule.actions.map((action) => ({ ...action })),
    });
    setShowForm(true);
  };

  const updateCondition = (index, updates) => {
    setDraft((current) => ({
      ...current,
      conditions: current.conditions.map((condition, itemIndex) =>
        itemIndex === index ? { ...condition, ...updates } : condition),
    }));
  };

  const updateAction = (index, updates) => {
    setDraft((current) => ({
      ...current,
      actions: current.actions.map((action, itemIndex) =>
        itemIndex === index ? { ...action, ...updates } : action),
    }));
  };

  const saveRule = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...draft,
        conditions: draft.conditions.map(({ field, value }) => ({ field, operator: "equals", value })),
      };
      if (editingId) await api.put(`/automations/${editingId}`, payload);
      else await api.post("/automations", payload);
      notify(editingId ? "Automation updated" : "Automation created");
      closeForm();
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const setEnabled = async (rule) => {
    try {
      await api.patch(`/automations/${rule._id}/enabled`, { enabled: !rule.enabled });
      await load();
      notify(rule.enabled ? "Automation disabled" : "Automation enabled");
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const testConditions = async (rule) => {
    const ticketId = testTicketIds[rule._id]?.trim();
    if (!ticketId) {
      notify("Enter a ticket ID to test this rule", "error");
      return;
    }
    setTestingRule(rule._id);
    try {
      const { data } = await api.post(`/automations/${rule._id}/test`, { ticketId });
      setTestResults((current) => ({ ...current, [rule._id]: data.data }));
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setTestingRule("");
    }
  };

  const viewHistory = async (rule) => {
    if (historyRule === rule._id && history.length) {
      setHistoryRule("");
      return;
    }
    setHistoryLoading(true);
    setHistoryRule(rule._id);
    try {
      const { data } = await api.get(`/automations/${rule._id}/executions`, {
        params: { page: 1, limit: 20, ...(historyStatus ? { status: historyStatus } : {}) },
      });
      setHistory(data.data.executions);
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
      setHistoryRule("");
    } finally {
      setHistoryLoading(false);
    }
  };

  const selectedConditionFields = new Set(draft.conditions.map((condition) => condition.field));
  const triggerLabel = (trigger) => TRIGGERS.find(([value]) => value === trigger)?.[1] || trigger;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Workflow automation"
        description="Build controlled rules for ticket events. Actions are limited to supported FixTrack operations."
        action={!showForm && (
          <Button onClick={() => { setDraft(emptyDraft()); setEditingId(""); setShowForm(true); }}>
            <Plus className="h-4 w-4" /> New automation
          </Button>
        )}
      />

      {showForm && (
        <Card className="mb-6 p-5 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-navy-950">{editingId ? "Edit automation" : "Create automation"}</h2>
              <p className="mt-1 text-sm text-slate-500">Conditions are combined with AND. Actions run in the order listed.</p>
            </div>
            <Button variant="ghost" className="min-h-9 px-2" onClick={closeForm} aria-label="Close automation form"><X className="h-4 w-4" /></Button>
          </div>
          <form onSubmit={saveRule} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Rule name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={80} required />
              <Field label="Description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} maxLength={300} />
              <Field
                as="select"
                label="Trigger"
                value={draft.trigger}
                onChange={(event) => setDraft({
                  ...draft,
                  trigger: event.target.value,
                  slaThreshold: event.target.value === "sla_threshold_reached" ? draft.slaThreshold || "warning" : "",
                })}
              >
                {TRIGGERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Field>
              {draft.trigger === "sla_threshold_reached" && (
                <Field as="select" label="SLA threshold" value={draft.slaThreshold} onChange={(event) => setDraft({ ...draft, slaThreshold: event.target.value })}>
                  <option value="warning">Warning</option>
                  <option value="breach">Breach</option>
                </Field>
              )}
            </div>

            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-navy-950">Conditions</h3>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-8 px-3 py-1 text-xs"
                  disabled={draft.conditions.length >= 4 || (draft.trigger === "category_matched" && selectedConditionFields.has("category"))}
                  onClick={() => {
                    const field = CONDITION_FIELDS.find(([value]) => !selectedConditionFields.has(value))?.[0];
                    if (field) setDraft({ ...draft, conditions: [...draft.conditions, { field, value: conditionOptions(field, teams)[0]?.[0] || "" }] });
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> Add condition
                </Button>
              </div>
              {draft.trigger === "category_matched" && !selectedConditionFields.has("category") && (
                <p className="mb-3 text-xs text-amber-700">A category condition is required for this trigger.</p>
              )}
              <div className="space-y-3">
                {draft.conditions.map((condition, index) => (
                  <div key={`${condition.field}-${index}`} className="grid items-end gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]">
                    <Field
                      as="select"
                      label="Field"
                      value={condition.field}
                      onChange={(event) => {
                        const field = event.target.value;
                        updateCondition(index, { field, value: conditionOptions(field, teams)[0]?.[0] || "" });
                      }}
                    >
                      {CONDITION_FIELDS.map(([value, label]) => (
                        <option key={value} value={value} disabled={value !== condition.field && selectedConditionFields.has(value)}>{label}</option>
                      ))}
                    </Field>
                    <Field
                      as="select"
                      label="Equals"
                      value={condition.value}
                      onChange={(event) => updateCondition(index, { value: event.target.value })}
                    >
                      {conditionOptions(condition.field, teams).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Field>
                    <Button type="button" variant="ghost" className="min-h-10 px-3" aria-label="Remove condition" onClick={() => setDraft({ ...draft, conditions: draft.conditions.filter((_item, itemIndex) => itemIndex !== index) })}>
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                ))}
                {!draft.conditions.length && <p className="text-sm text-slate-500">No conditions: the rule applies to every ticket for this trigger.</p>}
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-navy-950">Actions</h3>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-8 px-3 py-1 text-xs"
                  disabled={draft.actions.length >= 10}
                  onClick={() => setDraft({ ...draft, actions: [...draft.actions, { type: "add_tag", value: "", recipient: "" }] })}
                >
                  <Plus className="h-3.5 w-3.5" /> Add action
                </Button>
              </div>
              <div className="space-y-3">
                {draft.actions.map((action, index) => (
                  <div key={`action-${index}`} className="grid items-end gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_auto]">
                    <Field
                      as="select"
                      label="Action"
                      value={action.type}
                      onChange={(event) => updateAction(index, {
                        type: event.target.value,
                        value: "",
                        recipient: event.target.value === "send_notification" ? "ticket_creator" : "",
                      })}
                    >
                      {ACTION_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Field>
                    {action.type === "assign_team" ? (
                      <Field as="select" label="Support team" value={action.value} onChange={(event) => updateAction(index, { value: event.target.value })} required>
                        <option value="">Select a team</option>
                        {teams.filter((team) => team.isActive).map((team) => <option key={team._id} value={team._id}>{team.name}</option>)}
                      </Field>
                    ) : action.type === "set_priority" ? (
                      <Field as="select" label="Priority" value={action.value} onChange={(event) => updateAction(index, { value: event.target.value })}>
                        <option value="">Select priority</option>
                        {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
                      </Field>
                    ) : action.type === "escalate_ticket" ? (
                      <Field as="select" label="Escalation level" value={action.value} onChange={(event) => updateAction(index, { value: event.target.value })}>
                        <option value="">Select level</option>
                        {[1, 2, 3].map((value) => <option key={value} value={value}>Level {value}</option>)}
                      </Field>
                    ) : action.type === "send_notification" ? (
                      <Field as="select" label="Recipients" value={action.recipient} onChange={(event) => updateAction(index, { recipient: event.target.value })}>
                        {RECIPIENTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </Field>
                    ) : (
                      <Field label="Tag" value={action.value} onChange={(event) => updateAction(index, { value: event.target.value })} maxLength={40} required />
                    )}
                    <Button type="button" variant="ghost" className="min-h-10 px-3" aria-label="Remove action" disabled={draft.actions.length <= 1} onClick={() => setDraft({ ...draft, actions: draft.actions.filter((_item, itemIndex) => itemIndex !== index) })}>
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                    {action.type === "send_notification" && (
                      <Field className="sm:col-span-2" label="Notification message" value={action.value} onChange={(event) => updateAction(index, { value: event.target.value })} maxLength={280} required />
                    )}
                  </div>
                ))}
              </div>
            </section>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <Button type="button" variant="secondary" onClick={closeForm}>Cancel</Button>
              <Button type="submit" loading={saving} disabled={saving}><Save className="h-4 w-4" /> {editingId ? "Save changes" : "Create rule"}</Button>
            </div>
          </form>
        </Card>
      )}

      {error && <div className="mb-5"><ErrorState message={error} onRetry={load} /></div>}
      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500">Loading automation rules...</Card>
      ) : rules.length ? (
        <div className="space-y-4">
          {rules.map((rule) => (
            <Card key={rule._id} className="p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Workflow className="h-4 w-4 text-brand-600" />
                    <h2 className="font-semibold text-navy-950">{rule.name}</h2>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${rule.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                      {rule.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  {rule.description && <p className="mt-1 text-sm text-slate-500">{rule.description}</p>}
                  <div className="mt-4 grid gap-4 md:grid-cols-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Trigger</p>
                      <p className="mt-1 text-sm text-slate-700">{triggerLabel(rule.trigger)}{rule.slaThreshold ? ` · ${rule.slaThreshold}` : ""}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Conditions</p>
                      <p className="mt-1 text-sm text-slate-700">
                        {rule.conditions.length ? rule.conditions.map((condition) => `${condition.field} = ${condition.field === "team" ? teams.find((team) => team._id === condition.value)?.name || condition.value : condition.value}`).join(" · ") : "All matching tickets"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Actions</p>
                      <ul className="mt-1 space-y-1 text-sm text-slate-700">
                        {rule.actions.map((action, index) => (
                          <li key={`${action.type}-${index}`}>{ACTION_TYPES.find(([value]) => value === action.type)?.[1]}{actionSummary(action, teams) ? ` · ${actionSummary(action, teams)}` : ""}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  <Button variant="secondary" className="min-h-9 px-3 py-1.5" onClick={() => setEnabled(rule)}>
                    <ToggleLeft className="h-4 w-4" /> {rule.enabled ? "Disable" : "Enable"}
                  </Button>
                  <Button variant="secondary" className="min-h-9 px-3 py-1.5" onClick={() => editRule(rule)}>
                    <Pencil className="h-4 w-4" /> Edit
                  </Button>
                  <Button variant="secondary" className="min-h-9 px-3 py-1.5" onClick={() => viewHistory(rule)} loading={historyLoading && historyRule === rule._id}>
                    <Clock3 className="h-4 w-4" /> History
                  </Button>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
                <Field
                  label="Test conditions against ticket ID"
                  value={testTicketIds[rule._id] || ""}
                  onChange={(event) => setTestTicketIds((current) => ({ ...current, [rule._id]: event.target.value }))}
                  placeholder="MongoDB ticket ID"
                  className="flex-1"
                />
                <Button variant="secondary" className="sm:mb-0.5" loading={testingRule === rule._id} disabled={testingRule === rule._id} onClick={() => testConditions(rule)}>
                  <FlaskConical className="h-4 w-4" /> Test conditions
                </Button>
              </div>
              {testResults[rule._id] && (
                <div className={`mt-3 rounded-lg p-3 text-sm ${testResults[rule._id].matches ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`} role="status">
                  <p className="font-semibold">{testResults[rule._id].matches ? "Conditions match" : "Conditions do not match"} · {testResults[rule._id].ticket}</p>
                  {testResults[rule._id].conditions.map((condition, index) => (
                    <p key={`${condition.field}-${index}`} className="mt-1 text-xs">
                      {condition.field}: expected {condition.expected}, got {condition.actual || "—"} · {condition.matched ? "match" : "no match"}
                    </p>
                  ))}
                </div>
              )}

              {historyRule === rule._id && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-navy-950"><Activity className="h-4 w-4" /> Execution history</h3>
                    <Field as="select" label="Execution status" value={historyStatus} onChange={(event) => { setHistoryStatus(event.target.value); setHistoryRule(""); }}>
                      <option value="">All statuses</option>
                      <option value="failed">Failures</option>
                      <option value="succeeded">Succeeded</option>
                      <option value="skipped">Skipped</option>
                      <option value="running">Running</option>
                    </Field>
                  </div>
                  {history.length ? (
                    <div className="space-y-2">
                      {history.map((entry) => (
                        <div key={entry._id} className="rounded-lg bg-slate-50 p-3">
                          <div className="flex flex-wrap justify-between gap-2 text-sm">
                            <span className="font-medium text-slate-800">{entry.ticketNumber} · {entry.trigger.replaceAll("_", " ")}</span>
                            <span className={`font-semibold ${entry.status === "failed" ? "text-red-700" : entry.status === "succeeded" ? "text-emerald-700" : "text-slate-500"}`}>{entry.status}</span>
                          </div>
                          <time className="mt-1 block text-xs text-slate-400" dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>
                          {entry.error && <p className="mt-2 text-sm text-red-700">{entry.error}</p>}
                          {entry.actionResults.map((result, index) => (
                            <p key={`${result.type}-${index}`} className="mt-1 text-xs text-slate-600">{result.type.replaceAll("_", " ")} · {result.status}: {result.message}</p>
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : <EmptyState title="No executions found" description="Rule evaluations and failures will appear here." />}
                </div>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState title="No automation rules" description="Create a rule to automate a controlled ticket workflow." />
        </Card>
      )}
    </>
  );
}
