const mongoose = require("mongoose");

const READY_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

function getHealthStatus() {
  return {
    status: "ok",
    database: READY_STATES[mongoose.connection.readyState] || "unknown",
    uptimeSeconds: Math.floor(process.uptime()),
  };
}

module.exports = { getHealthStatus };
