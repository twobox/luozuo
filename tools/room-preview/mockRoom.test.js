import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomAction, createMockRoom, FRIEND, historyMessages, incomingMessage, SELF, setMatchScene, setMemberVoice } from './mockRoom.js';
import { request } from './mockSocket.js';

const send = (room, payload) => applyRoomAction(room, 'chat:send', payload);

test('preview data is independent and history uses unique IDs even after trimming', () => {
  const initial = createMockRoom();
  const history = historyMessages(initial, 120);
  const next = incomingMessage(history);
  assert.equal(initial.messages.length, 3);
  assert.equal(next.messages.length, 100);
  assert.equal(new Set(next.messages.map(item => item.id)).size, 100);
  assert.equal(next.messages.at(-1).from, FRIEND);
  assert.notEqual(next.messages.at(-1).id, history.messages.at(-1).id);
  assert.deepEqual(createMockRoom(), initial);
});

test('chat enforces supported mock payloads and uses silent shortcut voice', () => {
  const initial = createMockRoom();
  const text = send(initial, { text: ' 😀 '.repeat(2) });
  assert.equal(text.messages.at(-1).from, SELF);
  assert.equal(text.messages.at(-1).kind, 'chat');
  assert.equal(send(text, { reaction: '👏' }).messages.at(-1).kind, 'reaction');
  assert.equal(send(text, { text: '😎' }).messages.at(-1).kind, 'chat');
  const voice = send(text, { voice: 'ready-play' }).messages.at(-1);
  assert.equal(voice.kind, 'voice');
  assert.equal(voice.src, undefined);
  assert.throws(() => send(text, { text: '😀'.repeat(201) }));
  assert.throws(() => send(text, { text: ' ' }));
  assert.throws(() => send(text, { voice: 'invalid' }));
  assert.throws(() => send(text, { reaction: '😎' }));
});

test('seat and bot actions update members and seats without mutating the input', () => {
  const initial = createMockRoom();
  const moved = applyRoomAction(initial, 'room:seat', { seatId: 'white' });
  assert.deepEqual(moved.seats.map(item => item.playerId), [null, SELF]);
  const bot = applyRoomAction(moved, 'room:bot', { seatId: 'black', difficulty: 'hard' });
  assert.equal(bot.members.find(item => item.bot).botDifficultyName, '挑战');
  assert.equal(bot.seats[0].ready, true);
  const removed = applyRoomAction(bot, 'room:bot', { action: 'remove', botId: bot.seats[0].playerId });
  assert.equal(removed.members.some(item => item.bot), false);
  assert.equal(removed.seats[0].playerId, null);
  assert.deepEqual(initial.seats.map(item => item.playerId), [SELF, null]);
  assert.throws(() => applyRoomAction(initial, 'room:bot', { seatId: 'black' }));
});

test('mock scene, game switching and voice remain local display states', () => {
  const initial = createMockRoom();
  const managed = setMatchScene(initial, 'managed');
  assert.equal(managed.match.disconnectManagedSeats.white, true);
  assert.equal(managed.seats[1].playerId, FRIEND);
  assert.throws(() => applyRoomAction(managed, 'room:game', { game: 'doudizhu' }));
  const finished = setMatchScene(managed, 'finished');
  assert.ok(finished.match.result);
  const next = applyRoomAction(finished, 'room:game', { game: 'doudizhu' });
  assert.equal(next.seats.length, 3);
  assert.equal(next.match, null);
  assert.equal(next.messages, finished.messages);
  assert.equal(setMemberVoice(next, SELF, true).members.find(item => item.id === SELF).voice, true);
  assert.throws(() => applyRoomAction(next, 'unknown'));
});

test('invitation transport is fail-closed and issues only a fake local token', async () => {
  const result = await request('room:invite');
  assert.equal(result.invite.token, 'preview-only-not-valid');
  assert.ok(result.invite.expiresAt > Date.now());
  await assert.rejects(request('room:join'));
});
