import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, openingBoard, terrain, dens, legalTargets, play, view, forfeit } from './rules.js';

const action=(state,from,to)=>({id:state.id,version:state.version,type:'move',from,to});
test('斗兽棋：标准棋谱、湖泊与陷阱',()=>{
 const board=openingBoard();assert.equal(board.filter(Boolean).length,16);assert.equal(terrain.filter(t=>t==='water').length,12);
 assert.equal(board[0],'b7');assert.equal(board[62],'r7');
});
test('斗兽棋：虎狮跨水、鼠阻跳、其他兽不得入水',()=>{
 let b=Array(63).fill(null);b[21]='r6';assert.ok(legalTargets(b,21).includes(24));
 b[22]='b1';assert.ok(!legalTargets(b,21).includes(24));
 b[21]='r5';assert.ok(!legalTargets(b,21).includes(22));
 b[21]='r1';assert.ok(legalTargets(b,21).includes(14));assert.ok(!legalTargets(b,21).includes(22));
 b[22]=null;assert.ok(legalTargets(b,21).includes(22));
});
test('斗兽棋：鼠象、陷阱、渡水吃子限制',()=>{
 const b=Array(63).fill(null);b[14]='r1';b[15]='b8';assert.ok(legalTargets(b,14).includes(15));
 b[14]='r8';b[15]='b1';assert.ok(!legalTargets(b,14).includes(15));
 b[15]=null;b[14]=null;b[22]='r1';b[21]='b8';assert.ok(!legalTargets(b,22).includes(21));
 b[22]=null;b[21]=null;b[57]='r2';b[58]='b8';assert.ok(legalTargets(b,57).includes(58));
});
test('斗兽棋：版本、非本方、胜利、观战与认输',()=>{
 const s=createState();assert.throws(()=>play(s,'black',action(s,0,1)),/还没/);
 assert.throws(()=>play(s,'red',{...action(s,42,35),version:9}),/已更新/);
 assert.throws(()=>play(s,'red',action(s,0,1)),/合法/);
 const b=Array(63).fill(null);b[10]='r8';b[60]='b4';const custom={...s,board:b};
 assert.equal(play(custom,'red',action(custom,10,dens.black)).result.winner,'red');
 assert.equal(forfeit(s,'red').winner,'black');assert.ok(!('positions' in view(s)));
});
