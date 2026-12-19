import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { installAuth, sameOrigin } from './auth.js';
import { authFile, readAuthFile } from './auth-store.js';
import { installRooms } from './rooms.js';

export async function createApp({
  iceServers = [{ urls: 'stun:stun.l.google.com:19302' }],
  file = authFile,
  secureCookies = process.env.LUOZUO_SECURE_COOKIES === '1',
  trustProxy = process.env.LUOZUO_TRUST_PROXY || false,
  roomTimings,
} = {}) {
  const auth = await readAuthFile(file);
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
    redeemInvite: (code, token) => rooms.redeemInvite(code, token),
    roomExists: (code, id) => rooms.roomExists(code, id),
    revokeAccess(message) {
      rooms.clearInvites();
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

  rooms = installRooms(io, iceServers, roomGrant, roomTimings, {
    url: process.env.LIVEKIT_CONTROL_URL,
    appId: process.env.LIVEKIT_APP_ID,
    secret: process.env.LIVEKIT_APP_SECRET,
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
    const iceServers = process.env.ICE_SERVERS_JSON ? JSON.parse(process.env.ICE_SERVERS_JSON) : undefined;
    const { server } = await createApp({ iceServers });
    server.listen(Number(process.env.PORT ?? 4186), process.env.HOST ?? '0.0.0.0', () => {
      console.log('落座 running on port ' + server.address().port);
    });
  } catch (error) {
    console.error(error.code === 'ENOENT' ? '请先运行 npm run auth:init 初始化访问认证。' : error.message);
    process.exitCode = 1;
  }
}
