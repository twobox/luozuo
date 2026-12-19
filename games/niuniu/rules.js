import { randomInt } from 'node:crypto';
import {
  betMultipliers, compareHands, evaluateHand, robMultipliers, sortCardsDesc,
} from './cards.js';

export const allowedBases = [1, 2, 5, 10];

export const createSeats = (count = 2) => Array.from({ length: count }, (_, index) => ({
  id: 'seat' + (index + 1),
  label: (index + 1) + '号位',
  detail: '五张凑牛',
}));

export const seats = createSeats();

export function defaultSettings() {
  return { players: 2, base: 1 };
}

export function normalizeSettings(input = {}, current = defaultSettings()) {
  const players = Math.max(2, Math.min(6, Number(input.players) || current.players || 2));
  const baseInput = Number(input.base);
  const base = allowedBases.includes(baseInput) ? baseInput : (current.base ?? 1);
  return { players, base };
}

export function stateOptions(room) {
  return {
    seatIds: room.seats.map(seat => seat.id),
    base: room.settings?.base ?? 1,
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

export function createState({ seatIds = seats.map(seat => seat.id), base = 1, deck, bankerPick } = {}) {
  const cards = deck ? [...deck] : shuffledDeck();
  const hands = {};
  const robs = {};
  const bets = {};
  const revealed = {};
  seatIds.forEach((seat, index) => {
    hands[seat] = cards.slice(index * 5, index * 5 + 5);
    robs[seat] = null;
    bets[seat] = null;
    revealed[seat] = false;
  });
  return {
    id: globalThis.crypto.randomUUID(),
    version: 0,
    players: [...seatIds],
    base,
    phase: 'rob',
    turn: seatIds[0],
    banker: null,
    bankerMultiplier: 1,
    bankerPick: bankerPick ?? null,
    hands,
    robs,
    bets,
    revealed,
    history: [],
  };
}

function pushHistory(history, entry) {
  return [...history.slice(-11), entry];
}

function settle(state) {
  const banker = state.banker;
  const bankerHand = evaluateHand(state.hands[banker]);
  const scores = Object.fromEntries(state.players.map(seat => [seat, 0]));
  const pairResults = [];

  for (const seat of state.players) {
    if (seat === banker) continue;
    const idleHand = evaluateHand(state.hands[seat]);
    const idleWins = compareHands(state.hands[seat], state.hands[banker]) > 0;
    const winHand = idleWins ? idleHand : bankerHand;
    const betMul = state.bets[seat] ?? 1;
    const delta = state.base * state.bankerMultiplier * betMul * winHand.multiplier;
    if (idleWins) {
      scores[seat] += delta;
      scores[banker] -= delta;
    } else {
      scores[seat] -= delta;
      scores[banker] += delta;
    }
    pairResults.push({
      seat,
      won: idleWins,
      delta: idleWins ? delta : -delta,
      bet: betMul,
      handName: idleHand.name,
      bankerHandName: bankerHand.name,
      multiplier: winHand.multiplier,
    });
  }

  let winner = banker;
  for (const seat of state.players) {
    if (scores[seat] > scores[winner]) winner = seat;
  }

  return {
    winner,
    reason: 'showdown',
    banker,
    bankerMultiplier: state.bankerMultiplier,
    bankerHand: bankerHand.name,
    scores,
    pairResults,
  };
}

export function view(state, seat, result) {
  const hands = {};
  const handInfo = {};
  for (const player of state.players) {
    const isSelf = player === seat;
    if (result || state.revealed[player]) {
      hands[player] = sortCardsDesc(state.hands[player]);
      const info = evaluateHand(state.hands[player]);
      handInfo[player] = {
        name: info.name,
        multiplier: info.multiplier,
        category: info.category,
        group3: info.group3,
        group2: info.group2,
      };
    } else if (isSelf && state.phase === 'reveal') {
      hands[player] = sortCardsDesc(state.hands[player]);
      const info = evaluateHand(state.hands[player]);
      handInfo[player] = {
        name: info.name,
        multiplier: info.multiplier,
        category: info.category,
        group3: info.group3,
        group2: info.group2,
      };
    } else if (isSelf) {
      hands[player] = [...state.hands[player].slice(0, 4), null];
      handInfo[player] = null;
    } else {
      hands[player] = [null, null, null, null, null];
      handInfo[player] = null;
    }
  }
  const { hands: _hidden, bankerPick: _pick, ...publicState } = state;
  return {
    ...publicState,
    hands,
    handInfo,
  };
}

export function play(state, seat, action) {
  if (action?.id !== state.id || action.version !== state.version) {
    throw new Error('牌局已更新，请重试');
  }
  if (state.turn !== seat) {
    throw new Error('还没轮到你行动');
  }

  const nextVersion = state.version + 1;

  if (state.phase === 'rob') {
    if (action.type !== 'rob') throw new Error('当前为抢庄阶段');
    const multiplier = Number(action.multiplier);
    if (!robMultipliers.includes(multiplier)) throw new Error('无效的抢庄倍数');
    const robs = { ...state.robs, [seat]: multiplier };
    const history = pushHistory(state.history, { seat, type: 'rob', multiplier });
    const nextSeat = state.players.find(player => robs[player] === null);
    if (nextSeat) {
      return {
        state: { ...state, version: nextVersion, robs, turn: nextSeat, history },
        result: null,
      };
    }
    const maxRob = Math.max(...state.players.map(player => robs[player]));
    const candidates = state.players.filter(player => robs[player] === maxRob);
    const banker = state.bankerPick && candidates.includes(state.bankerPick)
      ? state.bankerPick
      : candidates[randomInt(candidates.length)];
    const bankerMultiplier = Math.max(1, maxRob);
    const firstIdle = state.players.find(player => player !== banker);
    const bankerHistory = pushHistory(history, { seat: banker, type: 'banker', multiplier: bankerMultiplier });
    return {
      state: {
        ...state,
        version: nextVersion,
        robs,
        banker,
        bankerMultiplier,
        phase: 'bet',
        turn: firstIdle,
        history: bankerHistory,
      },
      result: null,
    };
  }

  if (state.phase === 'bet') {
    if (action.type !== 'bet') throw new Error('当前为下注阶段');
    if (seat === state.banker) throw new Error('庄家无需下注');
    const multiplier = Number(action.multiplier);
    if (!betMultipliers.includes(multiplier)) throw new Error('无效的下注倍数');
    const bets = { ...state.bets, [seat]: multiplier };
    const history = pushHistory(state.history, { seat, type: 'bet', multiplier });
    const nextIdle = state.players.find(player => player !== state.banker && bets[player] === null);
    if (nextIdle) {
      return {
        state: { ...state, version: nextVersion, bets, turn: nextIdle, history },
        result: null,
      };
    }
    const revealOrder = [...state.players.filter(player => player !== state.banker), state.banker];
    return {
      state: {
        ...state,
        version: nextVersion,
        bets,
        phase: 'reveal',
        turn: revealOrder[0],
        history,
      },
      result: null,
    };
  }

  if (state.phase === 'reveal') {
    if (action.type !== 'reveal') throw new Error('当前为亮牌阶段');
    if (state.revealed[seat]) throw new Error('你已经亮牌了');
    const revealed = { ...state.revealed, [seat]: true };
    const hand = evaluateHand(state.hands[seat]);
    const history = pushHistory(state.history, { seat, type: 'reveal', handName: hand.name });
    const revealOrder = [...state.players.filter(player => player !== state.banker), state.banker];
    const nextReveal = revealOrder.find(player => !revealed[player]);
    if (nextReveal) {
      return {
        state: { ...state, version: nextVersion, revealed, turn: nextReveal, history },
        result: null,
      };
    }
    const finalState = { ...state, version: nextVersion, revealed, turn: null, history };
    return {
      state: finalState,
      result: settle(finalState),
    };
  }

  throw new Error('牌局已结束');
}

export function turnLimit() {
  return 15_000;
}

export function botDelay(state) {
  if (state.phase === 'reveal') return 1700 + randomInt(600);
  return 1300 + randomInt(800);
}

export function onTimeout(state) {
  if (state.phase === 'rob') {
    return play(state, state.turn, { id: state.id, version: state.version, type: 'rob', multiplier: 0 });
  }
  if (state.phase === 'bet') {
    return play(state, state.turn, { id: state.id, version: state.version, type: 'bet', multiplier: 1 });
  }
  return play(state, state.turn, { id: state.id, version: state.version, type: 'reveal' });
}

export function forfeit(state, seat) {
  const winner = state.players.find(player => player !== seat) ?? null;
  return { winner, reason: 'forfeit', scores: null };
}
