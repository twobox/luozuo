import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, openingBoard, legalMoves, flipsFor, discCounts, play, forfeit, rematchPlayers } from './rules.js';

const move = (state, index, seat = state.turn) => play(state, seat, { type: 'move', index, id: state.id, version: state.version });
test('opening legal positions, captured disc, no mutation and turn/version', () => {
  const state = createState();
  assert.deepEqual(legalMoves(state.board, 'black'), [19,26,37,44]);
  assert.deepEqual(discCounts(state.board), { black: 2, white: 2 });
  const next = move(state, 19);
  assert.equal(next.result, null);
  assert.equal(next.state.version, 1);
  assert.equal(next.state.turn, 'white');
  assert.deepEqual(next.state.flipped, [27]);
  assert.deepEqual(discCounts(next.state.board), { black: 4, white: 1 });
  assert.deepEqual(state.board, openingBoard());
});

test('captures all eight directions but never wraps around an edge', () => {
  const board = Array(64).fill(null);
  const directions = [-9,-8,-7,-1,1,7,8,9];
  for (const d of directions) { board[27 + d] = 'white'; board[27 + 2*d] = 'black'; }
  assert.deepEqual(flipsFor(board, 'black', 27).sort((a,b) => a-b), directions.map(d=>27+d).sort((a,b)=>a-b));
  const edge = Array(64).fill(null);
  edge[8] = 'white'; edge[9] = 'black';
  assert.deepEqual(flipsFor(edge, 'black', 7), []);
});

test('invalid state identity, version, turn, type, bound, occupied and non-capturing moves rejected', () => {
  const state = createState();
  assert.throws(() => move(state, 19, 'white'), /轮到/);
  assert.throws(() => play(state, 'black', { type: 'move', index: 19, id: state.id, version: 99 }), /更新/);
  assert.throws(() => play(state, 'black', { type: 'move', index: 19 }), /更新/);
  assert.throws(() => play(state, 'black', { type: 'pass', id: state.id, version: state.version }), /无效/);
  for (const index of [-1, 64, '19', 0, 27, 19.3]) assert.throws(() => move(state, index), /翻转/);
});

test('automatically passes stuck opponent and concludes when neither side can play', () => {
  const board = Array(64).fill('black');
  board[0] = board[3] = null; board[1] = board[4] = 'white';
  const start = { ...createState(), board };
  const next = move(start, 0);
  assert.equal(next.result, null);
  assert.equal(next.state.turn, 'black');
  assert.equal(next.state.skipped, 'white');
  assert.equal(legalMoves(next.state.board, 'white').length, 0);
  const end = move(next.state, 3);
  assert.equal(end.result.winner, 'black');
  assert.deepEqual(end.result.counts, { black:64, white:0 });
  assert.equal(end.state.turn, null);
  assert.throws(() => move(end.state, 4), /结束/);
});

test('equal disc totals yield draw; forfeit and rematch preserve seat semantics', () => {
  const board = Array(64).fill('white'); board[0] = null;
  for (let i = 2; i <= 31; i++) board[i] = 'black';
  const outcome = move({ ...createState(), board }, 0);
  assert.equal(outcome.result.reason, 'draw');
  assert.deepEqual(outcome.result.counts, {black:32,white:32});
  assert.equal(forfeit(createState(), 'black').winner, 'white');
  assert.deepEqual(rematchPlayers(['a','b'], ['a','b']), ['b','a']);
  assert.deepEqual(rematchPlayers(['a','b'], ['a','c']), ['a','c']);
});
