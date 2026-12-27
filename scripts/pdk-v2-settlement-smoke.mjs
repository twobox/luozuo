import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/index.js';
import { hashPassword, writeAuthFile } from '../server/auth-store.js';
import { rulesByGame } from '../server/games.js';
import { deck, interpretations, rankLabel } from '../games/paodekuai-v2/cards.js';
import { playedCards } from '../games/paodekuai-v2/presentation.js';

// Real local server, socket actions and browser rendering. Only the deck is
// deterministic; drawing, plays, scores, rematch and forfeits use real rules.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = await mkdtemp(join(tmpdir(), 'luozuo-pdk-settlement-'));
const file = join(dir, 'auth.json');
const sockets = [];
const sizes = [
  {width:320,height:640}, {width:360,height:740}, {width:390,height:844},
  {width:430,height:932}, {width:640,height:360}, {width:844,height:390},
  {width:1280,height:800},
];
const card = (rank,suit=0)=>(rank-3)*4+suit;
const original=rulesByGame.get('paodekuai-v2');
let fixture,runtime,browser,origin;
rulesByGame.set('paodekuai-v2',{...original,createState:opts=>original.createState({...opts,...fixture})});
function setupDeck(n,winner,hand,firstStock) {
  const drawDeck=deck.filter(c=>c!==card(15));
  drawDeck.splice(winner-1,0,card(15));
  const rest=deck.filter(c=>!hand.includes(c)&&c!==firstStock);
  const dealt=[];
  for(let i=1;i<=n;i++)dealt.push(...(i===winner?hand:rest.splice(0,5)));
  fixture={drawDeck,dealDeck:[...dealt,...(firstStock===undefined?[]:[firstStock]),...rest]};
  assert.equal(new Set(fixture.dealDeck).size,54);
}
async function until(fn,label,ms=5000) {
  const end=Date.now()+ms;
  while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,20));}
  assert.fail(label);
}
async function ack(client,event,payload={}) {
  const reply=await client.socket.timeout(3000).emitWithAck(event,payload);
  assert.ok(reply.ok,event+': '+reply.error);return reply;
}
async function client() {
  const res=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password:'sample-access'})});
  assert.equal(res.status,200);
  const cookie=res.headers.get('set-cookie').split(';')[0];
  const socket=connect(origin,{transports:['websocket'],reconnection:false,extraHeaders:{Cookie:cookie}});
  sockets.push(socket);
  const c={socket,cookie,latest:null};
  socket.on('room:update',room=>{c.latest=room});
  await once(socket,'connect');return c;
}
function register(c,reply){c.id=reply.room.selfId;c.code=reply.room.code;c.token=reply.token;return c;}
async function createRoom(n) {
  const host=await client();
  register(host,await ack(host,'room:create',{game:'paodekuai-v2',name:'手机验收长昵称房主测试',players:n,base:10,avatarId:'fox'}));
  const clients=[host];
  for(let i=2;i<=n;i++){
    const guest=await client();
    register(guest,await ack(guest,'room:join',{code:host.code,name:'很长的结算页测试玩家昵称'+i,avatarId:'owl'}));
    clients.push(guest);
  }
  await until(()=>host.latest?.seats.every(s=>s.playerId),'all seats occupied');
  await ack(host,'match:start');
  await until(()=>host.latest?.match?.state.phase==='draw','draw starts');
  return {host,clients};
}
async function openObserver(group) {
  const c=await client();
  return register(c,await ack(c,'room:join',{code:group.host.code,name:'观战测试',observe:true}));
}
async function takeAction(group,action) {
  const match=group.host.latest.match;
  const seat=group.host.latest.seats.find(s=>s.id===match.state.turn);
  const actor=group.clients.find(c=>c.id===seat.playerId);
  await until(()=>actor.latest?.match?.state.version===match.state.version&&actor.latest.match.clock?.id===match.clock?.id,'actual actor has latest clock');
  await ack(actor,'match:play',{id:match.state.id,version:match.state.version,turnId:match.clock.id,...action});
  await until(()=>group.host.latest.match.state.version>match.state.version||group.host.latest.match.result,'turn advances');
}
async function drawAll(group,n,winner) {
  for(let i=0;i<n;i++)await takeAction(group,{type:'draw',index:i});
  await until(()=>group.host.latest.match.state.phase==='play','deal complete');
  assert.equal(group.host.latest.match.state.banker,'seat'+winner);
}
async function pageFor(c,size={width:390,height:844}) {
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1,isMobile:size.width<900,hasTouch:size.width<900});
  const [name,...v]=c.cookie.split('=');
  await context.addCookies([{name,value:v.join('='),url:origin}]);
  await context.addInitScript(({code,token})=>{
    sessionStorage.setItem('luozuo.room.'+code,token);
    localStorage.setItem('luozuo:paodekuai-v2:shortcut-volume','0');
  },{code:c.code,token:c.token});
  const page=await context.newPage();page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/room/'+c.code);
  await page.locator('.pdk-settlement').waitFor({state:'visible'});
  return {page,context,errors};
}
async function shot(page,name) {
  if(process.env.SMOKE_SCREENSHOTS){
    await mkdir(process.env.SMOKE_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,name+'.jpg'),type:'jpeg',quality:83});
  }
}
async function assertResult(page,room,c,decisive) {
  const {state,result}=room.match;
  const rows=page.locator('.pdk-score-row');
  assert.equal(await rows.count(),state.players.length);
  assert.deepEqual(await rows.evaluateAll(items=>items.map(r=>r.dataset.scoreSeat)),state.players);
  const winner=page.locator('.pdk-score-winner');
  assert.equal(await winner.count(),1);
  assert.equal(await winner.getAttribute('data-score-seat'),result.winner);
  assert.equal(await winner.locator('.pdk-winner-badge').innerText(),'获胜');
  const expectedSelf=room.seats.find(s=>s.playerId===c.id);
  assert.equal(await page.locator('.pdk-score-self').count(),expectedSelf?1:0);
  if(expectedSelf)assert.equal(await page.locator('[data-score-seat="'+expectedSelf.id+'"] .pdk-score-self').innerText(),'你');
  for(const seat of room.seats) {
    const row=page.locator('[data-score-seat="'+seat.id+'"]');
    const text=n=> (n>0?'+':'')+n;
    assert.equal(await row.locator('[data-score="round"]').innerText(),text(result.scores[seat.id]));
    assert.equal(await row.locator('[data-score="total"]').innerText(),text(room.scores[seat.playerId]??0));
    const rendered=await row.locator('.pdk-score-cards:not(.pdk-winning-cards) [data-played-card]').evaluateAll(els=>els.map(el=>Number(el.dataset.playedCard)));
    assert.deepEqual(rendered,state.remainingHands[seat.id]);
  }
  if(decisive){
    assert.equal(await page.locator('.pdk-winning-hand').count(),1);
    assert.equal(await page.locator('.pdk-winning-label small').innerText(),decisive.combo.label);
    const actual=await page.locator('.pdk-winning-cards [data-played-card]').evaluateAll(els=>els.map(el=>({card:Number(el.dataset.playedCard),assigned:el.querySelector('.pdk-wild-assignment')?.textContent??null})));
    const expected=playedCards(decisive.cards,decisive.combo);
    assert.deepEqual(actual.map(c=>c.card),expected.map(c=>c.card));
    for(let i=0;i<actual.length;i++){
      assert.equal(Boolean(actual[i].assigned),expected[i].asRank!==undefined);
      if(actual[i].assigned)assert.equal(actual[i].assigned,'代'+rankLabel(expected[i].asRank));
    }
    assert.equal(await winner.locator('.pdk-score-meta').innerText().then(t=>t.includes('已出完')),false);
  }else{
    assert.equal(await page.locator('.pdk-winning-hand').count(),0);
    assert.match(await page.locator('.pdk-result-header p').innerText(),/认输/);
  }
}
async function layoutCase(page,size,label) {
  await page.setViewportSize(size);
  await page.waitForFunction(w=>innerWidth===w,size.width);
  // ResizeObserver updates V2's measured floating chat position on the next frame.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const proof=await page.evaluate(()=>{
    const r=e=>e.getBoundingClientRect(),panel=document.querySelector('.pdk-settlement'),list=document.querySelector('.pdk-score-scroll'),footer=document.querySelector('.pdk-result-actions'),heading=document.querySelector('.pdk-score-heading');
    const rows=[...document.querySelectorAll('.pdk-score-row')], win=document.querySelector('.pdk-score-winner');
    const withinX=(a,b)=>r(a).left>=r(b).left-1&&r(a).right<=r(b).right+1;
    return {overflow:list.scrollWidth>list.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1,
      panel:r(panel).top>=0&&r(panel).bottom<=innerHeight+1&&r(panel).left>=0&&r(panel).right<=innerWidth+1,
      footer:r(footer).top>=r(list).bottom-1&&r(footer).bottom<=innerHeight+1,
      footerControls:[...footer.querySelectorAll('button')].map(b=>{const x=r(b),top=document.elementFromPoint(x.x+x.width/2,x.y+x.height/2);return {ok:x.height>=34&&b.contains(top),name:b.textContent,top:top?.outerHTML.slice(0,160),height:x.height};}),
      scrollHeight:list.scrollHeight,clientHeight:list.clientHeight,headHeight:r(heading).height,
      rows:rows.map(row=>({within:withinX(row,list),cards:[...row.querySelectorAll('[data-played-card]')].every(c=>withinX(c,row)&&r(c).top>=r(row).top-1&&r(c).bottom<=r(row).bottom+1),
        aligned:['round','total'].every((key,i)=>Math.abs(r(row.querySelector('[data-score="'+key+'"]')).right-r(heading.children[i+1]).right)<2),
        score:[...row.querySelectorAll('[data-score]')].every(s=>s.scrollWidth<=s.clientWidth+1)})),
      highlight:getComputedStyle(win).borderTopColor!==getComputedStyle(rows.find(r=>r!==win)).borderTopColor,
    };
  });
  assert.ok(!proof.overflow&&proof.panel&&proof.footer&&proof.footerControls.every(c=>c.ok)&&proof.highlight&&proof.rows.every(r=>r.within&&r.cards&&r.aligned&&r.score),label+' '+size.width+'x'+size.height+' '+JSON.stringify(proof));
  // Reach every row, including a winning hand hidden by the scroll viewport.
  for(const row of await page.locator('.pdk-score-row').all()){
    await row.evaluate(el=>{
      const scroll=el.closest('.pdk-score-scroll'),header=scroll.querySelector('.pdk-score-heading');
      scroll.scrollTop+=el.getBoundingClientRect().top-scroll.getBoundingClientRect().top-header.getBoundingClientRect().height;
    });
    const visible=await row.evaluate(el=>{
      const scroll=el.closest('.pdk-score-scroll'),r=el.getBoundingClientRect(),s=scroll.getBoundingClientRect(),h=scroll.querySelector('.pdk-score-heading').getBoundingClientRect();
      return r.bottom>h.bottom&&r.top<s.bottom;
    });
    assert.ok(visible,'scroll reaches row');
  }
  await page.locator('.pdk-score-winner').evaluate(el=>{
    const scroll=el.closest('.pdk-score-scroll'),h=scroll.querySelector('.pdk-score-heading');
    scroll.scrollTop+=el.getBoundingClientRect().top-scroll.getBoundingClientRect().top-h.getBoundingClientRect().height;
  });
  await shot(page,label+'-'+size.width+'x'+size.height);
}
const variants={
  2:{hand:[3,4,5,6,7].map(r=>card(r)).concat(card(9)),firstStock:card(9,1),initial:'straight',kind:'pair'},
  3:{hand:[card(4),card(4,1),card(4,2),card(4,3),52,53],kind:'bomb'},
  4:{hand:[card(7),card(7,1),card(8),card(9),52,53],kind:'consecutivePairs'},
  5:{hand:[8,9,10,11,12].map(r=>card(r)).concat(53),kind:'straight'},
  6:{hand:[card(10),card(10,1),card(10,2),card(10,3),52,53],kind:'bomb'},
};
try{
  await writeAuthFile(file,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});
  runtime=await createApp({file,secureCookies:false,roomTimings:{reconnectWindow:300000}});
  runtime.server.listen(0,'127.0.0.1');await once(runtime.server,'listening');
  origin='http://127.0.0.1:'+runtime.server.address().port;
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE&&{executablePath:process.env.CHROMIUM_EXECUTABLE}),args:['--no-sandbox']});
  const selected=process.argv.slice(2).map(Number);
  for(const n of (selected.length?selected:[2,3,4,5,6])){
    const v=variants[n];
    setupDeck(n,n,v.hand,v.firstStock);
    const group=await createRoom(n);
    try{
      await drawAll(group,n,n);
      const winner=group.clients[n-1];
      if(v.initial){
        const first=v.hand.slice(0,5);
        await takeAction(group,{type:'play',cards:first,combo:interpretations(first).find(c=>c.kind===v.initial)});
        await takeAction(group,{type:'pass'});
      }
      await until(()=>winner.latest?.match?.state.version===group.host.latest.match.state.version,'winner state current');
      const hand=winner.latest.match.state.hand;
      const combo=interpretations(hand).find(c=>c.kind===v.kind);
      assert.ok(combo,'deterministic winning combination');
      await takeAction(group,{type:'play',cards:hand,combo});
      const expected=group.host.latest;
      assert.equal(expected.match.result.reason,'win');
      assert.equal(expected.match.result.winner,'seat'+n);
      const decisive=expected.match.state.trick;
      const primary=await pageFor(group.host,n===6?sizes[4]:sizes[2]);
      try{
        await assertResult(primary.page,expected,group.host,decisive);
        // First paint of a tall table on a short screen reveals the winning row.
        if(n===6)assert.ok(await primary.page.locator('.pdk-score-winner').evaluate(row=>{
          const scroll=row.closest('.pdk-score-scroll'),r=row.getBoundingClientRect(),s=scroll.getBoundingClientRect();
          return r.bottom<=s.bottom+2&&r.top>=s.top;
        }),'winner initially visible on six-player landscape');
        for(const size of sizes)await layoutCase(primary.page,size,'win-'+n);
        assert.deepEqual(primary.errors,[]);
        if(n===6){
          for(const size of [sizes[0],sizes[6]]) {
            await primary.page.setViewportSize(size);
            await primary.page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            await primary.page.getByRole('button',{name:'聊天',exact:true}).click();
            await primary.page.getByRole('textbox',{name:'聊天消息'}).waitFor({state:'visible'});
            await primary.page.getByRole('button',{name:'关闭聊天面板',exact:true}).click();
            await primary.page.getByRole('textbox',{name:'聊天消息'}).waitFor({state:'hidden'});
            await primary.page.locator('.pdk-winning-cards').waitFor({state:'visible'});
          }

          const observer=await openObserver(group);
          const observed=await pageFor(observer,sizes[6]);
          try{
            await assertResult(observed.page,expected,observer,decisive);
            await layoutCase(observed.page,sizes[6],'observer-desktop');
            assert.ok(await observed.page.getByText('等待房主开始下一局',{exact:true}).isVisible());
            assert.deepEqual(observed.errors,[]);
          }finally{await observed.context.close();observer.socket.disconnect();}
          const winnerPage=await pageFor(winner,sizes[2]);
          try{
            await assertResult(winnerPage.page,expected,winner,decisive);
            assert.equal(await winnerPage.page.locator('.pdk-result-header h2').innerText(),'你赢了！');
            await layoutCase(winnerPage.page,sizes[2],'self-winner');
          }finally{await winnerPage.context.close();}
        }
        if(n===2){
          await primary.page.getByRole('button',{name:'再来一局'}).click();
          await primary.page.locator('.pdk-settlement').waitFor({state:'hidden'});
          await primary.page.locator('.pdk-board').waitFor({state:'visible'});
        }
      }finally{await primary.context.close();}
      console.log('PASS '+n+' players × '+sizes.length+' viewports: true '+v.kind+' winning cards, scores, seat order, scroll and footer');
    }finally{for(const c of group.clients)c.socket.disconnect();}
  }
  for(const phase of ['draw','play']){
    setupDeck(4,1,[3,4,5,6,7,8].map(r=>card(r)));
    const group=await createRoom(4);
    try{
      if(phase==='play') {
        await drawAll(group,4,1);
        const lead=[card(3)];
        await takeAction(group,{type:'play',cards:lead});
        await ack(group.clients[1],'match:forfeit');
      }else await ack(group.host,'match:forfeit');
      await until(()=>group.host.latest.match.result,'forfeit result');
      const expected=group.host.latest;
      const entry=await pageFor(group.host);
      try{
        await assertResult(entry.page,expected,group.host,null);
        for(const size of [sizes[0],sizes[2],sizes[4],sizes[6]])await layoutCase(entry.page,size,'forfeit-'+phase);
        assert.deepEqual(entry.errors,[]);
        await entry.page.getByRole('button',{name:'返回房间'}).click();
        await entry.page.locator('main.pdk-immersive').waitFor({state:'hidden'});
        await entry.page.getByRole('heading',{name:'房间成员'}).waitFor({state:'visible'});
      }finally{await entry.context.close();}
      console.log('PASS '+phase+' forfeit: no fabricated winning cards, residual cards, winner, room return');
    }finally{for(const c of group.clients)c.socket.disconnect();}
  }
  console.log('PDK V2 settlement smoke passed');
}finally{
  rulesByGame.set('paodekuai-v2',original);
  await browser?.close();for(const socket of sockets)socket.disconnect();
  if(runtime)await runtime.io.close();await rm(dir,{recursive:true,force:true});
}
