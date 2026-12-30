import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { io as connect } from 'socket.io-client';
import { createApp } from '../server/index.js';
import { hashPassword, writeAuthFile } from '../server/auth-store.js';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=await mkdtemp(join(tmpdir(),'luozuo-score-ui-')), file=join(dir,'auth.json');let runtime,browser;const contexts=[],errors=[],extraSockets=[];let origin;
const visible=async locator=>locator.waitFor({state:'visible',timeout:8000});
const press=(page,name)=>page.getByRole('button',{name,exact:true}).click();
async function checkOverflow(page){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'horizontal overflow '+JSON.stringify(await page.viewportSize()));}
async function checkPlayerList(page, count, fitsFirstScreen = false) {
  await page.waitForFunction(n => document.querySelectorAll('.score-player').length === n, count);
  await checkOverflow(page);
  const layout = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const rows = [...document.querySelectorAll('.score-player')];
    const taps = [...document.querySelectorAll('.score-pay')];
    const side = document.querySelector('.score-side');
    return {
      columns: getComputedStyle(document.querySelector('.score-cards')).gridTemplateColumns.split(' ').length,
      firstIsSelf: rows[0].classList.contains('score-mine'),
      tapSizes: taps.map(tap => [tap.offsetWidth, tap.offsetHeight]),
      ledgerBeforeTools: side.getBoundingClientRect().bottom <= document.querySelector('.score-tools').getBoundingClientRect().top,
      ledgerTabsInView: side.querySelector('.score-side-tabs').getBoundingClientRect().bottom <= innerHeight,
    };
  });
  assert.equal(layout.columns, 1);
  assert.ok(layout.firstIsSelf, 'fixed order starts with the local player');
  assert.equal(layout.tapSizes.length, count - 1);
  assert.ok(layout.tapSizes.every(([width, height]) => width >= 44 && height >= 44), 'mobile pay targets must be at least 44px square');
  assert.ok(layout.ledgerBeforeTools, 'ledger follows the player list before display and session tools');
  if (fitsFirstScreen) assert.ok(layout.ledgerTabsInView, 'players and ledger tabs should fit in the first viewport');
}
async function login(){const res=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({password:'sample-access'})});return res.headers.get('set-cookie').split(';')[0]}
async function pageFor(size,name,authenticated){const ctx=await browser.newContext({viewport:size,hasTouch:size.width<850,acceptDownloads:true});contexts.push(ctx);if(authenticated){const [k,...v]=(await login()).split('=');await ctx.addCookies([{name:k,value:v.join('='),url:origin}]);}const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(name=>localStorage.setItem('luozuo.name',name),name);page.setDefaultTimeout(8000);return page;}
async function joinPlayer(url,name,size,viewer=false){const page=await pageFor(size,name,false);await page.goto(url);await visible(page.getByRole('dialog',{name:'加入房间'}));if(await page.getByPlaceholder('输入你的昵称').isVisible())await page.getByPlaceholder('输入你的昵称').fill(name);if(viewer)await page.getByRole('checkbox',{name:/仅展示|仅观战/}).check();await press(page,'加入房间');await visible(page.locator('main.room-scope-score-room'));return page;}
async function expectScore(page,name,score){await page.waitForFunction(({name,score})=>[...document.querySelectorAll('.score-player')].some(el=>el.querySelector('.score-player-name strong')?.textContent.startsWith(name)&&Number(el.querySelector('[data-score]')?.dataset.score)===score),{name,score});}
async function screenshot(page,name){if(process.env.SMOKE_SCREENSHOTS){await mkdir(process.env.SMOKE_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,name+'.png')});}}
try{
 await writeAuthFile(file,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});runtime=await createApp({file});runtime.server.listen(0,'127.0.0.1');await once(runtime.server,'listening');origin='http://127.0.0.1:'+runtime.server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 const a=await pageFor({width:390,height:844},'甲',true);await a.goto(origin+'/game/score-room');await a.locator('.room-directory-heading').getByRole('button',{name:'创建房间',exact:true}).click();await visible(a.getByRole('dialog',{name:'创建计分房'}));if(await a.getByPlaceholder('输入你的昵称').isVisible())await a.getByPlaceholder('输入你的昵称').fill('甲');assert.equal(await a.getByRole('checkbox',{name:/仅邀请/}).isChecked(),true);await a.getByRole('dialog').getByRole('button',{name:'创建房间',exact:true}).click();await visible(a.locator('main.room-scope-score-room'));
 await press(a,'邀请好友');await visible(a.locator('dialog[open] img[alt*="扫码"]'));const invite=await a.locator('dialog[open] input[readonly]').inputValue();await press(a,'关闭');
 const b=await joinPlayer(invite,'乙',{width:1280,height:800}),c=await joinPlayer(invite,'丙',{width:390,height:844}),v=await joinPlayer(invite,'展示屏',{width:1280,height:720},true);
 await a.waitForFunction(()=>document.querySelectorAll('.score-player').length===3);assert.equal(await v.locator('.score-pay').count(),0);assert.equal(await v.locator('.score-player').count(),3);await checkOverflow(a);await screenshot(a,'score-mobile');await screenshot(b,'score-desktop');
 await press(a,'付分给乙');await visible(a.getByRole('dialog'));await a.getByRole('textbox',{name:'付分分数'}).fill('12');await checkOverflow(a);await screenshot(a,'score-pay-mobile');await a.getByRole('button',{name:'确认付分 · 12 分',exact:true}).click();await a.locator('dialog[open]').waitFor({state:'hidden'});for(const p of [a,b,c,v]){await expectScore(p,'甲',-12);await expectScore(p,'乙',12)}
 await press(a,'批量付分');await a.getByRole('dialog').getByRole('button',{name:'乙',exact:true}).click();await a.getByRole('dialog').getByRole('button',{name:'丙',exact:true}).click();await press(a,'不同分数');await a.getByRole('textbox',{name:'给乙的分数'}).fill('5');await a.getByRole('textbox',{name:'给丙的分数'}).fill('7');await press(a,'确认付分 · 12 分');await expectScore(v,'甲',-24);await expectScore(v,'乙',17);await expectScore(v,'丙',7);
 await a.locator('.score-ledger-item').filter({hasText:'给 丙'}).getByRole('button',{name:'申请撤销',exact:true}).click();await press(a,'确认');await b.locator('.score-ledger-item').filter({hasText:'给 丙'}).getByRole('button',{name:'同意撤销',exact:true}).click();await press(b,'确认');await expectScore(v,'甲',-24);await c.locator('.score-ledger-item').filter({hasText:'给 丙'}).getByRole('button',{name:'同意撤销',exact:true}).click();await press(c,'确认');await expectScore(v,'甲',-12);await expectScore(v,'丙',0);
 await a.reload();await visible(a.locator('main.room-scope-score-room'));await expectScore(a,'甲',-12);
 for(const size of [{width:320,height:700},{width:390,height:844},{width:844,height:390}]){await a.setViewportSize(size);await checkOverflow(a);await press(a,'全屏计分');await visible(a.getByRole('button',{name:'退出全屏'}));await checkOverflow(a);await press(a,'付分给乙');await visible(a.getByRole('dialog'));await press(a,'关闭');await press(a,'退出全屏');}
 await a.evaluate(()=>{Element.prototype.requestFullscreen=undefined});await press(a,'全屏计分');await visible(a.locator('.score-pseudo'));await press(a,'退出全屏');
 await press(v,'全屏展示');await visible(v.getByRole('button',{name:'退出全屏'}));await expectScore(v,'乙',12);await screenshot(v,'score-display');await press(v,'退出全屏');
 await a.setViewportSize({width:390,height:844});await a.emulateMedia({colorScheme:'dark'});await checkOverflow(a);await screenshot(a,'score-dark');await a.emulateMedia({colorScheme:'light'});
 await press(a,'结束计分');await press(a,'确认');await visible(a.getByRole('heading',{name:'本场积分汇总'}));const [download]=await Promise.all([a.waitForEvent('download'),press(a,'保存结果')]);assert.match(download.suggestedFilename(),/^luozuo-score-/);await press(a,'新场次');await press(a,'确认');await expectScore(v,'甲',0);await expectScore(b,'乙',0);const code=new URL(a.url()).pathname.split('/').at(-1);const cookie=(await v.context().cookies()).map(c=>c.name+'='+c.value).join('; ');
 for (let n=4;n<=16;n++) {
   const sock=connect(origin,{transports:['websocket'],reconnection:false,query:{room:code},extraHeaders:{Cookie:cookie}});
   extraSockets.push(sock);
   await once(sock,'connect');
   const result=await sock.timeout(2500).emitWithAck('room:join',{code,name:'玩家'+n});
   assert.ok(result.ok,result.error);
   if (n===4 || n===8) {
     await checkPlayerList(a,n,true);
     await screenshot(a,'score-list-'+n);
   }
 }
 await a.setViewportSize({width:320,height:700});
 await checkPlayerList(a,16);
 await screenshot(a,'score-list-16-small');
 await a.getByRole('button',{name:'付分给玩家16',exact:true}).tap();
 await visible(a.getByRole('dialog',{name:'付分给 玩家16'}));
 await press(a,'1');
 await press(a,'确认付分 · 1 分');
 await expectScore(v,'玩家16',1);
 await v.waitForFunction(()=>document.querySelectorAll('.score-player').length===16);await press(v,'全屏展示');await visible(v.getByRole('button',{name:'退出全屏'}));await checkOverflow(v);await screenshot(v,'score-display-16');const visibleAll=await v.locator('.score-player').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1);assert.ok(visibleAll,'16-player landscape display should fit all cards');await v.locator('main.room-scope-score-room').getByRole('button',{name:'邀请好友',exact:true}).click();await visible(v.locator('dialog[open] img[alt*="扫码"]'));await press(v,'关闭');await press(v,'退出全屏');assert.equal(errors.length,0,errors.join('; '));console.log('PASS score room: real UI creation, QR invitation, four independent devices, single/batch/different points, consensus undo, reload, native/CSS fullscreen, display-only, dark/mobile/landscape, all 16 cards visible at 720p, fullscreen QR, export and reset');
}finally{extraSockets.forEach(s=>s.disconnect());await Promise.all(contexts.map(c=>c.close()));await browser?.close();if(runtime)await runtime.io.close();await rm(dir,{recursive:true,force:true});}
