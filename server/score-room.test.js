import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { io as connect } from 'socket.io-client';
import { createApp } from './index.js';
import { hashPassword, writeAuthFile } from './auth-store.js';
import { makeScore, nextScore, totals, MAX_ENTRIES } from './score-room.js';

function model(){const a={id:'a',name:'甲',scoreRole:'player'},b={id:'b',name:'乙',scoreRole:'player'},c={id:'c',name:'丙',scoreRole:'player'},v={id:'v',name:'屏幕',scoreRole:'viewer'};return {a,b,c,v,room:{score:makeScore(),hostId:'a',members:new Map([a,b,c,v].map(x=>[x.id,x]))}}}
test('计分规则：原子批量、合法性、幂等、撤销共识、零和、场次隔离',()=>{
  const {a,b,c,v,room}=model();const act=(member,action,p={})=>nextScore(room,member,{round:room.score.round,action,...p});
  const requestId=randomUUID(),items=[{to:'b',points:10},{to:'c',points:3}];
  for(const bad of [[{to:'a',points:1}],[{to:'v',points:1}],[{to:'b',points:-1}],[{to:'b',points:1.5}],[{to:'b',points:0}],[{to:'b',points:'1'}],[{to:'b',points:1000000}],[{to:'b',points:1},{to:'b',points:2}],[{to:'b',points:1},{to:'none',points:2}]])assert.throws(()=>act(a,'transfer',{requestId,items:bad}));
  assert.throws(()=>act(v,'transfer',{requestId,items}));assert.equal(room.score.entries.length,0);
  room.score=act(a,'transfer',{requestId,items});assert.deepEqual(totals(room.score,[a,b,c]),{a:-13,b:10,c:3});assert.equal(act(a,'transfer',{requestId,items}),room.score);assert.throws(()=>act(a,'transfer',{requestId,items:[{to:'b',points:11}]}));
  const entryId=room.score.entries[0].id;assert.throws(()=>act(b,'undo',{entryId}));room.score=act(a,'undo',{entryId});assert.throws(()=>act(a,'finish'));assert.throws(()=>act(a,'approve',{entryId}));room.score=act(b,'approve',{entryId});assert.deepEqual(totals(room.score,[a,b,c]),{a:-13,b:10,c:3});assert.throws(()=>act(b,'approve',{entryId}));room.score=act(c,'approve',{entryId});assert.deepEqual(totals(room.score,[a,b,c]),{a:0,b:0,c:0});assert.throws(()=>act(a,'undo',{entryId}));
  assert.throws(()=>act(b,'finish'));room.score=act(a,'finish');assert.throws(()=>act(a,'transfer',{requestId:randomUUID(),items}));const old=room.score.round;room.score=act(a,'restart');assert.equal(room.score.number,2);assert.equal(room.score.previous[0].count,1);assert.throws(()=>nextScore(room,a,{round:old,action:'transfer',requestId,items}));
  room.score.entries=Array.from({length:MAX_ENTRIES},(_,i)=>({id:String(i),from:'a',items:[{to:'b',points:1}]}));assert.throws(()=>act(a,'transfer',{requestId:randomUUID(),items}));
});
test('真实 Socket.IO 计分房：多人并发、只读展示、重连、服务重启与空房过期',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'luozuo-score-test-')),file=join(directory,'auth.json');let runtime,origin,clients=[];
  await writeAuthFile(file,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});
  async function start(){runtime=await createApp({file,roomTimings:{reconnectWindow:70,scoreIdle:950,sweepInterval:25}});runtime.server.listen(0,'127.0.0.1');await once(runtime.server,'listening');origin='http://127.0.0.1:'+runtime.server.address().port;}
  async function login(){const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password:'sample-access'})});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]}
  async function client(cookie,query){const s=connect(origin,{transports:['websocket'],reconnection:false,query,extraHeaders:{Cookie:cookie}});clients.push(s);await once(s,'connect');return s}
  const ack=(s,e,p={})=>s.timeout(3000).emitWithAck(e,p);const good=async(s,e,p)=>{const r=await ack(s,e,p);assert.equal(r.ok,true,r.error);return r};
  async function stop(){clients.forEach(s=>s.disconnect());clients=[];await runtime.io.close();runtime=null}
  try{
    await start();const cookies=await Promise.all([login(),login(),login(),login()]);let [a,b,c,v]=await Promise.all(cookies.map(x=>client(x)));
    const made=await good(a,'room:create',{game:'score-room',name:'甲'}),{code}=made.room,round=made.room.score.round;
    assert.equal((await good(b,'room:list',{game:'score-room'})).rooms.length,0,'默认仅邀请');
    const invite=(await good(a,'room:invite')).invite;
    const gr=await fetch(origin+'/api/auth/invite',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({code,token:invite.token})});assert.equal(gr.status,200);
    const grantCookie=gr.headers.get('set-cookie').split(';')[0];assert.ok((await ack(b,'room:join',{code,name:'乙'})).error);
    b.disconnect();c.disconnect();v.disconnect();[b,c,v]=await Promise.all([client(cookies[1]+'; '+grantCookie),client(cookies[2]+'; '+grantCookie),client(cookies[3]+'; '+grantCookie)]);
    const bv=await good(b,'room:join',{code,name:'乙'}),cv=await good(c,'room:join',{code,name:'丙'}),vv=await good(v,'room:join',{code,name:'大屏',observe:true});
    const ids=[made.room.selfId,bv.room.selfId,cv.room.selfId];assert.equal(vv.room.members.filter(m=>m.scoreRole==='player').length,3);assert.equal(vv.room.score.totals[vv.room.selfId],undefined);
    const act=(s,action,p={})=>ack(s,'score:action',{action,round,...p});const req=randomUUID();const payload={requestId:req,items:[{to:ids[1],points:10},{to:ids[2],points:5}]};
    const [x,y]=await Promise.all([act(a,'transfer',payload),act(b,'transfer',{requestId:randomUUID(),items:[{to:ids[2],points:4}]})]);assert.ok(x.ok&&y.ok);const latest=await act(a,'transfer',payload);assert.equal(latest.score.entries.length,2);assert.deepEqual(latest.score.totals,{[ids[0]]:-15,[ids[1]]:6,[ids[2]]:9});
    assert.ok((await act(v,'transfer',{requestId:randomUUID(),items:[{to:ids[0],points:1}]})).error);assert.ok((await ack(v,'chat:send',{text:'test'})).error);assert.ok((await ack(a,'room:game',{game:'gomoku'})).error);
    const entryId=latest.score.entries.find(e=>e.from===ids[0]).id;assert.ok((await act(a,'undo',{entryId})).ok);assert.ok((await act(b,'approve',{entryId})).ok);assert.ok((await act(a,'finish')).error);const corrected=await act(c,'approve',{entryId});assert.deepEqual(corrected.score.totals,{[ids[0]]:0,[ids[1]]:-4,[ids[2]]:4});
    b.disconnect();await delay(150);b=await client(cookies[1]);const restored=await good(b,'room:join',{code,token:bv.token});assert.equal(restored.room.selfId,ids[1]);assert.equal(restored.room.score.totals[ids[1]],-4);
    assert.equal((await stat(join(directory,'score-rooms',code+'.json'))).mode&0o777,0o600);
    await stop();await start();a=await client(cookies[0]);const after=await good(a,'room:join',{code,token:made.token});assert.equal(after.room.score.round,round);assert.deepEqual(after.room.score.totals,{[ids[0]]:0,[ids[1]]:-4,[ids[2]]:4});assert.equal(after.room.score.entries[0].undo.status,'approved');
    b=await client(grantCookie,{room:code});const invitedRestored=await good(b,'room:join',{code,token:bv.token});assert.equal(invitedRestored.room.selfId,ids[1]);assert.equal(invitedRestored.room.score.totals[ids[1]],-4);b.disconnect();
    assert.ok((await act(a,'finish')).ok);const reset=await act(a,'restart');assert.equal(reset.score.number,2);assert.equal(reset.score.previous.length,1);assert.deepEqual(Object.values(reset.score.totals),[0,0,0]);await good(a,'room:leave');await delay(1050);assert.equal((await good(a,'room:check',{code})).exists,false);
  }finally{if(runtime)await stop();await rm(directory,{recursive:true,force:true})}
});
