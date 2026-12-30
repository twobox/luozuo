import express from 'express';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { installAuth, sameOrigin } from './auth.js';
import { authFile, readAuthFile } from './auth-store.js';
import { installRooms } from './rooms.js';
import { loadSettings } from './settings-store.js';
import { navidrome, validMediaId } from './navidrome.js';

export async function createApp({
  file = authFile,
  secureCookies = process.env.LUOZUO_SECURE_COOKIES === '1',
  trustProxy = process.env.LUOZUO_TRUST_PROXY || false,
  roomTimings,
} = {}) {
  const auth = await readAuthFile(file);
  const config = await loadSettings(file, {
    url: process.env.LIVEKIT_CONTROL_URL || '', appId: process.env.LIVEKIT_APP_ID || '', secret: process.env.LIVEKIT_APP_SECRET || '',
  });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  const server = createServer(app);
  let rooms;
  const socketSession = req => accessSession(req, new URL(req.url, 'http://localhost').searchParams.get('room'));
  const io = new Server(server, {
    maxHttpBufferSize: 48_000,
    allowRequest(req, callback) {
      const originAllowed = !req.headers.origin || sameOrigin(req);
      callback(null, originAllowed && Boolean(socketSession(req)));
    },
  });
  const accessChannel = 'access-sessions';
  const { accessSession, roomGrant, close } = installAuth(app, {
    auth, file, secureCookies,
    installAdmin(router, requireAdmin) {
      const handle = fn => async (req, res) => {
        try { res.json(await fn(req)); }
        catch (error) { res.status(400).json({ error: error.message?.startsWith('E') ? '无法保存配置，请检查私有数据目录权限' : error.message }); }
      };
      router.get('/settings', requireAdmin, (_req, res) => res.json({ ...config.publicView(), stats: rooms.stats() }));
      router.put('/settings/music', requireAdmin, handle(async req => {
        const old = config.music();
        await config.saveMusic(req.body);
        const next = config.music();
        if (['url', 'username', 'password', 'bitrate'].some(key => old[key] !== next[key])) rooms.resetMusic();
        return config.publicView();
      }));
      router.post('/settings/music/test', requireAdmin, handle(req => navidrome(config.musicInput(req.body)).test()));
      router.put('/settings/voice', requireAdmin, handle(async req => { await config.saveVoice(req.body); return config.publicView(); }));
      router.put('/settings/rooms/:game', requireAdmin, handle(async req => { await config.saveRoom(req.params.game, req.body); return config.publicView(); }));
    },
    redeemInvite: (code, token) => rooms.redeemInvite(code, token),
    roomExists: (code, id) => rooms.roomExists(code, id),
    revokeAccess(message) {
      rooms.clearInvites();
      rooms.revokeMusicAccess();
      io.to(accessChannel).emit('auth:required', { message });
      io.in(accessChannel).disconnectSockets(true);
    },
  });

  io.use((socket, next) => {
    const session = socketSession(socket.request);
    if (!session) return next(new Error('需要验证访问口令'));
    socket.data.accessSession = session;
    next();
  });
  io.on('connection', socket => {
    const session = socket.data.accessSession;
    function expire() {
      socket.emit('auth:required', { message: '访问会话已过期，请重新输入口令。' });
      socket.disconnect(true);
    }
    if (socketSession(socket.request)?.token !== session.token) return expire();
    socket.join(accessChannel);
    const timer = setTimeout(expire, session.expiresAt - Date.now());
    timer.unref();
    socket.on('disconnect', () => clearTimeout(timer));
  });

  rooms = installRooms(io, roomGrant, roomTimings, {}, config, join(dirname(file), 'score-rooms'));
  app.get('/api/music/:code/:kind', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { code, kind } = req.params;
    const { id, key } = req.query;
    if (!['stream', 'cover'].includes(kind) || !validMediaId(id) || typeof key !== 'string' || key.length !== 36) return res.sendStatus(400);
    const session = accessSession(req, code);
    const register = rooms.mediaAccess(code, key, session, kind, id);
    if (!register) return res.sendStatus(403);
    return navidrome(config.music()).media(req, res, kind === 'stream' ? 'stream' : 'getCoverArt', id, register);
  });
  server.on('close', rooms.close);
  server.on('close', close);
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use(express.static(dist, { index: false }));
  app.get(['/', '/game/:game', '/room/:code', '/admin'], (_req, res) => {
    res.set('Cache-Control', 'no-store').sendFile('index.html', { root: dist });
  });
  return { server, io };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { server } = await createApp();
    server.listen(Number(process.env.PORT ?? 4186), process.env.HOST ?? '0.0.0.0', () => {
      console.log('落座 running on port ' + server.address().port);
    });
  } catch (error) {
    console.error(error.code === 'ENOENT' ? '请先运行 npm run auth:init 初始化访问认证。' : error.message);
    process.exitCode = 1;
  }
}
