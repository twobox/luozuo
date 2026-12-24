import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/index.js';
import { hashPassword, writeAuthFile } from '../server/auth-store.js';
import { startNavidromeFixture, fixtureUser, fixturePassword } from '../server/test-support/navidrome-fixture.js';
import { games } from '../shared/games.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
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
  for(const id of ids) {
    let context,host,guest;const errors=[];
    try {
      const hCookie=await login('auth','sample-access'),gCookie=await login('auth','sample-access');
      host=await client(hCookie);guest=await client(gCookie);
      const made=await ack(host,'room:create',{game:id,name:'测试房主',avatarId:'fox',inviteOnly:false});assert.ok(made.ok,made.error);
      const {code}=made.room;
      const joined=await ack(guest,'room:join',{code,name:'测试好友',avatarId:'owl',observe:true});assert.ok(joined.ok,joined.error);
      if(['gomoku','paodekuai-v2'].includes(id)){
        for(const seat of made.room.seats.filter(seat=>!seat.playerId)){
          const bot=await ack(host,'room:bot',{seatId:seat.id,difficulty:'easy'});assert.ok(bot.ok,bot.error);
        }
      }
      context=await browser.newContext({viewport:{width:1280,height:800}});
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
      const invite=page.getByRole('button',{name:'邀请好友',exact:true}).first();await expectVisible(invite,'invite');await invite.click();
      const dialog=page.locator('dialog[open]'),qr=dialog.locator('img[alt*="扫码加入"]');
      await expectVisible(qr,'QR invite');assert.match(await qr.getAttribute('src'),/^data:image\/png/);
      await dialog.getByRole('button',{name:'关闭',exact:true}).click();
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
      for(const size of [{width:390,height:844},{width:320,height:700},{width:844,height:390}]){
        await page.setViewportSize(size);await page.waitForTimeout(200);
        const err=await overflow(page);if(err)throw new Error(size.width+'px overflow '+JSON.stringify(err));
      }
      await page.setViewportSize({width:320,height:700});
      await page.waitForTimeout(200);
      await invite.click();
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
      if(id==='gomoku'){
        await page.getByRole('button',{name:'开始游戏',exact:true}).click();
        const point=page.getByRole('button',{name:'H8 空位',exact:true});
        await point.click();
        await expectVisible(page.getByRole('button',{name:/^H8 (黑棋|白棋)$/}),'mobile board move');
      }
      if(id==='paodekuai-v2'){
        await page.getByRole('button',{name:'开始游戏',exact:true}).click();
        await expectVisible(page.locator('main.pdk-immersive'),'immersive match');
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
