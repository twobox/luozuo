import test from 'node:test';import assert from 'node:assert/strict';
import { colors,createSeats,createState,setup,view,track,planePosition,destination,finishLine,play,resolveRoll,legalPlanes,normalizeSettings,rollDice,capturedPlanes,forfeit } from './rules.js';
const match=()=>setup(createState(),['red','blue']);
const action=(state,type,more={})=>({id:state.id,version:state.version,type,...more});
test('飞行棋：2–4 动态座位，四条独立跑道与完整52格航线',()=>{
 assert.equal(createSeats().length,2);assert.deepEqual(createSeats(2).map(s=>s.id),['red','blue']);
 assert.equal(createSeats(4).length,4);assert.equal(normalizeSettings({players:99}).players,4);
 assert.equal(track.length,52);assert.equal(new Set(track.map(p=>p.join(','))).size,52);
 for(const seat of colors){assert.ok(planePosition(seat,-1,0));assert.ok(planePosition(seat,56,0));}
});
test('飞行棋：起飞、跳飞与精准终点',()=>{
 assert.equal(destination(-1,5),null);assert.deepEqual(destination(-1,6),{to:0,bonus:'launch'});
 assert.deepEqual(destination(1,3),{to:8,bonus:'hop'});assert.deepEqual(destination(15,5),{to:32,bonus:'flight'});
 assert.equal(destination(54,3),null);assert.equal(destination(54,2).to,finishLine);
 const s=match(),pass=resolveRoll(s,1).state;
 assert.equal(pass.turn,'blue');assert.equal(pass.last.passed,true);
 const ready=resolveRoll(s,6).state;assert.equal(ready.phase,'move');assert.equal(legalPlanes(ready).length,4);
 const moved=play(ready,'red',action(ready,'move',{index:0})).state;
 assert.equal(moved.planes.red[0],0);assert.equal(moved.turn,'red');
});
test('飞行棋：击落返航、安全起点、最终胜利',()=>{
 const s=match();s.planes.red=[2,-1,-1,-1];s.planes.blue=[28,-1,-1,-1]; // red global 3, blue global 3
 // Red's next destination for dice 1 is progress 3 (global 4).
 s.planes.blue[0]=29;
 const ready=resolveRoll(s,1).state;
 assert.deepEqual(capturedPlanes(ready,'red',3),[{seat:'blue',index:0}]);
 assert.equal(play(ready,'red',action(ready,'move',{index:0})).state.planes.blue[0],-1);
 s.planes.blue[0]=26; // blue at red start: protected tile
 assert.deepEqual(capturedPlanes(s,'red',0),[]);
 s.planes.red=[56,56,56,54];const win=resolveRoll(s,2).state;
 assert.equal(play(win,'red',action(win,'move',{index:3})).result.winner,'red');
});
test('飞行棋：服务端骰子、回合校验、认输与再来一局',()=>{
 const s=match();
 assert.throws(()=>play(s,'red',action(s,'roll',{dice:6})),/服务端/);
 assert.throws(()=>play(s,'blue',action(s,'roll')),/还没/);
 assert.throws(()=>play(s,'red',{...action(s,'roll'),version:4}),/已更新/);
 assert.throws(()=>play(s,'red',action(s,'move',{index:0})),/当前不能/);
 for(let i=0;i<100;i++)assert.ok(rollDice()>=1&&rollDice()<=6);
 assert.equal(view(s).phase,'roll');assert.equal(forfeit(s,'red').winner,'blue');assert.notEqual(match().id,s.id);
});
