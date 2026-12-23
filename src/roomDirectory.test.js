import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directoryAction, directoryEntries, directoryStatus, matchesDirectoryFilter, seatSummary } from './roomDirectory.js';

const room = (code, fields = {}) => ({
  code, occupied: 1, seats: 4, online: 1, reconnecting: 0, playing: false, full: false, empty: false, ...fields,
});

test('区分房间成员容量、游戏满座和对局观战，保留凭据恢复优先', () => {
  assert.equal(directoryAction(room('A'), false), 'join');
  assert.equal(directoryAction(room('A', { occupied: 4 }), false), 'watch');
  assert.equal(directoryAction(room('A', { playing: true }), false), 'watch');
  assert.equal(directoryAction(room('A', { full: true }), false), 'full');
  assert.equal(directoryAction(room('A', { full: true }), false, true), 'return');
  assert.equal(directoryAction(room('A', { occupied: 4, full: true }), true), 'full');
  assert.equal(directoryAction(room('A'), true), 'join');
});

test('排序优先恢复和上次房间，再按可加入、缺座数、观战、满员和无人在线；同等级顺序稳定', () => {
  const candidates = [
    room('FULL', { full: true }), room('FAR'),
    room('RECONNECT', { occupied: 3, reconnecting: 1 }), room('NEAR-B', { occupied: 3 }), room('NEAR-A', { occupied: 3 }),
    room('WATCH', { playing: true }), room('OFFLINE', { empty: true, reconnecting: 1 }),
    room('RECENT'), room('RESTORE', { full: true }),
  ];
  const options = { recentCode: 'RECENT', canRestore: code => code === 'RESTORE' };
  const sorted = directoryEntries(candidates, options);
  assert.deepEqual(sorted.map(e => e.room.code), ['RESTORE', 'RECENT', 'NEAR-A', 'NEAR-B', 'FAR', 'RECONNECT', 'WATCH', 'FULL', 'OFFLINE']);
  assert.deepEqual(directoryEntries(candidates.slice().reverse(), options).map(e => e.room.code), sorted.map(e => e.room.code));
  assert.deepEqual(sorted.filter(e => matchesDirectoryFilter(e, 'watch')).map(e => e.room.code), ['WATCH']);
  assert.deepEqual(sorted.filter(e => matchesDirectoryFilter(e, 'join')).map(e => e.room.code), ['RESTORE', 'RECENT', 'NEAR-A', 'NEAR-B', 'FAR', 'RECONNECT', 'OFFLINE']);
});

test('社交房按在线数排序，无观战分类；暂停和重连状态准确', () => {
  const entries = directoryEntries([room('L'), room('H', { online: 3, occupied: 3 })], { social: true });
  assert.equal(entries[0].room.code, 'H');
  assert.equal(entries.filter(e => matchesDirectoryFilter(e, 'watch')).length, 0);
  assert.equal(directoryStatus(room('A', { reconnecting: 1, playing: true, paused: true }), false).label, '重连中');
  assert.equal(directoryStatus(room('A', { reconnecting: 1, playing: true, paused: false }), false).label, '对局中');
  assert.equal(directoryStatus(room('A', { occupied: 4 }), false).label, '已满座');
  assert.equal(directoryStatus(room('A', { full: true }), true).label, '房间已满');
  assert.equal(directoryStatus(room('A'), true).label, '可加入');
});

test('座位准确区分真人、机器人、重连预留和空座', () => {
  const states = ['human', 'bot', 'reconnecting', 'empty'];
  assert.deepEqual(seatSummary(room('A', { seatStates: states })).counts, { human: 1, bot: 1, reconnecting: 1, empty: 1 });
  assert.deepEqual(seatSummary(room('A', { occupied: 2, reconnecting: 1 })).states, ['human', 'reconnecting', 'empty', 'empty']);
});
