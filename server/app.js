require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const requestLogger = require("./middleware/requestLogger");
const { getHealthStatus } = require("./services/healthService");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(Object.assign(new Error("Origin not allowed by CORS"), { statusCode: 403 }));
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());
app.use(requestLogger);

app.get("/api/health", (_req, res) => {
  res.json({ success: true, data: getHealthStatus() });
});

app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/tickets", require("./routes/ticketRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use(notFound);
app.use(errorHandler);

module.exports = app;
