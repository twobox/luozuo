// The room snapshot includes recent history and system events; only new messages
// from other members should increment the desktop chat badge.
export function countNewChatMessages(previous, messages, selfId) {
  const known = new Set(previous.map(message => message.id));
  return messages.filter(message => !known.has(message.id) && message.kind !== 'system' && message.from !== selfId).length;
}
