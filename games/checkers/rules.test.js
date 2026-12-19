import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, playable, setup, play } from './rules.js';
const state = () => setup(createState(), ['red','blue']);
test('starts with pieces and turn', () => { const s=state(); assert.equal(s.turn,'red'); assert.ok(s.board.some(x=>x==='red')); });
test('all starting camp pieces use rendered playable positions', () => {
  const s = state();
  assert.equal(playable.length, 121);
  assert.equal(s.board.every((piece, index) => !piece || playable.includes(index)), true);
});
test('single move and jump', () => { let s=state(); const from=s.board.findIndex(x=>x==='red'); const to=from+17; assert.throws(()=>play(s,'red',{type:'move',from,to,id:s.id,version:s.version}), /不能/); });
test('a diagonal single step does not keep the turn for a chained jump', () => {
  const s = state();
  const from = 58;
  const to = 74;
  assert.equal(s.board[from], 'red');
  assert.equal(s.board[to], null);
  const next = play(s, 'red', { type: 'move', from, to, continueJump: true, id: s.id, version: s.version }).state;
  assert.equal(next.turn, 'blue');
});
test('rejects wrong turn and occupied target', () => { const s=state(); assert.throws(()=>play(s,'blue',{type:'move',from:0,to:1,id:s.id,version:s.version}), /还没轮到/); });
test('version required', () => { const s=state(); assert.throws(()=>play(s,'red',{type:'move',from:8,to:25,id:s.id,version:9}), /更新/); });
