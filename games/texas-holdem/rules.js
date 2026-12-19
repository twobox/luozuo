import { randomInt } from 'node:crypto';
import { compareEvaluated, createDeck, evaluateBestHand } from './cards.js';

export const requireReady = true;

const SEAT_LABELS = ['一号位', '二号位', '三号位', '四号位', '五号位', '六号位'];

export function createSeats(players = 3) {
  const count = Math.max(2, Math.min(6, Number(players) || 3));
  return Array.from({ length: count }, (_, i) => ({
    id: `seat${i + 1}`,
    label: SEAT_LABELS[i],
    detail: `${count}人德州`,
  }));
}

export const seats = createSeats(3);

export function defaultSettings() {
  return { players: 3, smallBlind: 5, startingStack: 500 };
}

export function normalizeSettings(input = {}, base = defaultSettings()) {
  const players = Math.max(2, Math.min(6, Number(input.players) || base.players));
  const allowedBlinds = [1, 2, 5, 10];
  const smallBlind = allowedBlinds.includes(Number(input.smallBlind)) ? Number(input.smallBlind) : base.smallBlind;
  const allowedStacks = [200, 500, 1000, 2000];
  const startingStack = allowedStacks.includes(Number(input.startingStack)) ? Number(input.startingStack) : base.startingStack;
  return { players, smallBlind, startingStack };
}

export function stateOptions(room) {
  const seatIds = room.seats.map(s => s.id);
  const prev = room.match?.state;
  const dealerIndex = prev ? ((prev.dealerIndex ?? 0) + 1) % seatIds.length : 0;
  return { seatIds, settings: room.settings, dealerIndex };
}

