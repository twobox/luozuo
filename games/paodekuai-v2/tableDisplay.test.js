import test from 'node:test';
import assert from 'node:assert/strict';
import * as original from '../paodekuai/rules.js';
import { createState, play, view } from './rules.js';
import { choosePaodekuaiV2BotAction } from '../../bots/paodekuai-v2-local.js';
const card = (rank, suit = 0) => (rank - 3) * 4 + suit;

test('本轮座位展示独立保留，轮到某人不会清空，随后不出覆盖出牌，新领牌才清场', () => {
  const deck = [
    card(3), card(7), card(8), card(9), card(10), card(11),
    card(4), card(6), card(8, 1), card(9, 1), card(10, 1),
    card(5), card(6, 1), card(7, 1), card(8, 2), card(9, 2),
  ];
  const dealDeck = [...deck, ...Array.from({ length: 54 }, (_, i) => i).filter(i => !deck.includes(i))];
  let state = createState({ seatIds: ['seat1','seat2','seat3'], previousWinner: 'seat1', dealDeck });
  const move = (seat, action) => { state = play(state, seat, { id: state.id, version: state.version, ...action }).state; };
  move('seat1', { type: 'play', cards: [card(3)] });
  move('seat2', { type: 'play', cards: [card(4)] });
  move('seat3', { type: 'pass' });
  assert.equal(state.turn, 'seat1');
  assert.equal(state.actions.seat1, undefined); // original transient rule data
  assert.deepEqual(state.tableDisplay.actions.seat1.cards, [card(3)]);
  assert.deepEqual(state.tableDisplay.actions.seat2.cards, [card(4)]);
  assert.equal(state.tableDisplay.actions.seat3.type, 'pass');
  move('seat1', { type: 'pass' });
  assert.equal(state.trick, null);
  assert.equal(state.tableDisplay.completed.drewSeat, 'seat2');
  assert.deepEqual(state.tableDisplay.completed.trick.cards, [card(4)]);
  assert.deepEqual(state.tableDisplay.actions.seat1, { type: 'pass' });
  const reconnect = view(state, 'seat3', null);
  assert.deepEqual(reconnect.tableDisplay, state.tableDisplay);
  assert.equal(reconnect.hands, undefined);
  assert.equal(reconnect.stock, undefined);
  assert.equal(reconnect.remainingHands, null);
  move('seat2', { type: 'play', cards: [card(6)] });
  assert.equal(state.tableDisplay.completed, null);
  assert.deepEqual(Object.keys(state.tableDisplay.actions), ['seat2']);
});

function gameOnly(state) {
  const { id, tableDisplay, ...rest } = state;
  return rest;
}

test('2–6 人首局抽牌、每个出牌/不出动作、摸牌、结算、再开局与原版一致', () => {
  const drawDeck = Array.from({ length: 54 }, (_, i) => (i * 11) % 54);
  const dealDeck = Array.from({ length: 54 }, (_, i) => (i * 7) % 54);
  for (let count = 2; count <= 6; count++) {
    const seatIds = Array.from({ length: count }, (_, i) => 'seat' + (i + 1));
    let a = createState({ seatIds, base: 2, drawDeck, dealDeck });
    let b = original.createState({ seatIds, base: 2, drawDeck, dealDeck });
    assert.deepEqual(gameOnly(a), gameOnly(b));
    let result;
    for (let i = 0; i < 300 && !result; i++) {
      const seat = a.turn;
      const action = choosePaodekuaiV2BotAction({ seat, view: view(a, seat, null), difficulty: 'standard' });
      const nextA = play(a, seat, { ...action, id: a.id, version: a.version });
      const nextB = original.play(b, seat, { ...action, id: b.id, version: b.version });
      a = nextA.state; b = nextB.state; result = nextA.result;
      assert.deepEqual(gameOnly(a), gameOnly(b));
      assert.deepEqual(result, nextB.result);
    }
    assert.ok(result, count + ' player game finished');
    const previousWinner = result.winner;
    assert.deepEqual(gameOnly(createState({ seatIds, previousWinner, dealDeck })),
      gameOnly(original.createState({ seatIds, previousWinner, dealDeck })));
  }
});
