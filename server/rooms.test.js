import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { io as connect } from 'socket.io-client';
import { hashPassword, writeAuthFile } from './auth-store.js';
import { createApp } from './index.js';

async function startRuntime(roomTimings) {
  const directory = await mkdtemp(join(tmpdir(), 'luozuo-rooms-test-'));
  const file = join(directory, 'auth.json');
  const accessPassword = 'sample-access-password';
  const adminPassword = 'sample-admin-password';
  await writeAuthFile(file, {
    access: await hashPassword(accessPassword),
    admin: await hashPassword(adminPassword),
  }, { initialize: true });
  const runtime = await createApp({ file, roomTimings });
  const { server } = runtime;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;

  async function loginCookie() {
    const response = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: accessPassword }),
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }

  async function redeemInviteCookie(code, token) {
    const response = await fetch(origin + '/api/auth/invite', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, token }),
    });
    return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? null };
  }

  const clients = [];
  async function connectClient(cookie, query) {
    const socket = connect(origin, {
      transports: ['websocket'],
      reconnection: false,
      query,
      extraHeaders: { Cookie: cookie },
    });
    clients.push(socket);
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    return socket;
  }

  async function cleanup() {
    for (const socket of clients) socket.disconnect();
    await runtime.io.close();
    await rm(directory, { recursive: true, force: true });
  }

  return { origin, loginCookie, redeemInviteCookie, connectClient, cleanup };
}

test('最后一人退出后保留空房并清理机器人，隐藏于大厅且可重入，到期后自动关闭', async () => {
  const env = await startRuntime({ reconnectWindow: 120, emptyRoomLifetime: 260, sweepInterval: 40 });
  try {
    const cookieA = await env.loginCookie();
    const cookieB = await env.loginCookie();
    const clientA = await env.connectClient(cookieA);
    const clientB = await env.connectClient(cookieB);

    const created = await clientA.timeout(1500).emitWithAck('room:create', { name: '房主甲', game: 'gomoku' });
    assert.equal(created.ok, true);
    const code = created.room.code;

    const addedBot = await clientA.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy' });
    assert.equal(addedBot.ok, true);

    // 验证有机器人时大厅统计不会出现负数观战
    const listWithBot = await clientB.timeout(1500).emitWithAck('room:list', { game: 'gomoku' });
    assert.equal(listWithBot.ok, true);
    assert.equal(listWithBot.rooms.length, 1);
    assert.equal(listWithBot.rooms[0].occupied, 2);
    assert.equal(listWithBot.rooms[0].spectators, 0);

    // 观战者加入后观战数为 1
    const joinedSpec = await clientB.timeout(1500).emitWithAck('room:join', { code, name: '观众乙', observe: true });
    assert.equal(joinedSpec.ok, true);
    const listWithSpec = await clientA.timeout(1500).emitWithAck('room:list', { game: 'gomoku' });
    assert.equal(listWithSpec.rooms[0].spectators, 1);

    const specLeft = await clientB.timeout(1500).emitWithAck('room:leave', {});
    assert.equal(specLeft.ok, true);

    const invited = await clientA.timeout(1500).emitWithAck('room:invite', {});
    assert.equal(invited.ok, true);

    // 最后一位真人退出：空房保留、不出现在大厅、机器人被清除、原邀请仍有效
    const left = await clientA.timeout(1500).emitWithAck('room:leave', {});
    assert.equal(left.ok, true);

    const listEmpty = await clientB.timeout(1500).emitWithAck('room:list', { game: 'gomoku' });
    assert.equal(listEmpty.rooms.length, 0);

    const checkAlive = await clientA.timeout(1500).emitWithAck('room:check', { code });
    assert.equal(checkAlive.ok, true);
    assert.equal(checkAlive.exists, true);
    assert.equal(checkAlive.room.empty, true);
    assert.equal(checkAlive.room.online, 0);

    const inviteResult = await env.redeemInviteCookie(code, invited.invite.token);
    assert.equal(inviteResult.status, 200);

    // 新玩家重新进入空房：成为新房主，机器人已清空，标题更新
    const rejoined = await clientB.timeout(1500).emitWithAck('room:join', { code, name: '新房主乙' });
    assert.equal(rejoined.ok, true);
    assert.equal(rejoined.room.hostId, rejoined.room.selfId);
    assert.equal(rejoined.room.title, '新房主乙的房间');
    assert.equal(rejoined.room.members.some(member => member.bot), false);
    assert.equal(rejoined.room.seats.filter(seat => seat.playerId).length, 1);

    // 重新活跃后再次出现在大厅
    const listActiveAgain = await clientA.timeout(1500).emitWithAck('room:list', { game: 'gomoku' });
    assert.equal(listActiveAgain.rooms.length, 1);
    assert.equal(listActiveAgain.rooms[0].title, '新房主乙的房间');

    // 再次退出并等待超过空房保留期，验证彻底关闭
    assert.equal((await clientB.timeout(1500).emitWithAck('room:leave', {})).ok, true);
    await delay(340);

    const checkExpired = await clientA.timeout(1500).emitWithAck('room:check', { code });
    assert.equal(checkExpired.exists, false);

    const joinExpired = await clientA.timeout(1500).emitWithAck('room:join', { code, name: '房主甲' });
    assert.equal(joinExpired.error, '房间不存在或已关闭');

    const expiredInvite = await env.redeemInviteCookie(code, invited.invite.token);
    assert.equal(expiredInvite.status, 403);
  } finally {
    await env.cleanup();
  }
});

