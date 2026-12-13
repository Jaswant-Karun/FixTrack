const User = require("../models/User");
const Notification = require("../models/Notification");

function idString(value) {
  return value?._id ? value._id.toString() : value?.toString();
}

function ticketLink(role, ticketId) {
  const prefix = role === "ADMIN" ? "/admin" : role === "AGENT" ? "/agent" : "/app";
  return `${prefix}/tickets/${ticketId}`;
}

async function createNotification({ recipient, type, title, message, link = "", eventKey }) {
  if (!recipient || !eventKey) {
    throw new Error("A notification recipient and event key are required");
  }
  try {
    return await Notification.findOneAndUpdate(
      { eventKey },
      { $setOnInsert: { recipient, type, title, message, link, eventKey } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return Notification.findOne({ eventKey });
  }
}

async function notifyUsers({
  recipients,
  type,
  title,
  message,
  eventKey,
  ticketId = null,
  link = "",
  excludeUserId = null,
  excludeUserIds = [],
}) {
  const excludedIds = new Set(
    [excludeUserId, ...excludeUserIds].filter(Boolean).map(idString),
  );
  const recipientIds = [...new Set((recipients || []).filter(Boolean).map(idString))]
    .filter((id) => !excludedIds.has(id));
  if (!recipientIds.length) return [];

  const users = await User.find({ _id: { $in: recipientIds } }).select("_id role");
  return Promise.all(
    users.map((user) =>
      createNotification({
        recipient: user._id,
        type,
        title,
        message,
        link: ticketId ? ticketLink(user.role, ticketId) : link,
        eventKey: `${eventKey}:${user._id}`,
      }),
    ),
  );
}

async function notifyTicketParticipants({
  ticket,
  type,
  title,
  message,
  eventKey,
  excludeUserId = null,
  additionalRecipients = [],
}) {
  return notifyUsers({
    recipients: [ticket.createdBy, ticket.assignedTo, ...additionalRecipients],
    type,
    title,
    message,
    eventKey,
    ticketId: ticket._id,
    excludeUserId,
  });
}

async function notifyTicketTeams({
  teams,
  ticketId,
  type,
  title,
  message,
  eventKey,
  excludeUserId = null,
  excludeUserIds = [],
}) {
  const memberIds = [...new Set(
    (teams || []).flatMap((team) => [...(team?.members || []), team?.leader])
      .filter(Boolean)
      .map(idString),
  )];
  if (!memberIds.length) return [];
  const supportMembers = await User.find({
    _id: { $in: memberIds },
    role: { $in: ["AGENT", "ADMIN"] },
  }).distinct("_id");
  return notifyUsers({
    recipients: supportMembers,
    type,
    title,
    message,
    eventKey,
    ticketId,
    excludeUserId,
    excludeUserIds,
  });
}

module.exports = {
  createNotification,
  notifyUsers,
  notifyTicketParticipants,
  notifyTicketTeams,
  ticketLink,
};
