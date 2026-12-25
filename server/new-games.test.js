import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { io as connect } from 'socket.io-client';
import { createApp } from './index.js';
import { hashPassword, writeAuthFile } from './auth-store.js';
import { chooseBotAction } from './bots.js';

const cases = [
  ['reversi', 2], ['connect-four', 2], ['jungle', 2], ['ludo', 4],
  ['twenty-four', 3], ['draw-guess', 3],
];
const emit = (client, event, body = {}) => client.timeout(3000).emitWithAck(event, body);
const checked = async (client, event, body = {}) => {
  const result = await emit(client, event, body);
  assert.equal(result.ok, true, event + ': ' + (result.error ?? 'unknown error'));
  return result;
};
async function until(predicate, label, timeout = 5000) {
  const end = Date.now() + timeout;
  do {
    const result = predicate();
    if (result) return result;
    await delay(15);
  } while (Date.now() < end);
  assert.fail('timed out: ' + label);
}

async function environment() {
  const dir = await mkdtemp(join(tmpdir(), 'luozuo-new-games-'));
  const file = join(dir, 'auth.json');
  const password = 'new-games-test-access';
  await writeAuthFile(file, { access: await hashPassword(password), admin: await hashPassword('new-games-test-admin') }, { initialize: true });
  const runtime = await createApp({ file, secureCookies: false, roomTimings: { botDelay: 100, reconnectWindow: 4000 } });
  const server = runtime.server;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const all = [];
  async function cookie(path, data) {
    const response = await fetch(origin + '/api/auth/' + path, { method: 'POST', headers, body: JSON.stringify(data) });
    assert.equal(response.status, 200, path);
    return response.headers.get('set-cookie').split(';')[0];
  }
  async function client(access, code) {
    const socket = connect(origin, { transports: ['websocket'], reconnection: false, query: code ? { room: code } : undefined, extraHeaders: { Cookie: access } });
    const holder = { socket, room: null, access };
    socket.on('room:update', room => { holder.room = room; });
    all.push(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return holder;
  }
  return {
    client,
    login: () => cookie('login', { password }),
    invite: (code, token) => cookie('invite', { code, token }),
    async cleanup() {
      all.forEach(socket => socket.disconnect());
      await runtime.io.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function actor(room) {
  return room?.match && room.seats.find(seat => seat.id === room.match.state.turn);
}

// Drive the real human socket actions from each game's legal bot policy, keeping
// nondeterministic dice and puzzle generation in the real authoritative server.
async function drive(game, host, other, goals) {
  let observedBot = false;
  const humans = new Set();
  for (let step = 0; step < 100; step++) {
    const room = host.room;
    assert.ok(room?.match, game + ' missing match');
    if (room.match.result) break;
    const seat = actor(room);
    assert.ok(seat, game + ' has no actor');
    const member = room.members.find(m => m.id === seat.playerId);
    assert.ok(member, game + ' has no actor member');
    const version = room.match.state.version;
    if (member.bot) {
      await until(() => host.room?.match?.state.version > version || host.room?.match?.result, game + ' bot response', 7000);
      observedBot = true;
    } else {
      const player = other?.room?.selfId === seat.playerId ? other : host;
      assert.equal(player.room.selfId, seat.playerId, 'wrong socket actor');
      await until(() => player.room?.match?.state.version === version, game + ' friend state');
      const view = player.room.match.state;
      const action = chooseBotAction({ game, seat: seat.id, difficulty: 'hard', view });
      assert.ok(action, game + ' missing valid action');
      const incorrect = await emit(player.socket, 'match:play', { ...action, id: 'stale-match', turnId: player.room.match.clock?.id });
      assert.ok(incorrect.error && !incorrect.ok, game + ' accepted stale id');
      await checked(player.socket, 'match:play', { ...action, turnId: player.room.match.clock?.id });
      humans.add(player.room.selfId);
      await until(() => host.room?.match?.state.version > version || host.room?.match?.result, game + ' game move');
      if (other) await until(() => other.room?.match?.state.version >= version + 1 || other.room?.match?.result, game + ' sync');
    }
    if (goals(humans, observedBot)) return;
  }
  assert.ok(goals(humans, observedBot), game + ' expected gameplay goals not reached: humans=' + humans.size + ', bot=' + observedBot);
}

for (const [game, participants] of cases) test(game + ' — invite, two clients, bots, valid moves, stale action, reconnect and rematch', async () => {
  const env = await environment();
  try {
    const host = await env.client(await env.login());
    const created = await checked(host.socket, 'room:create', { game, name: '测试房主', players: participants, inviteOnly: true });
    const code = created.room.code;
    const token = (await checked(host.socket, 'room:invite')).invite.token;
    const guest = await env.client(await env.invite(code, token), code);
    const joined = await checked(guest.socket, 'room:join', { code, name: '测试好友' });
    const occupied = joined.room.seats.filter(seat => seat.playerId);
    assert.equal(joined.room.seats.length, participants);
    assert.equal(occupied.length, 2);
    assert.notEqual(joined.room.selfId, created.room.selfId);
    const guestSeat = occupied.find(seat => seat.playerId === joined.room.selfId);
    assert.ok(guestSeat);
    for (const seat of joined.room.seats.filter(seat => !seat.playerId)) await checked(host.socket, 'room:bot', { difficulty: 'standard', seatId: seat.id });
    await checked(host.socket, 'match:start');
    await until(() => host.room?.match && guest.room?.match, game + ' match start');
    if (game === 'draw-guess') {
      assert.ok(host.room.match.state.word, 'drawing client receives its word');
      assert.equal(guest.room.match.state.word, null, 'guessing client must not see word');
      assert.equal('secretIndex' in guest.room.match.state, false);
      assert.equal('usedWords' in guest.room.match.state, false);
    }
    const before = host.room.match.state.id;
    guest.socket.disconnect();
    await until(() => host.room?.match?.paused, game + ' disconnected pause');
    const resumed = await env.client(guest.access, code);
    const recovered = await checked(resumed.socket, 'room:join', { code, token: joined.token, name: '测试好友' });
    assert.equal(recovered.room.selfId, joined.room.selfId);
    assert.equal(recovered.room.match.state.id, before);
    await until(() => host.room?.match && !host.room.match.paused && resumed.room?.match, game + ' resumed match');
    await drive(game, host, resumed, humans => humans.size === 2);
    if (!host.room.match.result) await checked(host.socket, 'match:forfeit');
    await until(() => host.room?.match?.result, game + ' result');
    await checked(resumed.socket, 'room:leave');
    await until(() => host.room?.seats.some(seat => !seat.playerId), game + ' vacant seat');
    for (const seat of host.room.seats.filter(seat => !seat.playerId)) await checked(host.socket, 'room:bot', { difficulty: 'hard', seatId: seat.id });
    await checked(host.socket, 'match:start');
    await until(() => host.room?.match && host.room.match.state.id !== before && !host.room.match.result, game + ' rematch');
    await drive(game, host, null, (humans, bot) => humans.size === 1 && bot);
    await checked(host.socket, 'room:leave');
  } finally { await env.cleanup(); }
});