test('房主移交排除机器人，且断线超时后先转空房保留再到期销毁', async () => {
  const env = await startRuntime({ reconnectWindow: 120, emptyRoomLifetime: 360, sweepInterval: 40 });
  try {
    const cookieA = await env.loginCookie();
    const cookieB = await env.loginCookie();
    const clientA = await env.connectClient(cookieA);
    const clientB = await env.connectClient(cookieB);

    const created = await clientA.timeout(1500).emitWithAck('room:create', { name: '房主甲', game: 'gomoku' });
    const code = created.room.code;
    assert.equal((await clientA.timeout(1500).emitWithAck('room:bot', { difficulty: 'standard' })).ok, true);

    const joinedB = await clientB.timeout(1500).emitWithAck('room:join', { code, name: '好友乙', observe: true });
    assert.equal(joinedB.ok, true);
    const tokenB = joinedB.token;

    // 好友乙断线，房主甲主动离开：房主应移交给好友乙，而非机器人
    clientB.disconnect();
    await delay(30);
    assert.equal((await clientA.timeout(1500).emitWithAck('room:leave', {})).ok, true);

    const clientB2 = await env.connectClient(cookieB);
    const restoredB = await clientB2.timeout(1500).emitWithAck('room:join', { code, token: tokenB });
    assert.equal(restoredB.ok, true);
    assert.equal(restoredB.room.hostId, restoredB.room.selfId);
    const bot = restoredB.room.members.find(member => member.bot);
    assert.ok(bot);
    assert.equal((await clientB2.timeout(1500).emitWithAck('room:bot', { action: 'remove', botId: bot.id })).ok, true);

    // 好友乙入座后断线：断线重连窗口内大厅展示重连中；超时后大厅隐藏但空房仍保留
    assert.equal((await clientB2.timeout(1500).emitWithAck('room:seat', { seatId: 'black' })).ok, true);
    clientB2.disconnect();
    await delay(30);

    const listReconnecting = await clientA.timeout(1500).emitWithAck('room:list', { game: 'gomoku' });
    assert.equal(listReconnecting.rooms.length, 1);
    assert.equal(listReconnecting.rooms[0].reconnecting, 1);
    assert.equal(listReconnecting.rooms[0].spectators, 0);

    // 等超过 reconnectWindow (120ms)，未超 emptyRoomLifetime (360ms)
    await delay(150);
    const listAfterTimeout = await clientA.timeout(1500).emitWithAck('room:list', { game: 'gomoku' });
    assert.equal(listAfterTimeout.rooms.length, 0);
    const checkStillAlive = await clientA.timeout(1500).emitWithAck('room:check', { code });
    assert.equal(checkStillAlive.exists, true);
    assert.equal(checkStillAlive.room.empty, true);

    // 使用过期 token 提示重新加入，但重新加入仍能进入原房间
    const clientB3 = await env.connectClient(cookieB);
    const expiredTokenJoin = await clientB3.timeout(1500).emitWithAck('room:join', { code, token: tokenB });
    assert.equal(expiredTokenJoin.error, '座位保留时间已结束，请重新加入');

    const freshJoin = await clientB3.timeout(1500).emitWithAck('room:join', { code, name: '好友乙' });
    assert.equal(freshJoin.ok, true);
    assert.equal(freshJoin.room.code, code);
  } finally {
    await env.cleanup();
  }
});

