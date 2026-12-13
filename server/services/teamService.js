const mongoose = require("mongoose");
const { Team } = require("../models/Team");
const { Ticket } = require("../models/Ticket");
const User = require("../models/User");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function validateSupportUser(userId, label = "Member") {
  const user = await User.findById(userId).select("name email role");
  if (!user) throw httpError(`${label} account not found`, 404);
  if (!["AGENT", "ADMIN"].includes(user.role)) {
    throw httpError(`${label} must have a support agent or administrator role`, 422);
  }
  return user;
}

async function validateSupportUsers(userIds = []) {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean).map((id) => id.toString())));
  if (!uniqueIds.length) return [];
  const users = await User.find({ _id: { $in: uniqueIds } }).select("name email role");
  if (users.length !== uniqueIds.length) {
    throw httpError("One or more team member accounts were not found", 404);
  }
  const invalid = users.find((u) => !["AGENT", "ADMIN"].includes(u.role));
  if (invalid) {
    throw httpError(`User "${invalid.name}" must be a support agent or administrator to join a team`, 422);
  }
  return uniqueIds;
}

function emptyStats() {
  return {
    open: 0,
    inProgress: 0,
    activeTotal: 0,
    criticalActive: 0,
    slaBreachedActive: 0,
    resolvedCount: 0,
    avgResolutionHours: null,
  };
}

function formatAggRow(row) {
  if (!row) return emptyStats();
  const avgResolutionHours =
    row.resolvedWithDurationCount > 0 && row.avgResolutionMs !== null && row.avgResolutionMs !== undefined
      ? Number((row.avgResolutionMs / 3600000).toFixed(1))
      : null;
  return {
    open: row.open || 0,
    inProgress: row.inProgress || 0,
    activeTotal: row.activeTotal || 0,
    unassignedActive: row.unassignedActive || 0,
    criticalActive: row.criticalActive || 0,
    slaBreachedActive: row.slaBreachedActive || 0,
    resolvedCount: row.resolvedCount || 0,
    avgResolutionHours,
  };
}

async function aggregateWorkloadByField(groupField) {
  const rows = await Ticket.aggregate([
    { $match: { [groupField]: { $ne: null } } },
    {
      $project: {
        groupId: `$${groupField}`,
        status: 1,
        priority: 1,
        assignedTo: 1,
        isActive: { $in: ["$status", ["Open", "In Progress"]] },
        isBreached: {
          $or: [{ $eq: ["$sla.responseBreached", true] }, { $eq: ["$sla.resolutionBreached", true] }],
        },
        durationMs: {
          $cond: [
            { $and: [{ $ne: ["$resolvedAt", null] }, { $gte: ["$resolvedAt", "$createdAt"] }] },
            { $subtract: ["$resolvedAt", "$createdAt"] },
            null,
          ],
        },
      },
    },
    {
      $group: {
        _id: "$groupId",
        open: { $sum: { $cond: [{ $eq: ["$status", "Open"] }, 1, 0] } },
        inProgress: { $sum: { $cond: [{ $eq: ["$status", "In Progress"] }, 1, 0] } },
        activeTotal: { $sum: { $cond: ["$isActive", 1, 0] } },
        unassignedActive: {
          $sum: { $cond: [{ $and: ["$isActive", { $eq: ["$assignedTo", null] }] }, 1, 0] },
        },
        criticalActive: {
          $sum: { $cond: [{ $and: ["$isActive", { $eq: ["$priority", "Critical"] }] }, 1, 0] },
        },
        slaBreachedActive: {
          $sum: { $cond: [{ $and: ["$isActive", "$isBreached"] }, 1, 0] },
        },
        resolvedCount: {
          $sum: { $cond: [{ $eq: ["$status", "Resolved"] }, 1, 0] },
        },
        avgResolutionMs: { $avg: "$durationMs" },
        resolvedWithDurationCount: {
          $sum: { $cond: [{ $ne: ["$durationMs", null] }, 1, 0] },
        },
      },
    },
  ]);

  return new Map(rows.map((row) => [row._id.toString(), formatAggRow(row)]));
}

