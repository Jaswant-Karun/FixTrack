import { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon,
  Award,
  CheckCircle2,
  Clock3,
  Edit3,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Button,
  Card,
  ConfirmDialog,
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  PriorityBadge,
  SlaBadge,
  SlaCountdown,
  StatusBadge,
  formatDate,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";
import { chartColors } from "../theme";

const CATEGORIES = ["Hardware", "Software", "Network", "Account Access", "Other"];
const STRATEGIES = [
  { value: "least_loaded", label: "Least loaded agent" },
  { value: "round_robin", label: "Round-robin rotation" },
  { value: "category_specialist", label: "Category specialist first" },
];

const STRATEGY_LABELS = {
  least_loaded: "Least loaded",
  round_robin: "Round-robin",
  category_specialist: "Category specialist",
};

function emptyTeamForm() {
  return {
    _id: null,
    name: "",
    description: "",
    categories: [],
    assignmentStrategy: "least_loaded",
    leader: "",
    members: [],
    isActive: true,
  };
}

export function TeamManagementPage() {
  const notify = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("teams");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formModal, setFormModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [memberDrafts, setMemberDrafts] = useState({});

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await api.get("/teams/workload");
      setData(response.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => setFormModal(emptyTeamForm());

  const openEdit = (team) => {
    setFormModal({
      _id: team._id,
      name: team.name,
      description: team.description || "",
      categories: [...(team.categories || [])],
      assignmentStrategy: team.assignmentStrategy || "least_loaded",
      leader: team.leader?._id || "",
      members: (team.members || []).map((m) => m._id),
      isActive: team.isActive !== false,
    });
  };

  const toggleCategory = (cat) => {
    setFormModal((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  const toggleMember = (memberId) => {
    setFormModal((prev) => ({
      ...prev,
      members: prev.members.includes(memberId)
        ? prev.members.filter((m) => m !== memberId)
        : [...prev.members, memberId],
    }));
  };

  const saveTeam = async (event) => {
    event.preventDefault();
    if (!formModal) return;
    setSaving(true);
    try {
      const payload = {
        name: formModal.name.trim(),
        description: formModal.description.trim(),
        categories: formModal.categories,
        assignmentStrategy: formModal.assignmentStrategy,
        leader: formModal.leader || null,
        members: formModal.members,
        isActive: formModal.isActive,
      };
      if (formModal._id) {
        await api.put(`/teams/${formModal._id}`, payload);
        notify(`Team "${payload.name}" updated`);
      } else {
        await api.post("/teams", payload);
        notify(`Team "${payload.name}" created`);
      }
      setFormModal(null);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const addTeamMember = async (teamId) => {
    const userId = memberDrafts[teamId];
    if (!userId) return;
    try {
      await api.post(`/teams/${teamId}/members`, { userId });
      setMemberDrafts((prev) => ({ ...prev, [teamId]: "" }));
      notify("Agent added to team");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const removeTeamMember = async (teamId, userId) => {
    try {
      await api.delete(`/teams/${teamId}/members/${userId}`);
      notify("Agent removed from team");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const setTeamLeader = async (teamId, leader) => {
    try {
      await api.patch(`/teams/${teamId}/leader`, { leader: leader || null });
      notify(leader ? "Team leader updated" : "Team leader cleared");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    }
  };

  const deleteTeam = async () => {
    if (!pendingDelete) return;
    setSaving(true);
    try {
      await api.delete(`/teams/${pendingDelete._id}`);
      notify(`Team "${pendingDelete.name}" deleted`);
      setPendingDelete(null);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <DashboardSkeleton cards={4} />;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;

  const { summary = {}, teams = [], agents = [] } = data || {};
  const workloadChartData = agents.slice(0, 12).map((a) => ({
    name: a.name,
    Active: a.workload?.activeTotal || 0,
    Resolved: a.workload?.resolvedCount || 0,
  }));

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Teams & agents"
        description="Organize support teams, assign leaders, monitor live agent workload, and configure assignment routing."
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New team
          </Button>
        }
      />

      {error && (
        <div className="mb-5">
          <ErrorState message={error} onRetry={load} />
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Support teams</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{summary.totalTeams ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">{summary.activeTeams ?? 0} active</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Support staff</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{summary.totalAgents ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">Agents &amp; administrators</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Assigned active</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-brand-700">{summary.totalAssignedActive ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">{summary.totalActive ?? 0} total active</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Unassigned active</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">{summary.totalUnassignedActive ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">Awaiting owner</p>
        </Card>
      </div>

      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Team management tabs">
        {[
          { id: "teams", label: `Teams (${teams.length})`, icon: Users },
          { id: "workload", label: `Agent workload (${agents.length})`, icon: UserCheck },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === id
                ? "bg-brand-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === "teams" && (
        <>
          {teams.length ? (
            <div className="grid gap-5 lg:grid-cols-2">
              {teams.map((team) => {
                const existingMemberIds = new Set((team.members || []).map((m) => m._id));
                const addableAgents = agents.filter((a) => !existingMemberIds.has(a._id));
                return (
                  <Card key={team._id} className="flex flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-semibold text-navy-950">{team.name}</h2>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${team.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                              {team.isActive ? "Active" : "Inactive"}
                            </span>
                            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                              {STRATEGY_LABELS[team.assignmentStrategy] || team.assignmentStrategy}
                            </span>
                          </div>
                          {team.description && <p className="mt-1 text-xs text-slate-500">{team.description}</p>}
                          {team.categories?.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {team.categories.map((cat) => (
                                <span key={cat} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  {cat}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(team)}
                            aria-label={`Edit ${team.name}`}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-navy-950"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(team)}
                            aria-label={`Delete ${team.name}`}
                            className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <dl className="mt-4 grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
                        <div>
                          <dt className="text-slate-500">Active</dt>
                          <dd className="mt-1 text-sm font-semibold text-navy-950">{team.workload?.activeTotal ?? 0}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Unassigned</dt>
                          <dd className="mt-1 text-sm font-semibold text-amber-700">{team.workload?.unassignedActive ?? 0}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Resolved</dt>
                          <dd className="mt-1 text-sm font-semibold text-emerald-700">{team.workload?.resolvedCount ?? 0}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Avg res.</dt>
                          <dd className="mt-1 text-sm font-semibold text-navy-950">
                            {team.workload?.avgResolutionHours !== null && team.workload?.avgResolutionHours !== undefined
                              ? `${team.workload.avgResolutionHours}h`
                              : "Unavailable"}
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Team roster ({team.memberWorkloads?.length || 0})
                          </h3>
                          {team.leader && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-700">
                              <Award className="h-3.5 w-3.5" /> Lead: {team.leader.name}
                            </span>
                          )}
                        </div>
                        {team.memberWorkloads?.length ? (
                          <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                            {team.memberWorkloads.map((member) => (
                              <div key={member._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                                <div className="min-w-0">
                                  <span className="font-semibold text-navy-950">{member.name}</span>{" "}
                                  <span className="text-slate-400">({member.role === "ADMIN" ? "Admin" : "Agent"})</span>
                                  {member.isLeader && (
                                    <span className="ml-1.5 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                                      Leader
                                    </span>
                                  )}
                                  <p className="text-[11px] text-slate-500">
                                    {member.workload?.activeTotal || 0} active · {member.workload?.resolvedCount || 0} resolved
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {!member.isLeader && (
                                    <button
                                      type="button"
                                      onClick={() => setTeamLeader(team._id, member._id)}
                                      className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                    >
                                      Make leader
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => removeTeamMember(team._id, member._id)}
                                    aria-label={`Remove ${member.name} from ${team.name}`}
                                    className="rounded px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-400">No support members assigned yet.</p>
                        )}
                      </div>
                    </div>

                    {addableAgents.length > 0 && (
                      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
                        <select
                          aria-label={`Add agent to ${team.name}`}
                          value={memberDrafts[team._id] || ""}
                          onChange={(event) => setMemberDrafts((prev) => ({ ...prev, [team._id]: event.target.value }))}
                          className="min-h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                        >
                          <option value="">Select agent or admin to add...</option>
                          {addableAgents.map((person) => (
                            <option key={person._id} value={person._id}>
                              {person.name} ({person.role})
                            </option>
                          ))}
                        </select>
                        <Button
                          variant="secondary"
                          className="min-h-9 px-3 py-1.5 text-xs"
                          disabled={!memberDrafts[team._id]}
                          onClick={() => addTeamMember(team._id)}
                        >
                          <UserPlus className="h-3.5 w-3.5" /> Add
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>
              <EmptyState
                title="No support teams yet"
                description="Create support teams to route incidents and balance workloads across agents."
                action={<Button onClick={openCreate}>Create first team</Button>}
              />
            </Card>
          )}
        </>
      )}

      {tab === "workload" && (
        <div className="space-y-6">
          <Card className="min-w-0 p-5">
            <h2 className="font-semibold text-navy-950">Agent &amp; administrator ticket workload</h2>
            <p className="mt-1 text-xs text-slate-500">Live assigned active and resolved counts from MongoDB</p>
            {workloadChartData.length ? (
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={workloadChartData} margin={{ top: 5, right: 12, left: -20, bottom: 5 }}>
                    <CartesianGrid stroke={chartColors.grid} vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Active" fill={chartColors.info} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Resolved" fill={chartColors.success} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState title="No support agents found" description="Promote a user to Support Agent or Administrator in People." />
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="divide-y divide-slate-100 md:hidden">
              {agents.map((person) => (
                <div key={person._id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-navy-950">{person.name}</p>
                      <p className="text-xs text-slate-500">{person.email}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${person.role === "ADMIN" ? "bg-violet-50 text-violet-700" : "bg-blue-50 text-blue-700"}`}>
                      {person.role === "ADMIN" ? "Administrator" : "Support Agent"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Active: <strong>{person.workload?.activeTotal || 0}</strong> ({person.workload?.criticalActive || 0} critical) · Resolved: <strong>{person.workload?.resolvedCount || 0}</strong> · Avg res:{" "}
                    {person.workload?.avgResolutionHours !== null && person.workload?.avgResolutionHours !== undefined
                      ? `${person.workload.avgResolutionHours}h`
                      : "Unavailable"}
                  </p>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Agent</th>
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-5 py-3.5">Teams</th>
                    <th className="px-5 py-3.5">Active queue</th>
                    <th className="px-5 py-3.5">Critical / Breached</th>
                    <th className="px-5 py-3.5">Resolved</th>
                    <th className="px-5 py-3.5">Avg resolution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agents.map((person) => (
                    <tr key={person._id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-navy-950">{person.name}</p>
                        <p className="text-xs text-slate-500">{person.email}</p>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${person.role === "ADMIN" ? "bg-violet-50 text-violet-700" : "bg-blue-50 text-blue-700"}`}>
                          {person.role === "ADMIN" ? "Administrator" : "Support Agent"}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {person.teams?.length
                          ? person.teams.map((t) => `${t.name}${t.isLeader ? " (Lead)" : ""}`).join(", ")
                          : "Unassigned"}
                      </td>
                      <td className="px-5 py-4 font-semibold text-navy-950">
                        {person.workload?.activeTotal || 0}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          ({person.workload?.open || 0} open · {person.workload?.inProgress || 0} in prog)
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs">
                        <span className="font-semibold text-red-600">{person.workload?.criticalActive || 0} crit</span> ·{" "}
                        <span className="font-semibold text-amber-700">{person.workload?.slaBreachedActive || 0} breach</span>
                      </td>
                      <td className="px-5 py-4 font-medium text-emerald-700">{person.workload?.resolvedCount || 0}</td>
                      <td className="px-5 py-4 text-slate-600">
                        {person.workload?.avgResolutionHours !== null && person.workload?.avgResolutionHours !== undefined
                          ? `${person.workload.avgResolutionHours} hrs`
                          : "Unavailable"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {formModal && (
        <Modal
          title={formModal._id ? "Update team" : "Create support team"}
          onClose={() => !saving && setFormModal(null)}
          disableClose={saving}
        >
          <form onSubmit={saveTeam} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
            <Field
              label="Team name"
              value={formModal.name}
              onChange={(event) => setFormModal((prev) => ({ ...prev, name: event.target.value }))}
              minLength={2}
              maxLength={80}
              placeholder="e.g. Network Operations"
              required
            />
            <Field
              as="textarea"
              label="Description"
              value={formModal.description}
              onChange={(event) => setFormModal((prev) => ({ ...prev, description: event.target.value }))}
              maxLength={300}
              placeholder="Scope of issues handled by this team"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                as="select"
                label="Assignment suggestion strategy"
                value={formModal.assignmentStrategy}
                onChange={(event) => setFormModal((prev) => ({ ...prev, assignmentStrategy: event.target.value }))}
              >
                {STRATEGIES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </Field>
              <Field
                as="select"
                label="Team leader"
                value={formModal.leader}
                onChange={(event) => setFormModal((prev) => ({ ...prev, leader: event.target.value }))}
              >
                <option value="">No team leader</option>
                {agents.map((person) => (
                  <option key={person._id} value={person._id}>
                    {person.name} ({person.role})
                  </option>
                ))}
              </Field>
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Specializations (categories)</span>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((cat) => {
                  const selected = formModal.categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        selected ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Team members</span>
              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
                {agents.map((person) => (
                  <label key={person._id} className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={formModal.members.includes(person._id) || formModal.leader === person._id}
                      onChange={() => toggleMember(person._id)}
                    />
                    <span className="font-medium">{person.name}</span>
                    <span className="text-slate-400">({person.role})</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setFormModal(null)} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving} disabled={saving}>
                {formModal._id ? "Save changes" : "Create team"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={`Delete "${pendingDelete.name}"?`}
          description="Tickets previously linked to this team will remain intact but become team-unassigned."
          confirmLabel="Delete team"
          loading={saving}
          onCancel={() => setPendingDelete(null)}
          onConfirm={deleteTeam}
        />
      )}
    </>
  );
}

export function AgentWorkspacePage() {
  const notify = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [claimingId, setClaimingId] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await api.get("/agent/workspace");
      setData(response.data.data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const claimTicket = async (ticketId) => {
    setClaimingId(ticketId);
    try {
      const { data: resData } = await api.patch(`/tickets/${ticketId}/claim`);
      notify(`Claimed ${resData.data.ticket.ticketNumber}`);
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setClaimingId("");
    }
  };

  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <DashboardSkeleton cards={5} />;

  const {
    workloadSummary = {},
    teams = [],
    myAssignedTickets = [],
    criticalTickets = [],
    upcomingSlaDeadlines = [],
    recentlyUpdatedTickets = [],
    unassignedTeamTickets = [],
  } = data;

  return (
    <>
      <PageHeader
        eyebrow="Support Desk"
        title="Agent workspace"
        description="Manage your assigned queue, monitor upcoming SLA deadlines, and collaborate with your support teams."
        action={
          <Link
            to="/agent/tickets"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Open full queue
          </Link>
        }
      />

      {error && (
        <div className="mb-5">
          <ErrorState message={error} onRetry={load} />
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 sm:gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Assigned active</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">{workloadSummary.activeTotal ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            {workloadSummary.open || 0} open · {workloadSummary.inProgress || 0} in progress
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Critical active</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-red-600">{workloadSummary.criticalActive ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">{workloadSummary.breachedCount ?? 0} SLA breached</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">At-risk SLA</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">{workloadSummary.atRiskCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">Needs attention</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Resolved by you</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-700">{workloadSummary.resolvedCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            {workloadSummary.slaComplianceRate !== null && workloadSummary.slaComplianceRate !== undefined
              ? `${workloadSummary.slaComplianceRate}% SLA met`
              : "SLA rate unavailable"}
          </p>
        </Card>
        <Card className="col-span-2 p-4 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">Avg resolution</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-navy-950">
            {workloadSummary.avgResolutionHours !== null && workloadSummary.avgResolutionHours !== undefined
              ? `${workloadSummary.avgResolutionHours} hrs`
              : "Unavailable"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{teams.length} support team(s)</p>
        </Card>
      </div>

      {teams.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {teams.map((team) => (
            <span
              key={team._id}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700"
            >
              <Users className="h-3.5 w-3.5 text-brand-600" />
              {team.name}
              {team.isLeader && <strong className="text-brand-700">· Leader</strong>}
            </span>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-navy-950">My assigned tickets ({myAssignedTickets.length})</h2>
            <Link to="/agent/tickets" className="text-xs font-semibold text-brand-700 hover:underline">View all</Link>
          </div>
          {myAssignedTickets.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {myAssignedTickets.slice(0, 6).map((ticket) => (
                <Link key={ticket._id} to={`/agent/tickets/${ticket._id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy-950">{ticket.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {ticket.ticketNumber} · {ticket.category}{ticket.team?.name ? ` · ${ticket.team.name}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <PriorityBadge priority={ticket.priority} />
                    <StatusBadge status={ticket.status} />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No active tickets assigned to you right now.</p>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2">
            <Clock3 className="h-5 w-5 text-amber-600" />
            <h2 className="font-semibold text-navy-950">Upcoming SLA deadlines</h2>
          </div>
          {upcomingSlaDeadlines.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {upcomingSlaDeadlines.map((ticket) => (
                <Link key={ticket._id} to={`/agent/tickets/${ticket._id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy-950">{ticket.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{ticket.ticketNumber} · {ticket.priority}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <SlaBadge status={ticket.slaSnapshot?.overallStatus} />
                    <span className="text-[10px] font-medium text-slate-500">
                      {ticket.nextSlaMetric === "response" ? "Response deadline" : "Resolution deadline"}
                    </span>
                    <SlaCountdown
                      metric={ticket.slaSnapshot?.[ticket.nextSlaMetric]}
                      evaluatedAt={ticket.slaSnapshot?.evaluatedAt}
                      isPaused={ticket.slaSnapshot?.isPaused}
                      compact
                    />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No running SLA deadlines on your active queue.</p>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2">
            <AlertOctagon className="h-5 w-5 text-red-600" />
            <h2 className="font-semibold text-navy-950">Critical tickets ({criticalTickets.length})</h2>
          </div>
          {criticalTickets.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {criticalTickets.map((ticket) => (
                <Link key={ticket._id} to={`/agent/tickets/${ticket._id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-red-50/40">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy-950">{ticket.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {ticket.ticketNumber} · {ticket.assignedTo?.name || "Unassigned"}
                    </p>
                  </div>
                  <StatusBadge status={ticket.status} />
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No active critical tickets in your scope.</p>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold text-navy-950">Recently updated tickets</h2>
          {recentlyUpdatedTickets.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {recentlyUpdatedTickets.map((ticket) => (
                <Link key={ticket._id} to={`/agent/tickets/${ticket._id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy-950">{ticket.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {ticket.ticketNumber} · Updated {formatDate(ticket.updatedAt)}
                    </p>
                  </div>
                  <StatusBadge status={ticket.status} />
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No recently updated tickets yet.</p>
          )}
        </Card>
      </div>

      {unassignedTeamTickets.length > 0 && (
        <Card className="mt-6 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-navy-950">Unassigned team queue ({unassignedTeamTickets.length})</h2>
              <p className="mt-1 text-xs text-slate-500">Claim open tickets routed to your teams</p>
            </div>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {unassignedTeamTickets.map((ticket) => (
              <div key={ticket._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <Link to={`/agent/tickets/${ticket._id}`} className="min-w-0 flex-1 hover:underline">
                  <p className="truncate text-sm font-semibold text-navy-950">{ticket.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {ticket.ticketNumber} · {ticket.team?.name || ticket.category} · {ticket.priority}
                  </p>
                </Link>
                <Button
                  variant="secondary"
                  className="min-h-8 px-3 py-1 text-xs"
                  loading={claimingId === ticket._id}
                  disabled={claimingId === ticket._id}
                  onClick={() => claimTicket(ticket._id)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Claim ticket
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