test('仅邀请房间空房保留期间维持权限隔离，不向陌生人暴露存在性', async () => {
  const env = await startRuntime({ reconnectWindow: 120, emptyRoomLifetime: 300, sweepInterval: 40 });
  try {
    const creatorCookie = await env.loginCookie();
    const strangerCookie = await env.loginCookie();
    const creator = await env.connectClient(creatorCookie);
    const stranger = await env.connectClient(strangerCookie);

    const created = await creator.timeout(1500).emitWithAck('room:create', {
      name: '房主', game: 'xiangqi', inviteOnly: true,
    });
    const code = created.room.code;
    const invite = await creator.timeout(1500).emitWithAck('room:invite', {});
    assert.equal((await creator.timeout(1500).emitWithAck('room:leave', {})).ok, true);

    // 陌生人无法在列表或 room:check 中探测到，也无法凭房间号直接加入
    assert.equal((await stranger.timeout(1500).emitWithAck('room:list', { game: 'xiangqi' })).rooms.length, 0);
    assert.equal((await stranger.timeout(1500).emitWithAck('room:check', { code })).exists, false);
    assert.equal(
      (await stranger.timeout(1500).emitWithAck('room:join', { code, name: '陌生人' })).error,
      '这是仅邀请房间，请使用好友发送的邀请链接',
    );

    // 创建者本人可检测到并重进
    assert.equal((await creator.timeout(1500).emitWithAck('room:check', { code })).exists, true);

    // 持邀请链接的好友可兑换授权并进入空房
    const redeemed = await env.redeemInviteCookie(code, invite.invite.token);
    assert.equal(redeemed.status, 200);
    const guest = await env.connectClient(redeemed.cookie, { room: code });
    assert.equal((await guest.timeout(1500).emitWithAck('room:check', { code })).exists, true);
    const joined = await guest.timeout(1500).emitWithAck('room:join', { code, name: '受邀好友' });
    assert.equal(joined.ok, true);
    assert.equal(joined.room.hostId, joined.room.selfId);
  } finally {
    await env.cleanup();
  }
});

test('猜数字和扫雷都支持房主添加机器人并自动行动', async () => {
  const env = await startRuntime({ sweepInterval: 20 });
  try {
    const cookie = await env.loginCookie();
    for (const game of ['guess-number', 'minesweeper']) {
      const client = await env.connectClient(cookie);
      const updates = [];
      client.on('room:update', room => { if (room.match) updates.push(room); });
      const created = await client.timeout(1500).emitWithAck('room:create', { name: '房主', game });
      assert.equal(created.ok, true);
      const added = await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'hard' });
      assert.equal(added.ok, true);
      if (game === 'guess-number') {
        const occupiedSeat = await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'seat2' });
        assert.match(occupiedSeat.error, /座位暂不可用/);
      }
      const started = await client.timeout(1500).emitWithAck('match:start', {});
      assert.equal(started.ok, true);
      await delay(1200);
      assert.equal(updates.at(-1).match.clock, undefined);
      if (game === 'minesweeper') assert.equal(updates.at(-1).match.state.moves, 0);
      const snapshot = await client.timeout(1500).emitWithAck('room:check', { code: created.room.code });
      assert.equal(snapshot.exists, true);
      client.disconnect();
    }
  } finally {
    await env.cleanup();
  }
});

test('猜数字机器人等待真人先猜，不会在开局后自动生成记录', async () => {
  const env = await startRuntime({ sweepInterval: 20 });
  try {
    const cookie = await env.loginCookie();
    const client = await env.connectClient(cookie);
    const updates = [];
    client.on('room:update', room => { if (room.match) updates.push(room); });
    const created = await client.timeout(1500).emitWithAck('room:create', { name: '房主', game: 'guess-number' });
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'standard', seatId: 'seat2' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('match:start', {})).ok, true);
    await delay(1200);
    assert.equal(updates.at(-1).match.state.guesses.length, 0);
    assert.equal(updates.at(-1).match.clock, undefined);
    assert.equal((await client.timeout(1500).emitWithAck('match:play', {
      type: 'guess', value: 50, id: updates.at(-1).match.state.id,
      version: updates.at(-1).match.state.version,
    })).ok, true);
    await delay(700);
    assert.equal(updates.at(-1).match.state.guesses.length, 2);
    assert.equal(created.room.settings.min, 1);
  } finally {
    await env.cleanup();
  }
});
