import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneChatLayout } from './mobileChatLayout.js';
const box = (x,y,width,height) => ({x,y,width,height,right:x+width,bottom:y+height});
const hit = (a,b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
const phone = {width:390,height:844,top:68,toolbarTop:0,toolbarBottom:46,previewTop:46,previewHeight:22,footerTop:690};
test('portrait floating entry and preview avoid the board obstacles and hand', () => {
  const obstacles = [box(6,90,120,160),box(264,90,120,160),box(95,270,200,200)];
  const layout = phoneChatLayout({...phone,obstacles});
  assert.ok(layout.entry && layout.entry.width===44 && layout.entry.right===384);
  assert.ok(layout.messages.lines >= 1 && layout.messages.lines <= 3);
  for (const l of [layout.entry,layout.messages,layout.composer]) {
    assert.ok(l.bottom <= phone.footerTop);
    assert.ok(obstacles.every(o => !hit(l,o)));
  }
  assert.ok(!hit(layout.entry, layout.messages));
});
test('packed six-seat table falls back to old preview and toolbar without hiding cards', () => {
  const layout = phoneChatLayout({...phone,obstacles:[box(0,68,390,622)]});
  assert.equal(layout.entry,null);
  assert.equal(layout.messages.y,phone.previewTop);
  assert.equal(layout.messages.lines,1);
  assert.equal(layout.composer.y,phone.toolbarTop);
  assert.ok(layout.composer.bottom <= phone.toolbarBottom);
});
test('landscape chat never occupies the lower hand/controls', () => {
  const opts = {width:844,height:390,top:56,toolbarBottom:38,previewTop:38,previewHeight:18,footerTop:252,
    obstacles:[box(10,61,170,180),box(665,61,170,180),box(310,73,224,135)]};
  const l = phoneChatLayout(opts);
  assert.ok(l.composer.bottom <= opts.footerTop);
  assert.ok(l.messages.bottom <= opts.footerTop);
  if (l.entry) assert.ok(opts.obstacles.every(o => !hit(l.entry,o)));
  if (l.expand==='down') assert.ok(l.composer.bottom+4+l.popupHeight <= opts.footerTop);
});
test('keyboard-adjusted input stays above visible viewport bottom', () => {
  const l=phoneChatLayout({...phone,visibleBottom:492,visibleTop:18});
  assert.equal(l.keyboard,true);
  assert.ok(l.composer.y>=18 && l.composer.bottom <=492);
  assert.ok(l.composer.right<=phone.width);
});
