const {
  ChangeRequest,
  changeTypes,
  changeStatuses,
  implementationResults,
} = require("../models/ChangeRequest");
const ChangeActivity = require("../models/ChangeActivity");
const { Ticket } = require("../models/Ticket");
const { Problem } = require("../models/Problem");
const User = require("../models/User");
const { getAgentTeamIds } = require("../services/teamService");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const userId = (user) => user._id.toString();
const incidentProjection = "ticketNumber title status priority severity category createdAt updatedAt type";
const problemProjection = "problemNumber title status priority category updatedAt";
const updateableFields = [
  "type",
  "title",
  "description",
  "businessJustification",
  "riskAssessment",
  "impactAssessment",
  "plannedStart",
  "plannedEnd",
  "rollbackPlan",
];
const editableStatuses = ["Submitted", "Under Review", "Approved"];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function validateChangeWindow(start, end) {
  const plannedStart = new Date(start);
  const plannedEnd = new Date(end);
  if (!Number.isFinite(plannedStart.getTime()) || !Number.isFinite(plannedEnd.getTime()) || plannedEnd <= plannedStart) {
    throw httpError("Planned end must be later than planned start", 422);
  }
  return { plannedStart, plannedEnd };
}

async function validateOwner(ownerId) {
  if (ownerId === undefined || ownerId === null || ownerId === "") return null;
  const owner = await User.findById(ownerId).select("name email role");
  if (!owner || !["AGENT", "ADMIN"].includes(owner.role)) {
    throw httpError("Change owner must be an existing agent or administrator", 422);
  }
  return owner;
}

async function incidentAccessFilter(user) {
  if (user.role === "ADMIN") return {};
  const teamIds = await getAgentTeamIds(user._id);
  return {
    $or: [
      { createdBy: user._id },
      { assignedTo: user._id },
      ...(teamIds.length ? [{ team: { $in: teamIds } }] : []),
    ],
  };
}

function recordChangeActivity(change, actor, action, summary, details = "", previousValue = "", newValue = "", references = {}) {
  return ChangeActivity.create({ change, actor, action, summary, details, previousValue, newValue, ...references });
}

function assertEditable(change) {
  if (!editableStatuses.includes(change.status)) {
    throw httpError("Change details and related records are locked after scheduling", 409);
  }
}

function assertIsNotRequester(change, user, action) {
  if (change.requestedBy.toString() === userId(user)) {
    throw httpError(`The requester cannot perform the ${action} for their own change`, 403);
  }
}

async function loadChange(id, user) {
  const accessFilter = await incidentAccessFilter(user);
  const [change, activityRows] = await Promise.all([
    ChangeRequest.findById(id)
      .populate("requestedBy", "name email role")
      .populate("owner", "name email role")
      .populate("reviewedBy", "name email role")
      .populate("approvedBy", "name email role")
      .populate("rejectedBy", "name email role")
      .populate("implementationBy", "name email role")
      .populate("postImplementationReviewedBy", "name email role")
      .populate({ path: "linkedIncidents", select: incidentProjection, match: accessFilter })
      .populate({ path: "linkedProblems", select: problemProjection }),
    ChangeActivity.find({ change: id })
      .populate("actor", "name email role")
      .populate({ path: "relatedIncident", select: "ticketNumber", match: accessFilter })
      .sort({ createdAt: -1 })
      .limit(150),
  ]);
  if (!change) throw httpError("Change request not found", 404);
  const activity = user.role === "ADMIN"
    ? activityRows
    : activityRows.filter((entry) => !entry.action.startsWith("incident_") || entry.relatedIncident);
  return { change, activity };
}

