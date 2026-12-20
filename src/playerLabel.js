export function playerLabel(member, seatLabel = '') {
  if (!member) return seatLabel ?? '';
  if (!member.bot || !seatLabel) return member.name;
  return `${seatLabel}${member.name}`;
}

export function seatPlayerLabel(seat) {
  return playerLabel(seat?.member, seat?.label ?? '');
}

export function roomSeatLabel(room, seatId, fallback = '') {
  const seat = room?.seats?.find(item => item.id === seatId);
  const member = seat && room.members?.find(item => item.id === seat.playerId);
  if (member) return playerLabel(member, seat.label);
  return fallback || seat?.label || seatId || '';
}

export function roomPlayerLabel(room, playerId, fallback = '') {
  const seat = room?.seats?.find(item => item.playerId === playerId);
  const member = room?.members?.find(item => item.id === playerId);
  if (member) return playerLabel(member, seat?.label ?? '');
  return fallback || seat?.label || '';
}
