import { randomInt } from 'node:crypto';
import { classify, deck, sortCards } from './cards.js';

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
  };
}

export function view(state, seat, result) {
  const { deal, phase, turn, bids, highest, landlord, trick, passes, actions, bombs } = state;
  return {
    deal, phase, turn: result ? null : turn, bids, highest, landlord, trick, passes, actions, bombs,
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

function settle(state, winningSide, winner, reason, spring = null) {
  const multiplier = 2 ** (state.bombs + Number(Boolean(spring)));
  const stake = state.highest.points * multiplier;
  const sign = winningSide === 'landlord' ? 1 : -1;
  const scores = Object.fromEntries(seatIds.map(seat => [
    seat, seat === state.landlord ? 2 * stake * sign : -stake * sign,
  ]));
  return { winningSide, winner, reason, scores, spring, multiplier };
}

export function play(state, seat, action) {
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
    return { state: { ...state, turn, actions, passes, trick: passes === 2 ? null : state.trick } };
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
  const trick = { seat, cards: sortCards(cards), combo };
  const next = {
    ...state, turn: left.length ? turn : null, trick, passes: 0,
    actions: { [seat]: { type: 'play' } },
    hands: { ...state.hands, [seat]: left },
    plays: { ...state.plays, [seat]: state.plays[seat] + 1 },
    bombs: state.bombs + Number(combo.kind === 'bomb' || combo.kind === 'rocket'),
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
  return state.phase === 'bid' ? 15_000 : 30_000;
}

export function onTimeout(state) {
  const seat = state.turn;
  if (state.phase === 'bid') return play(state, seat, { type: 'bid', points: 0 });
  if (state.trick) return play(state, seat, { type: 'pass' });
  return play(state, seat, { type: 'play', cards: [state.hands[seat].at(-1)] });
}
