const Notification = require("../models/Notification");
const { sendSuccess } = require("../utils/responses");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

async function listNotifications(req, res) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const filter = { recipient: req.user._id };
  if (req.query.status === "read") filter.isRead = true;
  if (req.query.status === "unread") filter.isRead = false;
  if (req.query.type) filter.type = req.query.type;

  const [notifications, unreadCount, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments({ recipient: req.user._id, isRead: false }),
    Notification.countDocuments(filter),
  ]);
  return sendSuccess(
    res,
    { notifications, unreadCount },
    200,
    { page, limit, total, pages: Math.ceil(total / limit) },
  );
}

async function markRead(req, res) {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { isRead: true },
    { returnDocument: "after" },
  );
  if (!notification) throw httpError("Notification not found", 404);
  return sendSuccess(res, { notification });
}

async function markUnread(req, res) {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { isRead: false },
    { returnDocument: "after" },
  );
  if (!notification) throw httpError("Notification not found", 404);
  return sendSuccess(res, { notification });
}

async function markAllRead(req, res) {
  const result = await Notification.updateMany(
    { recipient: req.user._id, isRead: false },
    { isRead: true },
  );
  return sendSuccess(res, { message: "All notifications marked as read", modifiedCount: result.modifiedCount });
}

module.exports = { listNotifications, markRead, markUnread, markAllRead };
