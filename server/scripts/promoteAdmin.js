require("dotenv").config();
const mongoose = require("mongoose");
const connectDatabase = require("../config/db");
const User = require("../models/User");

async function promoteUser(email) {
  if (!email) throw new Error("Usage: npm run admin:promote -- user@example.com");
  await connectDatabase();
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No FixTrack account exists for ${email}`);
  if (user.role === "ADMIN") {
    console.log(`${user.email} already has administrator access.`);
    return;
  }
  user.role = "ADMIN";
  await user.save();
  console.log(`Administrator access granted to ${user.email}.`);
}

promoteUser(process.argv[2])
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
