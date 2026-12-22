// Room lifecycle policy for V2 only. No game rules, scoring or bot strategy here.
export const V2_GAME_ID = 'paodekuai-v2';
export const isV2Room = room => room.game === V2_GAME_ID;
export const OFFLINE_HOST_GRACE = 3_000;

export function offlineHosted(room, seat) {
  return isV2Room(room) && Boolean(room.match && !room.match.result && room.match.managedSeats?.[seat.id]);
}

export function clearDisconnectTimer(member) {
  clearTimeout(member.disconnectHostingTimer);
  delete member.disconnectHostingTimer;
}

export function scheduleDisconnectHosting(room, member, publish, delay = OFFLINE_HOST_GRACE) {
  if (!isV2Room(room) || !room.match || room.match.result) return;
  const match = room.match;
  const seat = room.seats.find(item => item.playerId === member.id);
  if (!seat || match.managedSeats?.[seat.id]) return;
  clearDisconnectTimer(member);
  member.disconnectHostingTimer = setTimeout(() => {
    delete member.disconnectHostingTimer;
    if (room.match !== match || match.result || !isV2Room(room) || member.socketId ||
        room.members.get(member.id) !== member || seat.playerId !== member.id) return;
    // Don't overwrite a manually chosen hosting state.
    if (match.managedSeats?.[seat.id]) return;
    (match.managedSeats ??= {})[seat.id] = true;
    (match.disconnectManagedSeats ??= {})[seat.id] = true;
    publish(room);
  }, delay);
  member.disconnectHostingTimer.unref();
}

export function restoreDisconnectHosting(room, member) {
  clearDisconnectTimer(member);
  if (!isV2Room(room) || !room.match) return false;
  const seat = room.seats.find(item => item.playerId === member.id);
  if (!seat || !room.match.disconnectManagedSeats?.[seat.id]) return false;
  delete room.match.disconnectManagedSeats[seat.id];
  delete room.match.managedSeats[seat.id];
  return room.match.state.turn === seat.id;
}
