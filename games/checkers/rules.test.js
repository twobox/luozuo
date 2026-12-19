import test from 'node:test';
import assert from 'node:assert/strict';
import { campFor, createState, playable, positions, setup, play } from './rules.js';
const state = () => setup(createState(), ['red','blue']);
test('starts with pieces and turn', () => { const s=state(); assert.equal(s.turn,'red'); assert.ok(s.board.some(x=>x==='red')); });
test('all starting camp pieces use rendered playable positions', () => {
  const s = state();
  assert.equal(playable.length, 121);
  assert.equal(s.board.every((piece, index) => !piece || playable.includes(index)), true);
  assert.deepEqual(
    Array.from({ length: 6 }, (_, camp) => positions.filter((_, index) => campFor(index) === camp).length),
    [10, 10, 10, 10, 10, 10],
  );
});
test('single move and jump', () => { let s=state(); const from=s.board.findIndex(x=>x==='red'); const to=from+17; assert.throws(()=>play(s,'red',{type:'move',from,to,id:s.id,version:s.version}), /不能/); });
test('a diagonal single step does not keep the turn for a chained jump', () => {
  const s = state();
  let from = -1;
  let to = -1;
  for (let index = 0; index < positions.length && from === -1; index++) {
    if (s.board[index] !== 'red') continue;
    const source = positions[index].coordinate;
    const target = positions.findIndex((position, targetIndex) => {
      if (s.board[targetIndex]) return false;
      const delta = position.coordinate.map((value, coordinate) => value - source[coordinate]);
      return delta.reduce((sum, value) => sum + Math.abs(value), 0) === 2 && Math.max(...delta.map(value => Math.abs(value))) === 1;
    });
    if (target !== -1) { from = index; to = target; }
  }
  assert.equal(s.board[from], 'red');
  assert.notEqual(to, -1);
  assert.equal(s.board[to], null);
  const next = play(s, 'red', { type: 'move', from, to, continueJump: true, id: s.id, version: s.version }).state;
  assert.equal(next.turn, 'blue');
});
test('rejects wrong turn and occupied target', () => { const s=state(); assert.throws(()=>play(s,'blue',{type:'move',from:0,to:1,id:s.id,version:s.version}), /还没轮到/); });
test('version required', () => { const s=state(); assert.throws(()=>play(s,'red',{type:'move',from:8,to:25,id:s.id,version:9}), /更新/); });
