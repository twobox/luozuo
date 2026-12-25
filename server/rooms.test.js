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
import { VOICE_ROOM_ID } from '../shared/games.js';
import { chooseCheckersBotAction } from '../bots/checkers-local.js';
import { legalTargets as checkersTargets } from '../games/checkers/rules.js';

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
    assert.deepEqual(listWithBot.rooms[0].seatStates, ['human', 'bot']);
    assert.equal(listWithBot.rooms[0].paused, false);
    assert.equal(listWithBot.rooms[0].members, undefined);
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

test('机器人统一名称为小落，添加和移除消息通过座位与难度区分', async () => {
  const env = await startRuntime({ sweepInterval: 20 });
  try {
    const cookie = await env.loginCookie();
    const client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', {
      name: '房主', game: 'paodekuai', players: 4,
    });
    assert.equal(created.ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'seat3' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'seat4' })).ok, true);
    await delay(20);

    const bots = latest.members.filter(member => member.bot);
    assert.deepEqual(bots.map(member => member.name), ['小落', '小落']);
    assert.deepEqual(bots.map(member => member.botDifficultyName), ['休闲', '休闲']);
    assert.ok(latest.messages.some(message => message.text === '房主 在3号位添加了机器人「小落」（跑得快 · 休闲）'));
    assert.ok(latest.messages.some(message => message.text === '房主 在4号位添加了机器人「小落」（跑得快 · 休闲）'));

    const removed = await client.timeout(1500).emitWithAck('room:bot', { action: 'remove', botId: bots[0].id });
    assert.equal(removed.ok, true);
    await delay(20);
    assert.ok(latest.messages.some(message => message.text === '房主 移除了3号位的机器人「小落」（跑得快 · 休闲）'));
  } finally {
    await env.cleanup();
  }
});

test('跳棋单人加机器人，服务器逐跳广播连跳、自动交还回合，观战者同步', { timeout: 15_000 }, async () => {
  const env = await startRuntime({ sweepInterval: 20, botDelay: 25 });
  const ack = (socket, event, payload = {}) => socket.timeout(2000).emitWithAck(event, payload);
  const waitFor = async predicate => {
    for (let i = 0; i < 250; i++) { if (predicate()) return; await delay(10); }
    assert.fail('未收到预期的跳棋机器人状态');
  };
  try {
    const host = await env.connectClient(await env.loginCookie());
    const observer = await env.connectClient(await env.loginCookie());
    let latest, observed;
    const updates = [];
    host.on('room:update', room => { latest = room; if (room.match) updates.push(room.match.state); });
    observer.on('room:update', room => { observed = room; });
    const created = await ack(host, 'room:create', { name: '跳棋房主', game: 'checkers' });
    assert.equal(created.ok, true);
    const code = created.room.code;
    assert.equal((await ack(observer, 'room:join', { code, name: '观战者', observe: true })).ok, true);
    assert.equal((await ack(host, 'room:bot', { seatId: 'blue', difficulty: 'hard' })).ok, true);
    await waitFor(() => latest?.members.some(m => m.bot));
    const bot = latest.members.find(member => member.bot);
    assert.equal(bot.name, '小落');
    assert.equal(bot.botDifficultyName, '挑战');
    assert.equal(latest.seats.find(seat => seat.id === 'blue').playerId, bot.id);
    assert.equal((await ack(host, 'match:start')).ok, true);
    await waitFor(() => latest?.match?.state.turn === 'red');
    assert.equal(latest.match.paused, false);
    assert.equal(latest.match.state.board.filter(Boolean).length, 20);
    assert.ok((await ack(observer, 'match:play', { type: 'move' })).error);
    assert.ok((await ack(host, 'room:bot', { action: 'remove', botId: bot.id })).error);

    // Exercise a few real human turns until a server bot performs a multi-hop
    // chain. Each emitted action still passes through the normal room API.
    const multiHop = s => s.jumpCount >= 2 && s.lastPath.length >= 3 && s.board[s.lastPath.at(-1)] === 'blue';
    for (let turn = 0; turn < 20 && !updates.some(multiHop); turn++) {
      let actionCount = 0;
      do {
        const state = latest.match.state;
        const action = chooseCheckersBotAction({ seat: 'red', difficulty: 'standard', view: state, random: () => 0 });
        assert.equal((await ack(host, 'match:play', action)).ok, true);
        await waitFor(() => latest.match.state.version > state.version);
        assert.ok(++actionCount <= 9);
      } while (latest.match.state.turn === 'red' && !latest.match.result);
      await waitFor(() => latest.match.state.turn === 'red' || latest.match.result);
    }
    const following = updates.find(multiHop);
    assert.ok(following, '机器人应该至少一次完成实际的连续两跳');
    const botChain = updates.find(s => s.id === following.id && s.version === following.version - 1);
    assert.equal(botChain?.turn, 'blue');
    assert.equal(botChain?.jumping, true);
    assert.equal(new Set(following.lastPath).size, following.lastPath.length);
    await waitFor(() => observed?.match?.state.version === latest.match.state.version);
    assert.deepEqual(observed.match.state.board, latest.match.state.board);
    assert.deepEqual(observed.match.state.lastPath, latest.match.state.lastPath);
    assert.equal(latest.match.state.turn, 'red');
    const finished = await ack(host, 'match:forfeit');
    assert.equal(finished.ok, true);
    await waitFor(() => latest.match.result);
    const version = latest.match.state.version;
    await delay(100);
    assert.equal(latest.match.state.version, version);
    assert.equal((await ack(host, 'room:bot', { action: 'remove', botId: bot.id })).ok, true);
    await waitFor(() => !latest.members.some(member => member.bot));
    assert.equal((await ack(host, 'room:bot', { seatId: 'blue', difficulty: 'easy' })).ok, true);
    assert.equal((await ack(host, 'match:start')).ok, true);
    await waitFor(() => latest.match.state.id !== botChain.id);
    assert.equal(latest.match.state.moves, 0);
    assert.deepEqual(latest.match.state.recentTurns, {});
  } finally { await env.cleanup(); }
});

