const { Team } = require("../models/Team");
const { Ticket } = require("../models/Ticket");
const { sendSuccess } = require("../utils/responses");
const {
  validateSupportUser,
  validateSupportUsers,
  getTeamAndAgentWorkloads,
  suggestAssignee,
} = require("../services/teamService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function listTeams(_req, res) {
  const data = await getTeamAndAgentWorkloads();
  return sendSuccess(res, data);
}

async function getTeamWorkload(_req, res) {
  const data = await getTeamAndAgentWorkloads();
  return sendSuccess(res, data);
}

async function getSuggestions(req, res) {
  const suggestion = await suggestAssignee({
    ticketId: req.query.ticketId || null,
    teamId: req.query.teamId || null,
    category: req.query.category || null,
    strategyOverride: req.query.strategy || null,
  });
  return sendSuccess(res, suggestion);
}

async function createTeam(req, res) {
  const leaderId = req.body.leader || null;
  let memberIds = Array.isArray(req.body.members) ? req.body.members : [];
  if (leaderId) {
    await validateSupportUser(leaderId, "Team leader");
    memberIds = [...memberIds, leaderId];
  }
  const validatedMembers = await validateSupportUsers(memberIds);

  const team = await Team.create({
    name: req.body.name.trim(),
    description: req.body.description?.trim() || "",
    categories: Array.isArray(req.body.categories) ? req.body.categories : [],
    leader: leaderId,
    members: validatedMembers,
    assignmentStrategy: req.body.assignmentStrategy || "least_loaded",
    isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  await team.populate("leader", "name email role");
  await team.populate("members", "name email role");
  return sendSuccess(res, { team }, 201);
}

async function updateTeam(req, res) {
  const team = await Team.findById(req.params.id);
  if (!team) throw httpError("Team not found", 404);

  if (req.body.name !== undefined) team.name = req.body.name.trim();
  if (req.body.description !== undefined) team.description = req.body.description.trim();
  if (Array.isArray(req.body.categories)) team.categories = req.body.categories;
  if (req.body.assignmentStrategy !== undefined) team.assignmentStrategy = req.body.assignmentStrategy;
  if (req.body.isActive !== undefined) team.isActive = Boolean(req.body.isActive);

  if (req.body.members !== undefined) {
    const validated = await validateSupportUsers(req.body.members);
    team.members = validated;
  }

  if (Object.prototype.hasOwnProperty.call(req.body, "leader")) {
    if (req.body.leader) {
      await validateSupportUser(req.body.leader, "Team leader");
      team.leader = req.body.leader;
      if (!team.members.some((m) => m.toString() === req.body.leader.toString())) {
        team.members.push(req.body.leader);
      }
    } else {
      team.leader = null;
    }
  }

  if (team.leader && !team.members.some((m) => m.toString() === team.leader.toString())) {
    team.leader = null;
  }

  team.updatedBy = req.user._id;
  await team.save();
  await team.populate("leader", "name email role");
  await team.populate("members", "name email role");
  return sendSuccess(res, { team });
}

async function addMember(req, res) {
  const team = await Team.findById(req.params.id);
  if (!team) throw httpError("Team not found", 404);

  await validateSupportUser(req.body.userId, "Team member");
  if (!team.members.some((m) => m.toString() === req.body.userId.toString())) {
    team.members.push(req.body.userId);
    team.updatedBy = req.user._id;
    await team.save();
  }
  await team.populate("leader", "name email role");
  await team.populate("members", "name email role");
  return sendSuccess(res, { team });
}

async function removeMember(req, res) {
  const team = await Team.findById(req.params.id);
  if (!team) throw httpError("Team not found", 404);

  const targetId = req.params.userId;
  team.members = team.members.filter((m) => m.toString() !== targetId);
  if (team.leader && team.leader.toString() === targetId) {
    team.leader = null;
  }
  team.updatedBy = req.user._id;
  await team.save();
  await team.populate("leader", "name email role");
  await team.populate("members", "name email role");
  return sendSuccess(res, { team });
}

async function assignLeader(req, res) {
  const team = await Team.findById(req.params.id);
  if (!team) throw httpError("Team not found", 404);

  const leaderId = req.body.leader || null;
  if (leaderId) {
    await validateSupportUser(leaderId, "Team leader");
    if (!team.members.some((m) => m.toString() === leaderId.toString())) {
      team.members.push(leaderId);
    }
  }
  team.leader = leaderId;
  team.updatedBy = req.user._id;
  await team.save();
  await team.populate("leader", "name email role");
  await team.populate("members", "name email role");
  return sendSuccess(res, { team });
}

async function deleteTeam(req, res) {
  const team = await Team.findById(req.params.id);
  if (!team) throw httpError("Team not found", 404);
  await Promise.all([
    Ticket.updateMany({ team: team._id }, { $set: { team: null } }),
    Team.findByIdAndDelete(team._id),
  ]);
  return sendSuccess(res, { message: "Team deleted" });
}

module.exports = {
  listTeams,
  getTeamWorkload,
  getSuggestions,
  createTeam,
  updateTeam,
  addMember,
  removeMember,
  assignLeader,
  deleteTeam,
};
