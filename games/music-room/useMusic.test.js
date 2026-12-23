import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interpolateVolume, musicGain, musicPosition } from './useMusic.js';

test('语音自动压低个人音量并恢复，不改变用户设置或静音音量', () => {
  assert.equal(musicGain(.75, false), .75);
  assert.equal(musicGain(.75, true), .24);
  assert.equal(musicGain(0, true), 0);
  assert.equal(musicGain(3, false), 1);
  assert.equal(musicGain(-1, true), 0);
  assert.equal(interpolateVolume(1, .65, -15, 280), 1);
  assert.equal(interpolateVolume(.75, .24, 80, 160), .495);
  assert.equal(interpolateVolume(.24, .75, 400, 280), .75);
});
test('同一首歌曲的循环重置和暂停进度仍按服务器时间轴计算', () => {
  const state={current:{duration:30},position:0,at:1000,paused:false};
  assert.equal(musicPosition(state,2500),1.5);
  assert.equal(musicPosition({...state,paused:true,position:12},5000),12);
  assert.equal(musicPosition(state,61000),30);
});