async function listChanges(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filter = {};
  for (const field of ["status", "type", "approvalStatus"]) {
    if (req.query[field]) filter[field] = req.query[field];
  }
  if (req.query.search?.trim()) {
    const expression = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ changeNumber: expression }, { title: expression }, { description: expression }];
  }
  const [changes, total] = await Promise.all([
    ChangeRequest.find(filter)
      .populate("requestedBy", "name email")
      .populate("owner", "name email role")
      .select("changeNumber type title status approvalStatus plannedStart plannedEnd requestedBy owner linkedIncidents linkedProblems createdAt updatedAt")
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ChangeRequest.countDocuments(filter),
  ]);
  return sendSuccess(res, { changes }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function getChangeSummary(_req, res) {
  const [total, pendingApproval, underReview, scheduled, implementing, emergencyReviewDue, failed] = await Promise.all([
    ChangeRequest.countDocuments(),
    ChangeRequest.countDocuments({ approvalStatus: "Pending" }),
    ChangeRequest.countDocuments({ status: "Under Review" }),
    ChangeRequest.countDocuments({ status: "Scheduled" }),
    ChangeRequest.countDocuments({ status: "Implementing" }),
    ChangeRequest.countDocuments({ type: "Emergency", status: "Post-Implementation Review" }),
    ChangeRequest.countDocuments({ status: "Failed" }),
  ]);
  return sendSuccess(res, { total, pendingApproval, underReview, scheduled, implementing, emergencyReviewDue, failed });
}

async function listChangeOwners(_req, res) {
  const owners = await User.find({ role: { $in: ["AGENT", "ADMIN"] } })
    .select("name email role")
    .sort({ name: 1 });
  return sendSuccess(res, { owners });
}

async function listLinkableIncidents(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filters = [
    await incidentAccessFilter(req.user),
    { $or: [{ type: "Incident" }, { type: { $exists: false } }] },
  ];
  if (req.query.search?.trim()) {
    const expression = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filters.push({ $or: [{ ticketNumber: expression }, { title: expression }, { description: expression }] });
  }
  if (req.query.changeId) {
    const change = await ChangeRequest.findById(req.query.changeId).select("linkedIncidents");
    if (!change) throw httpError("Change request not found", 404);
    filters.push({ _id: { $nin: change.linkedIncidents } });
  }
  const filter = { $and: filters };
  const [incidents, total] = await Promise.all([
    Ticket.find(filter)
      .select(incidentProjection)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Ticket.countDocuments(filter),
  ]);
  return sendSuccess(res, { incidents }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function listLinkableProblems(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filter = {};
  if (req.query.search?.trim()) {
    const expression = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ problemNumber: expression }, { title: expression }, { description: expression }];
  }
  if (req.query.changeId) {
    const change = await ChangeRequest.findById(req.query.changeId).select("linkedProblems");
    if (!change) throw httpError("Change request not found", 404);
    filter._id = { $nin: change.linkedProblems };
  }
  const [problems, total] = await Promise.all([
    Problem.find(filter)
      .select(problemProjection)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Problem.countDocuments(filter),
  ]);
  return sendSuccess(res, { problems }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function createChange(req, res) {
  const { plannedStart, plannedEnd } = validateChangeWindow(req.body.plannedStart, req.body.plannedEnd);
  const owner = await validateOwner(req.body.owner);
  const change = await ChangeRequest.create({
    type: req.body.type,
    title: req.body.title,
    description: req.body.description,
    businessJustification: req.body.businessJustification,
    riskAssessment: req.body.riskAssessment,
    impactAssessment: req.body.impactAssessment,
    plannedStart,
    plannedEnd,
    rollbackPlan: req.body.rollbackPlan,
    requestedBy: req.user._id,
    owner: owner?._id || null,
  });
  await recordChangeActivity(change._id, req.user._id, "change_submitted", `Submitted ${change.changeNumber}`);
  if (owner) {
    await recordChangeActivity(change._id, req.user._id, "owner_assigned", `Assigned owner to ${owner.name}`, "", "", owner.name);
  }
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change }, 201);
}

async function getChange(req, res) {
  const { change, activity } = await loadChange(req.params.id, req.user);
  return sendSuccess(res, { change, activity });
}

async function updateChange(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  if (req.user.role !== "ADMIN" && change.requestedBy.toString() !== userId(req.user)) {
    throw httpError("Only the requester or an administrator can edit this change", 403);
  }
  if (change.status !== "Submitted") {
    throw httpError("Change details can only be edited before review begins", 409);
  }

  const changes = [];
  for (const field of updateableFields) {
    if (req.body[field] === undefined || change[field] === req.body[field]) continue;
    changes.push({ field, previous: change[field], next: req.body[field] });
    change[field] = req.body[field];
  }
  if (!changes.length) return sendSuccess(res, { change });
  const window = validateChangeWindow(change.plannedStart, change.plannedEnd);
  Object.assign(change, window);
  await change.save();
  await Promise.all(changes.map(({ field, previous, next }) => recordChangeActivity(
    change._id,
    req.user._id,
    "change_updated",
    `${field} updated`,
    "",
    previous instanceof Date ? previous.toISOString() : String(previous),
    next instanceof Date ? next.toISOString() : String(next),
  )));
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function reviewChange(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  assertIsNotRequester(change, req.user, "review");
  if (change.status !== "Submitted") throw httpError("Only submitted changes can enter review", 409);
  change.status = "Under Review";
  change.reviewNotes = req.body.notes;
  change.reviewedBy = req.user._id;
  change.reviewedAt = new Date();
  await change.save();
  await recordChangeActivity(change._id, req.user._id, "review_started", "Change review started", req.body.notes);
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function decideChange(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  assertIsNotRequester(change, req.user, "approve or reject");
  if (change.status !== "Under Review" || change.approvalStatus !== "Pending") {
    throw httpError("Only changes under review can be approved or rejected", 409);
  }
  const before = { status: change.status, approvalStatus: change.approvalStatus };
  change.approvalNotes = req.body.note || "";
  if (req.body.decision === "Approved") {
    change.approvalStatus = "Approved";
    change.status = "Approved";
    change.approvedBy = req.user._id;
    change.approvedAt = new Date();
  } else {
    if (!req.body.note?.trim()) throw httpError("A reason is required when rejecting a change", 422);
    change.approvalStatus = "Rejected";
    change.status = "Rejected";
    change.rejectedBy = req.user._id;
    change.rejectedAt = new Date();
  }
  await change.save();
  await recordAudit({
    actor: req.user,
    action: `change_request.${req.body.decision.toLowerCase()}`,
    resourceType: "change_request",
    resourceId: change._id,
    before,
    after: { status: change.status, approvalStatus: change.approvalStatus },
  });
  await recordChangeActivity(
    change._id,
    req.user._id,
    req.body.decision === "Approved" ? "change_approved" : "change_rejected",
    `Change ${req.body.decision.toLowerCase()}`,
    req.body.note || "",
  );
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function scheduleChange(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  if (change.status !== "Approved" || change.approvalStatus !== "Approved") {
    throw httpError("Only approved changes can be scheduled", 409);
  }
  if (!change.owner) throw httpError("Assign a change owner before scheduling", 422);
  const { plannedStart, plannedEnd } = validateChangeWindow(req.body.plannedStart, req.body.plannedEnd);
  const previousWindow = `${change.plannedStart.toISOString()} – ${change.plannedEnd.toISOString()}`;
  change.plannedStart = plannedStart;
  change.plannedEnd = plannedEnd;
  change.status = "Scheduled";
  await change.save();
  await recordChangeActivity(
    change._id,
    req.user._id,
    "change_scheduled",
    "Change scheduled",
    "",
    previousWindow,
    `${plannedStart.toISOString()} – ${plannedEnd.toISOString()}`,
  );
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function assignChangeOwner(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  if (!editableStatuses.includes(change.status)) {
    throw httpError("Owner cannot be changed after implementation is scheduled", 409);
  }
  const owner = await validateOwner(req.body.owner);
  const previous = change.owner ? String(change.owner) : "";
  const next = owner?._id ? String(owner._id) : "";
  if (previous === next) return sendSuccess(res, { change });
  change.owner = owner?._id || null;
  await change.save();
  await recordChangeActivity(
    change._id,
    req.user._id,
    "owner_assigned",
    owner ? `Assigned owner to ${owner.name}` : "Removed change owner",
    "",
    previous,
    next,
  );
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function startImplementation(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  if (change.status !== "Scheduled") throw httpError("Only scheduled changes can begin implementation", 409);
  if (!change.owner) throw httpError("Assign a change owner before implementation", 422);
  if (req.user.role !== "ADMIN" && change.owner.toString() !== userId(req.user)) {
    throw httpError("Only the assigned change owner or an administrator can start implementation", 403);
  }
  change.status = "Implementing";
  change.implementationStartedAt = new Date();
  change.implementationBy = req.user._id;
  await change.save();
  await recordChangeActivity(change._id, req.user._id, "implementation_started", "Implementation started");
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function recordImplementationOutcome(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  if (change.status !== "Implementing") throw httpError("Only an implementing change can record an outcome", 409);
  if (req.user.role !== "ADMIN" && change.owner?.toString() !== userId(req.user)) {
    throw httpError("Only the assigned change owner or an administrator can record the outcome", 403);
  }
  change.implementationResult = req.body.result;
  change.implementationDetails = req.body.details;
  change.implementedAt = new Date();
  change.status = change.type === "Emergency" ? "Post-Implementation Review" : req.body.result;
  await change.save();
  await recordChangeActivity(
    change._id,
    req.user._id,
    req.body.result === "Successful" ? "implementation_succeeded" : "implementation_failed",
    `Implementation recorded as ${req.body.result.toLowerCase()}`,
    req.body.details,
  );
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function reviewEmergencyOutcome(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  if (change.type !== "Emergency" || change.status !== "Post-Implementation Review") {
    throw httpError("Only emergency changes awaiting post-implementation review can be reviewed", 409);
  }
  assertIsNotRequester(change, req.user, "post-implementation review");
  if (change.implementationBy?.toString() === userId(req.user)) {
    throw httpError("The implementation actor cannot perform the emergency post-implementation review", 403);
  }
  change.postImplementationReview = req.body.notes;
  change.postImplementationReviewedBy = req.user._id;
  change.postImplementationReviewedAt = new Date();
  change.status = change.implementationResult;
  await change.save();
  await recordChangeActivity(
    change._id,
    req.user._id,
    "post_implementation_reviewed",
    "Emergency post-implementation review completed",
    req.body.notes,
    "Post-Implementation Review",
    change.status,
  );
  const loaded = await loadChange(change._id, req.user);
  return sendSuccess(res, { change: loaded.change });
}

async function linkIncident(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  assertEditable(change);
  const accessFilter = await incidentAccessFilter(req.user);
  const incident = await Ticket.findOne({
    $and: [
      accessFilter,
      {
        _id: req.body.incidentId,
        $or: [{ type: "Incident" }, { type: { $exists: false } }],
      },
    ],
  }).select(incidentProjection);
  if (!incident) throw httpError("Choose an incident you are authorized to access", 422);
  if (change.linkedIncidents.some((id) => id.toString() === incident._id.toString())) {
    throw httpError("Incident is already linked to this change", 409);
  }
  change.linkedIncidents.push(incident._id);
  await change.save();
  await recordChangeActivity(
    change._id,
    req.user._id,
    "incident_linked",
    `Linked incident ${incident.ticketNumber}`,
    "",
    "",
    incident.ticketNumber,
    { relatedIncident: incident._id },
  );
  return sendSuccess(res, { incident }, 201);
}

async function unlinkIncident(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  assertEditable(change);
  const index = change.linkedIncidents.findIndex((id) => id.toString() === req.params.incidentId);
  if (index < 0) throw httpError("Incident is not linked to this change", 404);
  const accessFilter = await incidentAccessFilter(req.user);
  const incident = await Ticket.findOne({ _id: req.params.incidentId, ...accessFilter }).select("ticketNumber");
  if (!incident) throw httpError("Incident is not accessible to your account", 404);
  change.linkedIncidents.splice(index, 1);
  await change.save();
  await recordChangeActivity(
    change._id,
    req.user._id,
    "incident_unlinked",
    `Unlinked incident ${incident.ticketNumber}`,
    "",
    incident.ticketNumber,
    "",
    { relatedIncident: incident._id },
  );
  return sendSuccess(res, { changeId: change._id, incidentId: req.params.incidentId });
}

async function linkProblem(req, res) {
  const [change, problem] = await Promise.all([
    ChangeRequest.findById(req.params.id),
    Problem.findById(req.body.problemId).select(problemProjection),
  ]);
  if (!change) throw httpError("Change request not found", 404);
  assertEditable(change);
  if (!problem) throw httpError("Choose an existing problem record", 422);
  if (change.linkedProblems.some((id) => id.toString() === problem._id.toString())) {
    throw httpError("Problem is already linked to this change", 409);
  }
  change.linkedProblems.push(problem._id);
  await change.save();
  await recordChangeActivity(change._id, req.user._id, "problem_linked", `Linked problem ${problem.problemNumber}`, "", "", problem.problemNumber);
  return sendSuccess(res, { problem }, 201);
}

async function unlinkProblem(req, res) {
  const change = await ChangeRequest.findById(req.params.id);
  if (!change) throw httpError("Change request not found", 404);
  assertEditable(change);
  const index = change.linkedProblems.findIndex((id) => id.toString() === req.params.problemId);
  if (index < 0) throw httpError("Problem is not linked to this change", 404);
  const problem = await Problem.findById(req.params.problemId).select("problemNumber");
  if (!problem) throw httpError("Problem record not found", 404);
  change.linkedProblems.splice(index, 1);
  await change.save();
  await recordChangeActivity(change._id, req.user._id, "problem_unlinked", `Unlinked problem ${problem.problemNumber}`);
  return sendSuccess(res, { changeId: change._id, problemId: req.params.problemId });
}

module.exports = {
  listChanges,
  getChangeSummary,
  listChangeOwners,
  listLinkableIncidents,
  listLinkableProblems,
  createChange,
  getChange,
  updateChange,
  reviewChange,
  decideChange,
  scheduleChange,
  assignChangeOwner,
  startImplementation,
  recordImplementationOutcome,
  reviewEmergencyOutcome,
  linkIncident,
  unlinkIncident,
  linkProblem,
  unlinkProblem,
  changeTypes,
  changeStatuses,
  implementationResults,
};
