const TicketFieldConfig = require("../models/TicketFieldConfig");

const fieldTypes = ["text", "number", "dropdown", "date", "boolean"];
const httpError = (message, statusCode, details) => Object.assign(new Error(message), { statusCode, details });
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function normalizeFieldDefinitions(fields) {
  if (!Array.isArray(fields) || fields.length > 30) {
    throw httpError("Provide no more than 30 custom field definitions", 422);
  }
  const keys = new Set();
  return fields.map((field, index) => {
    if (!field || typeof field !== "object" || Array.isArray(field)) {
      throw httpError(`Field ${index + 1} must be an object`, 422);
    }
    const key = typeof field.key === "string" ? field.key.trim() : "";
    const label = typeof field.label === "string" ? field.label.trim() : "";
    const type = field.type;
    const options = Array.isArray(field.options)
      ? field.options.map((option) => typeof option === "string" ? option.trim() : "")
      : [];

    if (!/^[a-z][a-zA-Z0-9_]{0,39}$/.test(key)) {
      throw httpError(`Field ${index + 1} needs a key starting with a lowercase letter and containing only letters, numbers, or underscores`, 422);
    }
    if (keys.has(key)) throw httpError(`Field key "${key}" is duplicated`, 422);
    keys.add(key);
    if (label.length < 2 || label.length > 80) {
      throw httpError(`Field "${key}" label must be 2 to 80 characters`, 422);
    }
    if (!fieldTypes.includes(type)) throw httpError(`Field "${key}" has an unsupported type`, 422);
    if (typeof field.required !== "boolean") {
      throw httpError(`Field "${key}" required must be a boolean`, 422);
    }
    if (type === "dropdown") {
      if (!options.length || options.some((option) => !option || option.length > 100)) {
        throw httpError(`Dropdown "${key}" needs non-empty options up to 100 characters each`, 422);
      }
      if (new Set(options).size !== options.length) {
        throw httpError(`Dropdown "${key}" options must be unique`, 422);
      }
    } else if (options.length) {
      throw httpError(`Only dropdown fields may define options ("${key}")`, 422);
    }
    return { key, label, type, required: field.required, options };
  });
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function validateTicketCustomFields(category, rawFields) {
  if (rawFields !== undefined && (rawFields === null || typeof rawFields !== "object" || Array.isArray(rawFields))) {
    throw httpError("Custom field values must be an object", 422);
  }
  const source = rawFields || {};
  const config = await TicketFieldConfig.findOne({ category }).lean();
  const definitions = config?.fields || [];
  const allowed = new Set(definitions.map((field) => field.key));
  const unsupported = Object.keys(source).filter((key) => !allowed.has(key));
  if (unsupported.length) {
    throw httpError("One or more custom field names are not configured for this ticket category", 422, {
      fields: unsupported,
    });
  }

  const values = {};
  const errors = [];
  for (const field of definitions) {
    const value = source[field.key];
    const isEmpty =
      value === undefined ||
      value === null ||
      (field.type !== "boolean" && (typeof value === "string" ? value.trim() === "" : false));

    if (isEmpty) {
      if (field.required) {
        errors.push({ field: `customFields.${field.key}`, message: `${field.label} is required` });
      }
      continue;
    }

    let normalized = value;
    let valid = true;
    if (field.type === "text") {
      valid = typeof value === "string" && value.trim().length <= 2000;
      if (valid) normalized = value.trim();
    } else if (field.type === "number") {
      valid = typeof value === "number" && Number.isFinite(value);
    } else if (field.type === "dropdown") {
      valid = typeof value === "string" && field.options.includes(value);
    } else if (field.type === "date") {
      valid = validDate(value);
    } else if (field.type === "boolean") {
      valid = typeof value === "boolean";
    }

    if (!valid) {
      errors.push({ field: `customFields.${field.key}`, message: `${field.label} has an invalid value for its configured type` });
      continue;
    }
    values[field.key] = normalized;
  }

  if (errors.length) throw httpError("Custom field values are invalid", 422, { fields: errors });
  return values;
}

module.exports = {
  fieldTypes,
  normalizeFieldDefinitions,
  validateTicketCustomFields,
};
