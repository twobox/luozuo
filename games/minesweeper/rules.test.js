import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, mineCount, play, view } from './rules.js';

test('扫雷棋盘有固定数量地雷并能揭开安全区域', () => {
  const state = createState();
  assert.equal(state.board.filter(cell => cell.mine).length, mineCount);
  const safe = state.board.findIndex(cell => !cell.mine);
  const result = play(state, 'red', { id: state.id, version: state.version, type: 'reveal', index: safe });
  assert.ok(result.state.safeRevealed > 0);
  assert.equal(result.state.last.seat, 'red');
  assert.equal(view(result.state, 'blue', null).board[safe].revealed, true);
});

test('扫雷踩雷扣分并轮换回合，不能重复揭开', () => {
  const state = createState();
  const mine = state.board.findIndex(cell => cell.mine);
  const result = play(state, 'red', { id: state.id, version: state.version, type: 'reveal', index: mine });
  assert.equal(result.state.scores.red, -3);
  assert.equal(result.state.turn, 'blue');
  assert.throws(() => play(result.state, 'blue', { id: state.id, version: result.state.version, type: 'reveal', index: mine }), /已经揭开/);
});
