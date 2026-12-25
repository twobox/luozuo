import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, columns, rows, landingIndex, legalColumns, winningLine, play, forfeit, rematchPlayers } from './rules.js';

const move = (state, column, seat = state.turn) => play(state, seat, { type: 'drop', column, id: state.id, version: state.version });
const run = sequence => sequence.reduce((outcome, column) => move(outcome.state, column), {state:createState(), result:null});
test('a disc drops to the lowest empty cell, turn and version advance without mutation', () => {
  const initial = createState();
  const first = move(initial, 3);
  assert.equal(first.state.last, 38);
  assert.equal(first.state.board[38], 'red');
  assert.equal(first.state.turn, 'yellow');
  assert.equal(first.state.version, 1);
  assert.equal(initial.board[38], null);
  assert.equal(move(first.state, 3).state.last, 31);
});

test('horizontal and vertical four in a row win', () => {
  const horizontal = run([0,0,1,1,2,2,3]);
  assert.equal(horizontal.result.winner, 'red');
  assert.deepEqual(horizontal.state.line, [35,36,37,38]);
  assert.equal(horizontal.state.turn, null);
  const vertical = run([0,1,0,1,0,1,0]);
  assert.equal(vertical.result.winner, 'red');
  assert.deepEqual(vertical.state.line, [14,21,28,35]);
});

test('both diagonal directions and no horizontal wrap at row edges', () => {
  for (const cells of [[14,22,30,38], [17,23,29,35]]) {
    const board = Array(42).fill(null);
    for (const i of cells) board[i] = 'yellow';
    assert.deepEqual(new Set(winningLine(board,cells.at(-1),'yellow')), new Set(cells));
  }
  const wrap = Array(42).fill(null);
  for (const i of [5,6,7,8]) wrap[i] = 'red';
  assert.deepEqual(winningLine(wrap,7,'red'),[]);
});

test('full column, stale/invalid versions, opponent turn, invalid type and invalid column rejected', () => {
  const state = run([0,0,0,0,0,0]).state;
  assert.equal(landingIndex(state.board,0),-1);
  assert.deepEqual(legalColumns(state.board),[1,2,3,4,5,6]);
  for (const column of [0,-1,7,1.5,'1']) assert.throws(()=>move(state,column), /一列/);
  assert.throws(()=>move(state,1,'yellow'),/轮到/);
  assert.throws(()=>play(state,'red',{type:'drop',column:1}), /更新/);
  assert.throws(()=>play(state,'red',{type:'drop',column:1,id:state.id,version:1}), /更新/);
  assert.throws(()=>play(state,'red',{type:'move',column:1,id:state.id,version:state.version}), /无效/);
});
test('fills a gravity-consistent non-winning board for a draw; rematch swaps colors', () => {
  const board = Array.from({length:columns*rows}, (_, i) =>
    (Math.floor(i/columns)+Math.floor((i%columns)/2))%2===0?'red':'yellow');
  board[2] = null;
  const outcome = move({...createState(),board,moves:41,turn:'yellow'},2);
  assert.equal(outcome.result.reason,'draw');
  assert.equal(outcome.state.turn,null);
  assert.throws(()=>move(outcome.state,2),/结束/);
  assert.equal(forfeit(createState(),'red').winner,'yellow');
  assert.deepEqual(rematchPlayers(['a','b'], ['a','b']), ['b','a']);
});
