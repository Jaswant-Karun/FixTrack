const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { sendSuccess } = require("../utils/responses");
const { recordAudit } = require("../services/auditLogService");

function createToken(userId) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters");
  }
  return jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
  });
}

function cookieOptions() {
  const sameSite = ["lax", "strict", "none"].includes(process.env.COOKIE_SAME_SITE)
    ? process.env.COOKIE_SAME_SITE
    : "lax";
  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite,
    path: "/",
  };
}

function setSessionCookie(res, token) {
  res.cookie("fixtrack_token", token, {
    ...cookieOptions(),
    maxAge: 24 * 60 * 60 * 1000,
  });
}

async function register(req, res) {
  const { name, email, password } = req.body;
  const user = await User.create({ name, email, password });
  setSessionCookie(res, createToken(user._id));
  await recordAudit({
    actor: user,
    action: "authentication.registered",
    resourceType: "authentication",
    resourceId: user._id,
    after: { email: user.email, role: user.role },
  });
  return sendSuccess(res, { user }, 201);
}

async function login(req, res, next) {
  const user = await User.findOne({ email: req.body.email }).select("+password");
  if (!user || !(await user.comparePassword(req.body.password))) {
    return next(Object.assign(new Error("Email or password is incorrect"), { statusCode: 401 }));
  }
  setSessionCookie(res, createToken(user._id));
  await recordAudit({
    actor: user,
    action: "authentication.login_succeeded",
    resourceType: "authentication",
    resourceId: user._id,
    after: { role: user.role },
  });
  return sendSuccess(res, { user });
}

function logout(_req, res) {
  res.clearCookie("fixtrack_token", cookieOptions());
  return sendSuccess(res, { message: "You have been signed out" });
}

function getCurrentUser(req, res) {
  return sendSuccess(res, { user: req.user });
}

async function updateProfile(req, res) {
  const updates = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.email !== undefined) updates.email = req.body.email;
  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });
  return sendSuccess(res, { user });
}

module.exports = { register, login, logout, getCurrentUser, updateProfile };
