const { validationResult } = require("express-validator");

function validate(req, _res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return next(
      Object.assign(new Error("Please correct the highlighted input"), {
        statusCode: 422,
        details: result.array().map(({ path, msg }) => ({ field: path, message: msg })),
      }),
    );
  }
  return next();
}

module.exports = validate;