test('跳棋六人混合对局：仅房主管理机器人，断线暂停，恢复后四个机器人各自行动', { timeout: 15_000 }, async () => {
  const env = await startRuntime({ reconnectWindow: 5000, sweepInterval: 30, botDelay: 150 });
  const ack = (socket, event, payload = {}) => socket.timeout(2000).emitWithAck(event, payload);
  const waitFor = async predicate => {
    for (let i = 0; i < 400; i++) { if (predicate()) return; await delay(10); }
    assert.fail('未收到预期的六人跳棋状态');
  };
  try {
    const host = await env.connectClient(await env.loginCookie());
    const guestCookie = await env.loginCookie();
    let guest = await env.connectClient(guestCookie);
    let latest, guestView;
    const states = [];
    host.on('room:update', room => { latest = room; if (room.match) states.push(room.match.state); });
    guest.on('room:update', room => { guestView = room; });
    const created = await ack(host, 'room:create', { name: '房主', game: 'checkers' });
    assert.equal(created.ok, true);
    const code = created.room.code;
    const joined = await ack(guest, 'room:join', { code, name: '好友' });
    assert.equal(joined.ok, true);
    assert.equal((await ack(guest, 'room:seat', { seatId: 'blue' })).ok, true);
    assert.ok((await ack(guest, 'room:bot', { seatId: 'green', difficulty: 'easy' })).error);
    for (const [seatId, difficulty] of [['yellow', 'easy'], ['green', 'standard'], ['purple', 'hard'], ['orange', 'standard']]) {
      assert.equal((await ack(host, 'room:bot', { seatId, difficulty })).ok, true);
    }
    await waitFor(() => latest?.members.filter(m => m.bot).length === 4);
    assert.equal((await ack(host, 'match:start')).ok, true);
    await waitFor(() => latest?.match?.state.turn === 'red');
    const state = latest.match.state;
    assert.equal(state.players.length, 6);
    assert.equal(state.board.filter(Boolean).length, 60);
    assert.equal((await ack(host, 'match:play', { type: 'move', id: state.id, version: state.version, from: 4, to: 15, continueJump: false })).ok, true);
    guest.disconnect();
    await waitFor(() => latest?.match?.paused === true);
    const version = latest.match.state.version;
    await delay(300);
    assert.equal(latest.match.state.version, version);
    guest = await env.connectClient(guestCookie);
    guest.on('room:update', room => { guestView = room; });
    const restored = await ack(guest, 'room:join', { code, token: joined.token });
    assert.equal(restored.ok, true);
    assert.equal(restored.room.match.paused, false);
    await waitFor(() => latest.match.state.turn === 'blue');
    const blue = latest.match.state;
    for (const seat of ['yellow', 'green']) assert.ok(blue.recentTurns[seat]?.length > 0);
    const from = blue.board.findIndex((piece, index) => piece === 'blue' && checkersTargets(blue.board, index).length > 0);
    assert.ok(from >= 0);
    const to = checkersTargets(blue.board, from)[0];
    assert.equal((await ack(guest, 'match:play', { type: 'move', id: blue.id, version: blue.version, from, to, continueJump: false })).ok, true);
    await waitFor(() => latest.match.state.turn === 'red');
    const final = latest.match.state;
    for (const seat of ['yellow', 'green', 'purple', 'orange']) assert.ok(final.recentTurns[seat]?.length > 0);
    assert.ok(states.some(s => s.turn === 'purple'));
    await waitFor(() => guestView?.match?.state.version === final.version);
    assert.deepEqual(guestView.match.state.board, final.board);
    assert.equal(final.board.filter(Boolean).length, 60);
  } finally { await env.cleanup(); }
});

