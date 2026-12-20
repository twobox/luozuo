import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, deck, suggestPlays } from './cards.js';
import { createState, forfeit, onTimeout, play, requestForfeit, turnLimit, view } from './rules.js';
import { chooseDoudizhuBotAction } from '../../bots/doudizhu-local.js';

function cards(...ranks) {
  const used = {};
  return ranks.map(rank => {
    const offset = used[rank] ?? 0;
    used[rank] = offset + 1;
    return rank <= 15 ? (rank - 3) * 4 + offset : 52 + rank - 16;
  });
}

test('牌型覆盖基本牌、连牌、飞机、四带二和炸弹', () => {
  const examples = {
    single: [15], pair: [15, 15], triple: [3, 3, 3],
    tripleSingle: [3, 3, 3, 16], triplePair: [3, 3, 3, 15, 15],
    straight: [10, 11, 12, 13, 14], consecutivePairs: [3, 3, 4, 4, 5, 5],
    plane: [3, 3, 3, 4, 4, 4], planeSingles: [3, 3, 3, 4, 4, 4, 5, 5],
    planePairs: [3, 3, 3, 4, 4, 4, 5, 5, 6, 6],
    fourSingles: [3, 3, 3, 3, 4, 4], fourPairs: [3, 3, 3, 3, 4, 4, 5, 5],
    bomb: [3, 3, 3, 3], rocket: [16, 17],
  };
  for (const [kind, ranks] of Object.entries(examples)) assert.equal(classify(cards(...ranks)).combo?.kind, kind);
  for (const ranks of [
    [11, 12, 13, 14, 15], [13, 13, 14, 14, 15, 15], [14, 14, 14, 15, 15, 15],
    [3, 3, 3, 3, 4, 4, 4, 4], [3, 3, 3, 3, 4, 4, 4, 5],
  ]) assert.equal(classify(cards(...ranks)).combo, undefined);
});

test('跟牌比较张数和主要点数，提示包括炸弹兜底', () => {
  const target = classify(cards(3, 3, 3, 5, 5)).combo;
  const hand = cards(4, 4, 4, 6, 6, 6, 6, 16, 17);
  assert.deepEqual(suggestPlays(hand, target).map(move => classify(move, target).combo.kind),
    ['triplePair', 'triplePair', 'bomb', 'rocket']);
  assert.equal(classify(cards(3, 3, 3, 15, 15), target).allowed, false);
  const longStraight = classify(cards(3, 4, 5, 6, 7, 8)).combo;
  assert.equal(classify(cards(8, 9, 10, 11, 12), longStraight).allowed, false);
  assert.equal(suggestPlays(hand, classify(cards(16, 17)).combo).length, 0);
  const ambiguous = cards(4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7);
  const lowerPlane = classify(cards(3, 3, 3, 4, 4, 4, 5, 5, 5, 9, 10, 11)).combo;
  assert.equal(classify(ambiguous).combo.kind, 'plane');
  assert.equal(classify(ambiguous, lowerPlane).combo.kind, 'planeSingles');
});

test('54 张牌各出现一次，只有本人能看到手牌，底牌在定地主后公开', () => {
  const dealt = createState('seat1');
  assert.deepEqual([...Object.values(dealt.hands).flat(), ...dealt.bottom].sort((a, b) => a - b), deck);
  assert.deepEqual(view(dealt, undefined).hand, []);
  assert.deepEqual(view(dealt, 'seat2').hand, dealt.hands.seat2);
  assert.equal(view(dealt, 'seat2').bottom, null);
  assert.equal(view(dealt, 'seat2').remainingHands, null);
  const landlord = play(dealt, 'seat1', { type: 'bid', points: 3 }).state;
  assert.equal(landlord.turn, 'seat1');
  assert.deepEqual(view(landlord).counts, { seat1: 20, seat2: 17, seat3: 17 });
  assert.deepEqual(view(landlord).bottom, dealt.bottom);
  assert.equal(view(landlord, 'seat2').hand.length, 17);
});