async function getTeamAndAgentWorkloads() {
  const [teams, agents, agentStatsMap, teamStatsMap, totalActive, totalAssignedActive, totalUnassignedActive] =
    await Promise.all([
      Team.find()
        .sort({ isActive: -1, name: 1 })
        .populate("leader", "name email role")
        .populate("members", "name email role"),
      User.find({ role: { $in: ["AGENT", "ADMIN"] } }).select("name email role createdAt").sort({ role: 1, name: 1 }),
      aggregateWorkloadByField("assignedTo"),
      aggregateWorkloadByField("team"),
      Ticket.countDocuments({ status: { $in: ["Open", "In Progress"] } }),
      Ticket.countDocuments({ status: { $in: ["Open", "In Progress"] }, assignedTo: { $ne: null } }),
      Ticket.countDocuments({ status: { $in: ["Open", "In Progress"] }, assignedTo: null }),
    ]);

  const teamsByUserId = new Map();
  for (const team of teams) {
    const leaderId = team.leader?._id?.toString() || null;
    for (const member of team.members || []) {
      const mId = member._id.toString();
      if (!teamsByUserId.has(mId)) teamsByUserId.set(mId, []);
      teamsByUserId.get(mId).push({
        _id: team._id,
        name: team.name,
        isLeader: leaderId === mId,
      });
    }
  }

  const enrichedAgents = agents.map((agent) => {
    const id = agent._id.toString();
    const stats = agentStatsMap.get(id) || emptyStats();
    return {
      ...agent.toJSON(),
      teams: teamsByUserId.get(id) || [],
      workload: stats,
    };
  });

  const agentById = new Map(enrichedAgents.map((a) => [a._id.toString(), a]));

  const enrichedTeams = teams.map((team) => {
    const plain = team.toObject();
    const tStats = teamStatsMap.get(team._id.toString()) || { ...emptyStats(), unassignedActive: 0 };
    const memberWorkloads = (team.members || []).map((member) => {
      const enriched = agentById.get(member._id.toString());
      return {
        _id: member._id,
        name: member.name,
        email: member.email,
        role: member.role,
        isLeader: team.leader?._id?.toString() === member._id.toString(),
        workload: enriched?.workload || emptyStats(),
      };
    });
    return {
      ...plain,
      workload: tStats,
      memberWorkloads,
    };
  });

  return {
    summary: {
      totalTeams: teams.length,
      activeTeams: teams.filter((t) => t.isActive).length,
      totalAgents: agents.length,
      totalActive,
      totalAssignedActive,
      totalUnassignedActive,
    },
    teams: enrichedTeams,
    agents: enrichedAgents,
  };
}

async function getAgentTeamIds(userId) {
  const teams = await Team.find({
    $or: [{ members: userId }, { leader: userId }],
  }).select("_id");
  return teams.map((t) => t._id);
}

async function suggestAssignee({ ticketId = null, teamId = null, category = null, strategyOverride = null }) {
  let ticket = null;
  if (ticketId && mongoose.isValidObjectId(ticketId)) {
    ticket = await Ticket.findById(ticketId).select("category priority team assignedTo");
  }

  const targetCategory = category || ticket?.category || "";
  const resolvedTeamId = teamId || ticket?.team || null;

  let targetTeam = null;
  if (resolvedTeamId && mongoose.isValidObjectId(resolvedTeamId)) {
    targetTeam = await Team.findOne({ _id: resolvedTeamId, isActive: true }).populate("members", "name email role");
  } else if (targetCategory) {
    targetTeam = await Team.findOne({ isActive: true, categories: targetCategory }).populate("members", "name email role");
  }

  const strategy = strategyOverride || targetTeam?.assignmentStrategy || "least_loaded";
  const activeCountsMap = await aggregateWorkloadByField("assignedTo");

  let poolUsers = [];
  if (targetTeam && targetTeam.members?.length) {
    poolUsers = targetTeam.members.filter((m) => ["AGENT", "ADMIN"].includes(m.role));
  } else {
    poolUsers = await User.find({ role: { $in: ["AGENT", "ADMIN"] } }).select("name email role");
  }

  if (!poolUsers.length) {
    return {
      strategyUsed: strategy,
      team: targetTeam ? { _id: targetTeam._id, name: targetTeam.name } : null,
      recommended: null,
      candidates: [],
    };
  }

  let ranked = poolUsers.map((person) => {
    const stats = activeCountsMap.get(person._id.toString()) || emptyStats();
    const isLeader = Boolean(targetTeam?.leader && targetTeam.leader.toString() === person._id.toString());
    return {
      user: { _id: person._id, name: person.name, email: person.email, role: person.role },
      team: targetTeam ? { _id: targetTeam._id, name: targetTeam.name } : null,
      activeCount: stats.activeTotal,
      criticalActive: stats.criticalActive,
      resolvedCount: stats.resolvedCount,
      isLeader,
      reason: "",
    };
  });

  if (strategy === "round_robin" && targetTeam) {
    const memberIds = ranked.map((c) => c.user._id.toString());
    const lastId = targetTeam.lastAssignedMember ? targetTeam.lastAssignedMember.toString() : null;
    const lastIdx = lastId ? memberIds.indexOf(lastId) : -1;
    const rotated = [];
    for (let i = 1; i <= ranked.length; i += 1) {
      const idx = (lastIdx + i) % ranked.length;
      const item = { ...ranked[idx] };
      item.reason = `Round-robin queue in ${targetTeam.name} (${item.activeCount} active)`;
      rotated.push(item);
    }
    ranked = rotated;
  } else {
    ranked.sort((a, b) => {
      if (a.activeCount !== b.activeCount) return a.activeCount - b.activeCount;
      if (a.user.role !== b.user.role) return a.user.role === "AGENT" ? -1 : 1;
      return a.user.name.localeCompare(b.user.name);
    });
    ranked = ranked.map((item) => ({
      ...item,
      reason:
        strategy === "category_specialist" && targetTeam
          ? `${targetTeam.name} (${targetCategory || "specialist"}) · ${item.activeCount} active tickets`
          : `${item.activeCount} active tickets${targetTeam ? ` · ${targetTeam.name}` : ""}`,
    }));
  }

  return {
    strategyUsed: strategy,
    team: targetTeam ? { _id: targetTeam._id, name: targetTeam.name, assignmentStrategy: targetTeam.assignmentStrategy } : null,
    recommended: ranked[0] || null,
    candidates: ranked,
  };
}

module.exports = {
  validateSupportUser,
  validateSupportUsers,
  getTeamAndAgentWorkloads,
  getAgentTeamIds,
  suggestAssignee,
  aggregateWorkloadByField,
  emptyStats,
};
