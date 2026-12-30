import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/index.js';
import { hashPassword, writeAuthFile } from '../server/auth-store.js';
import { startNavidromeFixture, fixtureUser, fixturePassword } from '../server/test-support/navidrome-fixture.js';
import { games } from '../shared/games.js';
import { botSupported } from '../shared/bots.js';
import { solve24 } from '../games/twenty-four/rules.js';
import { track as ludoTrack, trackColor as ludoColor, flightRoutes as ludoFlights, homeLanes as ludoLanes } from '../games/ludo/rules.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const appVersion = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
const dir = await mkdtemp(join(tmpdir(), 'luozuo-room-ui-'));
const file = join(dir, 'auth.json');
const sockets = [];
let runtime, fixture, browser;
const failures = [];
const selected = process.argv.slice(2);
const ids = selected.length ? selected : games.filter(g => g.available).map(g => g.id);
const ack = (socket, event, payload = {}) => socket.timeout(3000).emitWithAck(event, payload);
async function expectVisible(locator, label) {
  await locator.waitFor({state:'visible',timeout:6000}).catch(()=>{throw new Error(label+' not visible');});
}
async function overflow(page) {
  return page.evaluate(() => {
    const width=document.documentElement.clientWidth, actual=document.documentElement.scrollWidth;
    if(actual<=width+1)return null;
    const excess=[...document.querySelectorAll('main *, header *')].filter(e=>{
      const r=e.getBoundingClientRect();
      return r.width>0&&r.right>width+2&&getComputedStyle(e).visibility!=='hidden';
    }).slice(0,7).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,100),right:Math.round(e.getBoundingClientRect().right)}));
    return {width,actual,excess};
  });
}
const newGameRooms = new Set(['reversi','connect-four','jungle','ludo','twenty-four','draw-guess']);
const resizedRooms = new Set([...newGameRooms,'go','gomoku','xiangqi','minesweeper','guess-number','doudizhu','niuniu','zhajinhua','texas-holdem','fengxin-mahjong']);
const cardRooms = new Set(['doudizhu','niuniu','zhajinhua','texas-holdem','fengxin-mahjong']);
const phoneSizes = [{width:390,height:844},{width:320,height:700},{width:844,height:390}];
async function assertHit(locator, label) {
  const hit=await locator.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {ok:el.contains(target),rect:{x:r.x,y:r.y,width:r.width,height:r.height},target:target?.outerHTML.slice(0,140)};
  });
  assert.ok(hit.ok,label+' is covered or offscreen '+JSON.stringify(hit));
}
async function verifyXiangqiPieces(page) {
  await page.evaluate(() => document.fonts.ready);
  const proof = await page.locator('.xiangqi-surface').evaluate(surface => {
    const pieces = [...surface.querySelectorAll('.xiangqi-piece')];
    const seen = new Set(), transforms = new Set(), issues = [];
    for (const piece of pieces) {
      const face = getComputedStyle(piece), glyph = piece.querySelector('.xiangqi-glyph');
      if (!glyph) { issues.push('missing separately positioned glyph'); continue; }
      const key = glyph.dataset.glyph, type = piece.classList.contains('red') ? 'red' : 'black';
      seen.add(key);
      const style = getComputedStyle(glyph), matrix = new DOMMatrix(style.transform);
      transforms.add(style.transform);
      const rect = piece.getBoundingClientRect(), ink = glyph.getBoundingClientRect();
      const font = parseFloat(style.fontSize);
      const dx = parseFloat(style.getPropertyValue('--glyph-x'));
      const dy = parseFloat(style.getPropertyValue('--glyph-y'));
      const scale = parseFloat(style.getPropertyValue('--glyph-scale'));
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(scale)
        || Math.abs(matrix.e - font * dx) > .05 || Math.abs(matrix.f - font * dy) > .05
        || Math.abs(matrix.a - scale) > .001 || dy >= 0 || scale < .95 || scale > 1.05
        || Math.abs((ink.x + ink.width / 2) - (rect.x + rect.width / 2) - matrix.e) > .5
        || Math.abs((ink.y + ink.height / 2) - (rect.y + rect.height / 2) - matrix.f) > .5
        || Math.abs(rect.width - rect.height) > .5
        || !face.backgroundImage.includes(type === 'red' ? 'rgb(164, 81, 60)' : 'rgb(113, 81, 57)')
        || face.color !== (type === 'red' ? 'rgb(255, 229, 182)' : 'rgb(245, 219, 165)')
        || getComputedStyle(piece, '::after').borderRadius !== '50%') issues.push(key + ' ' + type);
    }
    return { count: pieces.length, glyphs: [...seen].sort().join(''), transforms: transforms.size,
      fontLoaded: document.fonts.check('700 24px "Xiangqi Serif"'), issues };
  });
  assert.equal(proof.count, 32, 'opening board must show 32 pieces');
  assert.equal(proof.glyphs, [...'車馬象士將砲卒俥傌相仕帥炮兵'].sort().join(''), 'all fourteen glyphs');
  assert.equal(proof.transforms, 14, 'each inscription has its own optical correction');
  assert.ok(proof.fontLoaded, 'bundled font loaded');
  assert.deepEqual(proof.issues, [], 'C material and glyph layout: ' + JSON.stringify(proof.issues));
}
async function verifyLudoBoard(page,players=2,opening=false,occupied=players){
  const board=page.locator('.ludo-board[data-layout="classic"]');
  await expectVisible(board,'traditional flight board');
  for(const [selector,count] of Object.entries({'.ludo-track':52,'.ludo-runway':24,'.ludo-base':4,'.ludo-parking':16,'.ludo-bend':4,'.ludo-flight-line':4,'.ludo-track.start':4,'.ludo-track.flight':4,'.ludo-track.landing':4,'.ludo-base:not(.is-inactive)':players})){
    assert.equal(await board.locator(selector).count(),count,selector);
  }
  if(opening) assert.equal(await board.locator('.ludo-token.parked').count(),4*occupied);
  const geometry=await board.evaluate(el=>{
    const coords=n=>[Number(n.style.gridRow)-1,Number(n.style.gridColumn)-1];
    const rect=el.getBoundingClientRect();
    const padsCentered=[...el.querySelectorAll('.ludo-base')].every(base=>{
      const color=['red','yellow','green','blue'].find(c=>base.classList.contains(c)), b=base.getBoundingClientRect();
      const pads=[...el.querySelectorAll('.ludo-parking.'+color)].map(n=>n.getBoundingClientRect());
      const l=Math.min(...pads.map(r=>r.left)),r=Math.max(...pads.map(r=>r.right)),t=Math.min(...pads.map(r=>r.top)),bot=Math.max(...pads.map(r=>r.bottom));
      const label=base.querySelector('span').getBoundingClientRect();
      const inside=rr=>rr.left>=b.left&&rr.top>=b.top&&rr.right<=b.right&&rr.bottom<=b.bottom;
      return Math.abs((l+r)/2-(b.left+b.right)/2)<1&&Math.abs((t+bot)/2-(b.top+b.bottom)/2)<1
        &&pads.every(inside)&&[...el.querySelectorAll('.ludo-token.parked.'+color)].every(n=>inside(n.getBoundingClientRect())&&inside(n.querySelector('small').getBoundingClientRect()))
        &&Math.abs((label.left+label.right)/2-(b.left+b.right)/2)<1;
    });
    return {padsCentered,track:[...el.querySelectorAll('[data-track]')].map(n=>[...coords(n),n.dataset.color]),home:[...el.querySelectorAll('[data-home]')].map(n=>[n.dataset.home,...coords(n)]),lines:[...el.querySelectorAll('[data-flight-line]')].map(n=>[n.dataset.flightLine,parseFloat(n.style.top),parseFloat(n.style.left),parseFloat(n.style.width)]),square:Math.abs(rect.width-rect.height)<1,tokensFit:[...el.querySelectorAll('.ludo-token')].every(n=>{const r=n.getBoundingClientRect();return r.left>=rect.left-1&&r.top>=rect.top-1&&r.right<=rect.right+1&&r.bottom<=rect.bottom+1;})};
  });
  assert.deepEqual(geometry.track,ludoTrack.map((cell,i)=>[...cell,ludoColor(i)]));
  assert.deepEqual(geometry.home,Object.entries(ludoLanes).flatMap(([color,lane])=>lane.map((cell,i)=>[color+'-'+i,...cell])));
  assert.ok(geometry.square&&geometry.tokensFit&&geometry.padsCentered,'board square, airplane and pads centered and inside airport');
  for(const [color,top,left,width] of geometry.lines){
    const [r,c]=ludoTrack[ludoFlights[color].from];
    assert.ok(Math.abs(top-(r+.5)/15*100)<.001&&Math.abs(left-(c+.5)/15*100)<.001&&Math.abs(width-40)<.001,'shortcut alignment '+color);
  }
}
async function verifyLudoMove(page,players=2){
  await verifyLudoBoard(page,players,true);
  const board=page.locator('.ludo-board'), roll=page.locator('.ludo-roll');
  await board.evaluate(el=>{
    window.__ludoMotionTypes=[];
    new MutationObserver(()=>{if(el.dataset.animating)window.__ludoMotionTypes.push(el.dataset.animating);}).observe(el,{attributes:true,attributeFilter:['data-animating']});
  });
  const waitMyAction=()=>page.waitForFunction(()=>!document.querySelector('.ludo-roll')?.disabled||!!document.querySelector('.ludo-plane:not([disabled])'),null,{timeout:45000});
  const rollOnce=async()=>{
    const version=Number(await board.getAttribute('data-version'));
    await roll.tap();
    await page.waitForFunction(v=>Number(document.querySelector('.ludo-board')?.dataset.version)>v,version,{timeout:10000});
  };
  let launched=false;
  for(let i=0;i<36;i++){
    await waitMyAction();
    if(await roll.isEnabled()) await rollOnce();
    const plane=page.locator('.ludo-plane:not([disabled])').first();
    if(await plane.isVisible()){
      const box=await plane.boundingBox();assert.ok(box.height>=44,'mobile aircraft action target too small');
      await plane.tap();
      await expectVisible(page.locator('.ludo-token[data-seat="red"][data-progress="0"]'),'red launched onto classic ring');
      launched=true;break;
    }
  }
  assert.ok(launched,'no six within 36 turns');
  await waitMyAction();
  await rollOnce();
  const token=page.locator('.ludo-token[data-seat="red"][data-progress="0"].can-move');
  await expectVisible(token,'launched aircraft selectable on board');
  await token.tap();
  await expectVisible(page.locator('.ludo-token[data-seat="red"]:not([data-progress="-1"]):not([data-progress="0"])'),'red aircraft actually advanced');
  await verifyLudoBoard(page,players);
  const motions=await page.evaluate(()=>window.__ludoMotionTypes);
  assert.ok(motions.includes('roll')&&motions.includes('move'),'real dice and aircraft motion '+JSON.stringify(motions));
  console.log('PASS ludo — classic coordinates, six launch, actual mobile aircraft movement and large controls');
}
async function verifyNewGameMove(id,page){
  if(id==='reversi'){
    await page.locator('.reversi-cell[data-index="19"]').tap();
    await expectVisible(page.locator('.reversi-cell[data-index="19"] .reversi-disc.black'),'Reversi placed disc');
    await page.waitForFunction(()=>document.querySelectorAll('.reversi-disc').length>=6);
  }else if(id==='connect-four'){
    await page.locator('.connect-four-column[data-column="3"]').tap();
    await expectVisible(page.locator('.connect-four-cell[data-index="38"][data-side="red"]'),'four in a row drop');
    await expectVisible(page.locator('.connect-four-cell[data-side="yellow"]').first(),'four in a row bot response');
  }else if(id==='jungle'){
    await page.locator('.jungle-cell[data-square="42"]').tap();
    await expectVisible(page.locator('.jungle-cell[data-square="35"].is-target'),'jungle legal target');
    await page.locator('.jungle-cell[data-square="35"]').tap();
    await expectVisible(page.locator('.jungle-cell[data-square="35"] .jungle-piece.red'),'jungle move');
    await page.waitForFunction(()=>document.querySelector('.jungle-status strong')?.textContent==='轮到你走棋');
  }else if(id==='ludo'){
    await verifyLudoMove(page,Number(process.env.SMOKE_LUDO_PLAYERS||2));
  }else if(id==='twenty-four'){
    const cards=await page.locator('.tf-card').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.card)));
    const expression=solve24(cards);assert.ok(expression,'generated 24 puzzle must be solvable');
    for(const token of expression.match(/\d+|[()+*/-]/g)){
      if(/^\d+$/.test(token)) await page.locator('.tf-card[data-card="'+token+'"]:not([disabled])').first().tap();
      else await page.locator('.tf-operators button[data-op="'+token+'"]').tap();
    }
    await page.getByRole('button',{name:'提交答案',exact:true}).tap();
    await expectVisible(page.locator('.tf-history'),'24 point solved');
    await page.waitForFunction(()=>document.querySelector('.tf-round strong')?.textContent.includes('2'));
  }else if(id==='draw-guess'){
    await expectVisible(page.locator('.dg-clue.private strong[data-word]'),'drawer private word');
    const canvas=page.locator('.dg-canvas.drawing');
    await canvas.scrollIntoViewIfNeeded();
    const rect=await canvas.boundingBox();assert.ok(rect);
    const cdp=await page.context().newCDPSession(page);
    const points=[{x:rect.x+rect.width*.25,y:rect.y+rect.height*.28},{x:rect.x+rect.width*.47,y:rect.y+rect.height*.66},{x:rect.x+rect.width*.70,y:rect.y+rect.height*.30}];
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
    for(const point of points.slice(1))await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
    await page.waitForFunction(()=>document.querySelector('.dg-feedback')?.textContent.includes('1 / 60'));
    await page.getByRole('button',{name:'完成绘画',exact:true}).tap();
    await page.waitForFunction(()=>!document.querySelector('.dg-clue.private'));
    await expectVisible(page.locator('.dg-history'),'draw round completed by bots');
  }
  console.log('PASS '+id+' — touch gameplay');
}
async function verifyLobbyNavigation(browser, origin, cookie) {
  const context=await browser.newContext({viewport:{width:1280,height:800},hasTouch:true,isMobile:true,colorScheme:'light'});
  try {
    const [name,...value]=cookie.split('=');
    await context.addCookies([{name,value:value.join('='),url:origin}]);
    await context.addInitScript(()=>{
      localStorage.setItem('luozuo.name','测试好友');
      localStorage.setItem('luozuo.lobby-theme','system');
    });
    const page=await context.newPage();
    const header=page.locator('.lobby-header'), logo=header.locator('.logo'), version=logo.locator('.logo-version');
    const joinRoom=header.getByRole('button',{name:'加入房间',exact:true}), profile=header.locator('.profile-trigger');
    await page.goto(origin);
    await expectVisible(version,'lobby version');
    assert.equal(await version.textContent(),appVersion,'logo must show package version');
    async function verifyWordmarkColors() {
      const colors=await logo.evaluate(el=>({
        wordmark:getComputedStyle(el.querySelector('.logo-dot').parentElement).color,
        dot:getComputedStyle(el.querySelector('.logo-dot')).color,
        version:getComputedStyle(el.querySelector('.logo-version')).color
      }));
      assert.equal(colors.dot,colors.wordmark,'brand dot must match wordmark');
      assert.notEqual(colors.version,colors.wordmark,'version must retain its accent color');
    }
    await verifyWordmarkColors();
    for(const size of [{width:1280,height:800},{width:741,height:900},...phoneSizes]){
      await page.setViewportSize(size);
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(100);
      const err=await overflow(page);assert.equal(err,null,'lobby overflow at '+size.width+' '+JSON.stringify(err));
      const controls=[logo,...await header.locator('nav button:visible').all(),joinRoom,profile];
      let right=0;
      for(const control of controls){
        await expectVisible(control,'header control at '+size.width);
        const box=await control.boundingBox();
        assert.ok(box.x>=right-1&&box.x+box.width<=size.width+1,'header control overlaps or clips at '+size.width+' '+JSON.stringify(box));
        assert.ok(box.height>=38,'header control too short at '+size.width);
        right=box.x+box.width;
        await assertHit(control,'header control at '+size.width);
      }
      if(process.env.SMOKE_SCREENSHOTS){
        await mkdir(process.env.SMOKE_SCREENSHOTS,{recursive:true});
        await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,'brand-lobby-'+size.width+'.jpg'),type:'jpeg',quality:85,clip:{x:0,y:0,width:size.width,height:Math.min(size.height,size.width>740?360:500)}});
      }
    }
    await page.setViewportSize({width:320,height:700});
    await joinRoom.tap();
    await expectVisible(page.locator('dialog[open]'),'join dialog');
    await page.locator('dialog[open]').getByRole('button',{name:'关闭',exact:true}).tap();
    await profile.tap();
    await expectVisible(page.getByRole('dialog',{name:'个人资料与设置',exact:true}),'profile dialog');
    await page.locator('dialog[open]').getByRole('button',{name:'关闭',exact:true}).tap();
    await page.emulateMedia({colorScheme:'dark'});
    await page.setViewportSize({width:390,height:844});
    await expectVisible(version,'dark version');
    await page.waitForTimeout(100);
    await verifyWordmarkColors();
    if(process.env.SMOKE_SCREENSHOTS){
      await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,'brand-lobby-dark-390.jpg'),type:'jpeg',quality:85,clip:{x:0,y:0,width:390,height:500}});
    }
    await page.emulateMedia({colorScheme:'light'});
    await page.setViewportSize({width:390,height:844});
    for(const id of newGameRooms){
      const game=games.find(item=>item.id===id);
      const card=page.locator('.game-card-main').filter({has:page.getByRole('heading',{name:game.name,exact:true})});
      await card.tap();
      await page.locator('.room-directory-heading').getByRole('button',{name:'创建房间',exact:true}).tap();
      const form=page.locator('dialog[open]');
      await expectVisible(form,'new game creation dialog');
      if(['ludo','twenty-four','draw-guess'].includes(id)){
        const players=form.getByLabel('参与人数');
        assert.equal(await players.inputValue(),id==='ludo'?'4':id==='draw-guess'?'3':'2');
        await players.selectOption(id==='ludo'?'2':'8');
        assert.equal(await players.inputValue(),id==='ludo'?'2':'8');
      }
      const err=await overflow(page);assert.equal(err,null,'creation dialog overflow '+game.name);
      await form.getByRole('button',{name:'关闭',exact:true}).tap();
      await page.locator('.room-directory-back').tap();
    }
    console.log('PASS lobby navigation — package version, desktop/tablet/phone/landscape, join/profile, dark theme, six new game creation forms');
  } finally { await context.close(); }
}
async function verifySound(page) {
  const trigger=page.locator('.template-sound-trigger').first();
  await trigger.tap();
  const panel=page.getByRole('dialog',{name:'声音设置',exact:true});
  await expectVisible(panel,'sound dialog');
  const box=await panel.boundingBox(), size=page.viewportSize();
  assert.ok(box.x>=-1&&box.y>=-1&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1,'sound dialog outside viewport '+JSON.stringify({box,size}));
  const bgm=panel.getByRole('slider',{name:'背景音乐'}), effects=panel.getByRole('slider',{name:'操作音效'});
  await bgm.fill('0');await effects.fill('50');
  const mute=panel.getByRole('button',{name:'全部静音',exact:true});
  await mute.scrollIntoViewIfNeeded();await assertHit(mute,'mute');await mute.tap();
  assert.equal(await bgm.inputValue(),'0');assert.equal(await effects.inputValue(),'0');
  const restore=panel.getByRole('button',{name:'打开声音',exact:true});
  await restore.tap();assert.equal(await effects.inputValue(),'50');assert.equal(await bgm.inputValue(),'0');
  await trigger.tap();
  await panel.waitFor({state:'hidden'});
}
async function verifyFullscreen(page,size,{fallback=false,sound=false,screenshot}={}) {
  await page.setViewportSize(size);
  if(fallback) await page.evaluate(()=>{ window.__smokeFullscreen=Element.prototype.requestFullscreen; Element.prototype.requestFullscreen=undefined; });
  const enter=page.getByRole('button',{name:'游戏全屏',exact:true});
  await enter.tap();
  const stage=page.locator('.play-stage.is-fullscreen'), exit=stage.getByRole('button',{name:'退出全屏',exact:true});
  await expectVisible(exit,'fullscreen exit '+size.width);
  assert.equal(await exit.count(),1);
  assert.equal(await stage.locator('.stage-fullscreen-btn').count(),0,'legacy overlay still rendered');
  const box=await exit.boundingBox();
  assert.ok(box.width>=44&&box.height>=44,'undersized fullscreen exit '+JSON.stringify(box));
  assert.ok(box.x>=-1&&box.y>=-1&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1,'fullscreen exit clipped '+JSON.stringify(box));
  await assertHit(exit,'fullscreen exit');
  if(fallback) assert.equal(await page.evaluate(()=>document.fullscreenElement===null),true,'CSS fallback not used');
  else assert.equal(await page.evaluate(()=>!!document.fullscreenElement),true,'native fullscreen not entered');
  // Verify neighboring status/toolbar controls retain their own hit targets.
  const neighbors=exit.locator('..').locator('button:visible');
  for(const control of await neighbors.all()) {
    const b=await control.boundingBox();
    assert.ok(b&&b.x>=-1&&b.y>=-1&&b.x+b.width<=size.width+1&&b.y+b.height<=size.height+1,'fullscreen toolbar control clipped '+JSON.stringify(b));
    await assertHit(control,'neighboring control');
  }
  if(screenshot&&process.env.SMOKE_SCREENSHOTS) {
    await mkdir(process.env.SMOKE_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,screenshot+'.jpg'),quality:75,type:'jpeg'});
  }
  if(sound) await verifySound(page);
  // Short viewports may need scrolling, but no part of the game can be trapped
  // in an overflow:hidden flex child. The fullscreen stage must reach its bottom.
  const scroll=await stage.evaluate(el=>{
    const game=el.querySelector(':scope > .play-panel');
    const gameHeight=game.scrollHeight;
    const stageHeight=el.scrollHeight;
    el.scrollTop=stageHeight;
    const reached=game.getBoundingClientRect().bottom<=el.getBoundingClientRect().bottom+2;
    const position=el.scrollTop;
    el.scrollTop=0;
    return {gameHeight,stageHeight,reached,position,hidden:game.scrollHeight>game.clientHeight+2&&getComputedStyle(game).overflowY==='hidden'};
  });
  assert.ok(!scroll.hidden&&scroll.reached&&scroll.stageHeight>=scroll.gameHeight-2,'fullscreen bottom inaccessible '+JSON.stringify(scroll));
  await exit.tap();
  await stage.waitFor({state:'detached'});
  await expectVisible(enter,'fullscreen entry restored');
  if(fallback) await page.evaluate(()=>{ Element.prototype.requestFullscreen=window.__smokeFullscreen; delete window.__smokeFullscreen; });
}
try {
  await writeAuthFile(file,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});
  fixture=await startNavidromeFixture();
  runtime=await createApp({file,secureCookies:false,roomTimings:{reconnectWindow:300000}});
  runtime.server.listen(0,'127.0.0.1');await once(runtime.server,'listening');
  const origin='http://127.0.0.1:'+runtime.server.address().port;
  async function login(role,password) {
    const res=await fetch(origin+'/api/'+role+'/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password})});
    assert.equal(res.status,200);return res.headers.get('set-cookie').split(';')[0];
  }
  const admin=await login('admin','sample-admin');
  const configured=await fetch(origin+'/api/admin/settings/music',{method:'PUT',headers:{Cookie:admin,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({url:fixture.url,username:fixtureUser,password:fixturePassword,bitrate:0})});
  assert.equal(configured.status,200);
  async function client(cookie) {
    const s=connect(origin,{transports:['websocket'],reconnection:false,extraHeaders:{Cookie:cookie}});sockets.push(s);await once(s,'connect');return s;
  }
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE&&{executablePath:process.env.CHROMIUM_EXECUTABLE}),args:['--no-sandbox']});
  await verifyLobbyNavigation(browser,origin,await login('auth','sample-access'));
  for(const id of ids) {
    let context,host,guest;const errors=[];
    try {
      const hCookie=await login('auth','sample-access'),gCookie=await login('auth','sample-access');
      host=await client(hCookie);guest=await client(gCookie);
      const made=await ack(host,'room:create',{game:id,name:'测试房主',avatarId:'fox',inviteOnly:false,...(id==='ludo'?{players:Number(process.env.SMOKE_LUDO_PLAYERS||2)}:{})});assert.ok(made.ok,made.error);
      const {code}=made.room;
      const joined=await ack(guest,'room:join',{code,name:'测试好友',avatarId:'owl',observe:id!=='score-room'});assert.ok(joined.ok,joined.error);
      context=await browser.newContext({viewport:{width:1280,height:800},hasTouch:true,isMobile:true});
      const [name,...value]=hCookie.split('=');
      await context.addCookies([{name,value:value.join('='),url:origin}]);
      await context.addInitScript(({code,token})=>{
        sessionStorage.setItem('luozuo.room.'+code,token);
        localStorage.setItem('luozuo.name','测试房主');
        localStorage.setItem('luozuo:paodekuai-v2:avatar','fox');
        localStorage.setItem('luozuo.shortcut-voice-volume','0');
      },{code,token:made.token});
      const page=await context.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin+'/room/'+code);
      await expectVisible(page.locator('main.room-scope-'+id),'room '+id);await page.waitForTimeout(250);
      const roomVersion=page.locator('.room-header .logo-version');
      await expectVisible(roomVersion,'desktop room version');
      assert.equal(await roomVersion.textContent(),appVersion);
      if(process.env.SMOKE_SCREENSHOTS&&id==='paodekuai-v2'){
        await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,'brand-room-desktop.jpg'),type:'jpeg',quality:85,clip:{x:0,y:0,width:1280,height:320}});
      }
      const invite=page.getByRole('button',{name:'邀请好友',exact:true});
      const assertUniqueInvite=async()=>{
        assert.equal(await invite.count(),1,'room should expose exactly one invite button');
        assert.equal(await page.getByRole('button',{name:'邀请朋友加入',exact:true}).count(),0,'duplicate invite');
        await expectVisible(invite,'invite');
      };
      await assertUniqueInvite();await invite.click();
      const dialog=page.locator('dialog[open]'),qr=dialog.locator('img[alt*="扫码加入"]');
      await expectVisible(qr,'QR invite');assert.match(await qr.getAttribute('src'),/^data:image\/png/);
      await dialog.getByRole('button',{name:'关闭',exact:true}).click();
      await page.setViewportSize({width:320,height:700});
      await assertUniqueInvite();
      if(id==='ludo'){
        const people=Number(process.env.SMOKE_LUDO_PLAYERS||2);
        const settings=page.getByRole('region',{name:'房间设置'});
        await expectVisible(settings,'mobile room settings');
        for(const configured of [2,3,4,people]){
          await settings.getByRole('button',{name:configured+' 人',exact:true}).tap();
          await page.waitForFunction(n=>document.querySelectorAll('.match-player').length===n,configured);
          await verifyLudoBoard(page,configured,true,1);
          assert.equal(await settings.getByRole('button',{name:configured+' 人',exact:true}).getAttribute('aria-pressed'),'true');
        }
        await settings.getByRole('button',{name:/一键补齐机器人/}).tap();
        await expectVisible(page.getByRole('button',{name:'开始游戏',exact:true}),'quick fill start');
        await page.waitForFunction(n=>document.querySelectorAll('.ludo-base:not(.is-inactive):not(.is-empty)').length===n,people);
        await verifyLudoBoard(page,people,true);
        if(people===4){
          await settings.getByRole('button',{name:'2 人',exact:true}).tap();
          const confirmation=page.getByRole('dialog',{name:'调整对局人数？'});
          await expectVisible(confirmation,'confirm removal of extra bots');
          await confirmation.getByRole('button',{name:'确认调整',exact:true}).tap();
          await page.waitForFunction(()=>document.querySelectorAll('.match-player').length===2);
          await verifyLudoBoard(page,2,true);
          await settings.getByRole('button',{name:'4 人',exact:true}).tap();
          await page.waitForFunction(()=>document.querySelectorAll('.match-player').length===4);
          await verifyLudoBoard(page,4,true,2);
          await settings.getByRole('button',{name:/一键补齐机器人/}).tap();
          await page.waitForFunction(()=>document.querySelectorAll('.ludo-base:not(.is-inactive):not(.is-empty)').length===4);
        }
        console.log('PASS ludo — visible mobile room settings, 2/3/4 and only occupied airports, quick fill');
      } else if(newGameRooms.has(id)){
        await page.setViewportSize({width:1280,height:800});
        for(const seat of made.room.seats.filter(seat=>!seat.playerId)){
          const quick=page.getByRole('button',{name:'添加机器人',exact:true});
          const add=await quick.isVisible()?quick:page.getByRole('button',{name:'机器人',exact:true}).first();
          await add.click();
          await expectVisible(page.getByRole('dialog',{name:'添加机器人'}),'new game bot picker');
          await page.getByRole('button',{name:'添加标准难度机器人',exact:true}).click();
          await page.getByRole('dialog',{name:'添加机器人'}).waitFor({state:'hidden'});
        }
        await expectVisible(page.getByRole('button',{name:'开始游戏',exact:true}),'new game start');
      } else if(id==='xiangqi'||id==='go'){
        await page.getByRole('button',{name:'添加机器人',exact:true}).tap();
        await expectVisible(page.getByRole('dialog',{name:'添加机器人'}),'bot difficulty picker');
        await page.getByRole('button',{name:'添加标准难度机器人',exact:true}).tap();
        await expectVisible(page.getByRole('button',{name:'开始游戏',exact:true}),'start with bot');
        assert.equal(await page.getByRole('button',{name:'开始游戏',exact:true}).isEnabled(),true);
      } else if(resizedRooms.has(id)||id==='paodekuai-v2'){
        if(!botSupported(id)){
          const seat=made.room.seats.find(seat=>!seat.playerId);
          const seated=await ack(guest,'room:seat',{seatId:seat.id});assert.ok(seated.ok,seated.error);
        } else {
          await page.setViewportSize({width:1280,height:800});
          const add=page.getByRole('button',{name:'机器人',exact:true});
          for(const seat of made.room.seats.filter(seat=>!seat.playerId)){
            await add.first().click();
            await page.getByRole('button',{name:'添加休闲难度机器人',exact:true}).click();
            await page.getByRole('dialog',{name:'添加机器人'}).waitFor({state:'hidden'});
          }
        }
      }
      await page.setViewportSize({width:1280,height:800});
      await assertUniqueInvite();
      if(id==='xiangqi') await verifyXiangqiPieces(page);
      if(id==='ludo') await verifyLudoBoard(page,Number(process.env.SMOKE_LUDO_PLAYERS||2),true);
      if(process.env.SMOKE_SCREENSHOTS&&newGameRooms.has(id)) await page.locator('.play-panel').screenshot({path:join(process.env.SMOKE_SCREENSHOTS,id+'-desktop.jpg'),type:'jpeg',quality:82});
      if(process.env.SMOKE_SCREENSHOTS&&id==='xiangqi') await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,'xiangqi-desktop.jpg'),type:'jpeg',quality:88});
      if(id!=='music-room'){
        const avatar=page.locator('main.room-scope-'+id+' .avatar').filter({hasText:'🦉'});
        assert.ok(await avatar.count()>0||id==='paodekuai-v2','friend avatar not rendered');
      }
      const chat=page.getByRole('textbox',{name:'聊天消息'});
      if(!await chat.isVisible()){
        const entry=page.locator('.room-header-slot button[aria-label^="房间聊天"]').first();
        if(await entry.isVisible())await entry.click();else await page.getByRole('button',{name:/^聊天/}).first().click();
      }
      await expectVisible(chat,'chat');await chat.fill('浏览器回归');
      await page.getByRole('button',{name:'发送消息',exact:true}).click();
      await expectVisible(page.getByText('浏览器回归',{exact:true}).last(),'sent message');
      const emoji=page.getByRole('button',{name:/^(发送表情|表情)$/}).first();
      if(await emoji.isVisible()){
        await emoji.click();
        assert.equal(await page.getByRole('button',{name:/^发送表情：/}).count(),24,'emoji count');
        await emoji.click();
      }
      const deskError=await overflow(page);if(deskError)throw new Error('desktop overflow '+JSON.stringify(deskError));
      for(const size of phoneSizes){
        await page.setViewportSize(size);await page.waitForTimeout(200);
        const err=await overflow(page);if(err)throw new Error(size.width+'px overflow '+JSON.stringify(err));
        if(id==='xiangqi') await verifyXiangqiPieces(page);
        if(id==='ludo') await verifyLudoBoard(page,Number(process.env.SMOKE_LUDO_PLAYERS||2),true);
      }
      if(id==='xiangqi'){
        await page.emulateMedia({colorScheme:'dark'});
        await verifyXiangqiPieces(page);
        await page.emulateMedia({colorScheme:'light'});
        console.log('PASS xiangqi C pieces — 32 pieces, 14 independent glyph corrections, light/dark and responsive sizes');
      }
      await page.setViewportSize({width:320,height:700});
      await page.waitForTimeout(200);
      await assertUniqueInvite();await invite.click();
      await expectVisible(qr,'mobile QR');
      const inviteBox=await dialog.boundingBox();
      assert.ok(inviteBox.x>=-1&&inviteBox.x+inviteBox.width<=321,'mobile invite clipped');
      await dialog.getByRole('button',{name:'关闭',exact:true}).click();
      const more=page.getByRole('button',{name:'更多工具',exact:true});
      if(await more.isVisible())await more.click();
      const voice=page.locator('button.voice-trigger').first();
      if(await voice.isVisible()){
        await voice.click();
        const panel=page.getByRole('dialog',{name:'房间语音',exact:true});
        await expectVisible(panel,'mobile voice settings');
        const box=await panel.boundingBox();
        assert.ok(box.x>=-1&&box.x+box.width<=321,'mobile voice settings clipped '+JSON.stringify(box));
        const shortcut=panel.getByRole('slider',{name:'快捷语音音量'});
        await expectVisible(shortcut,'shortcut volume');
        assert.equal(await shortcut.inputValue(),'0','public zero shortcut volume');
        await voice.click();
      }
      const sound=page.getByRole('button',{name:/^(打开)?声音设置$/}).first();
      if(await sound.isVisible()){
        await sound.click();
        const panel=page.getByRole('dialog',{name:'声音设置',exact:true});
        await expectVisible(panel,'mobile sound settings');
        const box=await panel.boundingBox();
        assert.ok(box.x>=-1&&box.x+box.width<=321,'mobile sound settings clipped '+JSON.stringify(box));
        await expectVisible(panel.getByRole('slider',{name:'背景音乐'}),'BGM level');
        await expectVisible(panel.getByRole('slider',{name:'操作音效'}),'sound level');
        await sound.click();
      }
      if(await more.isVisible() && await more.getAttribute('aria-expanded')==='true')await more.click();
      if(!await chat.isVisible()){
        const entry=page.locator('.room-header-slot button[aria-label^="房间聊天"]').first();
        if(await entry.isVisible())await entry.click();else await page.getByRole('button',{name:/^聊天/}).first().click();
      }
      await expectVisible(chat,'mobile chat');
      await chat.fill('手机聊天');
      await page.getByRole('button',{name:'发送消息',exact:true}).click();
      await expectVisible(page.getByText('手机聊天',{exact:true}).last(),'mobile sent message');
      await page.setViewportSize({width:390,height:844});
      if(resizedRooms.has(id)){
        for(const size of phoneSizes) await verifyFullscreen(page,size,{sound:cardRooms.has(id)&&size.width===844});
        if(cardRooms.has(id)) await verifySound(page);
        await page.setViewportSize({width:390,height:844});
        const startName=['doudizhu','texas-holdem','fengxin-mahjong'].includes(id)?'准备':['niuniu','zhajinhua'].includes(id)?'开始对局':'开始游戏';
        const start=page.getByRole('button',{name:startName,exact:true}).first();
        await start.tap();
        await start.waitFor({state:'hidden'});
        if(!['niuniu','zhajinhua'].includes(id)) await expectVisible(page.getByRole('button',{name:'认输',exact:true}).first(),'active match controls');
        if(id==='go'||id==='gomoku'){
          const point=page.getByRole('button',{name:'H8 空位',exact:true});
          if(id==='go') assert.equal(await page.getByRole('button',{name:'悔棋',exact:true}).isDisabled(),true,'undo enabled on empty board');
          await point.tap();
          await expectVisible(page.getByRole('button',{name:/^H8 (黑棋|白棋)$/}),'mobile board move');
          if(id==='go'){
            assert.equal(await page.getByRole('button',{name:'悔棋',exact:true}).isEnabled(),true,'undo not enabled after move');
            await expectVisible(page.locator('.go-board-stone.white:not(.go-ghost)').first(),'Go bot response');
            assert.equal(await page.locator('.go-board-stone.white:not(.go-ghost)').count(),1);
          }
        }
        if(id==='xiangqi'){
          await page.locator('[data-square="54"]').tap();
          await page.locator('[data-square="45"]').tap();
          await expectVisible(page.locator('[data-square="45"] .xiangqi-piece.red'),'Xiangqi human move');
          await page.waitForFunction(()=>document.querySelector('.xiangqi-status strong')?.textContent==='轮到你走棋');
          await page.getByRole('button',{name:'棋谱',exact:true}).tap();
          await expectVisible(page.locator('.xiangqi-record tbody tr').first(),'move record after bot reply');
          assert.ok(await page.locator('.xiangqi-record tbody tr').count()>=1);
          await page.locator('dialog[open]').getByRole('button',{name:'关闭',exact:true}).tap();
          if(process.env.SMOKE_SCREENSHOTS) await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,'xiangqi-mobile.jpg'),type:'jpeg',quality:88});
        }
        if(newGameRooms.has(id)){
          await verifyNewGameMove(id,page);
          for(const size of phoneSizes){
            await page.setViewportSize(size);
            assert.equal(await overflow(page),null,id+' active board overflows at '+size.width);
          }
          await page.setViewportSize({width:390,height:844});
          if(process.env.SMOKE_SCREENSHOTS) await page.locator('.play-panel').screenshot({path:join(process.env.SMOKE_SCREENSHOTS,id+'-mobile.jpg'),type:'jpeg',quality:82});
          await page.emulateMedia({colorScheme:'dark'});
          assert.equal(await overflow(page),null,id+' active dark theme overflow');
          await page.emulateMedia({colorScheme:'light'});
        }
        for(const size of phoneSizes) await verifyFullscreen(page,size,{sound:cardRooms.has(id)&&size.width===844,screenshot: id+'-active-fullscreen-'+size.width});
        await verifyFullscreen(page,phoneSizes[1],{fallback:true});
        if(id==='ludo'){
          await page.setViewportSize({width:390,height:844});
          await page.getByRole('button',{name:'认输',exact:true}).tap();
          const confirmation=page.getByRole('dialog',{name:'确定认输？'});
          await confirmation.getByRole('button',{name:'认输',exact:true}).tap();
          await expectVisible(page.getByRole('button',{name:'再来一局',exact:true}),'ludo ended');
          const people=Number(process.env.SMOKE_LUDO_PLAYERS||2),next=people===4?3:4;
          await page.getByRole('region',{name:'房间设置'}).getByRole('button',{name:next+' 人',exact:true}).tap();
          if(next<people)await page.getByRole('dialog',{name:'调整对局人数？'}).getByRole('button',{name:'确认调整',exact:true}).tap();
          await page.waitForFunction(n=>document.querySelectorAll('.match-player').length===n && document.querySelector('.ludo-board').dataset.version==='0',next);
          await verifyLudoBoard(page,next,true,Math.min(people,next));
          assert.equal(await page.getByRole('button',{name:'再来一局',exact:true}).count(),0,'old result must be cleared');
          console.log('PASS ludo — count changed after result, board immediately reset');
        }
      }
      if(id==='paodekuai-v2'){
        await page.getByRole('button',{name:'开始游戏',exact:true}).click();
        await expectVisible(page.locator('main.pdk-immersive'),'immersive match');
        await assertUniqueInvite();
        await invite.tap();
        await expectVisible(qr,'immersive QR');
        await dialog.getByRole('button',{name:'关闭',exact:true}).tap();
        const more=page.getByRole('button',{name:'更多工具',exact:true});
        if(await more.isVisible())await more.click();
        const trigger=page.locator('button.voice-trigger').first();
        await trigger.click();
        await expectVisible(page.getByRole('slider',{name:'快捷语音音量'}),'immersive shortcut volume');
        await trigger.click();
        if(await more.isVisible()&&await more.getAttribute('aria-expanded')==='true')await more.click();
        const err=await overflow(page);if(err)throw new Error('immersive mobile overflow '+JSON.stringify(err));
      }
      if(process.env.SMOKE_SCREENSHOTS&&['gomoku','doudizhu','voice-room','paodekuai-v2'].includes(id)){
        await mkdir(process.env.SMOKE_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,id+'.jpg'),quality:70,type:'jpeg'});
      }
      if(errors.length)throw new Error('page errors '+errors.join('; '));
      console.log('PASS '+id+' — QR, chat, volume settings, desktop/mobile/landscape, no uncaught errors');
    }catch(error){failures.push(id+': '+error.message);console.error('FAIL '+id+': '+error.message);}
    finally{if(context)await context.close();host?.disconnect();guest?.disconnect();}
  }
}finally{
  await browser?.close();for(const socket of sockets)socket.disconnect();if(runtime)await runtime.io.close();await fixture?.close();await rm(dir,{recursive:true,force:true});
}
console.log('Room UI smoke: '+(ids.length-failures.length)+'/'+ids.length+' passed');
if(failures.length)process.exitCode=1;
