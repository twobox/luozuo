import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseBotAction } from './number-games-local.js';
import * as guessNumber from '../games/guess-number/rules.js';
import * as minesweeper from '../games/minesweeper/rules.js';

test('猜数字机器人使用当前范围内的猜测并支持难度默认值', () => {
  const state = guessNumber.createState();
  const action = chooseBotAction({ game: 'guess-number', view: { ...state, target: null }, difficulty: 'unknown' });
  assert.equal(action.type, 'guess');
  assert.ok(action.value >= state.min && action.value <= state.max);
});

test('扫雷机器人只选择未揭开的方格', () => {
  const state = minesweeper.createState();
  state.board[0].revealed = true;
  const action = chooseBotAction({ game: 'minesweeper', view: minesweeper.view(state), difficulty: 'hard' });
  assert.equal(action.type, 'reveal');
  assert.ok(!state.board[action.index].revealed);
});
