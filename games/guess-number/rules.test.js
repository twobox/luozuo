import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, play, view } from './rules.js';

test('猜数字会缩小范围并在猜中时结束', () => {
  const initial = { ...createState(), target: 50 };
  const lower = play(initial, 'seat1', { id: initial.id, version: initial.version, type: 'guess', value: 40 });
  assert.equal(lower.state.min, 41);
  assert.equal(lower.state.max, 100);
  const upper = play(lower.state, 'seat2', { id: initial.id, version: lower.state.version, type: 'guess', value: 60 });
  assert.equal(upper.state.max, 59);
  const win = play(upper.state, 'seat1', { id: initial.id, version: upper.state.version, type: 'guess', value: 50 });
  assert.deepEqual(win.result, { winner: 'seat1', reason: 'correct', target: 50 });
  assert.equal(view(win.state, 'seat2', win.result).target, 50);
});

test('猜数字拒绝越界、抢回合和过期版本', () => {
  const state = { ...createState(), target: 50 };
  const first = play(state, 'seat1', { id: state.id, version: state.version, type: 'guess', value: 40 });
  assert.throws(() => play(first.state, 'seat1', { id: state.id, version: first.state.version, type: 'guess', value: 50 }), /等待其他玩家/);
  assert.throws(() => play(state, 'seat1', { id: state.id, version: state.version, type: 'guess', value: 101 }), /当前范围/);
  assert.throws(() => play(state, 'seat1', { id: state.id, version: 3, type: 'guess', value: 50 }), /棋局已更新/);
});