test('跑得快支持托管开关并由服务端按回合自动动作', async () => {
  const env = await startRuntime({ sweepInterval: 20, botDelay: 80 });
  try {
    const cookie = await env.loginCookie();
    const client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', { name: '托管测试', game: 'paodekuai' });
    assert.equal(created.ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('match:start', {})).ok, true);

    const enabled = await client.timeout(1500).emitWithAck('match:manage', { enabled: true });
    assert.equal(enabled.ok, true);
    await delay(20);
    assert.equal(latest.match.managedSeats.seat1, true);

    await delay(400);
    assert.ok(Object.values(latest.match.state.drawPicks).includes('seat1'));

    const disabled = await client.timeout(1500).emitWithAck('match:manage', { enabled: false });
    assert.equal(disabled.ok, true);
    await delay(20);
    assert.equal(latest.match.managedSeats.seat1, undefined);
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
    assert.deepEqual(listReconnecting.rooms[0].seatStates, ['reconnecting', 'empty']);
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

test('跳棋两名玩家可以开局并保留六方棋盘座位', async () => {
  const env = await startRuntime();
  try {
    const cookieA = await env.loginCookie();
    const cookieB = await env.loginCookie();
    const clientA = await env.connectClient(cookieA);
    const clientB = await env.connectClient(cookieB);
    let latest = null;
    clientA.on('room:update', room => { latest = room; });

    const created = await clientA.timeout(1500).emitWithAck('room:create', { name: '房主', game: 'checkers' });
    assert.equal(created.ok, true);
    assert.equal(created.room.seats.length, 6);
    const joined = await clientB.timeout(1500).emitWithAck('room:join', { code: created.room.code, name: '玩家乙' });
    assert.equal(joined.ok, true);
    assert.equal(joined.room.seats.filter(seat => seat.playerId).length, 2);

    const started = await clientA.timeout(1500).emitWithAck('match:start', {});
    assert.equal(started.ok, true, started.error);
    assert.deepEqual(latest.match.state.players, ['red', 'yellow']);
    assert.equal(latest.match.state.board.filter(Boolean).length, 20);
  } finally {
    await env.cleanup();
  }
});

test('炸金花支持动态设置、机器人行动、断线重连恢复与沿用设置再来一局', async () => {
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40, botDelay: 250 });
  try {
    const cookie = await env.loginCookie();
    let client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', {
      name: '房主', game: 'zhajinhua', players: 3, ante: 2, maxRounds: 5,
    });
    assert.equal(created.ok, true);
    assert.equal(created.room.seats.length, 3);
    assert.equal(created.room.settings.ante, 2);
    assert.equal(created.room.settings.maxRounds, 5);
    const { code } = created.room;
    const { token } = created;

    // 指定空座位 + 快速添加机器人
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'standard', seatId: 'seat3' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy' })).ok, true);

    // 人数缩小时不能静默移除已有机器人
    const shrinkBlocked = await client.timeout(1500).emitWithAck('room:settings', { players: 2, ante: 2, maxRounds: 5 });
    assert.equal(shrinkBlocked.error, '请先移除超出人数的玩家或机器人');

    // 开局：轮到 seat1 真人，机器人不会抢先行动
    assert.equal((await client.timeout(1500).emitWithAck('match:start', {})).ok, true);
    await delay(700);
    assert.equal(latest.match.state.turn, 'seat1');
    assert.equal(latest.match.state.hands.seat1, null);

    // 真人看牌后断线重连，恢复原座位与已看手牌
    assert.equal((await client.timeout(1500).emitWithAck('match:play', {
      type: 'look', id: latest.match.state.id, version: latest.match.state.version, turnId: latest.match.clock.id,
    })).ok, true);
    assert.equal(latest.match.state.hands.seat1.length, 3);

    client.disconnect();
    await delay(80);
    client = await env.connectClient(cookie);
    client.on('room:update', room => { latest = room; });
    const rejoined = await client.timeout(1500).emitWithAck('room:join', { code, token });
    assert.equal(rejoined.ok, true);
    assert.equal(rejoined.room.match.state.hands.seat1.length, 3);
    assert.equal(rejoined.room.match.state.hands.seat2, null);

    // 真人跟注后，机器人依次自动行动
    const state = rejoined.room.match.state;
    assert.equal((await client.timeout(1500).emitWithAck('match:play', {
      type: 'call', id: state.id, version: state.version, turnId: rejoined.room.match.clock.id,
    })).ok, true);
    await delay(1400);
    assert.ok(latest.match.state.version > state.version + 1);

    // 认输结束当前局并再来一局，沿用房间配置
    if (!latest.match.result) {
      assert.equal((await client.timeout(1500).emitWithAck('match:forfeit', {})).ok, true);
    }
    assert.ok(latest.match.result);
    assert.equal((await client.timeout(1500).emitWithAck('match:start', {})).ok, true);
    assert.equal(latest.match.result, null);
    assert.equal(latest.match.state.ante, 2);
    assert.equal(latest.match.state.maxRounds, 5);
    assert.equal(latest.match.state.players.length, 3);
  } finally {
    await env.cleanup();
  }
});

