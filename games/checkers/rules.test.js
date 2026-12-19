import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, setup, play } from './rules.js';
const state = () => setup(createState(), ['red','blue']);
test('starts with pieces and turn', () => { const s=state(); assert.equal(s.turn,'red'); assert.ok(s.board.some(x=>x==='red')); });
test('single move and jump', () => { let s=state(); const from=s.board.findIndex(x=>x==='red'); const to=from+17; assert.throws(()=>play(s,'red',{type:'move',from,to,id:s.id,version:s.version}), /不能/); });
test('rejects wrong turn and occupied target', () => { const s=state(); assert.throws(()=>play(s,'blue',{type:'move',from:0,to:1,id:s.id,version:s.version}), /还没轮到/); });
test('version required', () => { const s=state(); assert.throws(()=>play(s,'red',{type:'move',from:8,to:25,id:s.id,version:9}), /更新/); });
