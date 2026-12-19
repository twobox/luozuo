import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeDownJing,
  countUpJingScore,
  evaluateHu,
  getChiOptions,
  nextKind,
  settleRound,
  tileKind,
} from './tiles.js';
import { SEA_BOTTOM, createState, play, view } from './rules.js';
import { chooseFengxinMahjongBotAction } from '../../bots/fengxin-mahjong-local.js';

const t = (...codes) => codes.map((c, i) => `${c}#${i}`);

test('奉新麻将：字可成顺（风牌任意三不同、中发白）与正副精循环规则', () => {
  assert.equal(nextKind(tileKind('w1#0')), tileKind('w2#0'));
  assert.equal(nextKind(tileKind('w9#0')), tileKind('w1#0'));
  assert.equal(nextKind(tileKind('f4#0')), tileKind('f1#0'));
  assert.equal(nextKind(tileKind('z3#0')), tileKind('z1#0'));

  // 吃风牌：手牌有南、西、北，上家打出东 -> 3 种风顺吃法
  const chiWinds = getChiOptions(t('f2', 'f3', 'f4'), 'f1#3');
  assert.equal(chiWinds.length, 3);

  // 吃箭牌：手牌有发、白，上家打出中 -> 中发白
  const chiDragons = getChiOptions(t('z2', 'z3'), 'z1#3');
  assert.equal(chiDragons.length, 1);

  // 胡牌：东南西 + 中发白 + 123万 + 456条 + 9饼对（德国）
  const jing = { main: tileKind('b1#0'), sub: tileKind('b2#0') };
  const hu = evaluateHu({
    hand: t('f1', 'f2', 'f3', 'z1', 'z2', 'z3', 'w1', 'w2', 'w3', 't4', 't5', 't6', 'b9', 'b9'),
    melds: [],
    jing,
    lastTileId: 'b9#13',
    isZimo: true,
    allOthersNoJing: true,
  });
  assert.ok(hu);
  assert.equal(hu.deguo, true);
  assert.equal(hu.deZhongDe, true);
});