test('牛牛支持动态设置、机器人抢庄下注亮牌、断线重连与沿用设置再来一局', async () => {
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40, botDelay: 250 });
  try {
    const cookie = await env.loginCookie();
    let client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', {
      name: '房主', game: 'niuniu', players: 3, base: 5,
    });
    assert.equal(created.ok, true);
    assert.equal(created.room.seats.length, 3);
    assert.equal(created.room.settings.base, 5);
    const { code } = created.room;
    const { token } = created;

    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'standard', seatId: 'seat2' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'hard' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('match:start', {})).ok, true);

    // 抢庄阶段：真人可见前 4 张牌，第 5 张为 null，机器人不会抢先
    await delay(650);
    assert.equal(latest.match.state.phase, 'rob');
    assert.equal(latest.match.state.turn, 'seat1');
    assert.equal(latest.match.state.hands.seat1.filter(c => c !== null).length, 4);
    assert.equal(latest.match.state.hands.seat1[4], null);

    // 断线重连恢复前 4 张牌
    client.disconnect();
    await delay(80);
    client = await env.connectClient(cookie);
    client.on('room:update', room => { latest = room; });
    const rejoined = await client.timeout(1500).emitWithAck('room:join', { code, token });
    assert.equal(rejoined.ok, true);
    assert.equal(rejoined.room.match.state.hands.seat1.filter(c => c !== null).length, 4);

    // 真人抢庄 3 倍，推进到下注或亮牌阶段并完成整局
    assert.equal((await client.timeout(1500).emitWithAck('match:play', {
      type: 'rob', multiplier: 3,
      id: rejoined.room.match.state.id, version: rejoined.room.match.state.version, turnId: rejoined.room.match.clock.id,
    })).ok, true);

    for (let step = 0; step < 12 && !latest.match.result; step++) {
      await delay(650);
      if (latest.match.result) break;
      const st = latest.match.state;
      if (st.turn === 'seat1') {
        const action = st.phase === 'bet' ? { type: 'bet', multiplier: 2 } : { type: 'reveal' };
        assert.equal((await client.timeout(1500).emitWithAck('match:play', {
          ...action, id: st.id, version: st.version, turnId: latest.match.clock.id,
        })).ok, true);
      }
    }
    assert.ok(latest.match.result);
    assert.equal(latest.match.result.reason, 'showdown');
    const firstRoundScore = latest.scores[latest.selfId];
    assert.equal(typeof firstRoundScore, 'number');

    // 再来一局沿用底分 5 和 3 人座，且房间未解散时保留累计计分
    assert.equal((await client.timeout(1500).emitWithAck('match:start', {})).ok, true);
    assert.equal(latest.match.result, null);
    assert.equal(latest.match.state.base, 5);
    assert.equal(latest.match.state.players.length, 3);
    assert.equal(latest.scores[latest.selfId], firstRoundScore);

    // 房主离开（房间清空解散）后计分释放
    assert.equal((await client.timeout(1500).emitWithAck('room:leave', {})).ok, true);
    const reentered = await client.timeout(1500).emitWithAck('room:join', { code, name: '房主' });
    assert.equal(reentered.ok, true);
    assert.deepEqual(reentered.room.scores, {});
  } finally {
    await env.cleanup();
  }
});

test('斗地主支持准备阶段：机器人自动准备，全员准备后自动开局，局后重置真人准备状态', async () => {
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40, botDelay: 250 });
  try {
    const cookie = await env.loginCookie();
    const client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', { name: '房主', game: 'doudizhu' });
    assert.equal(created.ok, true);
    assert.equal(created.room.seats[0].ready, false);

    // 添加两个机器人后均自动处于已准备状态，此时真人尚未准备所以不自动开局
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'seat2' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'standard', seatId: 'seat3' })).ok, true);
    assert.equal(latest.seats[1].ready, true);
    assert.equal(latest.seats[2].ready, true);
    assert.equal(latest.match, null);

    // 真人点击准备 -> 三家全员已准备 -> 自动开局
    assert.equal((await client.timeout(1500).emitWithAck('room:ready', { ready: true })).ok, true);
    assert.ok(latest.match);
    assert.equal(latest.match.result, null);

    // 认输结束后，真人重置为未准备，机器人保持已准备
    assert.equal((await client.timeout(1500).emitWithAck('match:forfeit', {})).ok, true);
    assert.ok(latest.match.result);
    assert.equal(latest.seats[0].ready, false);
    assert.equal(latest.seats[1].ready, true);
    assert.equal(latest.seats[2].ready, true);

    // 真人再次准备 -> 自动开始下一局
    assert.equal((await client.timeout(1500).emitWithAck('room:ready', { ready: true })).ok, true);
    assert.equal(latest.match.result, null);
  } finally {
    await env.cleanup();
  }
});

