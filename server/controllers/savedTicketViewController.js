const mongoose = require("mongoose");
const SavedTicketView = require("../models/SavedTicketView");
const { sendSuccess } = require("../utils/responses");
const { normalizeFilters } = require("../services/savedTicketViewService");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

function normalizedName(name) {
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 60) {
    throw httpError("Saved view name must be 2 to 60 characters", 422);
  }
  return name.trim();
}

async function listViews(req, res) {
  const views = await SavedTicketView.find({ owner: req.user._id })
    .sort({ isDefault: -1, updatedAt: -1, _id: -1 })
    .lean();
  return sendSuccess(res, { views });
}

async function createView(req, res) {
  const name = normalizedName(req.body.name);
  const nameKey = name.toLocaleLowerCase("en");
  if (await SavedTicketView.exists({ owner: req.user._id, nameKey })) {
    throw httpError("A saved view with that name already exists", 409);
  }
  const filters = normalizeFilters(
    req.body.filters === undefined ? {} : req.body.filters,
    req.user,
  );
  const isDefault = req.body.isDefault === true;
  if (isDefault) {
    await SavedTicketView.updateMany(
      { owner: req.user._id, isDefault: true },
      { $set: { isDefault: false } },
    );
  }
  const view = await SavedTicketView.create({
    owner: req.user._id,
    name,
    nameKey,
    filters,
    isDefault,
  });
  return sendSuccess(res, { view }, 201);
}

async function updateView(req, res) {
  const view = await SavedTicketView.findOne({ _id: req.params.id, owner: req.user._id });
  if (!view) throw httpError("Saved view not found", 404);
  if (req.body.name !== undefined) {
    const name = normalizedName(req.body.name);
    const nameKey = name.toLocaleLowerCase("en");
    if (nameKey !== view.nameKey && await SavedTicketView.exists({
      owner: req.user._id,
      nameKey,
      _id: { $ne: view._id },
    })) {
      throw httpError("A saved view with that name already exists", 409);
    }
    view.name = name;
    view.nameKey = nameKey;
  }
  if (req.body.filters !== undefined) view.filters = normalizeFilters(req.body.filters, req.user);
  if (req.body.isDefault !== undefined && typeof req.body.isDefault !== "boolean") {
    throw httpError("isDefault must be a boolean", 422);
  }
  if (req.body.isDefault === true) {
    await SavedTicketView.updateMany(
      { owner: req.user._id, isDefault: true, _id: { $ne: view._id } },
      { $set: { isDefault: false } },
    );
  }
  if (req.body.isDefault !== undefined) view.isDefault = req.body.isDefault;
  await view.save();
  return sendSuccess(res, { view });
}

async function deleteView(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError("Saved view ID is invalid", 422);
  const view = await SavedTicketView.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
  if (!view) throw httpError("Saved view not found", 404);
  return sendSuccess(res, { message: "Saved view deleted" });
}

module.exports = { listViews, createView, updateView, deleteView };
