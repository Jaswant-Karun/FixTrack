const { Problem, problemStatuses } = require("../models/Problem");
const ProblemActivity = require("../models/ProblemActivity");
const { Ticket, categories, priorities } = require("../models/Ticket");
const User = require("../models/User");
const { getAgentTeamIds } = require("../services/teamService");
const { sendSuccess } = require("../utils/responses");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const userId = (user) => user._id.toString();
const editableFields = [
  "title",
  "description",
  "category",
  "priority",
  "status",
  "rootCause",
  "workaround",
  "permanentResolution",
  "closureDetails",
];

const incidentProjection = "ticketNumber title status priority severity category createdAt updatedAt type";

async function writeProblemActivity(problem, actor, action, summary, details = "", previousValue = "", newValue = "") {
  return ProblemActivity.create({
    problem,
    actor,
    action,
    summary,
    details,
    previousValue,
    newValue,
  });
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

async function validateOwner(ownerId) {
  if (ownerId === undefined || ownerId === null || ownerId === "") return null;
  const owner = await User.findById(ownerId).select("name email role");
  if (!owner || !["AGENT", "ADMIN"].includes(owner.role)) {
    throw httpError("Problem owner must be an existing agent or administrator", 422);
  }
  return owner;
}

function getKeywords(value) {
  const ignored = new Set([
    "about", "after", "again", "been", "before", "being", "cannot", "could", "does", "during",
    "from", "have", "into", "issue", "just", "more", "most", "only", "other", "problem",
    "since", "some", "than", "that", "their", "there", "these", "they", "this", "ticket",
    "very", "when", "where", "which", "while", "with", "would",
  ]);
  return [...new Set((value.toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((word) => !ignored.has(word)))]
    .slice(0, 12);
}

async function listProblems(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.category) filter.category = req.query.category;
  if (req.query.search?.trim()) {
    const expression = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ problemNumber: expression }, { title: expression }, { description: expression }];
  }

  const [problems, total] = await Promise.all([
    Problem.find(filter)
      .populate("owner", "name email role")
      .populate("createdBy", "name email")
      .select("problemNumber title description category priority status linkedIncidents owner createdBy createdAt updatedAt")
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Problem.countDocuments(filter),
  ]);
  return sendSuccess(res, { problems }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function getProblemSummary(_req, res) {
  const incidentTypeFilter = { $or: [{ type: "Incident" }, { type: { $exists: false } }] };
  const [total, open, investigating, knownErrors, resolved, closed, linkedIncidentRows, incidentCount] = await Promise.all([
    Problem.countDocuments(),
    Problem.countDocuments({ status: "Open" }),
    Problem.countDocuments({ status: "Investigating" }),
    Problem.countDocuments({ status: "Known Error" }),
    Problem.countDocuments({ status: "Resolved" }),
    Problem.countDocuments({ status: "Closed" }),
    Problem.aggregate([{ $unwind: "$linkedIncidents" }, { $group: { _id: "$linkedIncidents" } }]),
    Ticket.countDocuments(incidentTypeFilter),
  ]);
  return sendSuccess(res, {
    total,
    open,
    investigating,
    knownErrors,
    resolved,
    closed,
    linkedIncidentCount: linkedIncidentRows.length,
    unlinkedIncidentCount: Math.max(0, incidentCount - linkedIncidentRows.length),
  });
}

async function listProblemOwners(_req, res) {
  const owners = await User.find({ role: { $in: ["AGENT", "ADMIN"] } })
    .select("name email role")
    .sort({ name: 1 });
  return sendSuccess(res, { owners });
}

async function suggestRelatedIncidents(req, res) {
  const { category, problemId } = req.query;
  if (!category || !categories.includes(category)) {
    return sendSuccess(res, { suggestions: [], keywords: [] });
  }
  const keywords = getKeywords(`${req.query.title || ""} ${req.query.description || ""}`);
  if (!keywords.length) return sendSuccess(res, { suggestions: [], keywords });

  const linkedIncidents = problemId
    ? await Problem.findById(problemId).select("linkedIncidents").then((problem) => problem?.linkedIncidents || [])
    : [];
  const accessFilter = await incidentAccessFilter(req.user);
  const candidates = await Ticket.find({
    $and: [
      accessFilter,
      {
        category,
        _id: { $nin: linkedIncidents },
        $or: [{ type: "Incident" }, { type: { $exists: false } }],
      },
    ],
  })
    .select(incidentProjection)
    .sort({ updatedAt: -1 })
    .limit(500)
    .lean();

  const suggestions = candidates
    .map((ticket) => {
      const ticketWords = new Set(getKeywords(`${ticket.title} ${ticket.description}`));
      const matchedKeywords = keywords.filter((keyword) => ticketWords.has(keyword));
      return {
        ticket,
        matchedKeywords,
        score: matchedKeywords.length * 2 + 1,
      };
    })
    .filter((match) => match.matchedKeywords.length > 0)
    .sort((a, b) => b.score - a.score || new Date(b.ticket.updatedAt) - new Date(a.ticket.updatedAt))
    .slice(0, 10)
    .map(({ ticket, matchedKeywords }) => ({
      ...ticket,
      matchReasons: [`Same category: ${category}`, `Shared keywords: ${matchedKeywords.join(", ")}`],
      confirmed: false,
    }));

  return sendSuccess(res, { suggestions, keywords });
}

async function listLinkableIncidents(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const filters = [
    await incidentAccessFilter(req.user),
    { $or: [{ type: "Incident" }, { type: { $exists: false } }] },
  ];
  if (req.query.category) filters.push({ category: req.query.category });
  if (req.query.search?.trim()) {
    const expression = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filters.push({
      $or: [{ ticketNumber: expression }, { title: expression }, { description: expression }],
    });
  }
  if (req.query.problemId) {
    const problem = await Problem.findById(req.query.problemId).select("linkedIncidents");
    if (!problem) throw httpError("Problem record not found", 404);
    filters.push({ _id: { $nin: problem.linkedIncidents } });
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

async function createProblem(req, res) {
  const owner = await validateOwner(req.body.owner);
  const problem = await Problem.create({
    title: req.body.title,
    description: req.body.description,
    category: req.body.category,
    priority: req.body.priority || "Medium",
    owner: owner?._id || null,
    createdBy: req.user._id,
  });
  await writeProblemActivity(problem._id, req.user._id, "problem_created", `Created ${problem.problemNumber}`);
  if (owner) {
    await writeProblemActivity(problem._id, req.user._id, "owner_assigned", `Assigned owner to ${owner.name}`, "", "", owner.name);
  }
  await problem.populate([
    { path: "owner", select: "name email role" },
    { path: "createdBy", select: "name email" },
    { path: "linkedIncidents", select: incidentProjection },
  ]);
  return sendSuccess(res, { problem }, 201);
}

async function getProblem(req, res) {
  const accessFilter = await incidentAccessFilter(req.user);
  const [problem, activity] = await Promise.all([
    Problem.findById(req.params.id)
      .populate("owner", "name email role")
      .populate("createdBy", "name email")
      .populate("closedBy", "name email")
      .populate({ path: "linkedIncidents", select: incidentProjection, match: accessFilter }),
    ProblemActivity.find({ problem: req.params.id })
      .populate("actor", "name email role")
      .sort({ createdAt: -1 })
      .limit(100),
  ]);
  if (!problem) throw httpError("Problem record not found", 404);
  return sendSuccess(res, { problem, activity });
}

async function updateProblem(req, res) {
  const problem = await Problem.findById(req.params.id);
  if (!problem) throw httpError("Problem record not found", 404);
  const accessFilter = await incidentAccessFilter(req.user);

  const nextRootCause = req.body.rootCause ?? problem.rootCause;
  const nextPermanentResolution = req.body.permanentResolution ?? problem.permanentResolution;
  const nextClosureDetails = req.body.closureDetails ?? problem.closureDetails;
  const nextStatus = req.body.status ?? problem.status;
  if (nextStatus === "Known Error" && !nextRootCause.trim()) {
    throw httpError("Record the root cause before marking this as a known error", 422);
  }
  if (nextStatus === "Resolved" && !nextPermanentResolution.trim()) {
    throw httpError("Record the permanent resolution before resolving this problem", 422);
  }
  if (nextStatus === "Closed" && !nextClosureDetails.trim()) {
    throw httpError("Closure details are required before closing this problem", 422);
  }

  const owner = req.body.owner !== undefined ? await validateOwner(req.body.owner) : undefined;
  const changes = [];
  for (const field of editableFields) {
    if (req.body[field] === undefined || problem[field] === req.body[field]) continue;
    changes.push({ field, previous: problem[field] || "", next: req.body[field] || "" });
    problem[field] = req.body[field];
  }
  if (owner !== undefined && String(problem.owner || "") !== String(owner?._id || "")) {
    changes.push({
      field: "owner",
      previous: problem.owner ? String(problem.owner) : "",
      next: owner?._id ? String(owner._id) : "",
      ownerName: owner?.name || "Unassigned",
    });
    problem.owner = owner?._id || null;
  }
  if (!changes.length) {
    await problem.populate([
      { path: "owner", select: "name email role" },
      { path: "createdBy", select: "name email" },
      { path: "closedBy", select: "name email" },
      { path: "linkedIncidents", select: incidentProjection, match: accessFilter },
    ]);
    return sendSuccess(res, { problem });
  }

  const statusChange = changes.find((change) => change.field === "status");
  if (statusChange?.next === "Closed") {
    problem.closedAt = new Date();
    problem.closedBy = req.user._id;
  } else if (statusChange && statusChange.previous === "Closed") {
    problem.closedAt = null;
    problem.closedBy = null;
  }
  await problem.save();

  const activities = changes.map((change) => {
    if (change.field === "owner") {
      return writeProblemActivity(
        problem._id,
        req.user._id,
        "owner_assigned",
        `Problem owner changed to ${change.ownerName}`,
        "",
        change.previous,
        change.next,
      );
    }
    if (change.field === "status") {
      const action = change.next === "Closed" ? "problem_closed" : "status_changed";
      return writeProblemActivity(problem._id, req.user._id, action, `Status changed from ${change.previous} to ${change.next}`, "", change.previous, change.next);
    }
    const actionByField = {
      rootCause: "root_cause_recorded",
      workaround: "workaround_updated",
      permanentResolution: "permanent_resolution_recorded",
    };
    return writeProblemActivity(
      problem._id,
      req.user._id,
      actionByField[change.field] || "problem_updated",
      `${change.field} updated`,
      "",
      change.previous,
      change.next,
    );
  });
  await Promise.all(activities);
  await problem.populate([
    { path: "owner", select: "name email role" },
    { path: "createdBy", select: "name email" },
    { path: "closedBy", select: "name email" },
    { path: "linkedIncidents", select: incidentProjection, match: accessFilter },
  ]);
  return sendSuccess(res, { problem });
}

async function addInvestigationNote(req, res) {
  const problem = await Problem.findById(req.params.id);
  if (!problem) throw httpError("Problem record not found", 404);
  problem.updatedAt = new Date();
  await problem.save();
  const activity = await writeProblemActivity(
    problem._id,
    req.user._id,
    "investigation_note_added",
    "Investigation note added",
    req.body.note,
  );
  return sendSuccess(res, { activity }, 201);
}

async function linkIncident(req, res) {
  const [problem, incident] = await Promise.all([
    Problem.findById(req.params.id),
    Ticket.findOne({
      _id: req.body.incidentId,
      $or: [{ type: "Incident" }, { type: { $exists: false } }],
    })
      .select(incidentProjection)
      .then(async (ticket) => {
        if (!ticket) return null;
        const accessFilter = await incidentAccessFilter(req.user);
        const isAccessible = await Ticket.exists({ _id: ticket._id, ...accessFilter });
        return isAccessible ? ticket : null;
      }),
  ]);
  if (!problem) throw httpError("Problem record not found", 404);
  if (!incident) throw httpError("Choose an existing incident to link", 422);
  if (problem.linkedIncidents.some((id) => id.toString() === incident._id.toString())) {
    throw httpError("This incident is already linked to the problem", 409);
  }

  problem.linkedIncidents.push(incident._id);
  await problem.save();
  await writeProblemActivity(
    problem._id,
    req.user._id,
    "incident_linked",
    `Linked incident ${incident.ticketNumber}`,
    "",
    "",
    incident.ticketNumber,
  );
  return sendSuccess(res, { incident }, 201);
}

async function unlinkIncident(req, res) {
  const problem = await Problem.findById(req.params.id);
  if (!problem) throw httpError("Problem record not found", 404);
  const index = problem.linkedIncidents.findIndex((id) => id.toString() === req.params.incidentId);
  if (index < 0) throw httpError("Incident is not linked to this problem", 404);
  const accessFilter = await incidentAccessFilter(req.user);
  const incident = await Ticket.findOne({ _id: req.params.incidentId, ...accessFilter }).select("ticketNumber");
  if (!incident) throw httpError("Incident is not accessible to your account", 404);
  const ticketNumber = incident?.ticketNumber || req.params.incidentId;
  problem.linkedIncidents.splice(index, 1);
  await problem.save();
  await writeProblemActivity(
    problem._id,
    req.user._id,
    "incident_unlinked",
    `Unlinked incident ${ticketNumber}`,
    "",
    ticketNumber,
  );
  return sendSuccess(res, { problemId: problem._id, incidentId: req.params.incidentId });
}

module.exports = {
  listProblems,
  getProblemSummary,
  listProblemOwners,
  suggestRelatedIncidents,
  listLinkableIncidents,
  createProblem,
  getProblem,
  updateProblem,
  addInvestigationNote,
  linkIncident,
  unlinkIncident,
  priorities,
  categories,
  problemStatuses,
};
