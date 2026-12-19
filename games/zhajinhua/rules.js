import { randomInt } from 'node:crypto';
import {
  betMultipliers, callCost, compareCost, compareHands, evaluateHand, raiseCost, sortHand,
} from './cards.js';

export { betMultipliers, callCost, compareCost, raiseCost };
export const allowedAntes = [1, 2, 5, 10];
export const allowedMaxRounds = [5, 10, 20];

export const createSeats = (count = 2) => Array.from({ length: count }, (_, index) => ({
  id: 'seat' + (index + 1),
  label: (index + 1) + '号位',
  detail: '三张比牌',
}));

export const seats = createSeats();

export function defaultSettings() {
  return { players: 2, ante: 1, maxRounds: 10 };
}

export function normalizeSettings(input = {}, current = defaultSettings()) {
  const players = Math.max(2, Math.min(6, Number(input.players) || current.players || 2));
  const anteInput = Number(input.ante);
  const ante = allowedAntes.includes(anteInput) ? anteInput : (current.ante ?? 1);
  const roundsInput = Number(input.maxRounds);
  const maxRounds = allowedMaxRounds.includes(roundsInput) ? roundsInput : (current.maxRounds ?? 10);
  return { players, ante, maxRounds };
}

export function stateOptions(room) {
  return {
    seatIds: room.seats.map(seat => seat.id),
    ante: room.settings?.ante ?? 1,
    maxRounds: room.settings?.maxRounds ?? 10,
  };
}

