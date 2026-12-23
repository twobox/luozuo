import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { hashPassword, readAuthFile, verifyPassword, writeAuthFile } from './auth-store.js';
import { createApp } from './index.js';

test('好友与管理员授权分开，改密会拒绝旧口令并关闭已有联机连接', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'luozuo-auth-test-'));
  let runtime;
  let player;
  try {
    const file = join(directory, 'auth.json');
    const original = 'sample-access-1';
    const administrator = 'sample-admin-2';
    const changed = 'sample-access-3';
    await writeAuthFile(file, {
      access: await hashPassword(original),
      admin: await hashPassword(administrator),
    }, { initialize: true });
    runtime = await createApp({ file });
    const { server } = runtime;
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;

    function send(path, { method = 'GET', password, cookie, requestOrigin = origin } = {}) {
      const headers = cookie ? { Cookie: cookie } : {};
      if (method === 'GET') return fetch(origin + path, { headers });
      return fetch(origin + path, {
        method, headers: { ...headers, Origin: requestOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
    }

    function login(role, password, args) {
      return send('/api/' + role + '/login', { method: 'POST', password, ...args });
    }

    let quickOptions = await send('/api/auth/quick-options?offset=0');
    assert.equal(quickOptions.status, 200);
    let current = new Date();
    let answer = current.getUTCHours() + current.getUTCMinutes();
    let listed = (await quickOptions.json()).options;
    if (!listed.includes(answer)) {
      quickOptions = await send('/api/auth/quick-options?offset=0');
      current = new Date();
      answer = current.getUTCHours() + current.getUTCMinutes();
      listed = (await quickOptions.json()).options;
    }
    assert.ok(listed.includes(answer));
    const quickLogin = await fetch(origin + '/api/auth/quick-login', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: answer, offset: 0 }),
    });
    assert.equal(quickLogin.status, 200);
    assert.match(quickLogin.headers.get('set-cookie'), /luozuo_access=/);

    const engine = '/socket.io/?EIO=4&transport=polling';
    assert.equal((await send(engine)).status, 403);
    assert.equal((await login('auth', original, { requestOrigin: 'https://example.invalid' })).status, 403);
    assert.equal((await login('admin', original)).status, 401);
    assert.equal((await login('auth', administrator)).status, 401);

    const access = await login('auth', original);
    assert.equal(access.status, 200);
    const accessHeader = access.headers.get('set-cookie');
    assert.match(accessHeader, /HttpOnly/);
    assert.match(accessHeader, /SameSite=Lax/);
    const accessCookie = accessHeader.split(';')[0];
    const status = await send('/api/auth/session', { cookie: accessCookie });
    assert.equal(status.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await status.json(), { authenticated: true });

    const admin = await login('admin', administrator);
    assert.equal(admin.status, 200);
    const adminCookie = admin.headers.get('set-cookie').split(';')[0];
    assert.equal((await send(engine, { cookie: adminCookie })).status, 403);
    assert.equal((await send('/api/admin/password', { method: 'PUT', cookie: accessCookie, password: changed })).status, 401);

    player = connect(origin, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: accessCookie } });
    await new Promise((resolve, reject) => {
      player.once('connect', resolve);
      player.once('connect_error', reject);
    });
    const result = await player.timeout(1500).emitWithAck('room:create', { name: '测试' });
    assert.equal(result.ok, true);

    const disconnected = new Promise(resolve => { player.once('disconnect', resolve); });
    assert.equal((await send('/api/admin/password', { method: 'PUT', cookie: adminCookie, password: changed })).status, 200);
    assert.equal(await disconnected, 'io server disconnect');
    assert.equal((await send(engine, { cookie: accessCookie })).status, 403);
    assert.equal((await login('auth', original)).status, 401);
    assert.equal((await login('auth', changed)).status, 200);
    assert.equal(await verifyPassword(changed, (await readAuthFile(file)).access), true);

    assert.equal((await send('/api/admin/logout', { method: 'POST', cookie: adminCookie })).status, 200);
    assert.equal((await send('/api/admin/password', { method: 'PUT', cookie: adminCookie, password: original })).status, 401);
  } finally {
    player?.disconnect();
    if (runtime) await runtime.io.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('管理员修改自己的登录密码：校验旧密码、独立保存、撤销所有管理员会话而不打断好友', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'luozuo-admin-test-'));
  const file = join(directory, 'auth.json');
  const original = 'fixture-admin-original', next = 'fixture-admin-updated', access = 'fixture-access-only';
  let runtime, player;
  try {
    await writeAuthFile(file, { access: await hashPassword(access), admin: await hashPassword(original) }, { initialize: true });
    const initial = await readAuthFile(file);
    async function start() {
      runtime = await createApp({ file });
      runtime.server.listen(0, '127.0.0.1'); await once(runtime.server, 'listening');
      return 'http://127.0.0.1:' + runtime.server.address().port;
    }
    let origin = await start();
    const send = (path, method, data, cookie, requestOrigin = origin) => fetch(origin + path, {
      method, headers: { ...(cookie && { Cookie: cookie }), ...(method !== 'GET' && { Origin: requestOrigin, 'Content-Type': 'application/json' }) },
      ...(method !== 'GET' && { body: JSON.stringify(data ?? {}) }),
    });
    const login = (role, password) => send('/api/' + role + '/login', 'POST', { password });
    const cookie = async (role, password) => {
      const response = await login(role, password); assert.equal(response.status, 200);
      return response.headers.get('set-cookie').split(';')[0];
    };
    const admin = await cookie('admin', original), otherAdmin = await cookie('admin', original), ordinary = await cookie('auth', access);
    const update = (data, auth = admin, requestOrigin = origin) => send('/api/admin/admin-password', 'PUT', data, auth, requestOrigin);
    const valid = { currentPassword: original, password: next, confirmation: next };
    assert.equal((await update(valid, ordinary)).status, 401);
    assert.equal((await update(valid, admin, 'https://example.invalid')).status, 403);
    assert.equal((await update({ ...valid, currentPassword: 'fixture-incorrect' })).status, 403);
    assert.equal((await update({ ...valid, confirmation: 'fixture-mismatch' })).status, 400);
    assert.equal((await update({ ...valid, password: access, confirmation: access })).status, 400);
    assert.equal((await update({ ...valid, password: original, confirmation: original })).status, 400);
    assert.deepEqual(await readAuthFile(file), initial);

    player = connect(origin, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: ordinary } });
    await once(player, 'connect');
    assert.equal((await player.timeout(1500).emitWithAck('room:create', { name: '测试好友' })).ok, true);
    const response = await update(valid);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /luozuo_admin=;/);
    assert.equal((await send('/api/admin/settings', 'GET', null, admin)).status, 401);
    assert.equal((await send('/api/admin/settings', 'GET', null, otherAdmin)).status, 401);
    assert.equal((await login('admin', original)).status, 401);
    assert.equal((await login('admin', next)).status, 200);
    assert.deepEqual((await readAuthFile(file)).access, initial.access);
    assert.equal(await verifyPassword(next, (await readAuthFile(file)).admin), true);
    assert.equal((await (await send('/api/auth/session', 'GET', null, ordinary)).json()).authenticated, true);
    assert.equal(player.connected, true);
    assert.equal((await player.timeout(1500).emitWithAck('room:policies', {})).ok, true);

    player.disconnect(); await runtime.io.close(); runtime = null;
    origin = await start();
    assert.equal((await login('admin', original)).status, 401);
    assert.equal((await login('admin', next)).status, 200);
    assert.equal((await login('auth', access)).status, 200);
  } finally {
    player?.disconnect(); if (runtime) await runtime.io.close();
    await rm(directory, { recursive: true, force: true });
  }
});
