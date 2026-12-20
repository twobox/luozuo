import { randomInt } from 'node:crypto';
import { classify, deck, sortCards } from './cards.js';

export const requireReady = true;

export const seats = ['一号位', '二号位', '三号位'].map((label, index) => ({
  id: 'seat' + (index + 1), label, detail: '三人牌桌',
}));
const seatIds = seats.map(seat => seat.id);
const nextSeat = seat => seatIds[(seatIds.indexOf(seat) + 1) % seatIds.length];

export function createState(first = seatIds[randomInt(seatIds.length)], deal = 1) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const hands = Object.fromEntries(seatIds.map((seat, i) => [seat, sortCards(shuffled.slice(i * 17, (i + 1) * 17))]));
  return {
    deal, first, hands, bottom: sortCards(shuffled.slice(51)), phase: 'bid',
    turn: first, bids: {}, highest: null, landlord: null, trick: null, passes: 0, actions: {},
    bombs: 0, plays: Object.fromEntries(seatIds.map(seat => [seat, 0])),
    undo: null, offer: null, surrender: null, notice: null,
  };
}

export function view(state, seat, result) {
  const { deal, phase, turn, bids, highest, landlord, trick, passes, actions, bombs, undo, offer, surrender, notice } = state;
  return {
    deal, phase, turn: result ? null : turn, bids, highest, landlord, trick, passes, actions, bombs,
    undoFrom: result ? null : undo?.from ?? null, offer: result ? null : offer,
    surrender: result ? null : (surrender ?? null), notice,
    bottom: landlord ? state.bottom : null,
    hand: state.hands[seat] ?? [],
    counts: Object.fromEntries(seatIds.map(id => [id, state.hands[id].length])),
    remainingHands: result?.reason === 'win' ? state.hands : null,
  };
}

function bid(state, seat, points) {
  if (!Number.isInteger(points) || points < 0 || points > 3 || (points > 0 && points <= (state.highest?.points ?? 0))) {
    throw new Error('请选择不叫，或报出更高的分数');
  }
  const bids = { ...state.bids, [seat]: points };
  const highest = points ? { seat, points } : state.highest;
  if (points === 3 || Object.keys(bids).length === seats.length) {
    if (!highest) return { state: createState(nextSeat(state.first), state.deal + 1) };
    const landlord = highest.seat;
    const hands = { ...state.hands, [landlord]: sortCards([...state.hands[landlord], ...state.bottom]) };
    return { state: { ...state, bids, highest, hands, landlord, phase: 'play', turn: landlord } };
  }
  return { state: { ...state, bids, highest, turn: nextSeat(seat) } };
}

function offerUndo(state, seat) {
  if (state.offer) throw new Error('请先处理当前悔棋请求');
  if (!state.turn || state.undo?.from !== seat) throw new Error('当前没有可悔的牌');
  return { state: { ...state, offer: { from: seat, accepted: [] }, notice: null } };
}

function closeOffer(state, type) {
  const next = type === 'accept' ? state.undo.before : state;
  return { state: { ...next, undo: null, offer: null, notice: type } };
}

function respond(state, seat, type) {
  const offer = state.offer;
  if (!offer) throw new Error('当前没有可处理的悔棋请求');
  if (type === 'cancel') {
    if (offer.from !== seat) throw new Error('只有发起者可以撤回悔棋请求');
    return closeOffer(state, type);
  }
  if (!seatIds.includes(seat) || offer.from === seat) throw new Error('请由其他玩家处理悔棋请求');
  if (offer.accepted.includes(seat)) throw new Error('你已经同意了这次悔棋');
  if (type === 'decline') return closeOffer(state, type);
  const accepted = [...offer.accepted, seat];
  return accepted.length === seatIds.length - 1
    ? closeOffer(state, type)
    : { state: { ...state, offer: { ...offer, accepted } }, keepClock: true };
}

function settle(state, winningSide, winner, reason, spring = null) {
  const multiplier = 2 ** (state.bombs + Number(Boolean(spring)));
  const stake = state.highest.points * multiplier;
  const sign = winningSide === 'landlord' ? 1 : -1;
  const scores = Object.fromEntries(seatIds.map(seat => [
    seat, seat === state.landlord ? 2 * stake * sign : -stake * sign,
  ]));
  return { winningSide, winner, reason, scores, spring, multiplier };
}

export function requestForfeit(state, seat, room) {
  // 叫分阶段或地主认输：直接结束
  if (!state.landlord || state.landlord === seat) return null;
  const teammate = seatIds.find(id => id !== state.landlord && id !== seat);
  const teammateSeat = room?.seats?.find(s => s.id === teammate);
  const teammateMember = teammateSeat ? room.members.get(teammateSeat.playerId) : null;
  // 另一位农民是机器人或已离席：自动同意直接投降
  if (!teammateMember || teammateMember.bot) return null;
  // 队友已先发起投降：两人均同意，直接结束
  if (state.surrender && state.surrender.from === teammate) return null;
  if (state.surrender && state.surrender.from === seat) {
    throw new Error('已发起投降，正在等待队友确认');
  }
  return {
    state: { ...state, surrender: { from: seat, target: teammate }, notice: null },
    keepClock: true,
  };
}

