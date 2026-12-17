import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, play, view } from './rules.js';
import { checkNotes, xiangqiActionNotes } from './sounds.js';

const index = (file, rank) => rank * 9 + file;
const move = (from, to) => ({ type: 'move', from: index(...from), to: index(...to) });
const act = (state, side, action) => play(state, side, { id: state.id, version: state.version, ...action });

test('将军时播放专用提示音，普通落子和重复状态保持安静', () => {
  const initial = createState();
  const normal = act(initial, 'red', move([0, 6], [0, 5])).state;
  assert.ok(xiangqiActionNotes(view(normal), view(initial)));
  assert.equal(xiangqiActionNotes(view(normal), view(normal)), null);

  const board = Array(90).fill(null);
  board[index(4, 0)] = 'bK';
  board[index(5, 9)] = 'rK';
  board[index(3, 1)] = 'rR';
  const checking = { ...createState(), board };
  const checked = act(checking, 'red', move([3, 1], [4, 1])).state;
  assert.equal(checked.history.at(-1).check, true);
  assert.equal(xiangqiActionNotes(view(checked), view(checking)), checkNotes);
});