test('奉新麻将：精吊、小七对、大七对、十三烂、七星十三烂判定', () => {
  const jing = { main: tileKind('w1#0'), sub: tileKind('w2#0') };

  // 精吊：123条 + 456条 + 789条 + 中发白 + 正精(w1) + 刚自摸的 b5
  const jingDiao = evaluateHu({
    hand: t('t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 'z1', 'z2', 'z3', 'w1', 'b5'),
    melds: [],
    jing,
    lastTileId: 'b5#13',
    isZimo: true,
  });
  assert.ok(jingDiao);
  assert.equal(jingDiao.jingDiao, true);

  // 小七对（含 1 张副精百搭）
  const smallSeven = evaluateHu({
    hand: t('t1', 't1', 't3', 't3', 't5', 't5', 'b2', 'b2', 'b4', 'b4', 'f1', 'f1', 'z1', 'w2'),
    melds: [],
    jing,
    lastTileId: 'w2#13',
    isZimo: true,
  });
  assert.ok(smallSeven);
  assert.equal(smallSeven.smallSeven, true);

  // 大七对（碰碰胡）
  const bigSeven = evaluateHu({
    hand: t('t2', 't2', 't2', 'b5', 'b5', 'b5', 'f1', 'f1', 'f1', 'z1', 'z1'),
    melds: [{ type: 'peng', tiles: ['w8#0', 'w8#1', 'w8#2'] }],
    jing,
    lastTileId: 'z1#10',
    isZimo: false,
  });
  assert.ok(bigSeven);
  assert.equal(bigSeven.bigSeven, true);

  // 七星十三烂
  const sevenStars = evaluateHu({
    hand: t('w3', 'w6', 'w9', 't1', 't5', 'b2', 'b8', 'f1', 'f2', 'f3', 'f4', 'z1', 'z2', 'z3'),
    melds: [],
    jing,
    lastTileId: 'z3#13',
    isZimo: true,
  });
  assert.ok(sevenStars);
  assert.equal(sevenStars.thirteen, true);
  assert.equal(sevenStars.sevenStars, true);
});

test('奉新麻将：冲关、霸王精、副精杠与同一首歌下精算分严格零和', () => {
  const jing = { main: tileKind('w1#0'), sub: tileKind('w2#0') };

  // 冲关：5分×2、6分×3、10分×7
  const c5 = countUpJingScore(t('w1', 'w1', 'w2'), jing); // 2+2+1=5 -> ×2 = 10
  assert.equal(c5.raw, 5);
  assert.equal(c5.chongguanMult, 2);
  assert.equal(c5.score, 10);

  const c10 = countUpJingScore(t('w1', 'w1', 'w1', 'w1', 'w2', 'w2'), jing); // 8+2=10 -> ×7 = 70
  assert.equal(c10.raw, 10);
  assert.equal(c10.chongguanMult, 7);
  assert.equal(c10.score, 70);

  // 同一首歌下精：翻一万 -> 一二万、一二条、一二饼
  const downNum = computeDownJing(tileKind('w1#0'));
  assert.deepEqual(downNum.mains, [tileKind('w1#0'), tileKind('t1#0'), tileKind('b1#0')]);
  assert.deepEqual(downNum.subs, [tileKind('w2#0'), tileKind('t2#0'), tileKind('b2#0')]);

  // 翻红中 -> 中发白全覆盖
  const downDragon = computeDownJing(tileKind('z1#0'));
  assert.equal(downDragon.mains.length, 1);
  assert.equal(downDragon.subs.length, 2);

  // 翻东风 -> 东南西北全覆盖
  const downWind = computeDownJing(tileKind('f1#0'));
  assert.equal(downWind.mains.length, 1);
  assert.equal(downWind.subs.length, 3);

  // 霸王精 + 副精杠 + 结算零和
  const res = settleRound({
    seatIds: ['east', 'south', 'west', 'north'],
    hands: {
      east: t('w1', 'w1', 'w2', 't3', 't4', 't5'),
      south: t('t6', 't7', 't8'),
      west: t('b3', 'b4', 'b5'),
      north: t('b6', 'b7', 'b8'),
    },
    melds: { east: [], south: [], west: [], north: [] },
    kongs: [{ seat: 'east', kind: 'subJing', tileKind: jing.sub }],
    jing,
    downJing: downNum,
    winner: 'east',
    loser: null,
    banker: 'east',
    huInfo: { jingDiao: true, deguo: false, deZhongDe: false, smallSeven: false, bigSeven: false, thirteen: false, sevenStars: false },
    winType: 'zimo',
    settings: { baseScore: 1, smallSevenMult: 4 },
  });

  // east 是唯一有上精的玩家 -> 霸王精 ×2，冲关 5分×2=10，再×2=20，每家扣 20 -> east +60
  assert.equal(res.upBawangSeat, 'east');
  assert.equal(res.breakdown.east.upJing, 60);
  // 副精杠 +10（三家扣 10 -> east +30）
  assert.equal(res.breakdown.east.kong, 30);
  // 总分零和
  const sum = Object.values(res.scores).reduce((a, b) => a + b, 0);
  assert.equal(sum, 0);
});

test('奉新麻将：发牌留 17 墩海底且四位机器人可完整打完一整局', () => {
  let state = createState({ banker: 'east' });
  assert.equal(state.hands.east.length, 14);
  assert.equal(state.hands.south.length, 13);
  assert.equal(state.hands.west.length, 13);
  assert.equal(state.hands.north.length, 13);
  assert.equal(SEA_BOTTOM, 34);

  // 视角保密性检查：南家看不到东家手牌
  const southView = view(state, 'south', null);
  assert.equal(southView.hands.east, null);
  assert.equal(southView.hands.south.length, 13);

  let result = null;
  let steps = 0;
  while (!result && steps < 400) {
    steps += 1;
    let actingSeat = state.turn;
    if (state.phase === 'claim' || state.phase === 'robKong') {
      actingSeat = Object.keys(state.pending.options).find(s => !state.pending.responses[s]);
    }
    assert.ok(actingSeat, '应该有合法的行动座位');
    const v = view(state, actingSeat, null);
    const action = chooseFengxinMahjongBotAction({ seat: actingSeat, difficulty: 'standard', view: v });
    assert.ok(action, '机器人应返回合法动作');
    const next = play(state, actingSeat, action);
    state = next.state;
    result = next.result ?? null;
  }

  assert.ok(result, '400 步内应完成整局（胡牌或海底流局）');
  const sum = Object.values(result.scores).reduce((a, b) => a + b, 0);
  assert.equal(sum, 0);
});
