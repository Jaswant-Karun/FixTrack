function notFound(req, res, next) {
  res.status(404);
  next(new Error(`Route not found: ${req.method} ${req.originalUrl}`));
}

function errorHandler(error, _req, res, _next) {
  let status = res.statusCode >= 400 ? res.statusCode : error.statusCode || 500;
  if (error.code === 11000) status = 409;
  if (error.name === "ValidationError") status = 422;
  if (error.name === "CastError") status = 422;
  const message =
    status === 500
      ? "An unexpected error occurred"
      : error.code === 11000
        ? "A record with that value already exists"
        : error.name === "CastError"
          ? "Invalid resource identifier"
          : error.message;

  if (status === 500) {
    console.error(error);
  }

  res.status(status).json({
    success: false,
    error: { message, ...(error.details ? { details: error.details } : {}) },
  });
}

module.exports = { notFound, errorHandler };