function shuffleDeck(deck = createDeck()) {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function nextActiveIndex(players, status, startIdx) {
  const n = players.length;
  for (let step = 0; step < n; step += 1) {
    const idx = (startIdx + step) % n;
    if (status[players[idx]] === 'active') return idx;
  }
  return -1;
}

function buildSidePots(players, contributions, status) {
  const levels = [...new Set(players.map(p => contributions[p]).filter(v => v > 0))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const level of levels) {
    const contributors = players.filter(p => contributions[p] >= level);
    const amount = (level - prev) * contributors.length;
    const eligible = contributors.filter(p => status[p] !== 'folded');
    if (amount > 0) {
      if (pots.length > 0 && eligible.length === pots[pots.length - 1].eligible.length &&
          eligible.every((p, i) => p === pots[pots.length - 1].eligible[i])) {
        pots[pots.length - 1].amount += amount;
      } else {
        pots.push({ amount, eligible });
      }
    }
    prev = level;
  }
  return pots;
}

export function createState(options = {}) {
  const settings = normalizeSettings(options.settings);
  const players = options.seatIds?.length >= 2 ? [...options.seatIds] : createSeats(settings.players).map(s => s.id);
  const n = players.length;
  const dealerIndex = ((options.dealerIndex ?? 0) % n + n) % n;
  const sbIndex = n === 2 ? dealerIndex : (dealerIndex + 1) % n;
  const bbIndex = n === 2 ? (dealerIndex + 1) % n : (dealerIndex + 2) % n;
  const firstToActIdx = n === 2 ? sbIndex : (dealerIndex + 3) % n;

  const deck = options.deck ? [...options.deck] : shuffleDeck();
  const holes = {};
  for (const p of players) {
    holes[p] = [deck.shift(), deck.shift()];
  }

  const bigBlind = settings.smallBlind * 2;
  const stacks = Object.fromEntries(players.map(p => [p, settings.startingStack]));
  const streetBets = Object.fromEntries(players.map(p => [p, 0]));
  const contributions = Object.fromEntries(players.map(p => [p, 0]));
  const status = Object.fromEntries(players.map(p => [p, 'active']));
  const acted = Object.fromEntries(players.map(p => [p, false]));
  const lastMove = Object.fromEntries(players.map(p => [p, null]));

  const postBlind = (seat, amount, label) => {
    const paid = Math.min(stacks[seat], amount);
    stacks[seat] -= paid;
    streetBets[seat] += paid;
    contributions[seat] += paid;
    if (stacks[seat] === 0) status[seat] = 'allin';
    lastMove[seat] = { type: label, amount: paid };
    return paid;
  };

  const sbSeat = players[sbIndex];
  const bbSeat = players[bbIndex];
  const sbPaid = postBlind(sbSeat, settings.smallBlind, 'sb');
  const bbPaid = postBlind(bbSeat, bigBlind, 'bb');
  const pot = sbPaid + bbPaid;
  const currentBet = Math.max(sbPaid, bbPaid);

  const turnIdx = nextActiveIndex(players, status, firstToActIdx);

  return {
    version: 0,
    phase: 'preflop', // 'preflop' | 'flop' | 'turn' | 'river' | 'done'
    players,
    settings,
    smallBlind: settings.smallBlind,
    bigBlind,
    startingStack: settings.startingStack,
    dealerIndex,
    dealer: players[dealerIndex],
    sbSeat,
    bbSeat,
    deck,
    holes,
    community: [],
    stacks,
    streetBets,
    contributions,
    pot,
    currentBet,
    minRaise: bigBlind,
    status,
    acted,
    lastMove,
    turn: turnIdx >= 0 ? players[turnIdx] : null,
    actionSeq: 1,
    lastAction: { type: 'deal', seat: players[dealerIndex], seq: 1 },
    settlement: null,
  };
}

function finishByFold(state, winner) {
  const stacks = { ...state.stacks, [winner]: state.stacks[winner] + state.pot };
  const scores = Object.fromEntries(state.players.map(p => [p, stacks[p] - state.startingStack]));
  const next = {
    ...state,
    version: state.version + 1,
    phase: 'done',
    turn: null,
    stacks,
    settlement: {
      reason: 'fold',
      winners: [winner],
      pots: [{ amount: state.pot, winners: [winner], handName: '对手全部弃牌' }],
      hands: {},
      scores,
    },
    actionSeq: state.actionSeq + 1,
    lastAction: { type: 'win', seat: winner, seq: state.actionSeq + 1 },
  };
  return {
    state: next,
    result: { winner, reason: 'fold', scores },
  };
}

function finishShowdown(state) {
  const deck = [...state.deck];
  const community = [...state.community];
  while (community.length < 5 && deck.length > 0) {
    community.push(deck.shift());
  }

  const evaluated = {};
  for (const p of state.players) {
    if (state.status[p] !== 'folded') {
      evaluated[p] = evaluateBestHand([...state.holes[p], ...community]);
    }
  }

  const rawPots = buildSidePots(state.players, state.contributions, state.status);
  const stacks = { ...state.stacks };
  const potResults = [];
  const allWinners = new Set();

  // 顺位用于平局余数分配（从庄家下家起）
  const orderFromLeft = Array.from({ length: state.players.length }, (_, i) =>
    state.players[(state.dealerIndex + 1 + i) % state.players.length]
  );

  for (const potItem of rawPots) {
    const contenders = potItem.eligible.filter(p => evaluated[p]);
    if (contenders.length === 0) continue;
    let best = evaluated[contenders[0]];
    let potWinners = [contenders[0]];
    for (let i = 1; i < contenders.length; i += 1) {
      const p = contenders[i];
      const cmp = compareEvaluated(evaluated[p], best);
      if (cmp > 0) {
        best = evaluated[p];
        potWinners = [p];
      } else if (cmp === 0) {
        potWinners.push(p);
      }
    }
    potWinners.sort((a, b) => orderFromLeft.indexOf(a) - orderFromLeft.indexOf(b));
    const share = Math.floor(potItem.amount / potWinners.length);
    let remainder = potItem.amount - share * potWinners.length;
    for (const w of potWinners) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      stacks[w] += share + extra;
      allWinners.add(w);
    }
    potResults.push({
      amount: potItem.amount,
      winners: potWinners,
      handName: best.name,
    });
  }

  const scores = Object.fromEntries(state.players.map(p => [p, stacks[p] - state.startingStack]));
  const primaryWinner = [...allWinners].sort((a, b) => scores[b] - scores[a])[0] ?? null;

  const next = {
    ...state,
    version: state.version + 1,
    phase: 'done',
    turn: null,
    deck,
    community,
    stacks,
    settlement: {
      reason: 'showdown',
      winners: [...allWinners],
      pots: potResults,
      hands: evaluated,
      scores,
    },
    actionSeq: state.actionSeq + 1,
    lastAction: { type: 'showdown', seat: primaryWinner, seq: state.actionSeq + 1 },
  };

  return {
    state: next,
    result: { winner: primaryWinner, reason: 'showdown', scores },
  };
}

