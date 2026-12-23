import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interpolateVolume, musicGain, musicPosition } from './useMusic.js';
import { bufferedAhead, bufferedRanges, driftCorrection, nextPreloadId, currentLyricIndex } from './playback.js';
import { sanitizeLyrics } from '../../server/navidrome.js';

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

test('平滑同步：缓冲期间从不硬跳转，单人容忍更大偏差，多人轻微调整速度', () => {
  const state={drift:2,solo:false,ready:true,targetBuffered:true,largeFor:7000,sinceSeek:9000};
  assert.equal(driftCorrection(state).seek,false);
  assert.ok(driftCorrection(state).rate>1);
  assert.ok(driftCorrection({...state,drift:-2}).rate<1);
  assert.equal(driftCorrection({...state,drift:1,solo:true}).rate,1);
  assert.equal(driftCorrection({...state,drift:5,solo:true}).seek,false);
  assert.deepEqual(driftCorrection({...state,drift:10,ready:false}),{rate:1,seek:false});
  assert.equal(driftCorrection({...state,drift:5,largeFor:3000}).seek,false);
  assert.equal(driftCorrection({...state,drift:5,targetBuffered:false}).seek,false);
  assert.equal(driftCorrection({...state,drift:5,sinceSeek:4000}).seek,false);
  assert.equal(driftCorrection({...state,drift:5}).seek,true);
});
test('缓冲区间保留断点，预加载只限余量充足的下一首并尊重省流量模式', () => {
  const ranges=bufferedRanges({buffered:{length:2,start:i=>[0,10][i],end:i=>[3,40][i]}},30);
  assert.deepEqual(ranges,[[0,3],[10,30]]);
  assert.equal(bufferedAhead(ranges,5),0);
  assert.equal(bufferedAhead(ranges,12),18);
  const music={current:{duration:60},paused:false,queue:[{id:'two'},{id:'three'}],mode:'off'};
  assert.equal(nextPreloadId(music,30,30),'');
  assert.equal(nextPreloadId(music,40,6),'');
  assert.equal(nextPreloadId(music,40,20),'two');
  assert.equal(nextPreloadId(music,40,8,false,true),'two');
  assert.equal(nextPreloadId(music,40,2,false,true),'');
  assert.equal(nextPreloadId(music,40,20,true),'');
  assert.equal(nextPreloadId({...music,paused:true},40,20),'');
  assert.equal(nextPreloadId({...music,mode:'repeat-one'},40,20),'');
});
test('歌词时间轴、偏移、选择同步版本与空数据降级', () => {
  const data={lyricsList:{structuredLyrics:[{synced:false,line:[{value:'普通歌词'}]},{synced:true,offset:-100,line:[{start:2000,value:'第二行'},{start:1000,value:'第一行'}]}]}};
  const lyrics=sanitizeLyrics(data);
  assert.deepEqual(lyrics,{synced:true,lines:[{text:'第一行',start:1.1},{text:'第二行',start:2.1}]});
  assert.equal(currentLyricIndex(lyrics.lines,0),-1);
  assert.equal(currentLyricIndex(lyrics.lines,1.1),0);
  assert.equal(currentLyricIndex(lyrics.lines,10),1);
  assert.equal(sanitizeLyrics({}),null);
  assert.deepEqual(sanitizeLyrics({lyricsList:{structuredLyrics:[{synced:true,line:[{value:'缺少时间轴'}]}]}}),{synced:false,lines:[{text:'缺少时间轴',start:null}]});
});
