const mongoose = require("mongoose");
const {
  categories,
  priorities,
  statuses,
  ticketTypes,
  severities,
} = require("../models/Ticket");

const filterKeys = [
  "type",
  "status",
  "category",
  "priority",
  "severity",
  "isMajorIncident",
  "escalationLevel",
  "assignedTo",
  "team",
  "createdFrom",
  "createdTo",
  "search",
  "sortBy",
  "order",
  "limit",
];
const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const sortFields = ["createdAt", "updatedAt", "ticketNumber", "title", "priority", "severity", "status"];

function normalizeFilters(rawFilters, user) {
  if (!rawFilters || typeof rawFilters !== "object" || Array.isArray(rawFilters)) {
    throw httpError("Saved view filters must be an object", 422);
  }
  const unsupported = Object.keys(rawFilters).filter((key) => !filterKeys.includes(key));
  if (unsupported.length) {
    throw httpError(`Unsupported saved filter: ${unsupported[0]}`, 422);
  }
  const filters = {};
  const addEnum = (key, values) => {
    const value = rawFilters[key];
    if (value === undefined || value === "") return;
    if (!values.includes(value)) throw httpError(`Saved filter "${key}" has an invalid value`, 422);
    filters[key] = value;
  };
  addEnum("type", ticketTypes);
  addEnum("status", statuses);
  addEnum("category", categories);
  addEnum("priority", priorities);
  addEnum("severity", severities);

  if (rawFilters.isMajorIncident !== undefined && rawFilters.isMajorIncident !== "") {
    if (![true, false, "true", "false"].includes(rawFilters.isMajorIncident)) {
      throw httpError('Saved filter "isMajorIncident" must be true or false', 422);
    }
    filters.isMajorIncident = rawFilters.isMajorIncident === true || rawFilters.isMajorIncident === "true";
  }
  if (rawFilters.escalationLevel !== undefined && rawFilters.escalationLevel !== "") {
    const level = Number(rawFilters.escalationLevel);
    if (!Number.isInteger(level) || level < 0 || level > 3) {
      throw httpError('Saved filter "escalationLevel" must be between 0 and 3', 422);
    }
    filters.escalationLevel = level;
  }
  for (const key of ["assignedTo", "team"]) {
    const value = rawFilters[key];
    if (value === undefined || value === "") continue;
    if (user.role === "USER") throw httpError(`Users cannot save the "${key}" filter`, 422);
    if (value !== "unassigned" && !mongoose.isValidObjectId(value)) {
      throw httpError(`Saved filter "${key}" must be a valid ID or "unassigned"`, 422);
    }
    filters[key] = value.toString();
  }
  for (const key of ["createdFrom", "createdTo"]) {
    const value = rawFilters[key];
    if (value === undefined || value === "") continue;
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) ||
      new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
    ) {
      throw httpError(`Saved filter "${key}" must be a valid date`, 422);
    }
    filters[key] = value;
  }
  if (rawFilters.search !== undefined && rawFilters.search !== "") {
    if (typeof rawFilters.search !== "string" || rawFilters.search.trim().length > 120) {
      throw httpError('Saved filter "search" must be at most 120 characters', 422);
    }
    filters.search = rawFilters.search.trim();
  }
  if (rawFilters.sortBy !== undefined && rawFilters.sortBy !== "") {
    if (!sortFields.includes(rawFilters.sortBy)) throw httpError('Saved filter "sortBy" is invalid', 422);
    filters.sortBy = rawFilters.sortBy;
  }
  if (rawFilters.order !== undefined && rawFilters.order !== "") {
    if (!["asc", "desc"].includes(rawFilters.order)) throw httpError('Saved filter "order" is invalid', 422);
    filters.order = rawFilters.order;
  }
  if (rawFilters.limit !== undefined && rawFilters.limit !== "") {
    const limit = Number(rawFilters.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw httpError('Saved filter "limit" must be between 1 and 100', 422);
    }
    filters.limit = limit;
  }
  return filters;
}

module.exports = { normalizeFilters };
