import test from 'node:test';
import assert from 'node:assert/strict';
import { compareHands, evaluateHand } from './cards.js';
import { createState, onTimeout, play, view } from './rules.js';
import { chooseNiuniuBotAction } from '../../bots/niuniu-local.js';

// rank 0..12 => A, 2, ..., 10, J, Q, K; suit 0..3 => ♠ ♥ ♣ ♦
const card = (rank, suit) => rank * 4 + suit;

test('牛牛牌型判定与大小顺序：五小牛 > 炸弹牛 > 五花牛 > 牛牛 > 牛九 > 无牛', () => {
  const fiveSmall = [card(0, 0), card(0, 1), card(1, 0), card(1, 1), card(2, 0)];       // A,A,2,2,3 (sum 9)
  const bomb = [card(7, 0), card(7, 1), card(7, 2), card(7, 3), card(0, 0)];            // 8,8,8,8,A
  const fiveFlower = [card(12, 0), card(11, 1), card(10, 2), card(12, 1), card(11, 0)]; // K,Q,J,K,Q
  const niuniu = [card(9, 0), card(10, 1), card(11, 2), card(5, 0), card(3, 1)];        // 10,J,Q + 6,4
  const niu9 = [card(9, 0), card(10, 1), card(11, 2), card(5, 0), card(2, 1)];          // 10,J,Q + 6,3
  const noNiu = [card(0, 0), card(1, 1), card(2, 2), card(3, 3), card(10, 0)];          // A,2,3,4,J

  assert.equal(evaluateHand(fiveSmall).name, '五小牛');
  assert.equal(evaluateHand(fiveSmall).multiplier, 5);
  assert.equal(evaluateHand(bomb).name, '炸弹牛');
  assert.equal(evaluateHand(bomb).multiplier, 4);
  assert.equal(evaluateHand(fiveFlower).name, '五花牛');
  assert.equal(evaluateHand(fiveFlower).multiplier, 4);
  assert.equal(evaluateHand(niuniu).name, '牛牛');
  assert.equal(evaluateHand(niuniu).multiplier, 3);
  assert.equal(evaluateHand(niu9).name, '牛九');
  assert.equal(evaluateHand(niu9).multiplier, 2);
  assert.equal(evaluateHand(noNiu).name, '无牛');
  assert.equal(evaluateHand(noNiu).multiplier, 1);

  const ordered = [fiveSmall, bomb, fiveFlower, niuniu, niu9, noNiu];
  for (let i = 0; i < ordered.length - 1; i++) {
    assert.ok(compareHands(ordered[i], ordered[i + 1]) > 0);
  }
});

test('抢庄与下注阶段仅可见本人前 4 张牌，亮牌后公开并零和结算', () => {
  const deck = [
    card(9, 0), card(10, 1), card(11, 2), card(5, 0), card(3, 1), // seat1: 牛牛 (3倍)
    card(9, 1), card(10, 2), card(11, 3), card(5, 1), card(2, 0), // seat2: 牛九 (2倍)
  ];
  let state = createState({ seatIds: ['seat1', 'seat2'], base: 2, deck, bankerPick: 'seat1' });

  const v1 = view(state, 'seat1', null);
  assert.equal(v1.hands.seat1.filter(c => c !== null).length, 4);
  assert.equal(v1.hands.seat1[4], null);
  assert.deepEqual(v1.hands.seat2, [null, null, null, null, null]);

  // 抢庄阶段
  state = play(state, 'seat1', { id: state.id, version: state.version, type: 'rob', multiplier: 2 }).state;
  state = play(state, 'seat2', { id: state.id, version: state.version, type: 'rob', multiplier: 1 }).state;
  assert.equal(state.phase, 'bet');
  assert.equal(state.banker, 'seat1');
  assert.equal(state.bankerMultiplier, 2);
  assert.equal(state.turn, 'seat2');

  // 下注阶段
  state = play(state, 'seat2', { id: state.id, version: state.version, type: 'bet', multiplier: 3 }).state;
  assert.equal(state.phase, 'reveal');
  assert.equal(view(state, 'seat2', null).hands.seat2.filter(c => c !== null).length, 5);
  assert.equal(view(state, 'seat2', null).handInfo.seat2.name, '牛九');

  // 亮牌阶段
  state = play(state, 'seat2', { id: state.id, version: state.version, type: 'reveal' }).state;
  assert.equal(view(state, 'seat1', null).handInfo.seat2.name, '牛九');
  const finished = play(state, 'seat1', { id: state.id, version: state.version, type: 'reveal' });
  assert.ok(finished.result);
  assert.equal(finished.result.winner, 'seat1');
  // base(2) * bankerMul(2) * betMul(3) * niuniu(3) = 36
  assert.equal(finished.result.scores.seat1, 36);
  assert.equal(finished.result.scores.seat2, -36);
});

test('拒绝非法阶段操作、版本冲突，超时按阶段自动执行安全动作', () => {
  let state = createState({ seatIds: ['seat1', 'seat2'], base: 1, bankerPick: 'seat1' });
  assert.throws(() => play(state, 'seat2', { id: state.id, version: state.version, type: 'rob', multiplier: 1 }));
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version + 1, type: 'rob', multiplier: 1 }));
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version, type: 'bet', multiplier: 1 }));
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version, type: 'rob', multiplier: 9 }));

  // 连续超时推进：rob -> rob -> bet -> reveal -> reveal -> 结算
  let result = null;
  for (let step = 0; step < 10 && !result; step++) {
    const next = onTimeout(state);
    state = next.state;
    result = next.result;
  }
  assert.ok(result);
  assert.equal(result.reason, 'showdown');
  assert.equal(result.scores.seat1 + result.scores.seat2, 0);
});

test('牛牛机器人动作经过规则校验并能正常推进整局', () => {
  for (const difficulty of ['easy', 'standard', 'hard']) {
    let state = createState({ seatIds: ['seat1', 'seat2', 'seat3', 'seat4'], base: 1 });
    let result = null;
    for (let step = 0; step < 25 && !result; step++) {
      const seat = state.turn;
      const playerView = view(state, seat, null);
      const action = chooseNiuniuBotAction({ seat, view: playerView, difficulty });
      const next = play(state, seat, action);
      state = next.state;
      result = next.result;
    }
    assert.ok(result, `expected niuniu match to finish for difficulty ${difficulty}`);
    const total = Object.values(result.scores).reduce((sum, value) => sum + value, 0);
    assert.equal(total, 0);
  }
});
