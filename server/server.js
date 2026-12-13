require("dotenv").config();
const app = require("./app");
const connectDatabase = require("./config/db");
const { ensureDefaultPolicies, startSlaScheduler, stopSlaScheduler } = require("./services/slaService");

const port = Number(process.env.PORT) || 5000;

function validateEnvironment() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI must be set");
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters");
  }
  if (process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "true") {
    throw new Error("COOKIE_SECURE=true is required in production");
  }
  if (process.env.COOKIE_SAME_SITE === "none" && process.env.COOKIE_SECURE !== "true") {
    throw new Error("COOKIE_SECURE=true is required when COOKIE_SAME_SITE=none");
  }
}

let httpServer;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received; shutting down FixTrack API...`);
  try {
    stopSlaScheduler();
    if (httpServer) {
      await new Promise((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
    await connectDatabase.disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error("Error during graceful shutdown:", error.message);
    process.exit(1);
  }
}

async function start() {
  validateEnvironment();
  await connectDatabase();
  await ensureDefaultPolicies();
  startSlaScheduler();
  httpServer = app.listen(port, () => {
    console.log(`FixTrack API listening on port ${port}`);
  });
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((error) => {
  console.error("Failed to start FixTrack API:", error.message);
  process.exitCode = 1;
});
