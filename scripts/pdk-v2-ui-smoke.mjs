import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/index.js';
import { hashPassword, writeAuthFile } from '../server/auth-store.js';
import { isWild } from '../games/paodekuai-v2/cards.js';

// Run against a fresh local server and real WebSocket state, never production.
// Build first, then: PLAYWRIGHT_MODULE=playwright node scripts/pdk-v2-ui-smoke.mjs
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dir = await mkdtemp(join(tmpdir(), 'luozuo-pdk-v2-ui-'));
const authFile = join(dir, 'auth.json');
const sockets = [];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let runtime, browser, origin;
const screenshots = process.env.SMOKE_SCREENSHOTS;
const sizes = [
  {width:320,height:640}, {width:360,height:740}, {width:390,height:844},
  {width:430,height:932}, {width:640,height:360}, {width:844,height:390},
  {width:1280,height:800},
];
async function until(predicate, label, ms = 5000) {
  const limit = Date.now() + ms;
  while (Date.now() < limit) {
    if (await predicate()) return;
    await wait(20);
  }
  assert.fail(label);
}
async function ack(client, event, payload={}) {
  const reply = await client.socket.timeout(3000).emitWithAck(event, payload);
  assert.ok(reply.ok, event + ': ' + reply.error);
  return reply;
}
async function login() {
  const r = await fetch(origin + '/api/auth/login', {
    method:'POST', headers:{Origin:origin,'Content-Type':'application/json'}, body:JSON.stringify({password:'sample-access'}),
  });
  assert.equal(r.status,200);
  return r.headers.get('set-cookie').split(';')[0];
}
async function newClient() {
  const cookie = await login();
  const socket = connect(origin, {transports:['websocket'],reconnection:false,extraHeaders:{Cookie:cookie}});
  sockets.push(socket);
  const client = {socket,cookie,latest:null};
  socket.on('room:update', room => { client.latest=room; });
  await once(socket,'connect');
  return client;
}
async function newRoom(n, inspectDraw = false) {
  const host = await newClient();
  const made = await ack(host,'room:create',{game:'paodekuai-v2',name:'牌桌测试房主',avatarId:'fox',players:n,base:10});
  host.id=made.room.selfId; host.token=made.token; host.code=made.room.code;
  const clients=[host];
  for (let i=2;i<=n;i++) {
    const guest=await newClient();
    const joined=await ack(guest,'room:join',{code:host.code,name:'很长的测试玩家昵称'+i,avatarId:'owl'});
    guest.id=joined.room.selfId; guest.token=joined.token; guest.code=host.code; clients.push(guest);
  }
  await until(()=>host.latest?.seats.every(seat=>seat.playerId),'all seats occupied');
  await ack(host,'match:start');
  await until(()=>host.latest?.match?.state.phase==='draw','first round draw');
  if(inspectDraw) {
    // A spectator sees every seat and can chat during the initial draw.
    const observer=await joinObserver(host);
    const {page,context,errors}=await pageFor(observer);
    try {
      await assertScores(page,host.latest,null);
      await layoutCase(page,{width:390,height:844},host.latest,null,'draw-observer');
      assert.deepEqual(errors,[]);
    }finally{await context.close();observer.socket.disconnect();}
  }
  // Actual settlement generates positive and negative cumulative scores; the
  // next round reuses the winner as banker and enters the playing layout.
  await ack(host,'match:forfeit');
  await until(()=>host.latest?.match?.result,'first round settled');
  assert.ok(Object.values(host.latest.scores).some(s=>s>0));
  assert.ok(Object.values(host.latest.scores).some(s=>s<0));
  await ack(host,'match:start');
  await until(()=>clients[1].latest?.match?.state.phase==='play'&&!clients[1].latest.match.result,'second round starts');
  return {host,clients,latest:()=>clients[1].latest};
}
async function joinObserver(host) {
  const observer=await newClient();
  const joined=await ack(observer,'room:join',{code:host.code,name:'观战测试者',observe:true});
  observer.id=joined.room.selfId; observer.token=joined.token; observer.code=host.code;
  return observer;
}
async function pageFor(client, size={width:390,height:844}) {
  const context=await browser.newContext({viewport:size,deviceScaleFactor:1,isMobile:size.width<900,hasTouch:size.width<900});
  const [name,...value]=client.cookie.split('=');
  await context.addCookies([{name,value:value.join('='),url:origin}]);
  await context.addInitScript(({code,token})=>{
    sessionStorage.setItem('luozuo.room.'+code,token);
    localStorage.setItem('luozuo:paodekuai-v2:shortcut-volume','0');
    localStorage.setItem('luozuo:paodekuai-v2:auto-pass','false');
  },{code:client.code,token:client.token});
  const page=await context.newPage();page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/room/'+client.code);
  await page.locator('main.pdk-immersive').waitFor({state:'visible'});
  await page.locator('.pdk-seat-score').first().waitFor({state:'visible'});
  return {page,context,errors};
}
const chat = page=>page.getByRole('button',{name:'聊天',exact:true});
const input = page=>page.getByRole('textbox',{name:'聊天消息'});
const send = page=>page.getByRole('button',{name:'发送消息',exact:true});
const history = page=>page.getByRole('button',{name:'聊天记录',exact:true});
const close = page=>page.getByRole('button',{name:'关闭聊天面板',exact:true});
async function shot(page, name) {
  if (screenshots) {await mkdir(screenshots,{recursive:true});await page.screenshot({path:join(screenshots,name+'.jpg'),type:'jpeg',quality:85});}
}
async function assertScores(page, room, selfId) {
  const expected = room.seats.filter(s=>s.playerId!==selfId).map(s=>({id:s.id,score:'累计 '+((room.scores[s.playerId]??0)>0?'+':'')+(room.scores[s.playerId]??0)}));
  await page.waitForFunction(n=>document.querySelectorAll('.pdk-seat .pdk-seat-score').length===n,expected.length);
  const proof = await page.locator('.pdk-seat').evaluateAll(seats=>seats.map(seat=>{
    const score=seat.querySelector('.pdk-seat-score'),value=score.querySelector('.pdk-score-value');
    const r=score.getBoundingClientRect(), status=seat.querySelector('.pdk-seat-status').getBoundingClientRect();
    const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {id:seat.dataset.seat,score:value.textContent,visible:r.height>=9&&r.width>0&&getComputedStyle(score).display!=='none',
      clipped:score.scrollWidth>score.clientWidth+1,overlap:r.bottom>status.top+1,
      hit:seat.contains(top),within:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1};
  }));
  assert.equal(proof.length,expected.length);
  for(const expectedSeat of expected) {
    const actual=proof.find(s=>s.id===expectedSeat.id);
    assert.equal(actual?.score,expectedSeat.score);
    assert.ok(actual.visible&&!actual.clipped&&!actual.overlap&&actual.hit&&actual.within,JSON.stringify(actual));
  }
  if(selfId) {
    const own=room.scores[selfId]??0;
    const text=await page.locator('.pdk-self-meta > small').innerText();
    assert.ok(text.includes('累计 '+(own>0?'+':'')+own),text);
  }
}
async function hit(locator,label) {
  await locator.waitFor({state:'visible'});
  const proof=await locator.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {ok:el.contains(top),x:r.x,y:r.y,w:r.width,h:r.height,top:top?.outerHTML.slice(0,120)};
  });
  assert.ok(proof.ok&&proof.w>0&&proof.h>0,label+': '+JSON.stringify(proof));
}
async function bounds(page) {
  return page.evaluate(()=>{
    const rect=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(x=>Math.round(x));};
    return {board:rect(document.querySelector('.pdk-board')),footer:document.querySelector('.pdk-footer')?rect(document.querySelector('.pdk-footer')):null};
  });
}
async function layoutCase(page, size, room, selfId, n) {
  await page.setViewportSize(size);
  const mobile=size.width<900;
  await page.waitForFunction(m=>document.querySelector('main.pdk-immersive').classList.contains('pdk-mobile-chat')===m,mobile);
  await assertScores(page,room,selfId);
  const before=await bounds(page);
  await chat(page).click();
  await input(page).waitFor({state:'visible'});
  await hit(input(page),'input');
  await hit(send(page),'send always visible');
  assert.ok(await send(page).isDisabled(),'empty send disabled');
  if(mobile) {
    assert.deepEqual(await bounds(page),before,'chat must not reflow board or hand');
    for (const name of ['发送表情','快捷语音','聊天记录','关闭聊天面板']) await hit(page.getByRole('button',{name,exact:true}),name);
    const width=(await input(page).boundingBox()).width;
    await input(page).fill('保留草稿');
    assert.equal((await input(page).boundingBox()).width,width,'typing must not shrink input');
    assert.ok(await send(page).isEnabled());
    await input(page).fill('');
    const layout=await page.locator('.room-side').boundingBox();
    assert.ok(layout.x>=0&&layout.y>=0&&layout.x+layout.width<=size.width+1&&layout.y+layout.height<=size.height+1,JSON.stringify(layout));
    await shot(page,'pdk-'+n+'-'+size.width+'x'+size.height+'-chat');
    // All three secondary panels remain usable even on crowded short screens.
    for(const [tool,popup,control,closeName] of [
      ['发送表情','.pdk-emoji-picker','.pdk-emoji-grid button','关闭表情'],
      ['快捷语音','.pdk-voice-picker','.pdk-voice-picker > button','关闭快捷语音'],
      ['聊天记录','.messages','.pdk-preview-switch','关闭聊天记录'],
    ]) {
      await page.getByRole('button',{name:tool,exact:true}).click();
      const panel=page.locator(popup);
      await panel.waitFor({state:'visible'});
      const box=await panel.boundingBox();
      assert.ok(box.height>=36&&box.x>=0&&box.y>=0&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1,tool+': '+JSON.stringify(box));
      await hit(page.locator(control).first(),tool+' first control');
      await hit(page.getByRole('button',{name:closeName,exact:true}),closeName);
      await page.getByRole('button',{name:closeName,exact:true}).click();
    }
  } else {
    await hit(page.getByRole('button',{name:'发送表情',exact:true}),'desktop emoji');
    await hit(page.getByRole('button',{name:'快捷语音',exact:true}),'desktop voice');
  }
  await close(page).click();
  await input(page).waitFor({state:'hidden'});
  assert.deepEqual(await bounds(page),before,'board must restore after closing');
  await shot(page,'pdk-'+n+'-'+size.width+'x'+size.height+'-table');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
}
async function driveToHost(group) {
  let room=group.latest();
  for(let i=0;i<group.clients.length+1;i++) {
    if(room.match.state.turn===room.seats[0].id)return;
    const seat=room.seats.find(s=>s.id===room.match.state.turn);
    const client=group.clients.find(c=>c.id===seat.playerId);
    assert.ok(client&&client!==group.host);
    await until(()=>client.latest?.match?.state?.version===room.match.state.version
      &&client.latest.match.state.turn===seat.id
      &&client.latest.match.clock?.id===room.match.clock?.id,'acting guest has current turn');
    const {state,clock}=client.latest.match;
    const action=state.trick?{type:'pass'}:{type:'play',cards:[state.hand.find(c=>!isWild(c))]};
    assert.ok(action.type==='pass'||action.cards[0]!==undefined);
    const version=state.version;
    await ack(client,'match:play',{id:state.id,version,turnId:clock.id,...action});
    await until(()=>group.latest().match.state.version>version,'turn advances');
    room=group.latest();
  }
  assert.fail('host did not get turn');
}
async function interaction(page, group) {
  const {clients,latest}=group;
  await chat(page).tap();
  await input(page).tap();
  await input(page).fill('换轮仍保留的草稿');
  // Artificially shrink visualViewport only (as a virtual keyboard does).
  // The real responsive DOM, positioning observer and focus remain in use.
  await page.evaluate(()=>{
    const vv=window.visualViewport;
    Object.defineProperty(vv,'height',{configurable:true,value:480});
    vv.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(()=>document.querySelector('.room-side').getBoundingClientRect().bottom<=481);
  assert.equal(await input(page).evaluate(el=>el===document.activeElement),true);
  await shot(page,'pdk-4-keyboard-geometry');
  await driveToHost(group);
  await page.locator('.pdk-chat-return').waitFor({state:'visible'});
  assert.equal(await input(page).inputValue(),'换轮仍保留的草稿');
  assert.equal(await input(page).evaluate(el=>el===document.activeElement),true,'turn must not steal keyboard focus');
  await page.evaluate(()=>{delete window.visualViewport.height;window.visualViewport.dispatchEvent(new Event('resize'));});
  await close(page).tap();
  await input(page).waitFor({state:'hidden'});
  await chat(page).tap();
  assert.equal(await input(page).inputValue(),'换轮仍保留的草稿','draft retained after close');
  await input(page).tap();
  await send(page).tap();
  await until(()=>latest().messages.some(m=>m.text==='换轮仍保留的草稿'),'text reaches server');
  await page.waitForFunction(()=>document.querySelector('.pdk-chat-input').value==='');
  assert.ok(await input(page).isVisible(),'send does not close composer');
  assert.equal(await input(page).evaluate(el=>el===document.activeElement),true,'send preserves input focus');
  await wait(500);
  await input(page).fill('第二条消息');
  await input(page).press('Enter');
  await until(()=>latest().messages.some(m=>m.text==='第二条消息'),'Enter sends');
  await page.waitForFunction(()=>document.querySelector('.pdk-chat-input').value==='');
  // Try a second immediate send through the real rate limiter.
  await input(page).fill('太快时保留草稿');
  await send(page).click();
  await page.waitForFunction(()=>document.querySelector('.pdk-chat-status').textContent.includes('草稿已保留')||document.querySelector('.pdk-chat-input').value==='');
  if(!latest().messages.some(m=>m.text==='太快时保留草稿')) {
    assert.equal(await input(page).inputValue(),'太快时保留草稿','rejected send retains text');
    assert.equal(await send(page).getAttribute('data-status'),'failed');
    await wait(510);await send(page).tap();
    await until(()=>latest().messages.some(m=>m.text==='太快时保留草稿'),'retry text succeeds');
  }
  await page.waitForFunction(()=>document.querySelector('.pdk-chat-input').value==='');
  // Game IME guard and Unicode length limit.
  await input(page).evaluate(el=>{el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));});
  await input(page).fill('拼音输入中');
  await input(page).press('Enter');
  assert.ok(!latest().messages.some(m=>m.text==='拼音输入中'),'IME Enter cannot send');
  await input(page).evaluate(el=>{el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'拼音输入中'}));});
  await input(page).fill('草稿'.repeat(110));assert.equal([...(await input(page).inputValue())].length,200);
  await input(page).fill('保留给表情');
  await wait(500);
  await page.getByRole('button',{name:'发送表情',exact:true}).tap();
  await page.locator('.pdk-emoji-grid').waitFor({state:'visible'});
  assert.equal(await page.locator('.pdk-emoji-grid button').count(),24);
  await shot(page,'pdk-4-emoji');
  await page.locator('.pdk-emoji-grid button').first().tap();
  await until(()=>latest().messages.some(m=>m.kind==='reaction'&&m.from===group.host.id),'emoji delivered');
  assert.equal(await input(page).inputValue(),'保留给表情');
  await wait(500);
  await page.getByRole('button',{name:'快捷语音',exact:true}).tap();
  await page.locator('.pdk-voice-picker').waitFor({state:'visible'});
  await shot(page,'pdk-4-voice');
  await page.locator('.pdk-voice-picker > button').first().tap();
  await until(()=>latest().messages.some(m=>m.kind==='voice'&&m.from===group.host.id),'voice delivered');
  assert.equal(await input(page).inputValue(),'保留给表情');
  await page.getByRole('button',{name:'快捷语音',exact:true}).tap();
  assert.equal(await page.locator('.pdk-voice-picker > button').first().isDisabled(),true);
  await page.getByRole('button',{name:'关闭快捷语音',exact:true}).tap();

  await ack(clients[1],'chat:send',{text:'好友发来的新消息'});
  await history(page).locator('.pdk-chat-dot').waitFor({state:'visible'});
  await history(page).tap();
  await page.getByRole('log',{name:'聊天记录'}).getByText('好友发来的新消息',{exact:true}).waitFor({state:'visible'});
  await history(page).locator('.pdk-chat-dot').waitFor({state:'hidden'});
  const toggle=page.getByRole('switch',{name:'显示悬浮消息'});
  await hit(toggle,'floating preview switch');
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  await toggle.tap();
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  assert.equal(await page.evaluate(()=>localStorage.getItem('luozuo:paodekuai-v2:chat-preview')),'off');
  await shot(page,'pdk-4-history');
  await toggle.tap();
  await page.getByRole('button',{name:'关闭聊天记录'}).tap();
  assert.equal(await input(page).inputValue(),'保留给表情');
  await input(page).fill('');
  await close(page).tap();
  await page.locator('.pdk-hand').waitFor({state:'visible'});
  const card=page.locator('.pdk-hand button, .pdk-hand [role="checkbox"]').first();
  await hit(card,'hand remains accessible');
  console.log('PASS 4-player interaction: keyboard geometry, turn change, draft, text/Enter, rate limit, IME, emoji, voice cooldown, history unread & preview switch');
}
try {
  await writeAuthFile(authFile,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});
  runtime=await createApp({file:authFile,secureCookies:false,roomTimings:{reconnectWindow:300000}});
  runtime.server.listen(0,'127.0.0.1');await once(runtime.server,'listening');
  origin='http://127.0.0.1:'+runtime.server.address().port;
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE&&{executablePath:process.env.CHROMIUM_EXECUTABLE}),args:['--no-sandbox']});
  const selected=process.argv.slice(2).map(Number);
  for (const n of (selected.length?selected:[2,3,4,5,6])) {
    const group=await newRoom(n,n===6);
    const {page,context,errors}=await pageFor(group.host);
    try {
      if(n===4)await interaction(page,group);
      for(const size of sizes)await layoutCase(page,size,group.latest(),group.host.id,n);
      assert.deepEqual(errors,[]);
      if(n===6) {
        const observer=await joinObserver(group.host);
        const observed=await pageFor(observer);
        try {
          for(const size of [sizes[0],sizes[2],sizes[5],sizes[6]])await layoutCase(observed.page,size,group.latest(),null,'6-observer');
          assert.deepEqual(observed.errors,[]);
          const desktop=await pageFor(observer,sizes[6]);
          try {
            await chat(desktop.page).click();
            await input(desktop.page).fill('桌面观战聊天');
            await send(desktop.page).click();
            await until(()=>group.latest().messages.some(m=>m.text==='桌面观战聊天'),'desktop chat arrives');
            await desktop.page.getByRole('log',{name:'聊天记录'}).getByText('桌面观战聊天',{exact:true}).waitFor({state:'visible'});
            await close(desktop.page).click();
            assert.deepEqual(desktop.errors,[]);
            console.log('PASS native desktop context: observer sends and reads text');
          }finally{await desktop.context.close();}
          console.log('PASS six-seat observer: draw and play, all six scores and chat in four viewports');
        }finally{await observed.context.close();observer.socket.disconnect();}
      }
      console.log('PASS '+n+' players × '+sizes.length+' viewports: opponent scores, composer geometry, stable send, accessible hand');
    } finally {await context.close();for(const c of group.clients)c.socket.disconnect();}
  }
  console.log('PDK V2 mobile/desktop UI smoke passed');
}finally{
  await browser?.close();for(const s of sockets)s.disconnect();if(runtime)await runtime.io.close();await rm(dir,{recursive:true,force:true});
}
