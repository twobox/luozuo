import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inCheck, legalMove, legalTargets, openingBoard, squares } from './board.js';
import { createState, play, view } from './rules.js';

const index = (file, rank) => rank * 9 + file;
const move = (from, to) => ({ type: 'move', from: index(...from), to: index(...to) });
const act = (state, side, action) => play(state, side, { id: state.id, version: state.version, ...action });

function position(pieces) {
  const state = createState();
  const board = Array(squares).fill(null);
  board[index(4, 0)] = 'bK';
  board[index(5, 9)] = 'rK';
  for (const [file, rank, piece] of pieces) board[index(file, rank)] = piece;
  return { ...state, board };
}

test('标准开局有 32 枚棋子，红方有 44 种合法走法', () => {
  const board = openingBoard();
  assert.equal(board.filter(Boolean).length, 32);
  assert.equal(board.reduce((count, _, from) => count + legalTargets(board, 'red', from).size, 0), 44);
});

test('马腿、象眼、过河、九宫和炮架限制走法', () => {
  const { board } = position([
    [2, 9, 'rB'], [3, 8, 'rP'], [1, 7, 'rN'], [1, 6, 'rP'], [4, 8, 'rA'],
    [7, 7, 'rC'], [7, 2, 'bC'], [7, 4, 'bP'], [2, 4, 'rP'], [7, 6, 'rP'],
  ]);
  const legal = (from, to) => legalMove(board, 'red', index(...from), index(...to));
  assert.equal(legal([1, 7], [2, 5]), false);
  assert.equal(legal([1, 7], [3, 6]), true);
  assert.equal(legal([2, 9], [4, 7]), false);
  assert.equal(legal([2, 9], [0, 7]), true);
  assert.equal(legal([4, 8], [5, 7]), true);
  assert.equal(legal([4, 8], [3, 7]), true);
  assert.equal(legal([4, 8], [3, 8]), false);
  assert.equal(legal([5, 9], [6, 9]), false);
  assert.equal(legal([7, 7], [7, 2]), false);
  assert.equal(legal([7, 7], [7, 4]), true);
  assert.equal(legal([7, 7], [7, 5]), false);
  assert.equal(legal([2, 4], [3, 4]), true);
  assert.equal(legal([2, 4], [2, 5]), false);
  assert.equal(legal([1, 6], [0, 6]), false);
  board[index(2, 9)] = null;
  board[index(2, 5)] = 'rB';
  assert.equal(legal([2, 5], [4, 3]), false);
});

test('禁止暴露帅将照面，也禁止走完后仍被将军', () => {
  const { board } = position([[5, 9, null], [4, 9, 'rK'], [4, 4, 'rR'], [0, 9, 'bR']]);
  assert.equal(inCheck(board, 'red'), true);
  assert.equal(legalMove(board, 'red', index(4, 4), index(3, 4)), false);
  assert.equal(legalMove(board, 'red', index(4, 4), index(4, 3)), false);
  assert.equal(legalMove(board, 'red', index(4, 9), index(4, 8)), true);
  board[index(0, 9)] = null;
  assert.equal(inCheck(board, 'red'), false);
  assert.equal(legalMove(board, 'red', index(4, 4), index(3, 4)), false);
});

test('将死与困毙都判胜，结果保留不同原因', () => {
  const mate = position([[3, 1, 'rR'], [8, 2, 'rR']]);
  assert.deepEqual(act(mate, 'red', move([8, 2], [8, 0])).result, { winner: 'red', reason: 'checkmate' });
  const stale = position([[2, 0, 'rP'], [6, 0, 'rP'], [8, 2, 'rR']]);
  assert.deepEqual(act(stale, 'red', move([8, 2], [8, 1])).result, { winner: 'red', reason: 'stalemate' });
});

test('第三次重复局面时判和，单边长将判负', () => {
  function repeat(state, moves) {
    let result;
    for (let cycle = 0; cycle < 3 && !result; cycle++) {
      for (const [from, to] of moves) {
        ({ state, result } = act(state, state.turn, move(from, to)));
        if (result) return result;
      }
    }
  }
  assert.deepEqual(repeat(createState(), [
    [[1, 9], [2, 7]], [[1, 0], [2, 2]], [[2, 7], [1, 9]], [[2, 2], [1, 0]],
  ]), { reason: 'repetition' });
  assert.deepEqual(repeat(position([[3, 1, 'rR']]), [
    [[3, 1], [4, 1]], [[4, 0], [3, 0]], [[4, 1], [3, 1]], [[3, 0], [4, 0]],
  ]), { winner: 'black', reason: 'perpetual-check' });
});

test('走棋验证版本与回合，双方确认悔棋会撤回本方走棋和对方应手', () => {
  const initial = createState();
  const capture = move([1, 7], [1, 0]);
  assert.throws(() => act(initial, 'black', capture), /还没轮到你/);
  let { state } = act(initial, 'red', capture);
  assert.equal(state.history[0].captured, 'bN');
  assert.throws(() => act(state, 'black', { ...move([0, 3], [0, 4]), version: initial.version }), /棋局已更新/);
  state = act(state, 'black', move([0, 3], [0, 4])).state;
  state = act(state, 'red', { type: 'undo' }).state;
  assert.throws(() => act(state, 'red', move([0, 6], [0, 5])), /先处理悔棋/);
  assert.throws(() => act(state, 'red', { type: 'accept' }), /当前没有可处理/);
  for (const [side, type] of [['red', 'cancel'], ['black', 'decline']]) {
    const answered = act(state, side, { type }).state;
    assert.equal(answered.offer, null);
    assert.deepEqual(answered.board, state.board);
    assert.equal(answered.turn, 'red');
  }
  state = act(state, 'black', { type: 'accept' }).state;
  assert.deepEqual(state.board, initial.board);
  assert.deepEqual(state.positions, initial.positions);
  assert.equal(state.turn, 'red');
  assert.equal(state.history.length, 0);
  assert.equal(view(state).positions, undefined);
});

test('求和可拒绝或接受，对方走棋时请求失效', () => {
  const initial = createState();
  let { state } = act(initial, 'black', { type: 'draw' });
  assert.equal(act(state, 'red', { type: 'decline' }).state.offer, null);
  assert.equal(act(state, 'red', move([0, 6], [0, 5])).state.offer, null);
  assert.deepEqual(act(state, 'red', { type: 'accept' }).result, { reason: 'agreement' });
});

test('第 120 步无吃子时判和，吃子会重置计数', () => {
  const initial = createState();
  const history = Array.from({ length: 119 }, () => ({ piece: 'rP', captured: null, check: false }));
  const state = { ...initial, history };
  assert.deepEqual(act(state, 'red', move([0, 6], [0, 5])).result, { reason: 'no-capture' });
  assert.equal(act(state, 'red', move([1, 7], [1, 0])).result, null);
});
