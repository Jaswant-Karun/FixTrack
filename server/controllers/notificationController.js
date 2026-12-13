const Notification = require("../models/Notification");
const { sendSuccess } = require("../utils/responses");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function listNotifications(req, res) {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ recipient: req.user._id }).sort({ createdAt: -1 }).limit(20),
    Notification.countDocuments({ recipient: req.user._id, isRead: false }),
  ]);
  return sendSuccess(res, { notifications, unreadCount });
}

async function markRead(req, res) {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { isRead: true },
    { new: true },
  );
  if (!notification) throw httpError("Notification not found", 404);
  return sendSuccess(res, { notification });
}

async function markAllRead(req, res) {
  await Notification.updateMany({ recipient: req.user._id, isRead: false }, { isRead: true });
  return sendSuccess(res, { message: "All notifications marked as read" });
}

module.exports = { listNotifications, markRead, markAllRead };