test('奉新麻将支持准备自动发牌、真人出牌与三机器人联动推进', async () => {
  const wait = async (check, timeoutMs = 4000) => {
    const start = Date.now();
    while (!check()) {
      if (Date.now() - start > timeoutMs) throw new Error('等待超时');
      await new Promise(r => setTimeout(r, 30));
    }
  };
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40, botDelay: 120 });
  try {
    const cookie = await env.loginCookie();
    const client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', { name: '东家', game: 'fengxin-mahjong' });
    assert.equal(created.ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'south' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'west' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'easy', seatId: 'north' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:ready', { ready: true })).ok, true);
    assert.ok(latest.match);
    assert.equal(latest.match.state.turn, 'east');
    assert.ok(latest.match.clock?.id);

    // 真人出第一张牌
    const tile1 = latest.match.state.hands.east[0];
    const play1 = await client.timeout(1500).emitWithAck('match:play', {
      type: 'discard',
      tile: tile1,
      version: latest.match.state.version,
      turnId: latest.match.clock.id,
    });
    assert.equal(play1.ok, true, `第一手出牌应成功: ${play1.error}`);

    // 等待三个机器人行动完再次轮到东家（或有吃碰杠胡响应）
    await wait(() => latest.match.result || latest.match.state.turn === 'east' || latest.match.state.myClaim, 4000);
    if (!latest.match.result && latest.match.state.myClaim) {
      const claimRes = await client.timeout(1500).emitWithAck('match:play', {
        type: 'claim',
        choice: 'pass',
        version: latest.match.state.version,
        turnId: latest.match.clock.id,
      });
      assert.equal(claimRes.ok, true, `响应过应成功: ${claimRes.error}`);
      await wait(() => latest.match.result || latest.match.state.turn === 'east', 4000);
    }
    if (!latest.match.result && latest.match.state.turn === 'east') {
      const tile2 = latest.match.state.hands.east[0];
      const play2 = await client.timeout(1500).emitWithAck('match:play', {
        type: 'discard',
        tile: tile2,
        version: latest.match.state.version,
        turnId: latest.match.clock.id,
      });
      assert.equal(play2.ok, true, `第二手出牌应成功: ${play2.error}`);
    }
  } finally {
    await env.cleanup();
  }
});

test('房间聊天支持快捷语音广播并限制 3 秒发送频率', async () => {
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40 });
  try {
    const cookie = await env.loginCookie();
    const host = await env.connectClient(cookie);
    const guest = await env.connectClient(cookie);
    let guestLatest = null;
    guest.on('room:update', room => { guestLatest = room; });

    const created = await host.timeout(1500).emitWithAck('room:create', { name: '房主', game: 'doudizhu' });
    assert.equal(created.ok, true);
    const joined = await guest.timeout(1500).emitWithAck('room:join', { name: '牌友', code: created.room.code });
    assert.equal(joined.ok, true);

    const first = await host.timeout(1500).emitWithAck('chat:send', { voice: 'hurry-up' });
    assert.equal(first.ok, true);
    const deadline = Date.now() + 1500;
    while (guestLatest?.messages?.at(-1)?.kind !== 'voice' && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 20));
    }
    const voiceMsg = guestLatest.messages.at(-1);
    assert.equal(voiceMsg.kind, 'voice');
    assert.equal(voiceMsg.text, '搞快点，搞快点');
    assert.equal(voiceMsg.src, '/voices/chat/hurry-up.mp3');

    // 3 秒内再次发送应被拦截
    const tooFast = await host.timeout(1500).emitWithAck('chat:send', { voice: 'sorry' });
    assert.ok(!tooFast.ok);
    assert.match(tooFast.error, /3 秒/);
  } finally {
    await env.cleanup();
  }
});

test('德州扑克支持房间设置、全员准备自动发牌与机器人联动完成整局', async () => {
  const wait = async (check, timeoutMs = 4000) => {
    const start = Date.now();
    while (!check()) {
      if (Date.now() - start > timeoutMs) throw new Error('等待超时');
      await new Promise(r => setTimeout(r, 25));
    }
  };
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40, botDelay: 80 });
  try {
    const cookie = await env.loginCookie();
    const client = await env.connectClient(cookie);
    let latest = null;
    client.on('room:update', room => { latest = room; });

    const created = await client.timeout(1500).emitWithAck('room:create', { name: '房主', game: 'texas-holdem' });
    assert.equal(created.ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:settings', { players: 3, smallBlind: 10, startingStack: 1000 })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'standard', seatId: 'seat2' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:bot', { difficulty: 'hard', seatId: 'seat3' })).ok, true);
    assert.equal((await client.timeout(1500).emitWithAck('room:ready', { ready: true })).ok, true);
    assert.ok(latest.match);
    assert.equal(latest.match.state.bigBlind, 20);
    assert.equal(latest.match.state.turn, 'seat1');

    // 真人全下推动直接摊牌或对手弃牌结算
    const res = await client.timeout(1500).emitWithAck('match:play', {
      type: 'allin',
      version: latest.match.state.version,
      turnId: latest.match.clock.id,
    });
    assert.equal(res.ok, true, `全下应成功: ${res.error}`);
    await wait(() => Boolean(latest.match.result), 4000);
    assert.ok(latest.match.result);
    const sum = Object.values(latest.match.result.scores).reduce((a, b) => a + b, 0);
    assert.equal(sum, 0);
  } finally {
    await env.cleanup();
  }
});

