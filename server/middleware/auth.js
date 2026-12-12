const jwt = require("jsonwebtoken");
const User = require("../models/User");

function getToken(req) {
  const cookieToken = req.cookies?.fixtrack_token;
  const authorization = req.get("authorization");
  const bearerToken = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : null;
  return cookieToken || bearerToken;
}

async function authenticate(req, _res, next) {
  const token = getToken(req);
  if (!token) {
    return next(Object.assign(new Error("Authentication required"), { statusCode: 401 }));
  }
  if (!process.env.JWT_SECRET) {
    return next(new Error("JWT_SECRET is not configured"));
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user) {
      return next(Object.assign(new Error("Account no longer exists"), { statusCode: 401 }));
    }
    req.user = user;
    return next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return next(Object.assign(new Error("Invalid or expired session"), { statusCode: 401 }));
    }
    return next(error);
  }
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(Object.assign(new Error("You do not have permission to perform this action"), { statusCode: 403 }));
    }
    return next();
  };
}

module.exports = { authenticate, requireRole };