function advanceStreetOrTurn(state, actingSeat) {
  const remaining = state.players.filter(p => state.status[p] !== 'folded');
  if (remaining.length === 1) {
    return finishByFold(state, remaining[0]);
  }

  const activePlayers = state.players.filter(p => state.status[p] === 'active');
  const bettingDone = activePlayers.every(p => state.acted[p] && state.streetBets[p] === state.currentBet);

  if (!bettingDone) {
    const startIdx = (state.players.indexOf(actingSeat) + 1) % state.players.length;
    const nextIdx = nextActiveIndex(state.players, state.status, startIdx);
    if (nextIdx >= 0) {
      return {
        state: {
          ...state,
          version: state.version + 1,
          turn: state.players[nextIdx],
        },
      };
    }
  }

  // 本街下注结束
  if (state.phase === 'river' || activePlayers.length <= 1) {
    return finishShowdown(state);
  }

  const deck = [...state.deck];
  const community = [...state.community];
  let nextPhase = 'flop';
  if (state.phase === 'preflop') {
    community.push(deck.shift(), deck.shift(), deck.shift());
    nextPhase = 'flop';
  } else if (state.phase === 'flop') {
    community.push(deck.shift());
    nextPhase = 'turn';
  } else if (state.phase === 'turn') {
    community.push(deck.shift());
    nextPhase = 'river';
  }

  const streetBets = Object.fromEntries(state.players.map(p => [p, 0]));
  const acted = Object.fromEntries(state.players.map(p => [p, false]));
  const lastMove = Object.fromEntries(state.players.map(p => [p, state.status[p] === 'active' ? null : state.lastMove[p]]));

  // 翻后行动顺序：2人局为 BB（非庄家），3+人局从庄家下家起
  const postStart = (state.dealerIndex + 1) % state.players.length;
  const firstIdx = nextActiveIndex(state.players, state.status, postStart);

  return {
    state: {
      ...state,
      version: state.version + 1,
      phase: nextPhase,
      deck,
      community,
      streetBets,
      currentBet: 0,
      minRaise: state.bigBlind,
      acted,
      lastMove,
      turn: firstIdx >= 0 ? state.players[firstIdx] : null,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'street', phase: nextPhase, seq: state.actionSeq + 1 },
    },
  };
}

export function play(state, seatId, action) {
  if (!action || typeof action !== 'object') throw new Error('无效操作');
  if (action.version !== state.version) throw new Error('牌桌已更新，请重试');
  if (state.phase === 'done' || state.turn !== seatId) throw new Error('还没轮到你行动');
  if (state.status[seatId] !== 'active') throw new Error('当前状态无法操作');

  const stacks = { ...state.stacks };
  const streetBets = { ...state.streetBets };
  const contributions = { ...state.contributions };
  const status = { ...state.status };
  const acted = { ...state.acted, [seatId]: true };
  const lastMove = { ...state.lastMove };
  let pot = state.pot;
  let currentBet = state.currentBet;
  let minRaise = state.minRaise;
  const toCall = Math.max(0, currentBet - streetBets[seatId]);

  if (action.type === 'fold') {
    status[seatId] = 'folded';
    lastMove[seatId] = { type: 'fold' };
    return advanceStreetOrTurn({
      ...state,
      status,
      acted,
      lastMove,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'fold', seat: seatId, seq: state.actionSeq + 1 },
    }, seatId);
  }

  if (action.type === 'check') {
    if (toCall > 0) throw new Error(`当前需跟注 ${toCall}，不能过牌`);
    lastMove[seatId] = { type: 'check' };
    return advanceStreetOrTurn({
      ...state,
      acted,
      lastMove,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'check', seat: seatId, seq: state.actionSeq + 1 },
    }, seatId);
  }

  if (action.type === 'call') {
    if (toCall <= 0) throw new Error('当前可直接过牌');
    const paid = Math.min(stacks[seatId], toCall);
    stacks[seatId] -= paid;
    streetBets[seatId] += paid;
    contributions[seatId] += paid;
    pot += paid;
    const isAllIn = stacks[seatId] === 0;
    if (isAllIn) status[seatId] = 'allin';
    lastMove[seatId] = { type: isAllIn ? 'allin' : 'call', amount: paid };
    return advanceStreetOrTurn({
      ...state,
      stacks,
      streetBets,
      contributions,
      pot,
      status,
      acted,
      lastMove,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: isAllIn ? 'allin' : 'call', seat: seatId, amount: paid, seq: state.actionSeq + 1 },
    }, seatId);
  }

  if (action.type === 'allin') {
    const paid = stacks[seatId];
    if (paid <= 0) throw new Error('你已没有剩余筹码');
    stacks[seatId] = 0;
    streetBets[seatId] += paid;
    contributions[seatId] += paid;
    pot += paid;
    status[seatId] = 'allin';
    if (streetBets[seatId] > currentBet) {
      const diff = streetBets[seatId] - currentBet;
      if (diff >= minRaise) {
        minRaise = diff;
        for (const p of state.players) {
          if (p !== seatId && status[p] === 'active') acted[p] = false;
        }
      }
      currentBet = streetBets[seatId];
    }
    lastMove[seatId] = { type: 'allin', amount: streetBets[seatId] };
    return advanceStreetOrTurn({
      ...state,
      stacks,
      streetBets,
      contributions,
      pot,
      currentBet,
      minRaise,
      status,
      acted,
      lastMove,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'allin', seat: seatId, amount: streetBets[seatId], seq: state.actionSeq + 1 },
    }, seatId);
  }

  if (action.type === 'raise') {
    const maxTo = streetBets[seatId] + stacks[seatId];
    const minTo = Math.min(maxTo, currentBet === 0 ? state.bigBlind : currentBet + minRaise);
    const targetTo = Math.floor(Number(action.to));
    if (!Number.isFinite(targetTo) || targetTo < minTo || targetTo > maxTo) {
      throw new Error(`加注额需在 ${minTo}–${maxTo} 之间`);
    }
    const paid = targetTo - streetBets[seatId];
    if (paid <= 0) throw new Error('加注额必须大于当前下注');
    stacks[seatId] -= paid;
    streetBets[seatId] = targetTo;
    contributions[seatId] += paid;
    pot += paid;
    const isAllIn = stacks[seatId] === 0;
    if (isAllIn) status[seatId] = 'allin';
    const diff = targetTo - currentBet;
    if (diff >= minRaise) {
      minRaise = diff;
      for (const p of state.players) {
        if (p !== seatId && status[p] === 'active') acted[p] = false;
      }
    }
    currentBet = Math.max(currentBet, targetTo);
    const actType = isAllIn ? 'allin' : (state.currentBet === 0 ? 'bet' : 'raise');
    lastMove[seatId] = { type: actType, amount: targetTo };
    return advanceStreetOrTurn({
      ...state,
      stacks,
      streetBets,
      contributions,
      pot,
      currentBet,
      minRaise,
      status,
      acted,
      lastMove,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: actType, seat: seatId, amount: targetTo, seq: state.actionSeq + 1 },
    }, seatId);
  }

  throw new Error('不支持的操作');
}