test('叫分必须递增，三家不叫轮换首叫，领出不能跳过', () => {
  let state = createState('seat1');
  for (let i = 0; i < 3; i++) state = onTimeout(state).state;
  assert.equal(state.turn, 'seat2');
  assert.equal(state.deal, 2);
  state = play(state, 'seat2', { type: 'bid', points: 2 }).state;
  assert.throws(() => play(state, 'seat1', { type: 'bid', points: 3 }), /还没轮到你/);
  assert.throws(() => play(state, 'seat3', { type: 'bid', points: 2 }), /更高的分数/);
  state = onTimeout(onTimeout(state).state).state;
  assert.equal(state.landlord, 'seat2');
  assert.throws(() => play(state, 'seat2', { type: 'pass' }), /领出/);
  const foreign = state.hands.seat1[0];
  assert.throws(() => play(state, 'seat2', { type: 'play', cards: [foreign] }), /手中的牌/);
  const own = state.hands.seat2.at(-1);
  assert.throws(() => play(state, 'seat2', { type: 'play', cards: [own, own] }), /手中的牌/);
  state = onTimeout(state).state;
  assert.deepEqual(state.trick.cards, [own]);
  state = onTimeout(onTimeout(state).state).state;
  assert.equal(state.trick, null);
  assert.equal(state.turn, 'seat2');
});

test('炸弹、春天和反春翻倍，两位农民共同得分', () => {
  const initial = createState('seat1');
  assert.deepEqual(forfeit(initial, 'seat2'), { reason: 'forfeit' });
  const landlord = play(initial, 'seat1', { type: 'bid', points: 3 }).state;
  const bomb = cards(3, 3, 3, 3);
  let win = play({ ...landlord, hands: { ...landlord.hands, seat1: bomb } }, 'seat1', { type: 'play', cards: bomb });
  assert.equal(win.result.spring, 'spring');
  assert.deepEqual(win.result.scores, { seat1: 24, seat2: -12, seat3: -12 });
  assert.equal(view(win.state, undefined, win.result).remainingHands, win.state.hands);
  const firstPlay = onTimeout(landlord).state;
  win = play({ ...firstPlay, hands: { ...firstPlay.hands, seat2: [52, 53] } }, 'seat2', { type: 'play', cards: [52, 53] });
  assert.equal(win.result.spring, 'reverse');
  assert.equal(win.result.winningSide, 'farmers');
  assert.deepEqual(win.result.scores, { seat1: -24, seat2: 12, seat3: 12 });
  assert.equal(forfeit(landlord, 'seat1').winningSide, 'farmers');
  assert.equal(forfeit(landlord, 'seat2').winningSide, 'landlord');
});

test('两名玩家同意后，悔棋恢复原手牌、桌面、轮次、倍数和出牌次数', () => {
  const landlord = play(createState('seat1'), 'seat1', { type: 'bid', points: 3 }).state;
  const before = {
    ...landlord,
    hands: { seat1: cards(3, 4), seat2: cards(5, 5, 5, 5, 6), seat3: cards(7) },
  };
  const led = play(before, 'seat1', { type: 'play', cards: cards(3) }).state;
  const bomb = play(led, 'seat2', { type: 'play', cards: cards(5, 5, 5, 5) }).state;
  assert.equal(bomb.bombs, 1);
  const offered = play(bomb, 'seat2', { type: 'undo' }).state;
  assert.equal(turnLimit(offered), 15_000);
  assert.deepEqual(view(offered, undefined).hand, []);
  assert.equal(view(offered, 'seat3').undoFrom, 'seat2');
  assert.equal(Object.hasOwn(view(offered), 'undo'), false);
  assert.throws(() => play(offered, 'seat2', { type: 'accept' }), /其他玩家/);
  assert.throws(() => play(offered, 'seat3', { type: 'pass' }), /先处理/);
  const firstVote = play(offered, 'seat1', { type: 'accept' });
  assert.equal(firstVote.keepClock, true);
  assert.deepEqual(firstVote.state.hands, bomb.hands);
  assert.throws(() => play(firstVote.state, 'seat1', { type: 'accept' }), /已经同意/);
  const restored = play(firstVote.state, 'seat3', { type: 'accept' }).state;
  assert.deepEqual(restored, { ...led, undo: null, notice: 'accept' });
});