function shuffledDeck() {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function raiseLevels(state) {
  return betMultipliers.map(multiplier => multiplier * state.ante).filter(level => level > state.unit);
}

export function canCompare(state) {
  return state.round >= 2;
}

export function createState({ seatIds = seats.map(seat => seat.id), ante = 1, maxRounds = 10, deck } = {}) {
  const cards = deck ? [...deck] : shuffledDeck();
  const hands = {};
  const status = {};
  const seen = {};
  const bets = {};
  seatIds.forEach((seat, index) => {
    hands[seat] = sortHand(cards.slice(index * 3, index * 3 + 3));
    status[seat] = 'active';
    seen[seat] = false;
    bets[seat] = ante;
  });
  return {
    id: globalThis.crypto.randomUUID(),
    version: 0,
    players: [...seatIds],
    ante,
    maxRounds,
    unit: ante,
    pot: ante * seatIds.length,
    round: 1,
    actedInRound: [],
    turn: seatIds[0],
    hands,
    status,
    seen,
    bets,
    lastAction: null,
    history: [],
  };
}

function settleScores(players, bets, pot, winner) {
  const scores = {};
  for (const seat of players) {
    scores[seat] = seat === winner ? pot - bets[seat] : -bets[seat];
  }
  return scores;
}

function nextActiveSeat(players, status, currentSeat) {
  const start = players.indexOf(currentSeat);
  for (let offset = 1; offset <= players.length; offset++) {
    const candidate = players[(start + offset) % players.length];
    if (status[candidate] === 'active') return candidate;
  }
  return null;
}

function resolveShowdown(state, activeSeats) {
  let winner = activeSeats[0];
  for (let i = 1; i < activeSeats.length; i++) {
    const challenger = activeSeats[i];
    if (compareHands(state.hands[challenger], state.hands[winner], { breakTieBySuit: true }) > 0) {
      winner = challenger;
    }
  }
  const winnerHand = evaluateHand(state.hands[winner]);
  return {
    winner,
    reason: 'showdown',
    pot: state.pot,
    winningHand: winnerHand.name,
    scores: settleScores(state.players, state.bets, state.pot, winner),
  };
}

function pushHistory(history, entry) {
  return [...history.slice(-11), entry];
}

function finishTurn(state, seat, actionRecord, endReasonIfSingle) {
  const activeSeats = state.players.filter(player => state.status[player] === 'active');
  const history = pushHistory(state.history, actionRecord);
  const baseState = { ...state, lastAction: actionRecord, history };

  if (activeSeats.length === 1) {
    const winner = activeSeats[0];
    const winnerHand = evaluateHand(state.hands[winner]);
    return {
      state: { ...baseState, turn: null },
      result: {
        winner,
        reason: endReasonIfSingle,
        pot: state.pot,
        winningHand: endReasonIfSingle === 'fold' ? null : winnerHand.name,
        scores: settleScores(state.players, state.bets, state.pot, winner),
      },
    };
  }

  const actedInRound = state.actedInRound.includes(seat) ? state.actedInRound : [...state.actedInRound, seat];
  const roundComplete = activeSeats.every(player => actedInRound.includes(player));
  if (roundComplete) {
    const nextRound = state.round + 1;
    if (nextRound > state.maxRounds) {
      const showdownResult = resolveShowdown(baseState, activeSeats);
      return {
        state: { ...baseState, actedInRound: [], turn: null },
        result: showdownResult,
      };
    }
    return {
      state: {
        ...baseState,
        round: nextRound,
        actedInRound: [],
        turn: nextActiveSeat(state.players, state.status, seat),
      },
      result: null,
    };
  }

  return {
    state: {
      ...baseState,
      actedInRound,
      turn: nextActiveSeat(state.players, state.status, seat),
    },
    result: null,
  };
}

export function view(state, seat, result) {
  const hands = {};
  const handTypes = {};
  const revealShowdown = Boolean(result && (result.reason === 'showdown' || result.reason === 'compare'));
  for (const player of state.players) {
    const isOwnSeen = player === seat && state.seen[player];
    const isShowdownRevealed = revealShowdown && state.status[player] !== 'folded';
    if (isOwnSeen || isShowdownRevealed) {
      hands[player] = state.hands[player];
      handTypes[player] = evaluateHand(state.hands[player]).name;
    } else {
      hands[player] = null;
      handTypes[player] = null;
    }
  }
  const { hands: _hidden, actedInRound: _acted, ...publicState } = state;
  return {
    ...publicState,
    hands,
    handTypes,
    canCompare: canCompare(state),
    raiseLevels: raiseLevels(state),
  };
}

export function play(state, seat, action) {
  if (action?.id !== state.id || action.version !== state.version) {
    throw new Error('牌局已更新，请重试');
  }
  if (state.turn !== seat || state.status[seat] !== 'active') {
    throw new Error('还没轮到你行动');
  }

  const nextVersion = state.version + 1;

  if (action.type === 'look') {
    if (state.seen[seat]) throw new Error('你已经看过牌了');
    const seen = { ...state.seen, [seat]: true };
    const record = { seat, type: 'look', round: state.round };
    return {
      state: { ...state, version: nextVersion, seen, lastAction: record, history: pushHistory(state.history, record) },
      result: null,
      keepClock: true,
    };
  }

  if (action.type === 'call') {
    const amount = callCost(state, seat);
    const bets = { ...state.bets, [seat]: state.bets[seat] + amount };
    const next = { ...state, version: nextVersion, bets, pot: state.pot + amount };
    const record = { seat, type: 'call', amount, seen: state.seen[seat], round: state.round };
    return finishTurn(next, seat, record, 'fold');
  }

  if (action.type === 'raise') {
    const levels = raiseLevels(state);
    const targetUnit = Number(action.unit);
    if (!levels.includes(targetUnit)) throw new Error('无效的加注档位');
    const amount = raiseCost(state, seat, targetUnit);
    const bets = { ...state.bets, [seat]: state.bets[seat] + amount };
    const next = { ...state, version: nextVersion, unit: targetUnit, bets, pot: state.pot + amount };
    const record = { seat, type: 'raise', unit: targetUnit, amount, seen: state.seen[seat], round: state.round };
    return finishTurn(next, seat, record, 'fold');
  }

  if (action.type === 'compare') {
    if (!canCompare(state)) throw new Error('第 2 轮起才能发起比牌');
    const target = action.target;
    if (!target || target === seat || state.status[target] !== 'active') {
      throw new Error('请选择一位在局中的对手比牌');
    }
    const amount = compareCost(state, seat);
    const bets = { ...state.bets, [seat]: state.bets[seat] + amount };
    const cmp = compareHands(state.hands[seat], state.hands[target]);
    const winner = cmp > 0 ? seat : target;
    const loser = winner === seat ? target : seat;
    const status = { ...state.status, [loser]: 'lost' };
    const next = { ...state, version: nextVersion, bets, pot: state.pot + amount, status };
    const record = { seat, type: 'compare', target, amount, winner, loser, round: state.round };
    return finishTurn(next, seat, record, 'compare');
  }

  if (action.type === 'fold') {
    const status = { ...state.status, [seat]: 'folded' };
    const next = { ...state, version: nextVersion, status };
    const record = { seat, type: 'fold', round: state.round };
    return finishTurn(next, seat, record, 'fold');
  }

  throw new Error('无效的操作类型');
}

export function turnLimit() {
  return 25_000;
}

export function botDelay(state) {
  if (state.lastAction?.type === 'look') return 1300 + randomInt(700);
  return 1600 + randomInt(900);
}

export function onTimeout(state) {
  return play(state, state.turn, { id: state.id, version: state.version, type: 'fold' });
}

export function forfeit(state, seat) {
  const remaining = state.players.filter(player => player !== seat && state.status[player] === 'active');
  const winner = remaining[0] ?? state.players.find(player => player !== seat) ?? null;
  return {
    winner,
    reason: 'forfeit',
    pot: state.pot,
    scores: winner ? settleScores(state.players, state.bets, state.pot, winner) : null,
  };
}
