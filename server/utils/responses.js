function sendSuccess(res, data, status = 200, meta) {
  const response = { success: true, data };
  if (meta) response.meta = meta;
  return res.status(status).json(response);
}

function recordActivity({ ticket, performedBy, action, previousValue = "", newValue = "" }) {
  const Activity = require("../models/Activity");
  return Activity.create({ ticket, performedBy, action, previousValue, newValue });
}

module.exports = { sendSuccess, recordActivity };
