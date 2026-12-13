const { Ticket } = require("../models/Ticket");
const { Team } = require("../models/Team");
const { sendSuccess } = require("../utils/responses");
const { getPolicyMap, attachSlaSnapshot } = require("../services/slaService");
const { aggregateWorkloadByField, emptyStats, getAgentTeamIds } = require("../services/teamService");

async function agentWorkspace(req, res) {
  const userId = req.user._id;
  const now = new Date();
  const teamIds = await getAgentTeamIds(userId);

  const [
    teams,
    policyMap,
    workloadMap,
    myAssignedTickets,
    recentlyUpdatedTickets,
    criticalTickets,
    unassignedTeamTickets,
    resolvedAssignedTickets,
  ] = await Promise.all([
    Team.find({ $or: [{ members: userId }, { leader: userId }] })
      .sort({ name: 1 })
      .populate("leader", "name email role")
      .populate("members", "name email role"),
    getPolicyMap(),
    aggregateWorkloadByField("assignedTo"),
    Ticket.find({ assignedTo: userId, status: { $in: ["Open", "In Progress"] } })
      .sort({ updatedAt: -1 })
      .populate("createdBy", "name email")
      .populate("team", "name")
      .populate("assignedTo", "name email"),
    Ticket.find({ assignedTo: userId })
      .sort({ updatedAt: -1 })
      .limit(8)
      .populate("createdBy", "name email")
      .populate("team", "name")
      .populate("assignedTo", "name email"),
    Ticket.find({
      status: { $in: ["Open", "In Progress"] },
      $and: [
        { $or: [{ priority: "Critical" }, { severity: "SEV-1" }, { isMajorIncident: true }] },
        teamIds.length ? { $or: [{ assignedTo: userId }, { team: { $in: teamIds } }] } : { assignedTo: userId },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .populate("createdBy", "name email")
      .populate("team", "name")
      .populate("assignedTo", "name email"),
    teamIds.length
      ? Ticket.find({
          team: { $in: teamIds },
          assignedTo: null,
          status: { $in: ["Open", "In Progress"] },
        })
          .sort({ createdAt: -1 })
          .limit(10)
          .populate("createdBy", "name email")
          .populate("team", "name")
      : [],
    Ticket.find({ assignedTo: userId, status: "Resolved" }).select("sla firstResponseAt resolvedAt"),
  ]);

  const personalStats = workloadMap.get(userId.toString()) || emptyStats();
  const enrichedAssigned = myAssignedTickets.map((t) => attachSlaSnapshot(t, policyMap, now));

  let atRiskCount = 0;
  let breachedCount = 0;
  for (const item of enrichedAssigned) {
    if (item.slaSnapshot?.overallStatus === "Breached") breachedCount += 1;
    else if (item.slaSnapshot?.overallStatus === "At Risk") atRiskCount += 1;
  }

  let slaMet = 0;
  let slaMeasured = 0;
  for (const t of resolvedAssignedTickets) {
    if (t.sla?.resolutionMet === true) {
      slaMet += 1;
      slaMeasured += 1;
    } else if (t.sla?.resolutionMet === false || t.sla?.resolutionBreached) {
      slaMeasured += 1;
    }
  }
  const slaComplianceRate = slaMeasured > 0 ? Number(((slaMet / slaMeasured) * 100).toFixed(1)) : null;

  const upcomingSlaDeadlines = enrichedAssigned
    .map((ticket) => {
      if (ticket.slaSnapshot?.isPaused) return null;
      const candidates = ["response", "resolution"]
        .map((metric) => ({ metric, value: ticket.slaSnapshot?.[metric] }))
        .filter(
          ({ value }) =>
            value?.dueAt &&
            new Date(value.dueAt) > now &&
            !["Met", "Stopped", "Paused"].includes(value.status),
        )
        .sort((a, b) => new Date(a.value.dueAt) - new Date(b.value.dueAt));
      return candidates.length ? { ...ticket, nextSlaMetric: candidates[0].metric } : null;
    })
    .filter(Boolean)
    .sort((a, b) => {
      const aDue = a.slaSnapshot[a.nextSlaMetric].dueAt;
      const bDue = b.slaSnapshot[b.nextSlaMetric].dueAt;
      return new Date(aDue) - new Date(bDue);
    })
    .slice(0, 8);

  return sendSuccess(res, {
    workloadSummary: {
      ...personalStats,
      atRiskCount,
      breachedCount,
      slaComplianceRate,
      teamCount: teams.length,
    },
    teams: teams.map((team) => ({
      _id: team._id,
      name: team.name,
      description: team.description,
      categories: team.categories,
      assignmentStrategy: team.assignmentStrategy,
      isLeader: team.leader?._id?.toString() === userId.toString(),
      memberCount: team.members?.length || 0,
    })),
    myAssignedTickets: enrichedAssigned,
    criticalTickets: criticalTickets.map((t) => attachSlaSnapshot(t, policyMap, now)),
    upcomingSlaDeadlines,
    recentlyUpdatedTickets: recentlyUpdatedTickets.map((t) => attachSlaSnapshot(t, policyMap, now)),
    unassignedTeamTickets: unassignedTeamTickets.map((t) => attachSlaSnapshot(t, policyMap, now)),
  });
}

module.exports = { agentWorkspace };
