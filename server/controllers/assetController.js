const { Asset } = require("../models/Asset");
const AssetHistory = require("../models/AssetHistory");
const { Ticket } = require("../models/Ticket");
const User = require("../models/User");
const { getAgentTeamIds } = require("../services/teamService");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const userId = (user) => user._id.toString();

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stringify(value) {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return value.toISOString();
  return value.toString();
}

async function writeHistory({ asset, actor, action, details = "", changes = [], maintenanceType = "", maintenanceDate = null }) {
  return AssetHistory.create({
    asset: asset._id,
    actor: actor._id,
    action,
    details,
    changes,
    maintenanceType,
    maintenanceDate,
  });
}

function assetFilter(req) {
  const filter = {};
  if (req.user.role === "USER") {
    filter.assignedUser = req.user._id;
  } else {
    if (req.query.status) filter.status = req.query.status;
    if (req.query.assetType) filter.assetType = req.query.assetType;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.assignedUser === "unassigned") filter.assignedUser = null;
    else if (req.query.assignedUser) filter.assignedUser = req.query.assignedUser;
  }
  if (req.query.search?.trim()) {
    const expression = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [
      { assetTag: expression },
      { name: expression },
      { serialNumber: expression },
      { manufacturer: expression },
      { model: expression },
      { category: expression },
    ];
  }
  return filter;
}

