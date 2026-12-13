const mongoose = require("mongoose");

let listenerRegistered = false;

async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error("MONGODB_URI is required");
  }
  if (!listenerRegistered) {
    listenerRegistered = true;
    mongoose.connection.on("error", (error) => {
      console.error("MongoDB connection error:", error.message);
    });
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  return mongoose.connection;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

connectDatabase.disconnectDatabase = disconnectDatabase;

module.exports = connectDatabase;
