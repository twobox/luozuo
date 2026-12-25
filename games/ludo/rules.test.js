import test from 'node:test';
import assert from 'node:assert/strict';
import {colors,defaultSettings,resetFinishedMatchOnSettings,createSeats,createState,setup,view,track,trackIndex,trackColor,homeLanes,homeStart,lastTrack,flightRoutes,flightStart,flightEnd,startOffsets,hangars,planePosition,destination,finishLine,play,resolveRoll,legalPlanes,normalizeSettings,rollDice,capturedPlanes,forfeit} from './rules.js';
const match=(seats=['red','green'])=>setup(createState(),seats);
const action=(state,type,more={})=>({id:state.id,version:state.version,type,...more});
const move=(state,dice,index=0)=>{const rolled=resolveRoll(state,dice).state;return play(rolled,state.turn,action(rolled,'move',{index}));};
const anyProgress=(seat,square)=>(square-startOffsets[seat]+52)%52;
test('传统飞行棋：异形52格航线，四个斜角转弯，机场、直飞与私人航道对应',()=>{
 assert.equal(defaultSettings().players,4);assert.equal(createSeats().length,4);assert.equal(resetFinishedMatchOnSettings({players:2},{players:4}),true);assert.equal(resetFinishedMatchOnSettings({players:4},{players:4}),false);
 assert.deepEqual(createSeats(2).map(s=>s.id),['red','green']);assert.equal(createSeats(4).length,4);
 assert.equal(normalizeSettings({players:99}).players,4);
 assert.equal(track.length,52);assert.equal(new Set(track.map(p=>p.join(','))).size,52);
 const gaps=track.map((p,i)=>{const q=track[(i+1)%52];return Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1]);});
 assert.equal(gaps.filter(d=>d===2).length,4);assert.ok(gaps.every(d=>d===1||d===2));
 const publicCells=new Set(track.map(p=>p.join(',')));const laneCells=new Set();
 for(const seat of colors){
  assert.equal(trackColor(startOffsets[seat]),seat);
  const entry=track[trackIndex(seat,lastTrack)],home=homeLanes[seat][0];
  assert.equal(Math.abs(entry[0]-home[0])+Math.abs(entry[1]-home[1]),1);
  assert.equal(trackColor(flightRoutes[seat].from),seat);assert.equal(trackColor(flightRoutes[seat].to),seat);
  const a=track[flightRoutes[seat].from],b=track[flightRoutes[seat].to];
  assert.ok(a[0]===b[0]||a[1]===b[1]);assert.equal(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]),6);
  const crossing=flightRoutes[seat].crossing;
  assert.notEqual(crossing.seat,seat);assert.equal(crossing.progress,homeStart+2);
  assert.deepEqual(crossing.cell,a.map((v,i)=>(v+b[i])/2));
  for(const p of homeLanes[seat]){assert.ok(!publicCells.has(p.join(',')));assert.ok(!laneCells.has(p.join(',')));laneCells.add(p.join(','));}
  assert.equal(new Set(hangars[seat].map(p=>p.join(','))).size,4);
  const airport=hangars[seat];assert.ok(Math.abs(airport[0][0]+airport[3][0]-(airport[0][0]-.55)*2-3)<1e-9);assert.ok(Math.abs(airport[0][1]+airport[3][1]-(airport[0][1]-.55)*2-3)<1e-9);
  assert.deepEqual(planePosition(seat,finishLine,0),homeLanes[seat].at(-1));
 }
 assert.equal(laneCells.size,24);
 assert.equal(match(['yellow','green','blue','red']).turn,'red');
 assert.deepEqual(match(['yellow','green','blue','red']).players,['red','yellow','green','blue']);
});
test('传统飞行棋：六点起飞、连续续掷、普通跳格、直飞和跳飞相接',()=>{
 assert.equal(destination(-1,5),null);assert.deepEqual(destination(-1,6),{to:0,bonus:'launch',landings:[0]});
 const pass=resolveRoll(match(),1).state;assert.equal(pass.turn,'green');assert.equal(pass.last.passed,true);
 let state=move(match(),6).state;assert.equal(state.turn,'red');assert.equal(state.planes.red[0],0);
 state=move(state,6,1).state;state=move(state,6,2).state;assert.equal(state.turn,'red');
 assert.deepEqual(destination(1,3),{to:8,bonus:'hop',landings:[4,8]});
 assert.deepEqual(destination(flightStart-1,1),{to:flightEnd,bonus:'flight',landings:[flightStart,flightEnd]});
 assert.deepEqual(destination(flightStart-5,1),{to:flightEnd,bonus:'hop-flight',landings:[flightStart-4,flightStart,flightEnd]});
 assert.deepEqual(destination(flightEnd-1,1),{to:flightEnd+4,bonus:'hop',landings:[flightEnd,flightEnd+4]});
 assert.equal(destination(lastTrack-1,1).to,lastTrack);
});
test('传统飞行棋：起点也可撞机，同格叠机独立行动，普通飞过不撞机',()=>{
 const s=match();const at=anyProgress('green',startOffsets.red);
 assert.ok(at<=lastTrack);
 s.planes.green=[at,at,-1,-1];
 const launch=move(s,6);assert.deepEqual(launch.state.planes.green,[-1,-1,-1,-1]);assert.equal(launch.state.last.captured.length,2);
 s.planes.red=[2,2,-1,-1];
 const passed=trackIndex('red',3),landing=trackIndex('red',5);
 s.planes.green=[anyProgress('green',passed),anyProgress('green',landing),-1,-1];
 const moved=move(s,3);assert.equal(moved.state.planes.green[0],s.planes.green[0]);assert.equal(moved.state.planes.green[1],-1);
 assert.deepEqual(moved.state.planes.red,[5,2,-1,-1]);
});
test('传统飞行棋：跳飞各次落点与直飞穿越的敌方跑道均撞机',()=>{
 const s=match(['red','green','yellow','blue']);
 s.planes.red=[11,-1,-1,-1];
 const route=flightRoutes.red;
 s.planes.blue=[anyProgress('blue',trackIndex('red',12)),anyProgress('blue',trackIndex('red',12)),-1,-1];
 s.planes.yellow=[anyProgress('yellow',route.from),anyProgress('yellow',route.to),-1,-1];
 s.planes.green=[route.crossing.progress,route.crossing.progress+1,-1,-1];
 const rolled=resolveRoll(s,1).state;const choice=legalPlanes(rolled)[0];
 assert.equal(choice.bonus,'hop-flight');assert.equal(capturedPlanes(rolled,'red',choice).length,5);
 const moved=play(rolled,'red',action(rolled,'move',{index:0})).state;
 assert.equal(moved.planes.red[0],flightEnd);
 assert.deepEqual(moved.planes.blue,[-1,-1,-1,-1]);assert.deepEqual(moved.planes.yellow,[-1,-1,-1,-1]);
 assert.equal(moved.planes.green[0],-1);assert.equal(moved.planes.green[1],route.crossing.progress+1);
});
test('传统飞行棋：进入私人跑道、超点折返、恰好抵达后四机获胜',()=>{
 assert.equal(destination(lastTrack,1).to,homeStart);
 assert.deepEqual(destination(finishLine-1,3),{to:finishLine-2,bonus:'bounce',landings:[finishLine-2]});
 assert.equal(destination(finishLine-2,2).to,finishLine);
 assert.equal(destination(finishLine,1),null);
 const s=match();s.planes.red=[finishLine,finishLine,finishLine,finishLine-2];
 const bounce=move(s,3,3);assert.equal(bounce.state.planes.red[3],finishLine-1);assert.equal(bounce.result,null);
 assert.equal(move(s,2,3).result.winner,'red');
});
test('飞行棋：服务端骰子、回合校验、认输与再来一局',()=>{
 const s=match();
 assert.throws(()=>play(s,'red',action(s,'roll',{dice:6})),/服务端/);
 assert.throws(()=>play(s,'green',action(s,'roll')),/还没/);
 assert.throws(()=>play(s,'red',{...action(s,'roll'),version:4}),/已更新/);
 assert.throws(()=>play(s,'red',action(s,'move',{index:0})),/当前不能/);
 for(let i=0;i<100;i++){const value=rollDice();assert.ok(value>=1&&value<=6);}
 assert.equal(view(s).phase,'roll');assert.equal(forfeit(s,'red').winner,'green');assert.notEqual(match().id,s.id);
});