async function listAssets(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 20;
  const filter = assetFilter(req);
  const [assets, total] = await Promise.all([
    Asset.find(filter)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("assignedUser", "name email role"),
    Asset.countDocuments(filter),
  ]);
  return sendSuccess(res, { assets }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

async function listAssetOptions(req, res) {
  const filter = { status: { $nin: ["Retired", "Lost"] } };
  if (req.user.role === "USER") filter.assignedUser = req.user._id;
  const assets = await Asset.find(filter)
    .select("assetTag name assetType category status")
    .sort({ name: 1 })
    .limit(100);
  return sendSuccess(res, { assets });
}

async function listAssignees(_req, res) {
  const users = await User.find({ role: { $in: ["USER", "AGENT", "ADMIN"] } })
    .select("name email role")
    .sort({ name: 1 })
    .limit(250);
  return sendSuccess(res, { users });
}

async function listWarrantyAlerts(req, res) {
  const days = Number(req.query.days) || 30;
  const now = new Date();
  const cutoff = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  const assets = await Asset.find({
    warrantyExpiration: { $ne: null, $lte: cutoff },
    status: { $nin: ["Retired", "Lost"] },
  })
    .sort({ warrantyExpiration: 1 })
    .populate("assignedUser", "name email")
    .limit(100);
  return sendSuccess(res, {
    days,
    assets: assets.map((asset) => ({
      ...asset.toObject(),
      daysRemaining: Math.ceil((asset.warrantyExpiration.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)),
    })),
  });
}

async function loadAsset(id, user) {
  const asset = await Asset.findById(id).populate("assignedUser", "name email role");
  if (!asset) throw httpError("Asset not found", 404);
  if (user.role === "USER") {
    const isAssigned = asset.assignedUser?._id.toString() === userId(user);
    const hasRelatedTicket = await Ticket.exists({ asset: asset._id, createdBy: user._id });
    if (!isAssigned && !hasRelatedTicket) throw httpError("Asset not found", 404);
  }
  return asset;
}

async function getAsset(req, res) {
  const asset = await loadAsset(req.params.id, req.user);
  const ticketFilter = { asset: asset._id };
  if (req.user.role === "USER") ticketFilter.createdBy = req.user._id;
  if (req.user.role === "AGENT") {
    const teamIds = await getAgentTeamIds(req.user._id);
    ticketFilter.$or = [
      { createdBy: req.user._id },
      { assignedTo: req.user._id },
      ...(teamIds.length ? [{ team: { $in: teamIds } }] : []),
    ];
  }
  const tickets = await Ticket.find(ticketFilter)
    .select("ticketNumber title status priority createdAt")
    .sort({ createdAt: -1 })
    .limit(20);
  return sendSuccess(res, { asset, tickets });
}

async function listAssetHistory(req, res) {
  const asset = await loadAsset(req.params.id, req.user);
  if (req.user.role === "USER") throw httpError("Asset history is available to support staff only", 403);
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 30;
  const filter = { asset: asset._id };
  const [history, total] = await Promise.all([
    AssetHistory.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("actor", "name email role"),
    AssetHistory.countDocuments(filter),
  ]);
  return sendSuccess(res, { history }, 200, { page, limit, total, pages: Math.ceil(total / limit) });
}

function assetFields(body) {
  return {
    assetTag: body.assetTag?.trim().toUpperCase(),
    name: body.name,
    assetType: body.assetType,
    category: body.category,
    serialNumber: body.serialNumber,
    manufacturer: body.manufacturer,
    model: body.model,
    purchaseDate: body.purchaseDate === undefined ? undefined : body.purchaseDate || null,
    warrantyExpiration: body.warrantyExpiration === undefined ? undefined : body.warrantyExpiration || null,
    status: body.status,
  };
}

async function createAsset(req, res) {
  const values = assetFields(req.body);
  if (values.status === "Assigned") {
    throw httpError("Assign the asset to a user after creating the asset record", 422);
  }
  const asset = await Asset.create({
    ...values,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await writeHistory({ asset, actor: req.user, action: "created", details: "Asset record created." });
  await asset.populate("assignedUser", "name email role");
  return sendSuccess(res, { asset }, 201);
}

async function updateAsset(req, res) {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw httpError("Asset not found", 404);
  const values = assetFields(req.body);
  const changes = [];
  const editableFields = [
    "assetTag",
    "name",
    "assetType",
    "category",
    "serialNumber",
    "manufacturer",
    "model",
    "purchaseDate",
    "warrantyExpiration",
    "status",
  ];
  for (const field of editableFields) {
    const value = values[field];
    if (value === undefined) continue;
    if (field === "status") {
      if (value === "Assigned" && !asset.assignedUser) {
        throw httpError("Assign the asset to a user before setting its status to Assigned", 409);
      }
      if (value !== "Assigned" && asset.assignedUser) {
        throw httpError("Unassign the asset before changing it from Assigned status", 409);
      }
    }
    const previous = asset[field];
    if (stringify(previous) !== stringify(value)) {
      changes.push({ field, from: stringify(previous), to: stringify(value) });
      asset[field] = value;
    }
  }
  if (changes.length) {
    asset.updatedBy = req.user._id;
    await asset.save();
    await writeHistory({ asset, actor: req.user, action: "updated", changes });
  }
  await asset.populate("assignedUser", "name email role");
  return sendSuccess(res, { asset });
}

async function updateAssignment(req, res) {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw httpError("Asset not found", 404);
  const assignedUserId = req.body.assignedUser;
  if (assignedUserId) {
    const user = await User.findById(assignedUserId).select("_id");
    if (!user) throw httpError("Choose an existing account to assign this asset", 422);
    if (["Retired", "Lost", "In Maintenance"].includes(asset.status)) {
      throw httpError(`An asset with status ${asset.status} cannot be assigned`, 409);
    }
  }
  const previous = asset.assignedUser?.toString() || "";
  const next = assignedUserId ? assignedUserId.toString() : "";
  const previousStatus = asset.status;
  if (previous === next) {
    await asset.populate("assignedUser", "name email role");
    return sendSuccess(res, { asset });
  }
  asset.assignedUser = assignedUserId || null;
  asset.status = assignedUserId ? "Assigned" : asset.status === "Assigned" ? "Available" : asset.status;
  asset.updatedBy = req.user._id;
  await asset.save();
  await recordAudit({
    actor: req.user,
    action: assignedUserId ? "asset.assigned" : "asset.unassigned",
    resourceType: "asset",
    resourceId: asset._id,
    before: { assignedUser: previous || null, status: previousStatus },
    after: { assignedUser: next || null, status: asset.status },
  });
  await writeHistory({
    asset,
    actor: req.user,
    action: assignedUserId ? "assigned" : "unassigned",
    details: assignedUserId ? "Asset assignment updated." : "Asset unassigned.",
    changes: [{ field: "assignedUser", from: previous, to: next }],
  });
  await asset.populate("assignedUser", "name email role");
  return sendSuccess(res, { asset });
}

async function addMaintenance(req, res) {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw httpError("Asset not found", 404);
  const maintenanceDate = req.body.maintenanceDate ? new Date(req.body.maintenanceDate) : new Date();
  asset.updatedBy = req.user._id;
  await asset.save();
  const history = await writeHistory({
    asset,
    actor: req.user,
    action: "maintenance_logged",
    details: req.body.notes.trim(),
    maintenanceType: req.body.maintenanceType.trim(),
    maintenanceDate,
  });
  return sendSuccess(res, { history }, 201);
}

module.exports = {
  listAssets,
  listAssetOptions,
  listAssignees,
  listWarrantyAlerts,
  getAsset,
  listAssetHistory,
  createAsset,
  updateAsset,
  updateAssignment,
  addMaintenance,
};
