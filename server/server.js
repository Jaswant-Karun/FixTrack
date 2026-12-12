require("dotenv").config();
const app = require("./app");
const connectDatabase = require("./config/db");

const port = Number(process.env.PORT) || 5000;

function validateEnvironment() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters");
  }
  if (process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "true") {
    throw new Error("COOKIE_SECURE=true is required in production");
  }
}

async function start() {
  validateEnvironment();
  await connectDatabase();
  app.listen(port, () => {
    console.log(`FixTrack API listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error("Failed to start FixTrack API:", error.message);
  process.exitCode = 1;
});
