import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareEvaluated, evaluateBestHand } from './cards.js';
import { createState, play, view } from './rules.js';
import { chooseTexasHoldemBotAction } from '../../bots/texas-holdem-local.js';

// suit: 0=♠, 1=♥, 2=♣, 3=♦; rank: 2..14
const c = (suit, rank) => suit * 13 + (rank - 2);

test('德州扑克牌型大小严格排序：皇家同花顺 > 同花顺 > 四条 > 葫芦 > 同花 > 顺子 > 三条 > 两对 > 一对 > 高牌', () => {
  const hands = [
    evaluateBestHand([c(0, 14), c(1, 11), c(2, 9), c(3, 6), c(0, 3)]), // 高牌
    evaluateBestHand([c(0, 10), c(1, 10), c(2, 14), c(3, 8), c(0, 3)]), // 一对
    evaluateBestHand([c(0, 13), c(1, 13), c(2, 7), c(3, 7), c(0, 14)]), // 两对
    evaluateBestHand([c(0, 9), c(1, 9), c(2, 9), c(3, 14), c(0, 4)]), // 三条
    evaluateBestHand([c(0, 14), c(1, 2), c(2, 3), c(3, 4), c(0, 5)]), // A2345 最小顺子
    evaluateBestHand([c(0, 6), c(1, 7), c(2, 8), c(3, 9), c(0, 10)]), // 普通顺子
    evaluateBestHand([c(1, 2), c(1, 5), c(1, 9), c(1, 12), c(1, 14)]), // 同花
    evaluateBestHand([c(0, 11), c(1, 11), c(2, 11), c(3, 5), c(0, 5)]), // 葫芦
    evaluateBestHand([c(0, 8), c(1, 8), c(2, 8), c(3, 8), c(0, 14)]), // 四条
    evaluateBestHand([c(2, 5), c(2, 6), c(2, 7), c(2, 8), c(2, 9)]), // 同花顺
    evaluateBestHand([c(0, 10), c(0, 11), c(0, 12), c(0, 13), c(0, 14)]), // 皇家同花顺
  ];

  for (let i = 0; i < hands.length - 1; i += 1) {
    assert.ok(compareEvaluated(hands[i + 1], hands[i]) > 0, `${hands[i + 1].name} 应大于 ${hands[i].name}`);
  }
  assert.equal(hands.at(-1).name, '皇家同花顺');
});

test('德州扑克：盲注、隐私视图、全员弃牌提前获胜与零和结算', () => {
  let state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], settings: { players: 3, smallBlind: 5, startingStack: 500 }, dealerIndex: 0 });
  assert.equal(state.dealer, 'seat1');
  assert.equal(state.sbSeat, 'seat2');
  assert.equal(state.bbSeat, 'seat3');
  assert.equal(state.turn, 'seat1'); // 3人局翻前庄家（UTG）先行动
  assert.equal(state.pot, 15);

  // 隐私检查：seat1 看不到 seat2/seat3 底牌
  const v1 = view(state, 'seat1', null);
  assert.equal(v1.holes.seat1.length, 2);
  assert.equal(v1.holes.seat2, null);
  assert.equal(v1.holes.seat3, null);

  // seat1 弃牌 -> seat2 弃牌 -> seat3 直接赢得底池 15
  state = play(state, 'seat1', { type: 'fold', version: state.version }).state;
  const end = play(state, 'seat2', { type: 'fold', version: state.version });
  assert.ok(end.result);
  assert.equal(end.result.winner, 'seat3');
  assert.equal(end.result.reason, 'fold');
  assert.deepEqual(end.result.scores, { seat1: 0, seat2: -5, seat3: 5 });

  // 弃牌获胜不公开赢家底牌
  const endView = view(end.state, 'seat1', end.result);
  assert.equal(endView.holes.seat3, null);
});

test('德州扑克：全下自动发完五张公共牌摊牌且三至六机器人完整对局零和', () => {
  for (const playerCount of [2, 4, 6]) {
    let state = createState({ settings: { players: playerCount, smallBlind: 5, startingStack: 500 } });
    let result = null;
    let steps = 0;
    while (!result && steps < 120) {
      steps += 1;
      const seat = state.turn;
      assert.ok(seat);
      const v = view(state, seat, null);
      const action = chooseTexasHoldemBotAction({ seat, difficulty: 'standard', view: v });
      assert.ok(action);
      const next = play(state, seat, action);
      state = next.state;
      result = next.result ?? null;
    }
    assert.ok(result, `${playerCount} 人局应在 120 步内结束`);
    const sum = Object.values(result.scores).reduce((a, b) => a + b, 0);
    assert.equal(sum, 0, `${playerCount} 人局结算必须严格零和`);
  }
});
