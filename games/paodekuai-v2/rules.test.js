import test from 'node:test';
import assert from 'node:assert/strict';
import { beats, interpretations, suggestPlays } from './cards.js';
import { createState, play, view } from './rules.js';
import { choosePaodekuaiV2BotAction } from '../../bots/paodekuai-v2-local.js';

const card = (rank, suit = 0) => (rank - 3) * 4 + suit;

function action(state, seat, payload) {
  return play(state, seat, { id: state.id, version: state.version, ...payload });
}

test('V2 使用同型高牌压牌，不再要求紧邻点数', () => {
  const four = interpretations([card(4)])[0];
  const six = interpretations([card(6)])[0];
  assert.equal(beats(six, four), true);
  assert.equal(suggestPlays([card(6), card(8)], four).length, 2);

  const straight345 = interpretations([card(3), card(4), card(5)])[0];
  const straight678 = interpretations([card(6), card(7), card(8)])[0];
  assert.equal(beats(straight678, straight345), true);
});

test('V2 使用整副牌发牌，残局允许王单独收尾', () => {
  const state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], previousWinner: 'seat1' });
  assert.deepEqual(state.players.map(seat => state.hands[seat].length), [18, 18, 18]);
  assert.equal(state.stock.length, 0);
  assert.equal(interpretations([52]).length, 1);
  assert.equal(suggestPlays([52], null).length, 1);
});

test('所有人不出后由上一手赢家重新领出，不再从牌堆摸牌', () => {
  const state0 = createState({ seatIds: ['seat1', 'seat2', 'seat3'], previousWinner: 'seat1' });
  const lead = state0.hands.seat1[0];
  const p1 = action(state0, 'seat1', { type: 'play', cards: [lead] });
  const p2 = action(p1.state, 'seat2', { type: 'pass' });
  const p3 = action(p2.state, 'seat3', { type: 'pass' });
  assert.equal(p3.state.turn, 'seat1');
  assert.equal(p3.state.trick, null);
  assert.equal(p3.state.stock.length, 0);
  assert.equal(p3.state.lastAction.trickCleared, true);
});

test('V2 计分包含春天、最后一张惩罚和炸弹倍率，并保持零和', () => {
  const state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], base: 2, previousWinner: 'seat1' });
  state.hands = { seat1: [card(9)], seat2: [card(3)], seat3: [card(4), card(5)] };
  state.plays = { seat1: 0, seat2: 0, seat3: 1 };
  state.turn = 'seat1';
  state.bombs = 1;
  const result = play(state, 'seat1', {
    id: state.id, version: state.version, type: 'play', cards: [card(9)],
  }).result;
  assert.equal(result.scoreDetails.seat2.spring, true);
  assert.equal(result.scoreDetails.seat2.lastCardPenalty, 2);
  assert.equal(result.scoreDetails.seat2.bombMultiplier, 2);
  assert.equal(Object.values(result.scores).reduce((sum, value) => sum + value, 0), 0);
});

test('V2 机器人三种难度都能完成整局并通过规则校验', () => {
  for (const difficulty of ['easy', 'standard', 'hard']) {
    let state = createState({ seatIds: ['seat1', 'seat2', 'seat3'], base: 2, previousWinner: 'seat1' });
    let result = null;
    for (let step = 0; step < 1200 && !result; step += 1) {
      const seat = state.turn;
      const playerView = view(state, seat, null);
      const next = play(state, seat, choosePaodekuaiV2BotAction({ seat, view: playerView, difficulty }));
      state = next.state;
      result = next.result;
    }
    assert.ok(result, `expected V2 bot match to finish for ${difficulty}`);
    assert.equal(Object.values(result.scores).reduce((sum, value) => sum + value, 0), 0);
    assert.equal(result.scoringVersion, 2);
  }
});
