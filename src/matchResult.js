const forfeitDetails = {
  resigned: { action: '认输', self: '你已认输' },
  left: { action: '离开了房间', self: '你离开了房间' },
  timedOut: { action: '断线超时', self: '你断线超时' },
};

export function describeMatchResult({ result, players }, selfId, reason, nameFor = (_id, fallback) => fallback) {
  if (!result.winnerId) {
    return { outcome: 'draw', title: '本局和棋', detail: reason(result.reason, 'draw') };
  }

  const won = result.winnerId === selfId;
  const lost = !won && Boolean(players?.includes(selfId) || result.forfeit?.playerId === selfId);
  const outcome = won ? 'win' : lost ? 'loss' : 'spectator';
  const title = won ? '你赢了！' : lost ? '你输了' : nameFor(result.winnerId, result.winnerName) + ' 获胜';

  if (result.reason === 'forfeit') {
    const forfeit = result.forfeit;
    const wording = forfeit && forfeitDetails[forfeit.cause];
    if (!wording) return { outcome, title, detail: '对局提前结束' };
    const detail = lost ? wording.self
      : (won ? '对手' : nameFor(forfeit.playerId, forfeit.playerName) + ' ') + wording.action;
    return { outcome, title, detail };
  }

  const detail = reason(result.reason, outcome);
  return { outcome, title, detail };
}
