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
async function checkOverflow(page){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1 && [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)),'horizontal overflow '+JSON.stringify(await page.viewportSize()));}
async function checkContrast(page){
  await page.waitForTimeout(220);
  const failures=await page.evaluate(()=>{
    const rgb=s=>s.match(/[\d.]+/g)?.map(Number);
    const lum=rgb=>rgb.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
    const background=el=>{for(let current=el;current;current=current.parentElement){const c=rgb(getComputedStyle(current).backgroundColor);if(c&&c.length>=3&&(c.length===3||c[3]===1))return c;}return [255,255,255];};
    return [...document.querySelectorAll('.score-pay,.score-batch,.score-number,.score-toolbar .score-action,.score-side-tabs button,.score-dialog .button-primary')].filter(el=>el.getClientRects().length&&!el.disabled).flatMap(el=>{const fore=rgb(getComputedStyle(el).color),back=background(el);if(!fore||fore.length<3)return [el.textContent+' has unknown color'];const a=lum(fore),b=lum(back),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);return ratio<4.5?[el.textContent.trim()+' '+ratio.toFixed(2)]:[];});
  });
  assert.deepEqual(failures,[],'score actions and numbers maintain readable contrast');
}
async function checkSheet(page){
  await checkOverflow(page);
  const rect=await page.locator('dialog[open]').boundingBox();
  assert.ok(rect&&rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=page.viewportSize().width+1&&rect.y+rect.height<=page.viewportSize().height+1,'dialog fits viewport');
  const sizes=await page.locator('dialog[open] :is(.score-action,.score-presets button,.score-recipients button,.score-submit)').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>[n.offsetWidth,n.offsetHeight]));
  assert.ok(sizes.every(([w,h])=>w>=44&&h>=44),'dialog actions maintain touch targets');
}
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
async function pageFor(size,name,authenticated){const ctx=await browser.newContext({viewport:size,hasTouch:size.width<850,isMobile:size.width<850,deviceScaleFactor:1,acceptDownloads:true});contexts.push(ctx);if(authenticated){const [k,...v]=(await login()).split('=');await ctx.addCookies([{name:k,value:v.join('='),url:origin}]);}const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(name=>localStorage.setItem('luozuo.name',name),name);page.setDefaultTimeout(8000);return page;}
async function joinPlayer(url,name,size,viewer=false){const page=await pageFor(size,name,false);await page.goto(url);await visible(page.getByRole('dialog',{name:'加入房间'}));await checkSheet(page);await screenshot(page,viewer?'score-join-viewer':size.width<850?'score-join-mobile':'score-join-desktop');if(await page.getByPlaceholder('输入你的昵称').isVisible())await page.getByPlaceholder('输入你的昵称').fill(name);if(viewer)await page.getByRole('checkbox',{name:/仅展示|仅观战/}).check();await press(page,'加入房间');await visible(page.locator('main.room-scope-score-room'));return page;}
async function expectScore(page,name,score){await page.waitForFunction(({name,score})=>[...document.querySelectorAll('.score-player')].some(el=>el.querySelector('.score-player-name strong')?.textContent.startsWith(name)&&Number(el.querySelector('[data-score]')?.dataset.score)===score),{name,score});}
async function screenshot(page,name){if(process.env.SMOKE_SCREENSHOTS){await mkdir(process.env.SMOKE_SCREENSHOTS,{recursive:true});await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(200);await page.screenshot({path:join(process.env.SMOKE_SCREENSHOTS,name+'.png')});}}
try{
 await writeAuthFile(file,{access:await hashPassword('sample-access'),admin:await hashPassword('sample-admin')},{initialize:true});runtime=await createApp({file});runtime.server.listen(0,'127.0.0.1');await once(runtime.server,'listening');origin='http://127.0.0.1:'+runtime.server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 const a=await pageFor({width:390,height:844},'甲',true);await a.goto(origin+'/game/score-room');await visible(a.locator('.room-directory-heading'));await screenshot(a,'score-directory');await a.locator('.room-directory-heading').getByRole('button',{name:'创建房间',exact:true}).click();await visible(a.getByRole('dialog',{name:'创建计分房'}));await checkSheet(a);await screenshot(a,'score-create');if(await a.getByPlaceholder('输入你的昵称').isVisible())await a.getByPlaceholder('输入你的昵称').fill('甲');assert.equal(await a.getByRole('checkbox',{name:/仅邀请/}).isChecked(),true);await a.getByRole('dialog').getByRole('button',{name:'创建房间',exact:true}).click();await visible(a.locator('main.room-scope-score-room'));await screenshot(a,'score-empty-room');
 await press(a,'邀请好友');await visible(a.locator('dialog[open] img[alt*="扫码"]'));const invite=await a.locator('dialog[open] input[readonly]').inputValue();
 await checkSheet(a);await screenshot(a,'score-invite');await a.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
 await press(a,'复制邀请链接');await visible(a.getByRole('button',{name:'已复制链接'}));assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),invite);
 const [qrDownload]=await Promise.all([a.waitForEvent('download'),press(a,'保存二维码')]);assert.match(qrDownload.suggestedFilename(),/^luozuo-room-/);await press(a,'关闭');
 const b=await joinPlayer(invite,'乙',{width:1280,height:800}),c=await joinPlayer(invite,'丙',{width:390,height:844}),v=await joinPlayer(invite,'展示屏',{width:1280,height:720},true);
 await a.waitForFunction(()=>document.querySelectorAll('.score-player').length===3);assert.equal(await v.locator('.score-pay').count(),0);assert.equal(await v.locator('.score-player').count(),3);await checkOverflow(a);await screenshot(a,'score-mobile');await screenshot(b,'score-desktop');
 await press(a,'付分给乙');await visible(a.getByRole('dialog'));assert.equal(await a.locator('.score-recipients').isVisible(),false);
 await press(a,'更换／添加');await visible(a.locator('.score-recipients'));await a.getByRole('dialog').getByRole('button',{name:'丙',exact:true}).click();await visible(a.getByRole('button',{name:'不同分数'}));await a.getByRole('dialog').getByRole('button',{name:'丙',exact:true}).click();await press(a,'收起');await checkSheet(a);await a.getByRole('textbox',{name:'付分分数'}).fill('12');await checkSheet(a);await screenshot(a,'score-pay-mobile');await a.getByRole('button',{name:'确认付分 · 12 分',exact:true}).click();await a.locator('dialog[open]').waitFor({state:'hidden'});for(const p of [a,b,c,v]){await expectScore(p,'甲',-12);await expectScore(p,'乙',12)}
 await press(a,'批量付分');await checkSheet(a);await screenshot(a,'score-batch-empty');await a.getByRole('dialog').getByRole('button',{name:'乙',exact:true}).click();await a.getByRole('dialog').getByRole('button',{name:'丙',exact:true}).click();await screenshot(a,'score-batch-same');await press(a,'不同分数');await a.getByRole('textbox',{name:'给乙的分数'}).fill('5');await a.getByRole('textbox',{name:'给丙的分数'}).fill('7');await checkSheet(a);await screenshot(a,'score-batch-different');await press(a,'确认付分 · 12 分');await expectScore(v,'甲',-24);await expectScore(v,'乙',17);await expectScore(v,'丙',7);
 await press(a,'排名');assert.equal(await a.locator('.score-player').first().locator('.score-player-name strong').innerText(),'乙');await screenshot(a,'score-ranked');await press(a,'固定');assert.equal(await a.locator('.score-player').first().locator('.score-player-name strong').innerText(),'甲');
 await screenshot(a,'score-ledger');
 await a.locator('.score-ledger-item').filter({hasText:'给 丙'}).getByRole('button',{name:'申请撤销',exact:true}).click();await checkSheet(a);await screenshot(a,'score-undo-confirm');await press(a,'确认');await b.locator('.score-ledger-item').filter({hasText:'给 丙'}).getByRole('button',{name:'同意撤销',exact:true}).click();await screenshot(b,'score-approve-confirm');await press(b,'确认');await expectScore(v,'甲',-24);await screenshot(c,'score-pending-undo');await c.locator('.score-ledger-item').filter({hasText:'给 丙'}).getByRole('button',{name:'同意撤销',exact:true}).click();await press(c,'确认');await expectScore(v,'甲',-12);await expectScore(v,'丙',0);
 await a.getByRole('checkbox',{name:'仅与我有关'}).check();assert.equal(await a.locator('.score-ledger-item').count(),2);await a.getByRole('checkbox',{name:'仅与我有关'}).uncheck();
 await press(a,'聊天');await a.getByRole('textbox',{name:'聊天消息'}).fill('计分房界面回归');await press(a,'发送消息');await visible(a.getByText('计分房界面回归',{exact:true}));await press(b,'房间聊天');await visible(b.getByText('计分房界面回归',{exact:true}));await screenshot(a,'score-chat');
 await press(a,'发送表情');await visible(a.getByRole('button',{name:/^发送表情：/}).first());await screenshot(a,'score-emoji');await press(a,'关闭选择面板');
 await press(a,'快捷语音');await visible(a.locator('.voice-picker'));await screenshot(a,'score-voice-picker');await press(a,'关闭选择面板');
 await a.getByRole('textbox',{name:'聊天消息'}).fill('保留草稿');await press(a,'全屏计分');await visible(a.getByRole('button',{name:'退出全屏'}));await screenshot(a,'score-player-fullscreen');await press(a,'退出全屏');await visible(a.getByRole('textbox',{name:'聊天消息'}));assert.equal(await a.getByRole('textbox',{name:'聊天消息'}).inputValue(),'保留草稿');await press(a,'积分流水');
 await a.reload();await visible(a.locator('main.room-scope-score-room'));await expectScore(a,'甲',-12);
 for(const size of [{width:320,height:700},{width:390,height:844},{width:844,height:390}]){await a.setViewportSize(size);await checkOverflow(a);await press(a,'全屏计分');await visible(a.getByRole('button',{name:'退出全屏'}));await checkOverflow(a);await press(a,'付分给乙');await visible(a.getByRole('dialog'));await checkSheet(a);if(size.width>size.height){await screenshot(a,'score-pay-landscape');const fit=await a.locator('.score-projection').evaluate(p=>{const confirm=p.parentElement.querySelector('.score-submit-row');return p.getBoundingClientRect().bottom<=confirm.getBoundingClientRect().top+1;});assert.ok(fit,'landscape single payment preview visible above confirm');}await press(a,'关闭');await press(a,'退出全屏');}
 await a.evaluate(()=>{Element.prototype.requestFullscreen=undefined});await press(a,'全屏计分');await visible(a.locator('.score-pseudo'));await press(a,'退出全屏');
 await press(v,'全屏展示');await visible(v.getByRole('button',{name:'退出全屏'}));await expectScore(v,'乙',12);await screenshot(v,'score-display');await press(v,'退出全屏');
 await a.setViewportSize({width:390,height:844});await checkContrast(a);
 await a.emulateMedia({colorScheme:'dark'});await checkOverflow(a);await checkContrast(a);await screenshot(a,'score-dark');await press(a,'付分给乙');await checkSheet(a);await checkContrast(a);await screenshot(a,'score-dark-payment');await press(a,'关闭');await a.emulateMedia({colorScheme:'light'});
 await a.evaluate(()=>document.documentElement.dataset.lobbyTheme='dark');await checkContrast(a);await screenshot(a,'score-explicit-dark');await a.evaluate(()=>delete document.documentElement.dataset.lobbyTheme);
 await press(a,'大屏展示');assert.equal(await a.locator('.score-pay').count(),0);await visible(a.getByRole('button',{name:'返回计分'}));await screenshot(a,'score-local-display');await press(a,'返回计分');await visible(a.locator('.score-pay').first());
 // Cancellation and rejection use the latest transaction; neither can alter the paid scores.
 for (const [recipient,guest,mode] of [['乙',b,'cancel'],['丙',c,'reject']]) {
   await press(a,'付分给'+recipient);await press(a,'1');await press(a,'确认付分 · 1 分');
   await a.locator('.score-ledger-item').first().getByRole('button',{name:'申请撤销'}).click();await press(a,'确认');
   if(mode==='cancel'){await a.locator('.score-ledger-item').first().getByRole('button',{name:'取消申请'}).click();await visible(a.getByText('已取消撤销',{exact:true}).first());}
   else {await press(guest,'积分流水');await guest.locator('.score-ledger-item').first().getByRole('button',{name:'拒绝撤销'}).click();await screenshot(guest,'score-reject-confirm');await press(guest,'确认');await visible(a.getByText('撤销被拒绝',{exact:true}).first());}
 }
 await expectScore(v,'甲',-14);await expectScore(v,'乙',13);await expectScore(v,'丙',1);
 // Desktop payment and filtering of genuinely unrelated records, plus the platform leave confirmation.
 await press(b,'付分给丙');await checkSheet(b);await screenshot(b,'score-pay-desktop');await press(b,'1');await press(b,'确认付分 · 1 分');await expectScore(v,'乙',12);await expectScore(v,'丙',2);
 await press(b,'批量付分');await checkSheet(b);await screenshot(b,'score-batch-desktop');await press(b,'关闭');
 await a.waitForFunction(()=>document.querySelectorAll('.score-ledger-item').length===5);
 await a.getByRole('checkbox',{name:'仅与我有关'}).check();assert.equal(await a.locator('.score-ledger-item').count(),4);await a.getByRole('checkbox',{name:'仅与我有关'}).uncheck();
 await press(b,'退出房间');await visible(b.getByRole('dialog',{name:'退出房间？'}));await checkSheet(b);await screenshot(b,'score-leave-confirm');await press(b,'取消');await visible(b.locator('main.room-scope-score-room'));await expectScore(b,'乙',12);
 await press(a,'结束计分');await screenshot(a,'score-end-confirm');await press(a,'确认');await visible(a.getByRole('heading',{name:'本场积分汇总'}));await screenshot(a,'score-summary');const [download]=await Promise.all([a.waitForEvent('download'),press(a,'保存结果')]);assert.match(download.suggestedFilename(),/^luozuo-score-/);await press(a,'新场次');await screenshot(a,'score-new-round-confirm');await press(a,'确认');await expectScore(v,'甲',0);await expectScore(b,'乙',0);const code=new URL(a.url()).pathname.split('/').at(-1);const cookie=(await v.context().cookies()).map(c=>c.name+'='+c.value).join('; ');
 for (let n=4;n<=16;n++) {
   const sock=connect(origin,{transports:['websocket'],reconnection:false,query:{room:code},extraHeaders:{Cookie:cookie}});
   extraSockets.push(sock);
   await once(sock,'connect');
   const result=await sock.timeout(2500).emitWithAck('room:join',{code,name:n===4?'小林':n===5?'非常长的昵称用来验证手机列表':'玩家'+n});
   assert.ok(result.ok,result.error);
   if (n===4 || n===8) {
     await checkPlayerList(a,n,true);
     await screenshot(a,'score-list-'+n);
   }
 }
 await a.setViewportSize({width:320,height:700});
 await checkPlayerList(a,16);
 const nameLayout=await a.locator('.score-player-name strong').evaluateAll(nodes=>nodes.map(el=>({name:el.textContent,w:el.clientWidth,scroll:el.scrollWidth,height:el.clientHeight,line:parseFloat(getComputedStyle(el).lineHeight)||parseFloat(getComputedStyle(el).fontSize)*1.5})));
 assert.ok(nameLayout.find(n=>n.name==='小林').w>=nameLayout.find(n=>n.name==='小林').scroll,'two-character name fits at 320px');
 assert.ok(nameLayout.every(n=>n.height<=n.line+2),'nicknames use a single line instead of splitting characters');
 await screenshot(a,'score-list-16-small');
 await a.getByRole('button',{name:'付分给玩家16',exact:true}).tap();
 await visible(a.getByRole('dialog',{name:'付分给 玩家16'}));
 await press(a,'1');
 await press(a,'确认付分 · 1 分');
 await expectScore(v,'玩家16',1);
 await press(a,'付分给玩家16');await a.getByRole('textbox',{name:'付分分数'}).fill('999999');await checkSheet(a);await press(a,'确认付分 · 999999 分');await expectScore(v,'玩家16',1000000);await checkOverflow(a);await screenshot(a,'score-long-number-small');
 await a.setViewportSize({width:390,height:844});await a.locator('.score-previous summary').click();await visible(a.locator('.score-previous p').first());await screenshot(a,'score-previous');
 await v.waitForFunction(()=>document.querySelectorAll('.score-player').length===16);await press(v,'全屏展示');await visible(v.getByRole('button',{name:'退出全屏'}));await checkOverflow(v);await screenshot(v,'score-display-16');const visibleAll=await v.locator('.score-player').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1);assert.ok(visibleAll,'16-player landscape display should fit all cards');await v.locator('main.room-scope-score-room').getByRole('button',{name:'邀请好友',exact:true}).click();await visible(v.locator('dialog[open] img[alt*="扫码"]'));await press(v,'关闭');await press(v,'退出全屏');assert.equal(errors.length,0,errors.join('; '));console.log('PASS score room: real UI entry, QR copy/download, four devices, single/expanded/batch payments, desktop payment, unrelated-record filter, rank, leave cancellation, undo consent/cancel/reject, chat/emoji/voice/draft, reload, native/CSS fullscreen, display-only, manual/dark contrast, mobile/landscape, long names/scores, 16 cards at 720p, full-screen QR, export/reset/history');
}finally{extraSockets.forEach(s=>s.disconnect());await Promise.all(contexts.map(c=>c.close()));await browser?.close();if(runtime)await runtime.io.close();await rm(dir,{recursive:true,force:true});}
