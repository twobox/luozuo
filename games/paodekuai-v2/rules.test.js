import test from 'node:test';
import assert from 'node:assert/strict';
import { beats, interpretations } from './cards.js';
import { createState, play, view } from './rules.js';
import { paodekuaiActionSpeech } from './sounds.js';
import { choosePaodekuaiV2BotAction } from '../../bots/paodekuai-v2-local.js';

// rank 3..15 => (rank - 3) * 4 + suit; 52=小王, 53=大王
const card = (r, suit = 0) => (r - 3) * 4 + suit;
const smallJoker = 52;
const bigJoker = 53;

test('首轮由玩家依次抽牌亮牌定庄，所有人亮牌后庄家摸 6 张、其他人摸 5 张，次轮沿用胜者坐庄', () => {
  // drawPool: index0=5, index1=2(最大), index2=10
  const drawDeck = [card(5, 0), card(15, 0), card(10, 0), card(6, 0), card(7, 0), card(8, 0)];
  let state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], drawDeck });
  assert.equal(state.phase, 'draw');
  assert.equal(state.banker, null);
  assert.equal(state.turn, 'seat1');
  // 未抽的暗牌在 view 中不可见
  assert.ok(view(state, 'seat1', null).drawPool.every(c => c === null));

  state = play(state, 'seat1', { id: state.id, version: state.version, type: 'draw', index: 0 }).state;
  assert.equal(state.phase, 'draw');
  assert.equal(view(state, 'seat2', null).drawPool[0], card(5, 0));
  assert.equal(view(state, 'seat2', null).drawPool[1], null);

  state = play(state, 'seat2', { id: state.id, version: state.version, type: 'draw', index: 1 }).state;
  assert.equal(state.phase, 'draw');
  assert.equal(state.turn, 'seat3');

  state = play(state, 'seat3', { id: state.id, version: state.version, type: 'draw', index: 2 }).state;
  assert.equal(state.phase, 'play');
  assert.equal(state.banker, 'seat2');
  assert.equal(state.turn, 'seat2');
  assert.equal(state.hands.seat2.length, 6);
  assert.equal(state.hands.seat1.length, 5);
  assert.equal(state.hands.seat3.length, 5);
  assert.equal(state.stock.length, 54 - 16);

  // 同房间下一局直接由上局胜者坐庄，不再抽牌
  const rematch = createState({ seatIds: ['seat1', 'seat2', 'seat3'], previousWinner: 'seat3' });
  assert.equal(rematch.phase, 'play');
  assert.equal(rematch.banker, 'seat3');
  assert.equal(rematch.hands.seat3.length, 6);
});

test('严格紧邻跟牌：3 只能 4/2/炸弹吃，5 只能 6/2/炸弹吃，2 吃任意单牌，3/4/5张炸弹逐级压制', () => {
  const s3 = interpretations([card(3)])[0];
  const s4 = interpretations([card(4)])[0];
  const s5 = interpretations([card(5)])[0];
  const s6 = interpretations([card(6)])[0];
  const s2 = interpretations([card(15)])[0];
  const b3 = interpretations([card(7, 0), card(7, 1), card(7, 2)])[0];
  const b4 = interpretations([card(4, 0), card(4, 1), card(4, 2), card(4, 3)])[0];
  const b5 = interpretations([card(3, 0), card(3, 1), card(3, 2), card(3, 3), smallJoker])[0];

  assert.equal(beats(s4, s3), true);
  assert.equal(beats(s5, s3), false); // 5 不能吃 3
  assert.equal(beats(s2, s3), true);  // 2 可以吃任意单牌
  assert.equal(beats(s2, s5), true);
  assert.equal(beats(s6, s5), true);
  assert.equal(beats(b3, s2), true);  // 3 炸吃 2
  assert.equal(beats(b4, b3), true);  // 4 炸吃 3 炸
  assert.equal(beats(b5, b4), true);  // 5 炸吃 4 炸
});

test('顺子 3-4-5 必须 4-5-6 或炸弹吃，癞子 4-5-王 提供 345 和 456 两种选择', () => {
  const options = interpretations([card(4), card(5), smallJoker]);
  const labels = options.map(o => o.label);
  assert.ok(labels.includes('顺子 3-4-5'));
  assert.ok(labels.includes('顺子 4-5-6'));

  const str345 = options.find(o => o.low === 3);
  const str456 = options.find(o => o.low === 4);
  const str567 = interpretations([card(5), card(6), card(7)])[0];

  assert.equal(beats(str456, str345), true);
  assert.equal(beats(str567, str345), false); // 567 不能直接吃 345
  assert.equal(interpretations([smallJoker]).length, 0); // 大小王不能单独出
  assert.equal(interpretations([smallJoker, bigJoker]).length, 0);
});

test('所有出牌都按具体牌型播报语音，不使用管上', () => {
  const dealDeck = [
    card(3, 0), card(4, 0), card(5, 0), card(6, 0), card(7, 0), card(8, 0), // seat1 (6)
    card(4, 1), card(15, 1), card(9, 0), card(10, 0), card(11, 0),          // seat2 (5)
    ...Array.from({ length: 43 }, () => card(12, 0)),
  ];
  const s0 = createState({ seatIds: ['seat1', 'seat2'], previousWinner: 'seat1', dealDeck });
  const p1 = play(s0, 'seat1', { id: s0.id, version: s0.version, type: 'play', cards: [card(3, 0)] });
  const sp1 = paodekuaiActionSpeech(p1.state, s0);
  assert.equal(sp1.voice, '/voices/doudizhu/single-3.mp3');

  const p2 = play(p1.state, 'seat2', { id: p1.state.id, version: p1.state.version, type: 'play', cards: [card(4, 1)] });
  const sp2 = paodekuaiActionSpeech(p2.state, p1.state);
  assert.equal(sp2.voice, '/voices/doudizhu/single-4.mp3'); // 跟牌也报具体牌，不报管上
});

test('跑得快机器人动作经过规则校验并能完成整局且零和计分', () => {
  for (const difficulty of ['easy', 'standard', 'hard']) {
    let state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], base: 2 });
    let result = null;
    for (let step = 0; step < 300 && !result; step++) {
      const seat = state.turn;
      const playerView = view(state, seat, null);
      const action = choosePaodekuaiV2BotAction({ seat, view: playerView, difficulty });
      const next = play(state, seat, action);
      state = next.state;
      result = next.result;
    }
    assert.ok(result, `expected paodekuai bot match to finish for ${difficulty}`);
    const sum = Object.values(result.scores).reduce((acc, v) => acc + v, 0);
    assert.equal(sum, 0);
  }
});

test('V2 机器人跟牌优先使用更小的合法牌，保留 2 和炸弹', () => {
  const target = interpretations([card(3)])[0];
  const viewState = {
    id: 'v2-bot-follow',
    version: 4,
    phase: 'play',
    hand: [card(4), card(15)],
    trick: { seat: 'seat1', cards: [card(3)], combo: target },
    counts: { seat1: 3, seat2: 2, seat3: 4 },
  };
  const action = choosePaodekuaiV2BotAction({ seat: 'seat2', view: viewState, difficulty: 'standard' });
  assert.equal(action.type, 'play');
  assert.deepEqual(action.cards, [card(4)]);
});
