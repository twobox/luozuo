import test from 'node:test';
import assert from 'node:assert/strict';
import { compareHands, evaluateHand } from './cards.js';
import { createState, onTimeout, play, view } from './rules.js';
import { chooseZhajinhuaBotAction } from '../../bots/zhajinhua-local.js';

// Helper: rank 0..12 => '2'..'A', suit 0..3 => ♠ ♥ ♣ ♦
const card = (rank, suit) => rank * 4 + suit;

test('炸金花牌型大小顺序：豹子 > 顺金 > 金花 > 顺子 > 对子 > 散牌，A23 为最小顺子', () => {
  const leopard = [card(12, 0), card(12, 1), card(12, 2)];       // AAA
  const straightFlush = [card(12, 0), card(11, 0), card(10, 0)]; // ♠AKQ
  const flush = [card(12, 1), card(10, 1), card(7, 1)];          // ♥AQ9
  const straightAKQ = [card(12, 0), card(11, 1), card(10, 2)];   // AKQ
  const straight432 = [card(2, 0), card(1, 1), card(0, 2)];      // 432
  const straightA23 = [card(12, 0), card(1, 1), card(0, 2)];     // A23
  const pair = [card(11, 0), card(11, 1), card(0, 2)];           // KK2
  const high = [card(12, 0), card(10, 1), card(5, 2)];           // AQ7

  assert.equal(evaluateHand(leopard).name, '豹子');
  assert.equal(evaluateHand(straightFlush).name, '顺金');
  assert.equal(evaluateHand(flush).name, '金花');
  assert.equal(evaluateHand(straightAKQ).name, '顺子');
  assert.equal(evaluateHand(straightA23).name, '顺子');
  assert.equal(evaluateHand(pair).name, '对子');
  assert.equal(evaluateHand(high).name, '散牌');

  const ordered = [leopard, straightFlush, flush, straightAKQ, straight432, straightA23, pair, high];
  for (let i = 0; i < ordered.length - 1; i++) {
    assert.ok(compareHands(ordered[i], ordered[i + 1]) > 0, `expected index ${i} > ${i + 1}`);
  }
});

test('不同花色 235 吃豹子，但遇到其他牌型按普通散牌计算', () => {
  const special235 = [card(0, 0), card(1, 1), card(3, 2)]; // ♠2 ♥3 ♣5
  const flush235 = [card(0, 0), card(1, 0), card(3, 0)];   // ♠2 ♠3 ♠5 (金花)
  const leopard = [card(12, 0), card(12, 1), card(12, 2)]; // AAA
  const pair22 = [card(0, 0), card(0, 1), card(2, 2)];     // 224

  assert.ok(compareHands(special235, leopard) > 0);
  assert.ok(compareHands(leopard, special235) < 0);
  assert.ok(compareHands(special235, pair22) < 0);
  assert.ok(compareHands(flush235, leopard) < 0);
});

test('看牌后仅本人可见手牌、保持当前回合且跟注费用翻倍', () => {
  const deck = [
    card(12, 0), card(12, 1), card(12, 2), // seat1: AAA
    card(0, 0), card(1, 1), card(5, 2),    // seat2: 7-3-2
  ];
  let state = createState({ seatIds: ['seat1', 'seat2'], ante: 2, maxRounds: 5, deck });
  assert.equal(state.pot, 4);
  assert.equal(view(state, 'seat1', null).hands.seat1, null);

  const looked = play(state, 'seat1', { id: state.id, version: state.version, type: 'look' });
  assert.equal(looked.keepClock, true);
  assert.equal(looked.state.turn, 'seat1');
  assert.deepEqual(view(looked.state, 'seat1', null).hands.seat1, [card(12, 0), card(12, 1), card(12, 2)]);
  assert.equal(view(looked.state, 'seat2', null).hands.seat1, null);

  const called = play(looked.state, 'seat1', { id: looked.state.id, version: looked.state.version, type: 'call' });
  assert.equal(called.state.bets.seat1, 2 + 4); // ante 2 + seen call 4
  assert.equal(called.state.pot, 8);
  assert.equal(called.state.turn, 'seat2');
});