export function forfeit(state, seatId) {
  const remaining = state.players.filter(p => p !== seatId && state.status[p] !== 'folded');
  const winner = remaining[0] ?? state.players.find(p => p !== seatId) ?? null;
  const stacks = { ...state.stacks };
  if (winner) stacks[winner] += state.pot;
  const scores = Object.fromEntries(state.players.map(p => [p, stacks[p] - state.startingStack]));
  state.phase = 'done';
  state.turn = null;
  state.stacks = stacks;
  state.settlement = {
    reason: 'forfeit',
    winners: winner ? [winner] : [],
    pots: winner ? [{ amount: state.pot, winners: [winner], handName: '对手中途认输' }] : [],
    hands: {},
    scores,
  };
  return { winner, reason: 'forfeit', scores };
}

export function turnLimit() {
  return 25_000;
}

export function onTimeout(state) {
  if (state.phase === 'done' || !state.turn) return { state };
  const seat = state.turn;
  const toCall = Math.max(0, state.currentBet - state.streetBets[seat]);
  return play(state, seat, { type: toCall === 0 ? 'check' : 'fold', version: state.version });
}

export function botDelay() {
  return 1100 + Math.floor(Math.random() * 800);
}

export function view(state, seatId, result) {
  const revealAll = Boolean(result && state.settlement?.reason === 'showdown');
  const holes = {};
  for (const p of state.players) {
    if (p === seatId || (revealAll && state.status[p] !== 'folded')) {
      holes[p] = state.holes[p];
    } else {
      holes[p] = null;
    }
  }

  // 计算自己当前可见的最强牌型提示
  let currentHand = null;
  if (seatId && state.holes[seatId] && state.community.length >= 3 && state.status[seatId] !== 'folded') {
    currentHand = evaluateBestHand([...state.holes[seatId], ...state.community]);
  }

  return {
    version: state.version,
    phase: state.phase,
    players: state.players,
    settings: state.settings,
    smallBlind: state.smallBlind,
    bigBlind: state.bigBlind,
    startingStack: state.startingStack,
    dealer: state.dealer,
    sbSeat: state.sbSeat,
    bbSeat: state.bbSeat,
    community: state.community,
    holes,
    stacks: state.stacks,
    streetBets: state.streetBets,
    contributions: state.contributions,
    pot: state.pot,
    currentBet: state.currentBet,
    minRaise: state.minRaise,
    status: state.status,
    lastMove: state.lastMove,
    turn: state.turn,
    lastAction: state.lastAction,
    currentHand,
    settlement: result ? state.settlement : null,
  };
}
