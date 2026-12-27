// Display-only helpers. They never select or validate a play, update a match,
// or change a card's identity. All ranks/combos come from the confirmed state.
import { isWild, rank } from './cards.js';

export function playedCards(cards, combo) {
  if (!combo || (!cards.some(isWild) && !['straight', 'consecutivePairs'].includes(combo.kind))) return cards.map(card => ({ card }));
  const targets = [];
  if (combo.kind === 'straight' || combo.kind === 'consecutivePairs') {
    const repeat = combo.kind === 'straight' ? 1 : 2;
    for (let r = combo.low; r <= combo.high; r++) {
      for (let i = 0; i < repeat; i++) targets.push(r);
    }
  } else {
    for (let i = 0; i < combo.size; i++) targets.push(combo.high);
  }
  // Bind ordinary cards first, then fill missing ranks with the actual jokers.
  // This also determines the display order of a completed straight/连对.
  if (targets.length !== cards.length) return cards.map(card => ({ card }));
  const unused = [...cards.filter(card => !isWild(card))];
  const wilds = cards.filter(isWild);
  const result = targets.map(target => {
    const index = unused.findIndex(card => rank(card) === target);
    if (index >= 0) return { card: unused.splice(index, 1)[0] };
    const card = wilds.shift();
    return card === undefined ? null : { card, asRank: target };
  });
  return unused.length || wilds.length || result.includes(null) ? cards.map(card => ({ card })) : result;
}

// A win by emptying the hand retains the exact confirmed last trick on
// the finished public state. Forfeits may leave an unrelated trick behind.
export function winningPlay(state, result) {
  const trick = state?.trick;
  const action = state?.lastAction;
  if (result?.reason !== 'win' || result.forfeit || state?.phase !== 'play' ||
      !result.winner || trick?.seat !== result.winner || action?.type !== 'play' ||
      action.seat !== result.winner || action.remaining !== 0 ||
      !Array.isArray(trick.cards) || !trick.cards.length || !trick.combo) return null;
  return trick;
}

export function presentationSeats(room, rememberedMembers = {}) {
  const match = room.match;
  if (!match) {
    return room.seats.map(seat => ({
      ...seat, member: room.members.find(member => member.id === seat.playerId),
    }));
  }
  // A finished match has its own seats, even after players join, leave, or the
  // room size is changed. Never fabricate result rows for newly added seats.
  return match.state.players.map((id, index) => {
    const playerId = match.players[index];
    const current = room.seats.find(seat => seat.id === id);
    const member = room.members.find(item => item.id === playerId) ?? rememberedMembers[playerId];
    const namedResult = playerId && [
      [match.result?.winnerId, match.result?.winnerName],
      [match.result?.forfeit?.playerId, match.result?.forfeit?.playerName],
    ].find(([candidate, name]) => candidate === playerId && name);
    return {
      ...current, id, label: current?.label ?? (index + 1) + '号位', playerId,
      member: member ?? (namedResult ? { id: playerId, name: namedResult[1], online: false } : undefined),
    };
  });
}

// Animation is only for new, consecutive, live server events. A reconnect,
// a new match, or a skipped snapshot is rendered immediately instead.
export function freshTableAction(previous, state, connected) {
  if (!previous || !state || !connected || !previous.connected ||
      previous.id !== state.id || previous.version + 1 !== state.version) return null;
  const action = state.lastAction;
  return ['play', 'pass', 'draw', 'banker'].includes(action?.type) ? action : null;
}

const seatPositions = {
  1: ['top'],
  2: ['right-middle', 'left-middle'],
  3: ['right-middle', 'top', 'left-middle'],
  4: ['right-bottom', 'right-top', 'left-top', 'left-bottom'],
  5: ['right-bottom', 'right-top', 'top', 'left-top', 'left-bottom'],
  6: ['right-bottom', 'right-top', 'top-right', 'top-left', 'left-top', 'left-bottom'],
};

export function opponentPosition(count, index) {
  return seatPositions[count]?.[index];
}

