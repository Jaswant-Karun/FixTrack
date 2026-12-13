const express = require("express");
const agentController = require("../controllers/agentController");
const { authenticate, requireRole } = require("../middleware/auth");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();
router.use(authenticate, requireRole("AGENT", "ADMIN"));

router.get("/workspace", asyncHandler(agentController.agentWorkspace));

module.exports = router;
