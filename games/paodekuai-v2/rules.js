import { randomInt } from 'node:crypto';
import {
  deck, drawStrength, interpretations, sortCards, suggestPlays,
} from './cards.js';

export const allowedBases = [1, 2, 5, 10];
export const createSeats = (count = 3) => Array.from({ length: count }, (_, index) => ({
  id: 'seat' + (index + 1),
  label: (index + 1) + '号位',
  detail: '跑得快 V2',
}));
export const seats = createSeats(3);

export function defaultSettings() {
  return { players: 3, base: 1 };
}

export function normalizeSettings(input = {}, current = defaultSettings()) {
  const players = Math.max(2, Math.min(6, Number(input.players) || current.players || 3));
  const baseInput = Number(input.base);
  const base = allowedBases.includes(baseInput) ? baseInput : (current.base ?? 1);
  return { players, base };
}

export function stateOptions(room) {
  return {
    seatIds: room.seats.map(seat => seat.id),
    base: room.settings?.base ?? 1,
    previousWinner: room.match?.result?.winner ?? null,
  };
}

function shuffledDeck() {
  const cards = [...deck];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function dealHands(seatIds, banker, dealDeck) {
  const cards = dealDeck ? [...dealDeck] : shuffledDeck();
  const count = seatIds.length;
  const baseCount = Math.floor(cards.length / count);
  const remainder = cards.length % count;
  const bankerIndex = Math.max(0, seatIds.indexOf(banker));
  let cursor = 0;
  const hands = {};
  const plays = {};
  for (let index = 0; index < seatIds.length; index += 1) {
    const extra = ((index - bankerIndex + count) % count) < remainder ? 1 : 0;
    const size = baseCount + extra;
    const seat = seatIds[index];
    hands[seat] = sortCards(cards.slice(cursor, cursor + size));
    cursor += size;
    plays[seat] = 0;
  }
  return { hands, plays, stock: cards.slice(cursor) };
}

function history(state, entry) {
  return [...(state.history ?? []), { at: Date.now(), ...entry }].slice(-16);
}

function emptyPlayState({ seatIds, base, banker, hands, plays, stock, dealDeck = null, phase = 'play', drawPool = [], drawPicks = {}, draws = {}, turn }) {
  return {
    id: globalThis.crypto.randomUUID(),
    version: 0,
    scoringVersion: 2,
    players: [...seatIds],
    base,
    phase,
    drawPool,
    drawPicks,
    draws,
    banker,
    turn,
    hands,
    stock,
    dealDeck,
    trick: null,
    passes: 0,
    actions: {},
    bombs: 0,
    plays,
    history: [],
    lastAction: { type: phase === 'draw' ? 'start-draw' : 'deal', banker },
  };
}

export function createState({
  seatIds = seats.map(seat => seat.id),
  base = 1,
  previousWinner = null,
  drawDeck,
  dealDeck,
} = {}) {
  const reuseBanker = previousWinner && seatIds.includes(previousWinner);
  if (reuseBanker) {
    const { hands, plays, stock } = dealHands(seatIds, previousWinner, dealDeck);
    return emptyPlayState({
      seatIds, base, banker: previousWinner, hands, plays, stock, dealDeck: null, turn: previousWinner,
    });
  }

  const cards = drawDeck ? [...drawDeck] : shuffledDeck();
  const poolSize = Math.max(6, seatIds.length + 2);
  const drawPool = cards.slice(0, poolSize);
  const hands = Object.fromEntries(seatIds.map(seat => [seat, []]));
  const plays = Object.fromEntries(seatIds.map(seat => [seat, 0]));
  return emptyPlayState({
    seatIds,
    base,
    banker: null,
    hands,
    plays,
    stock: [],
    dealDeck: dealDeck ? [...dealDeck] : null,
    phase: 'draw',
    drawPool,
    drawPicks: {},
    draws: {},
    turn: seatIds[0],
  });
}

function nextSeat(players, seat) {
  return players[(players.indexOf(seat) + 1) % players.length];
}

function scoreForLoser(state, seat) {
  const remaining = state.hands[seat]?.length ?? 0;
  const spring = state.plays[seat] === 0;
  const lastCardPenalty = remaining === 1 ? 2 : 0;
  const bombMultiplier = Math.min(4, 1 + state.bombs);
  const points = state.base * (remaining + lastCardPenalty) * (spring ? 2 : 1) * bombMultiplier;
  return {
    remaining,
    spring,
    lastCardPenalty,
    bombMultiplier,
    score: -points,
  };
}

function settle(state, winner, reason = 'win') {
  const scores = {};
  const scoreDetails = {};
  let winTotal = 0;
  for (const seat of state.players) {
    if (seat === winner) continue;
    const detail = scoreForLoser(state, seat);
    scoreDetails[seat] = detail;
    scores[seat] = detail.score;
    winTotal += detail.score * -1;
  }
  scoreDetails[winner] = {
    remaining: 0,
    spring: false,
    lastCardPenalty: 0,
    bombMultiplier: Math.min(4, 1 + state.bombs),
    score: winTotal,
  };
  scores[winner] = winTotal;
  return {
    winner,
    reason,
    scores,
    scoreDetails,
    multiplier: Math.min(4, 1 + state.bombs),
    bombs: state.bombs,
    scoringVersion: 2,
  };
}

export function view(state, seat, result) {
  const { hands, stock, drawPool, dealDeck: _dealDeck, ...publicState } = state;
  const visiblePool = drawPool.map((card, index) => (state.drawPicks[index] ? card : null));
  return {
    ...publicState,
    drawPool: visiblePool,
    turn: result ? null : state.turn,
    hand: hands[seat] ?? [],
    counts: Object.fromEntries(state.players.map(id => [id, hands[id].length])),
    stockCount: stock.length,
    remainingHands: result ? hands : null,
  };
}

export function play(state, seat, action) {
  if (action?.id !== state.id || action.version !== state.version) {
    throw new Error('牌局已更新，请重试');
  }
  if (state.turn !== seat) {
    throw new Error(state.phase === 'draw' ? '还没轮到你抽牌' : '还没轮到你出牌');
  }

  const nextVersion = state.version + 1;
  const nextTurn = nextSeat(state.players, seat);

  if (state.phase === 'draw') {
    if (action.type !== 'draw') throw new Error('请先抽一张牌定庄');
    const index = Number(action.index);
    if (!Number.isInteger(index) || index < 0 || index >= state.drawPool.length) {
      throw new Error('请选择一张有效的暗牌');
    }
    if (state.drawPicks[index]) throw new Error('这张牌已经被抽走了');
    if (state.draws[seat] !== undefined) throw new Error('你已经抽过牌了');

    const card = state.drawPool[index];
    const drawPicks = { ...state.drawPicks, [index]: seat };
    const draws = { ...state.draws, [seat]: card };
    const remaining = state.players.find(player => draws[player] === undefined);
    if (remaining) {
      return {
        state: {
          ...state,
          version: nextVersion,
          drawPicks,
          draws,
          turn: remaining,
          history: history(state, { type: 'draw', seat, card, index }),
          lastAction: { type: 'draw', seat, card, index },
        },
        result: null,
      };
    }

    let banker = state.players[0];
    for (const player of state.players) {
      if (drawStrength(draws[player]) > drawStrength(draws[banker])) banker = player;
    }
    const { hands, plays, stock } = dealHands(state.players, banker, state.dealDeck);
    return {
      state: {
        ...state,
        version: nextVersion,
        phase: 'play',
        drawPicks,
        draws,
        banker,
        turn: banker,
        hands,
        plays,
        stock,
        dealDeck: null,
        history: history(state, { type: 'banker', seat, card, banker }),
        lastAction: { type: 'banker', seat, card, banker },
      },
      result: null,
    };
  }

  if (action.type === 'pass') {
    if (!state.trick) {
      if (suggestPlays(state.hands[seat], null).length > 0) throw new Error('当前由你领出，不能不出');
      return {
        state: {
          ...state,
          version: nextVersion,
          turn: nextTurn,
          history: history(state, { type: 'pass', seat }),
          lastAction: { type: 'pass', seat },
        },
        result: null,
      };
    }
    const passes = state.passes + 1;
    const actions = { ...state.actions, [seat]: { type: 'pass' } };
    const trickCleared = passes >= state.players.length - 1;
    if (!trickCleared) delete actions[nextTurn];
    return {
      state: {
        ...state,
        version: nextVersion,
        turn: trickCleared ? state.trick.seat : nextTurn,
        trick: trickCleared ? null : state.trick,
        passes: trickCleared ? 0 : passes,
        actions: trickCleared ? {} : actions,
        history: history(state, { type: 'pass', seat, trickCleared }),
        lastAction: { type: 'pass', seat, trickCleared },
      },
      result: null,
    };
  }

  if (action.type !== 'play') throw new Error('无效的操作类型');
  const cards = action.cards;
  const hand = state.hands[seat];
  if (!Array.isArray(cards) || !cards.length || cards.length > hand.length ||
      new Set(cards).size !== cards.length || !cards.every(card => hand.includes(card))) {
    throw new Error('请选择你手中的牌');
  }

  const allOptions = interpretations(cards, null);
  if (!allOptions.length) throw new Error('所选手牌无法组成有效牌型（大小王不能单出）');
  const legalOptions = interpretations(cards, state.trick?.combo ?? null);
  if (!legalOptions.length) throw new Error('所选手牌不符合压牌规则');
  if (legalOptions.length > 1 && !action.combo) throw new Error('含癞子存在多种牌型，请先选择要组成的牌型');
  const chosenCombo = action.combo ? legalOptions.find(item => item.key === action.combo.key) : legalOptions[0];
  if (!chosenCombo) throw new Error('所选癞子牌型无效');

  const left = hand.filter(card => !cards.includes(card));
  const hands = { ...state.hands, [seat]: left };
  const plays = { ...state.plays, [seat]: state.plays[seat] + 1 };
  const bombs = state.bombs + Number(chosenCombo.kind === 'bomb');
  const sortedCards = sortCards(cards);
  const trick = { seat, cards: sortedCards, combo: chosenCombo };
  const nextActions = state.trick ? { ...state.actions } : {};
  nextActions[seat] = { type: 'play', cards: sortedCards, combo: chosenCombo };
  const nextState = {
    ...state,
    version: nextVersion,
    turn: left.length ? nextTurn : null,
    trick,
    passes: 0,
    actions: nextActions,
    hands,
    plays,
    bombs,
    history: history(state, { type: 'play', seat, cards: sortedCards, combo: chosenCombo }),
    lastAction: { type: 'play', seat, combo: chosenCombo, remaining: left.length },
  };

  if (!left.length) return { state: nextState, result: settle(nextState, seat, 'win') };
  return { state: nextState, result: null };
}

export function turnLimit(state) {
  return state?.phase === 'draw' ? 15_000 : 25_000;
}

export function botDelay(state) {
  if (state?.phase === 'draw') return 900 + randomInt(500);
  return 1300 + randomInt(800);
}

export const supportsHosting = true;

export function managedSeat(state, room) {
  const seatId = state?.turn;
  if (!seatId || !room.match?.managedSeats?.[seatId]) return null;
  return room.seats.find(seat => seat.id === seatId) ?? null;
}

export function onTimeout(state) {
  const seat = state.turn;
  if (state.phase === 'draw') {
    const index = state.drawPool.findIndex((_, i) => !state.drawPicks[i]);
    return play(state, seat, { id: state.id, version: state.version, type: 'draw', index });
  }
  if (state.trick) return play(state, seat, { id: state.id, version: state.version, type: 'pass' });
  const suggestions = suggestPlays(state.hands[seat], null);
  if (suggestions.length) {
    const pick = suggestions[0];
    return play(state, seat, { id: state.id, version: state.version, type: 'play', cards: pick.cards, combo: pick.combo });
  }
  return {
    state: { ...state, version: state.version + 1, turn: nextSeat(state.players, seat) },
    result: null,
  };
}

export function forfeit(state, seat) {
  const winner = state.players.find(player => player !== seat) ?? null;
  if (!winner) return { reason: 'forfeit' };
  return settle(state, winner, 'forfeit');
}
