// Keep directory decisions aligned with room:join: a full member capacity is
// different from a full game table, which can still accept spectators.
export function directoryAction(room, social, returning = false) {
  if (returning) return 'return';
  if (room.full) return 'full';
  if (!social && (room.playing || room.occupied >= room.seats)) return 'watch';
  return 'join';
}

export function directoryStatus(room, social) {
  if (room.full) return { label: '房间已满', tone: 'neutral' };
  if (room.reconnecting && (social || !room.playing || room.paused)) {
    return { label: '重连中', tone: 'waiting' };
  }
  if (social) return { label: '可加入', tone: 'open' };
  if (room.playing) return { label: '对局中', tone: 'playing' };
  if (room.occupied >= room.seats) return { label: '已满座', tone: 'neutral' };
  return { label: '等待开局', tone: 'open' };
}

export function directoryEntries(rooms, { social, recentCode, canRestore } = {}) {
  const rank = entry => {
    if (entry.action === 'return') return 0;
    if (entry.recent) return 1;
    if (entry.room.empty) return 5;
    return { join: 2, watch: 3, full: 4 }[entry.action];
  };
  return (rooms ?? []).map(room => ({
    room,
    recent: room.code === recentCode,
    action: directoryAction(room, social, Boolean(canRestore?.(room.code))),
    status: directoryStatus(room, social),
  })).sort((a, b) => {
    const group = rank(a) - rank(b);
    if (group) return group;
    // Prefer a table that needs fewer seats; tie-break consistently so polling
    // never rearranges equally suitable rooms. Social rooms favor real online members.
    if (a.action === 'join' && b.action === 'join') {
      const stable = Number(a.room.reconnecting > 0) - Number(b.room.reconnecting > 0);
      if (stable) return stable;
      const suitability = social
        ? b.room.online - a.room.online
        : (a.room.seats - a.room.occupied) - (b.room.seats - b.room.occupied);
      if (suitability) return suitability;
    }
    return a.room.code.localeCompare(b.room.code);
  });
}

export function matchesDirectoryFilter(entry, filter) {
  return filter === 'all' || (filter === 'join' && ['join', 'return'].includes(entry.action))
    || (filter === 'watch' && entry.action === 'watch');
}

export function seatSummary(room) {
  const reconnecting = room.reconnecting ?? 0;
  const states = room.seatStates ?? Array.from({ length: room.seats }, (_, i) =>
    i < room.occupied - reconnecting ? 'human' : i < room.occupied ? 'reconnecting' : 'empty');
  const counts = { human: 0, bot: 0, reconnecting: 0, empty: 0 };
  for (const state of states) counts[state]++;
  return { states, counts };
}