function handleSurrender(state, seat, type) {
  const req = state.surrender;
  if (!req) throw new Error('当前没有待处理的投降请求');
  if (type === 'surrender_cancel') {
    if (req.from !== seat) throw new Error('只有发起者可以撤回投降请求');
    return { state: { ...state, surrender: null, notice: 'surrender_cancel' }, keepClock: true };
  }
  if (req.target !== seat) throw new Error('只有农民队友可以响应投降请求');
  if (type === 'surrender_decline') {
    return { state: { ...state, surrender: null, notice: 'surrender_decline' }, keepClock: true };
  }
  const next = { ...state, surrender: null, turn: null, notice: null };
  return { state: next, result: settle(next, 'landlord', state.landlord, 'forfeit') };
}

export function play(state, seat, action) {
  if (action.type === 'undo') return offerUndo(state, seat);
  if (['accept', 'decline', 'cancel'].includes(action.type)) return respond(state, seat, action.type);
  if (['surrender_accept', 'surrender_decline', 'surrender_cancel'].includes(action.type)) {
    return handleSurrender(state, seat, action.type);
  }
  if (state.offer) throw new Error('请先处理当前悔棋请求');
  if (state.turn !== seat) throw new Error('还没轮到你');
  if (state.phase === 'bid') {
    if (action.type !== 'bid') throw new Error('请先叫分');
    return bid(state, seat, action.points);
  }
  const turn = nextSeat(seat);
  if (action.type === 'pass') {
    if (!state.trick) throw new Error('本轮由你领出，请选择手牌');
    const passes = state.passes + 1;
    const actions = { ...state.actions, [seat]: { type: 'pass' } };
    if (passes < 2) delete actions[turn];
    return { state: { ...state, turn, actions, passes, trick: passes === 2 ? null : state.trick, undo: null, notice: null } };
  }
  const cards = action.cards;
  const hand = state.hands[seat];
  if (action.type !== 'play' || !Array.isArray(cards) || !cards.length || cards.length > hand.length ||
      new Set(cards).size !== cards.length || !cards.every(card => hand.includes(card))) {
    throw new Error('请选择你手中的牌');
  }
  const { combo, allowed } = classify(cards, state.trick?.combo);
  if (!combo) throw new Error('所选手牌无法组成有效牌型');
  if (!allowed) throw new Error('所选手牌压不过桌面上的牌');
  const left = hand.filter(card => !cards.includes(card));
  const sortedCards = sortCards(cards);
  const trick = { seat, cards: sortedCards, combo };
  const before = { ...state, undo: null, offer: null, notice: null };
  // 保留除即将行动玩家之外的最多 人数-1 家最新出牌；新起一轮领出时清空上一轮不出记录
  const nextActions = state.trick ? { ...state.actions } : {};
  nextActions[seat] = { type: 'play', cards: sortedCards, combo };
  if (left.length) delete nextActions[turn];
  const next = {
    ...state, turn: left.length ? turn : null, trick, passes: 0,
    actions: nextActions,
    hands: { ...state.hands, [seat]: left },
    plays: { ...state.plays, [seat]: state.plays[seat] + 1 },
    bombs: state.bombs + Number(combo.kind === 'bomb' || combo.kind === 'rocket'),
    undo: left.length ? { from: seat, before } : null, notice: null,
  };
  if (left.length) return { state: next };

  const landlordWon = seat === state.landlord;
  let spring = null;
  if (landlordWon && seatIds.every(id => id === seat || next.plays[id] === 0)) spring = 'spring';
  if (!landlordWon && next.plays[state.landlord] === 1) spring = 'reverse';
  return { state: next, result: settle(next, landlordWon ? 'landlord' : 'farmers', seat, 'win', spring) };
}

export function forfeit(state, seat) {
  if (!state.landlord) return { reason: 'forfeit' };
  const landlordQuit = state.landlord === seat;
  return settle(state, landlordQuit ? 'farmers' : 'landlord', landlordQuit ? undefined : state.landlord, 'forfeit');
}

export function turnLimit(state) {
  return state.phase === 'bid' || state.offer ? 15_000 : 30_000;
}

export function botDelay(state) {
  if (state.phase === 'bid') return 1200 + randomInt(700);
  return 1300 + randomInt(800);
}

export function onTimeout(state) {
  if (state.offer) return closeOffer(state, 'expired');
  const seat = state.turn;
  if (state.phase === 'bid') return play(state, seat, { type: 'bid', points: 0 });
  if (state.trick) return play(state, seat, { type: 'pass' });
  const next = play(state, seat, { type: 'play', cards: [state.hands[seat].at(-1)] });
  return { ...next, state: { ...next.state, undo: null } };
}