test('第 1 轮禁止比牌，第 2 轮比牌平局判发起方输，结算得分零和', () => {
  const deck = [
    card(12, 0), card(10, 1), card(5, 2), // seat1: AQ7
    card(12, 1), card(10, 2), card(5, 3), // seat2: AQ7 (same ranks)
  ];
  let state = createState({ seatIds: ['seat1', 'seat2'], ante: 1, maxRounds: 5, deck });
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version, type: 'compare', target: 'seat2' }));

  state = play(state, 'seat1', { id: state.id, version: state.version, type: 'call' }).state;
  state = play(state, 'seat2', { id: state.id, version: state.version, type: 'call' }).state;
  assert.equal(state.round, 2);
  assert.equal(state.turn, 'seat1');

  const compared = play(state, 'seat1', { id: state.id, version: state.version, type: 'compare', target: 'seat2' });
  assert.equal(compared.result.winner, 'seat2');
  assert.equal(compared.result.reason, 'compare');
  assert.equal(compared.result.scores.seat1 + compared.result.scores.seat2, 0);
  assert.ok(view(compared.state, 'seat1', compared.result).hands.seat2);
});

test('达到封顶轮数自动开牌比大小，超时自动弃牌', () => {
  const deck = [
    card(8, 0), card(8, 1), card(2, 2),   // seat1: 10-10-4 (对子)
    card(12, 0), card(11, 1), card(9, 2), // seat2: A-K-J (散牌)
  ];
  let state = createState({ seatIds: ['seat1', 'seat2'], ante: 1, maxRounds: 1, deck });
  state = play(state, 'seat1', { id: state.id, version: state.version, type: 'call' }).state;
  const showdown = play(state, 'seat2', { id: state.id, version: state.version, type: 'call' });
  assert.equal(showdown.result.reason, 'showdown');
  assert.equal(showdown.result.winner, 'seat1');
  assert.equal(showdown.result.winningHand, '对子');

  const timeoutState = createState({ seatIds: ['seat1', 'seat2'], ante: 1, maxRounds: 5, deck });
  const timedOut = onTimeout(timeoutState);
  assert.equal(timedOut.result.reason, 'fold');
  assert.equal(timedOut.result.winner, 'seat2');
  assert.equal(view(timedOut.state, 'seat1', timedOut.result).hands.seat2, null);
});

test('拒绝抢回合、版本冲突、重复看牌和非法加注档位', () => {
  const state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], ante: 1, maxRounds: 5 });
  assert.throws(() => play(state, 'seat2', { id: state.id, version: state.version, type: 'call' }));
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version + 1, type: 'call' }));
  assert.throws(() => play(state, 'seat1', { id: 'wrong-id', version: state.version, type: 'call' }));
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version, type: 'raise', unit: 99 }));

  const looked = play(state, 'seat1', { id: state.id, version: state.version, type: 'look' }).state;
  assert.throws(() => play(looked, 'seat1', { id: looked.id, version: looked.version, type: 'look' }));
});

test('炸金花机器人动作经过规则校验并能正常推进整局', () => {
  for (const difficulty of ['easy', 'standard', 'hard']) {
    let state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], ante: 1, maxRounds: 5 });
    let result = null;
    for (let step = 0; step < 60 && !result; step++) {
      const seat = state.turn;
      const playerView = view(state, seat, null);
      const action = chooseZhajinhuaBotAction({ seat, view: playerView, difficulty });
      const next = play(state, seat, action);
      state = next.state;
      result = next.result;
    }
    assert.ok(result, `expected match to finish for difficulty ${difficulty}`);
    assert.ok(result.winner);
  }
});
