import { randomInt } from 'node:crypto';
import {
  deck, drawStrength, interpretations, matchInterpretation, sortCards, suggestPlays,
} from './cards.js';

export const allowedBases = [1, 2, 5, 10];

export const createSeats = (count = 3) => Array.from({ length: count }, (_, index) => ({
  id: 'seat' + (index + 1),
  label: (index + 1) + '号位',
  detail: '癞子跑得快',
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
  let cursor = 0;
  const hands = {};
  const plays = {};
  for (const seat of seatIds) {
    const count = seat === banker ? 6 : 5;
    hands[seat] = sortCards(cards.slice(cursor, cursor + count));
    cursor += count;
    plays[seat] = 0;
  }
  return { hands, plays, stock: cards.slice(cursor) };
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
    return {
      id: globalThis.crypto.randomUUID(),
      version: 0,
      players: [...seatIds],
      base,
      phase: 'play',
      drawPool: [],
      drawPicks: {},
      draws: {},
      banker: previousWinner,
      turn: previousWinner,
      hands,
      stock,
      trick: null,
      passes: 0,
      actions: {},
      bombs: 0,
      plays,
      lastAction: { type: 'deal', banker: previousWinner },
    };
  }

  // 该房间第一轮：先由玩家依次抽牌亮牌定庄
  const drawCards = drawDeck ? [...drawDeck] : shuffledDeck();
  const poolSize = Math.max(6, seatIds.length + 2);
  const drawPool = drawCards.slice(0, poolSize);
  const hands = Object.fromEntries(seatIds.map(seat => [seat, []]));
  const plays = Object.fromEntries(seatIds.map(seat => [seat, 0]));

  return {
    id: globalThis.crypto.randomUUID(),
    version: 0,
    players: [...seatIds],
    base,
    phase: 'draw',
    drawPool,
    drawPicks: {},
    draws: {},
    banker: null,
    turn: seatIds[0],
    hands,
    stock: [],
    dealDeck: dealDeck ? [...dealDeck] : null,
    trick: null,
    passes: 0,
    actions: {},
    bombs: 0,
    plays,
    lastAction: { type: 'start-draw' },
  };
}

function nextSeat(players, seat) {
  return players[(players.indexOf(seat) + 1) % players.length];
}

function settle(state, winner, reason = 'win') {
  const multiplier = 2 ** state.bombs;
  const scores = {};
  let winTotal = 0;
  for (const seat of state.players) {
    if (seat === winner) continue;
    const left = state.hands[seat].length;
    const spring = state.plays[seat] === 0 ? 2 : 1;
    const loss = Math.max(1, left) * state.base * multiplier * spring;
    scores[seat] = -loss;
    winTotal += loss;
  }
  scores[winner] = winTotal;
  return { winner, reason, scores, multiplier, bombs: state.bombs };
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

// Presentation-only snapshot. The original rules engine below determines every
// move, card, turn and score; the snapshot never participates in those decisions.
// Unlike actions (which clears a seat before its turn), this survives reconnects
// and retains the completed trick until a new lead is actually played.
export function play(state, seat, action) {
  const next = playCore(state, seat, action);
  const updated = next.state;
  if (action.type === 'play') {
    const actions = state.trick ? { ...(state.tableDisplay?.actions ?? state.actions) } : {};
    actions[seat] = { type: 'play', cards: updated.trick.cards, combo: updated.trick.combo };
    return { ...next, state: { ...updated, tableDisplay: { actions, completed: null } } };
  }
  if (action.type === 'pass' && state.trick) {
    const actions = { ...(state.tableDisplay?.actions ?? state.actions), [seat]: { type: 'pass' } };
    const completed = updated.trick ? null : { trick: state.trick, drewSeat: updated.lastAction.drewSeat };
    return { ...next, state: { ...updated, tableDisplay: { actions, completed } } };
  }
  return next;
}

function playCore(state, seat, action) {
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
          lastAction: { type: 'draw', seat, card, index },
        },
        result: null,
      };
    }

    // 所有人亮牌完毕，点数最大者当庄家并立即发牌
    let banker = state.players[0];
    for (const player of state.players) {
      if (drawStrength(draws[player]) > drawStrength(draws[banker])) {
        banker = player;
      }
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
        lastAction: { type: 'banker', seat, card, banker },
      },
      result: null,
    };
  }

  if (action.type === 'pass') {
    if (!state.trick) {
      if (suggestPlays(state.hands[seat], null).length > 0) {
        throw new Error('当前由你领出，不能不出');
      }
      return {
        state: {
          ...state,
          version: nextVersion,
          turn: nextTurn,
          lastAction: { type: 'pass', seat, drewSeat: null },
        },
        result: null,
      };
    }
    const passes = state.passes + 1;
    const actions = { ...state.actions, [seat]: { type: 'pass' } };
    const trickCleared = passes >= state.players.length - 1;
    if (!trickCleared) delete actions[nextTurn];
    let hands = state.hands;
    let stock = state.stock;
    let drewSeat = null;

    // 所有其他人都不出，原赢家摸一张牌（若牌堆有牌）并重新领出
    if (trickCleared && stock.length > 0) {
      const winnerSeat = state.trick.seat;
      const [drawn, ...restStock] = stock;
      hands = { ...hands, [winnerSeat]: sortCards([...hands[winnerSeat], drawn]) };
      stock = restStock;
      drewSeat = winnerSeat;
    }

    return {
      state: {
        ...state,
        version: nextVersion,
        turn: trickCleared ? state.trick.seat : nextTurn,
        trick: trickCleared ? null : state.trick,
        passes: trickCleared ? 0 : passes,
        actions: trickCleared ? {} : actions,
        hands,
        stock,
        lastAction: { type: 'pass', seat, drewSeat },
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
  if (!allOptions.length) {
    throw new Error('所选手牌无法组成有效牌型（大小王不能单独出）');
  }
  const legalOptions = interpretations(cards, state.trick?.combo ?? null);
  if (!legalOptions.length) {
    throw new Error('所选手牌不符合压牌规则');
  }
  if (legalOptions.length > 1 && !action.combo) {
    throw new Error('含癞子存在多种牌型，请先选择要组成的牌型');
  }
  const chosenCombo = action.combo
    ? matchInterpretation(cards, state.trick?.combo ?? null, action.combo)
    : legalOptions[0];
  if (!chosenCombo) {
    throw new Error('所选癞子牌型无效');
  }

  const left = hand.filter(card => !cards.includes(card));
  const hands = { ...state.hands, [seat]: left };
  const plays = { ...state.plays, [seat]: state.plays[seat] + 1 };
  const bombs = state.bombs + Number(chosenCombo.kind === 'bomb');
  const sortedCards = sortCards(cards);
  const trick = { seat, cards: sortedCards, combo: chosenCombo };
  const nextActions = state.trick ? { ...state.actions } : {};
  nextActions[seat] = { type: 'play', cards: sortedCards, combo: chosenCombo };
  if (left.length) delete nextActions[nextTurn];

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
    lastAction: { type: 'play', seat, combo: chosenCombo, remaining: left.length },
  };

  if (!left.length) {
    return { state: nextState, result: settle(nextState, seat, 'win') };
  }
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
  if (state.trick) {
    return play(state, seat, { id: state.id, version: state.version, type: 'pass' });
  }
  const suggestions = suggestPlays(state.hands[seat], null);
  if (suggestions.length) {
    const pick = suggestions[0];
    return play(state, seat, { id: state.id, version: state.version, type: 'play', cards: pick.cards, combo: pick.combo });
  }
  // 极端情况（仅剩单张癞子且无法领出）：跳过给下家或结束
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