test('独立语音房支持创建、公开列表、实时语音成员状态和邀请聊天', async () => {
  const env = await startRuntime({ reconnectWindow: 500, sweepInterval: 40 });
  try {
    const cookie = await env.loginCookie();
    const host = await env.connectClient(cookie);
    const guest = await env.connectClient(cookie);
    let latest = null;
    host.on('room:update', room => { latest = room; });

    const created = await host.timeout(1500).emitWithAck('room:create', { name: '房主', game: VOICE_ROOM_ID });
    assert.equal(created.ok, true);
    assert.equal(created.room.game, VOICE_ROOM_ID);
    assert.equal(created.room.seats.length, 0);
    const code = created.room.code;

    const listed = await guest.timeout(1500).emitWithAck('room:list', { game: VOICE_ROOM_ID });
    assert.equal(listed.ok, true);
    assert.equal(listed.rooms.length, 1);
    assert.equal(listed.rooms[0].seats, 16);
    assert.equal(listed.rooms[0].occupied, 1);
    assert.equal(listed.rooms[0].online, 1);
    assert.equal(listed.rooms[0].voice, true);
    assert.equal(listed.rooms[0].voiceOnline, 0);
    assert.equal(listed.rooms[0].seatStates, undefined);

    const joined = await guest.timeout(1500).emitWithAck('room:join', { code, name: '朋友' });
    assert.equal(joined.ok, true);
    assert.equal(joined.room.seats.length, 0);
    assert.equal(joined.room.members.length, 2);

    assert.equal((await host.timeout(1500).emitWithAck('voice:join', {})).ok, true);
    const deadline = Date.now() + 1000;
    while (!latest?.members?.find(member => member.name === '房主')?.voice && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(latest.members.find(member => member.name === '房主').voice, true);

    assert.equal((await guest.timeout(1500).emitWithAck('voice:join', {})).ok, true);
    const listedWithVoice = await guest.timeout(1500).emitWithAck('room:list', { game: VOICE_ROOM_ID });
    assert.equal(listedWithVoice.rooms[0].occupied, 2);
    assert.equal(listedWithVoice.rooms[0].voiceOnline, 2);
    assert.equal((await host.timeout(1500).emitWithAck('room:game', { game: 'gomoku' })).error, '语音房不能切换游戏');
    assert.equal((await guest.timeout(1500).emitWithAck('voice:leave', {})).ok, true);
  } finally {
    await env.cleanup();
  }
});

test('跑得快 V2 头像广播、短暂断线、自动托管接管并恢复；主动托管保持', async () => {
  const env = await startRuntime({ sweepInterval: 20, reconnectWindow: 5000, disconnectHostingGrace: 180, botDelay: 120 });
  const ack = (socket, event, payload = {}) => socket.timeout(1500).emitWithAck(event, payload);
  const waitFor = async predicate => {
    for (let i = 0; i < 120; i++) { if (predicate()) return; await delay(10); }
    assert.fail('未在预期时间内收到房间状态');
  };
  try {
    const cookieA = await env.loginCookie(), cookieB = await env.loginCookie();
    let a = await env.connectClient(cookieA);
    const b = await env.connectClient(cookieB);
    let latest;
    b.on('room:update', room => { latest = room; });
    const created = await ack(a, 'room:create', { name: '甲', game: 'paodekuai-v2', players: 2 });
    assert.equal(created.ok, true);
    const { token, room: { code, selfId } } = created;
    assert.equal((await ack(b, 'room:join', { code, name: '乙' })).ok, true);
    assert.equal((await ack(a, 'pdk-v2:avatar', { avatar: 'fox' })).ok, true);
    await waitFor(() => latest?.members.find(m => m.id === selfId)?.pdkAvatar === 'fox');
    assert.ok((await ack(a, 'pdk-v2:avatar', { avatar: 'https://invalid.example/avatar' })).error);
    assert.equal((await ack(a, 'match:start')).ok, true);
    await waitFor(() => latest?.match?.state?.phase === 'draw');
    const seat = latest.seats.find(s => s.playerId === selfId).id;
    a.disconnect();
    await waitFor(() => latest?.match?.paused === true);
    // Reconnect within the grace period: don't accidentally switch hosting on.
    a = await env.connectClient(cookieA);
    let restored = await ack(a, 'room:join', { code, token });
    assert.equal(restored.ok, true);
    assert.equal(restored.room.match.paused, false);
    assert.equal(restored.room.match.managedSeats[seat], undefined);
    assert.equal(restored.room.members.find(m => m.id === selfId).pdkAvatar, 'fox');
    await delay(210);
    assert.equal(latest.match.managedSeats[seat], undefined);
    // An offline human's draw is done by the normal V2 robot strategy.
    a.disconnect();
    await waitFor(() => latest?.match?.paused === true);
    await waitFor(() => latest?.match?.disconnectManagedSeats?.[seat] === true);
    assert.equal(latest.match.paused, false);
    assert.equal(latest.match.managedSeats[seat], true);
    assert.equal(latest.members.find(m => m.id === selfId).online, false);
    await waitFor(() => Object.values(latest.match.state.drawPicks).includes(seat));
    a = await env.connectClient(cookieA);
    restored = await ack(a, 'room:join', { code, token });
    assert.equal(restored.room.match.paused, false);
    assert.equal(restored.room.match.managedSeats[seat], undefined);
    assert.equal(restored.room.match.disconnectManagedSeats[seat], undefined);
    assert.equal(restored.room.selfId, selfId);
    assert.equal(restored.room.members.find(m => m.id === selfId).pdkAvatar, 'fox');
    // Manual hosting is visible to other clients and survives a reconnect.
    assert.equal((await ack(a, 'match:manage', { enabled: true })).ok, true);
    await waitFor(() => latest.match.managedSeats[seat] === true);
    a.disconnect();
    await waitFor(() => latest.members.find(m => m.id === selfId)?.online === false);
    assert.equal(latest.match.paused, false);
    assert.equal(latest.match.disconnectManagedSeats[seat], undefined);
    a = await env.connectClient(cookieA);
    restored = await ack(a, 'room:join', { code, token });
    assert.equal(restored.room.match.managedSeats[seat], true);
    assert.equal((await ack(a, 'match:manage', { enabled: false })).ok, true);
    await waitFor(() => latest.match.managedSeats[seat] === undefined);
    // V2 policy never changes the original game's existing pause semantics.
    const c = await env.connectClient(cookieA), d = await env.connectClient(cookieB);
    const original = await ack(c, 'room:create', { name: '原版甲', game: 'paodekuai', players: 2 });
    assert.equal((await ack(d, 'room:join', { code: original.room.code, name: '原版乙' })).ok, true);
    let originalRoom;
    d.on('room:update', room => { originalRoom = room; });
    assert.ok((await ack(c, 'pdk-v2:avatar', { avatar: 'fox' })).error);
    assert.equal((await ack(c, 'match:start')).ok, true);
    c.disconnect();
    await waitFor(() => originalRoom?.match?.paused === true);
    await delay(250);
    assert.equal(originalRoom.match.paused, true);
    assert.equal(originalRoom.match.disconnectManagedSeats, undefined);
  } finally { await env.cleanup(); }
});

test('公共头像在创建、加入、切换游戏及重连中保持；只公开合法 ID', async () => {
  const env = await startRuntime();
  const ack = (s, e, p = {}) => s.timeout(1500).emitWithAck(e, p);
  try {
    const cookie = await env.loginCookie();
    let a = await env.connectClient(cookie);
    const b = await env.connectClient(await env.loginCookie());
    const created = await ack(a, 'room:create', { game: 'gomoku', name: '甲', avatarId: 'fox', voiceLevel: 0, theme: 'dark' });
    assert.equal(created.ok, true);
    const { code, selfId } = created.room;
    const joined = await ack(b, 'room:join', { code, name: '乙', avatarId: 'owl' });
    assert.equal(joined.room.members.find(m => m.id === selfId).avatarId, 'fox');
    const self = joined.room.members.find(m => m.id === selfId);
    assert.equal(self.voiceLevel, undefined);
    assert.equal(self.theme, undefined);
    assert.equal(self.pdkAvatar, undefined);
    assert.equal(joined.room.members.find(m => m.id === joined.room.selfId).avatarId, 'owl');
    assert.ok((await ack(a, 'room:profile', { avatarId: 'https://invalid.example/a' })).error);
    assert.equal((await ack(a, 'room:profile', { avatarId: 'cat' })).ok, true);
    assert.equal((await ack(a, 'room:game', { game: 'paodekuai-v2' })).ok, true);
    a.disconnect();
    a = await env.connectClient(cookie);
    const restored = await ack(a, 'room:join', { code, token: created.token });
    assert.equal(restored.room.selfId, selfId);
    assert.equal(restored.room.members.find(m => m.id === selfId).avatarId, 'cat');
    assert.equal(restored.room.members.find(m => m.id === selfId).pdkAvatar, 'cat');
    const reset = await ack(a, 'room:join', { code, token: created.token, avatarId: null });
    assert.equal(reset.room.members.find(m => m.id === selfId).avatarId, undefined);
    assert.equal(reset.room.members.find(m => m.id === selfId).pdkAvatar, undefined);
  } finally { await env.cleanup(); }
});

test('象棋和围棋一位真人从空房添加机器人，自动应手并支持换局', async () => {
  const env = await startRuntime({ botDelay: 40 });
  const ack = (client,event,payload={}) => client.timeout(2500).emitWithAck(event,payload);
  const waitFor = async predicate => {
    for (let i=0;i<300;i++) { if (predicate()) return; await delay(10); }
    assert.fail('未收到预期机器人对局状态');
  };
  try {
    for (const game of ['xiangqi','go']) {
      const client=await env.connectClient(await env.loginCookie());
      let room;
      client.on('room:update',v=>{room=v;});
      const created=await ack(client,'room:create',{name:'棋手',game});
      assert.ok(created.ok,created.error);
      const seat=created.room.seats.find(s=>!s.playerId);
      assert.ok((await ack(client,'room:bot',{seatId:seat.id,difficulty:'standard'})).ok);
      await waitFor(()=>room?.members.some(m=>m.bot));
      const bot=room.members.find(m=>m.bot);
      assert.equal(bot.botDifficultyName,'标准');
      assert.ok((await ack(client,'match:start')).ok);
      await waitFor(()=>room.match?.state.version===0);
      let state=room.match.state;
      const fields=game==='xiangqi'?{from:54,to:45}:{index:140};
      assert.ok((await ack(client,'match:play',{id:state.id,version:state.version,type:'move',...fields})).ok);
      await waitFor(()=>room.match?.state.version>=2);
      assert.equal(room.match.state.turn,game==='xiangqi'?'red':'black');
      assert.equal(room.match.paused,false);
      if(game==='xiangqi'){
        state=room.match.state;
        assert.equal(state.history.length,2);
        assert.ok((await ack(client,'match:play',{id:state.id,version:state.version,type:'undo'})).ok);
        await waitFor(()=>room.match.state.history.length===0);
        assert.equal(room.match.state.turn,'red');
      }else assert.equal(room.match.state.board.filter(Boolean).length,2);
      assert.ok((await ack(client,'match:forfeit')).ok);
      await waitFor(()=>room.match.result);
      const previous=room.match.state.id;
      assert.ok((await ack(client,'match:start')).ok);
      await waitFor(()=>room.match.state.id!==previous&&room.match.state.version>=1);
      assert.equal(room.match.state.turn,seat.id);
      assert.ok((await ack(client,'match:forfeit')).ok);
      assert.ok((await ack(client,'room:bot',{action:'remove',botId:bot.id})).ok);
      await waitFor(()=>!room.members.some(m=>m.bot));
      client.disconnect();
    }
  }finally{await env.cleanup();}
});

test('飞行棋默认四人，房主调整人数，局后人数变化清除旧棋盘并保护真人座位', async () => {
  const env=await startRuntime({botDelay:25});
  const ack=(client,event,payload={})=>client.timeout(2500).emitWithAck(event,payload);
  const wait=async predicate=>{for(let i=0;i<150;i++){if(predicate())return;await delay(10);}assert.fail('未收到飞行棋房间更新');};
  try{
    const host=await env.connectClient(await env.loginCookie()),guest=await env.connectClient(await env.loginCookie());
    let room;host.on('room:update',v=>{room=v;});
    const made=await ack(host,'room:create',{game:'ludo',name:'房主'});
    assert.ok(made.ok);assert.equal(made.room.seats.length,4);
    assert.ok((await ack(host,'room:settings',{players:2})).ok);await wait(()=>room.settings.players===2);
    const joined=await ack(guest,'room:join',{code:made.room.code,name:'好友'});
    assert.ok(joined.ok);assert.ok(!(await ack(guest,'room:settings',{players:3})).ok);
    assert.ok((await ack(host,'match:start')).ok);await wait(()=>room.match?.state.players.length===2);
    assert.ok(!(await ack(host,'room:settings',{players:4})).ok);
    assert.ok((await ack(host,'match:forfeit')).ok);await wait(()=>room.match?.result);
    assert.ok((await ack(host,'room:settings',{players:4})).ok);await wait(()=>room.settings.players===4&&!room.match);
    assert.equal(room.seats.filter(s=>s.playerId).length,2);
    assert.ok((await ack(guest,'room:seat',{seatId:'blue'})).ok);await wait(()=>room.seats.find(s=>s.id==='blue').playerId);
    assert.ok(!(await ack(host,'room:settings',{players:2})).ok);
    assert.equal(room.settings.players,4);
    assert.ok((await ack(guest,'room:seat',{seatId:'green'})).ok);
    await wait(()=>room.seats.find(s=>s.id==='green').playerId);
    for(const seat of room.seats.filter(s=>!s.playerId))assert.ok((await ack(host,'room:bot',{seatId:seat.id,difficulty:'standard'})).ok);
    assert.ok((await ack(host,'match:start')).ok);await wait(()=>room.match?.state.players.length===4);
    assert.equal(Object.values(room.match.state.planes).flat().length,16);
  }finally{await env.cleanup();}
});