test('悔棋拒绝、撤回或超时后，下家继续行动且同一手不能再次申请', () => {
  const landlord = play(createState('seat1'), 'seat1', { type: 'bid', points: 3 }).state;
  const played = play(landlord, 'seat1', { type: 'play', cards: [landlord.hands.seat1.at(-1)] }).state;
  assert.throws(() => play(played, 'seat2', { type: 'undo' }), /没有可悔/);
  const offer = play(played, 'seat1', { type: 'undo' }).state;
  assert.throws(() => play(offer, 'seat2', { type: 'cancel' }), /只有发起者/);
  for (const [notice, result] of [
    ['decline', play(offer, 'seat3', { type: 'decline' })],
    ['cancel', play(offer, 'seat1', { type: 'cancel' })],
    ['expired', onTimeout(offer)],
  ]) {
    assert.deepEqual(result.state, { ...played, undo: null, notice });
    assert.equal(turnLimit(result.state), 30_000);
    assert.throws(() => play(result.state, 'seat1', { type: 'undo' }), /没有可悔/);
  }
  const passed = play(played, 'seat2', { type: 'pass' }).state;
  assert.throws(() => play(passed, 'seat1', { type: 'undo' }), /没有可悔/);
  assert.equal(onTimeout(landlord).state.undo, null);
});

test('斗地主机器人动作经过规则校验并能正常完成整局', () => {
  for (const difficulty of ['easy', 'standard', 'hard']) {
    let state = createState('seat1');
    let result = null;
    for (let step = 0; step < 260 && !result; step++) {
      const seat = state.turn;
      const playerView = view(state, seat, null);
      const action = chooseDoudizhuBotAction({ seat, view: playerView, difficulty });
      const next = play(state, seat, action);
      state = next.state;
      result = next.result;
    }
    assert.ok(result, `expected doudizhu bot match to finish for ${difficulty}`);
    assert.ok(result.winningSide === 'landlord' || result.winningSide === 'farmers');
  }
});

test('地主可直接认输，双真人农民认输需两人同意，且桌面保留人数-1家出牌', () => {
  const landlord = play(createState('seat1'), 'seat1', { type: 'bid', points: 3 }).state;
  const fakeHumanRoom = {
    seats: [
      { id: 'seat1', playerId: 'p1' },
      { id: 'seat2', playerId: 'p2' },
      { id: 'seat3', playerId: 'p3' },
    ],
    members: new Map([
      ['p1', { id: 'p1', bot: false }],
      ['p2', { id: 'p2', bot: false }],
      ['p3', { id: 'p3', bot: false }],
    ]),
  };
  assert.equal(requestForfeit(landlord, 'seat1', fakeHumanRoom), null);
  const req = requestForfeit(landlord, 'seat2', fakeHumanRoom);
  assert.deepEqual(req.state.surrender, { from: 'seat2', target: 'seat3' });
  const declined = play(req.state, 'seat3', { type: 'surrender_decline' }).state;
  assert.equal(declined.surrender, null);
  assert.equal(declined.notice, 'surrender_decline');
  const accepted = play(req.state, 'seat3', { type: 'surrender_accept' });
  assert.equal(accepted.result.winningSide, 'landlord');
  assert.equal(accepted.result.reason, 'forfeit');

  const s1 = play(landlord, 'seat1', { type: 'play', cards: [landlord.hands.seat1.at(-1)] }).state;
  const s2 = play(s1, 'seat2', { type: 'pass' }).state;
  assert.equal(s2.actions.seat1.type, 'play');
  assert.equal(s2.actions.seat1.cards.length, 1);
  assert.equal(s2.actions.seat2.type, 'pass');
  assert.equal(s2.actions.seat3, undefined);
});
