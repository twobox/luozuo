import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, json } from 'express';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, validPassword, verifyPassword, writeAuthFile } from './auth-store.js';
import { validCode } from '../shared/games.js';

const sessionsByRole = {
  access: { cookie: 'luozuo_access', lifetime: 7 * 24 * 60 * 60_000, endpoint: '/api/auth', path: '/' },
  admin: { cookie: 'luozuo_admin', lifetime: 8 * 60 * 60_000, endpoint: '/api/admin', path: '/api/admin' },
};
const maxPendingLogins = 8;

export function sameOrigin(req) {
  try {
    const origin = new URL(req.headers.origin);
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host;
  } catch {
    return false;
  }
}

export function installAuth(app, { auth, file, secureCookies, revokeAccess, redeemInvite, roomExists, installAdmin }) {
  let passwords = auth;
  let pendingLogins = 0;
  let rotating = false;
  const sessions = new Map();

  function cookieToken(req, name) {
    const prefix = name + '=';
    return req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix))?.slice(prefix.length);
  }

  function signature(scope, payload) {
    return createHmac('sha256', Buffer.from(passwords.access.key, 'hex')).update(scope + ':' + payload).digest();
  }

  function signedSession(scope, subject = randomBytes(24).toString('base64url')) {
    const expiresAt = Date.now() + sessionsByRole.access.lifetime;
    const payload = expiresAt + '.' + subject;
    return { token: payload + '.' + signature(scope, payload).toString('hex'), expiresAt };
  }

  function readSigned(req, name) {
    const token = cookieToken(req, name);
    const parts = token?.match(/^(\d{13})\.([a-zA-Z0-9_-]{32})\.([a-f0-9]{64})$/);
    if (!parts) return null;
    const [, deadline, subject, mac] = parts;
    const expiresAt = Number(deadline);
    if (expiresAt <= Date.now() || !timingSafeEqual(signature(name, deadline + '.' + subject), Buffer.from(mac, 'hex'))) return null;
    return { token, expiresAt, subject };
  }

  const roomCookie = code => 'luozuo_room_' + code;
  function roomGrant(req, code) {
    if (typeof code !== 'string' || !validCode(code)) return null;
    const session = readSigned(req, roomCookie(code));
    if (!session || !roomExists(code, session.subject)) return null;
    return { ...session, room: code, roomId: session.subject };
  }

  function readSession(req, role, code) {
    if (role === 'access') return readSigned(req, sessionsByRole.access.cookie) ?? roomGrant(req, code);
    const token = cookieToken(req, sessionsByRole.admin.cookie);
    const session = sessions.get(token);
    if (session && session.expiresAt > Date.now()) return session;
    return null;
  }

  function cookieOptions(req, role) {
    return {
      httpOnly: true, sameSite: 'lax', path: sessionsByRole[role].path,
      secure: secureCookies || req.secure || req.headers.origin?.startsWith('https://') || false,
    };
  }

  for (const [role, settings] of Object.entries(sessionsByRole)) {
    const router = Router();
    router.use((_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    });
    router.use((req, res, next) => {
      if (req.method === 'GET' || req.method === 'HEAD') return next();
      if (!sameOrigin(req)) return res.status(403).json({ error: '请从当前站点提交请求。' });
      if (!req.is('application/json')) return res.status(415).json({ error: '请求格式无效。' });
      next();
    });
    router.use(json({ limit: role === 'admin' ? '8kb' : '2kb' }));

    router.get('/session', (req, res) => {
      const session = readSession(req, role, req.query.room);
      res.json({ authenticated: Boolean(session), ...(session?.room && { room: session.room }) });
    });
    const limit = rateLimit({
      windowMs: 5 * 60_000,
      limit: 12,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      validate: { xForwardedForHeader: false },
      message: { error: '尝试次数过多，请稍后再试。' },
    });

    function issueAccessSession(req, res) {
      const previous = readSession(req, 'access');
      const session = previous ?? signedSession(settings.cookie);
      res.cookie(settings.cookie, session.token, { ...cookieOptions(req, 'access'), maxAge: session.expiresAt - Date.now() });
      return session;
    }

    function timezoneOffset(value) {
      const offset = Number(value);
      return Number.isInteger(offset) && offset >= -840 && offset <= 840 ? offset : 0;
    }

    function quickAnswer(now = new Date(), offset = 0) {
      const local = new Date(now.getTime() + timezoneOffset(offset) * 60_000);
      return local.getUTCHours() + local.getUTCMinutes();
    }

    function quickAnswers(now = new Date(), offset = 0) {
      return [quickAnswer(now, offset), quickAnswer(new Date(now.getTime() - 60_000), offset)];
    }

    if (role === 'access') {
      router.get('/quick-options', (req, res) => {
        const answer = quickAnswer(new Date(), req.query.offset);
        const options = new Set([answer]);
        for (const distance of [7, -7, 13, -13, 21, -21, 29]) {
          if (options.size === 4) break;
          options.add(Math.max(0, Math.min(82, answer + distance)));
        }
        res.json({ options: [...options].sort(() => Math.random() - 0.5), expiresAt: (Math.floor(Date.now() / 60_000) + 1) * 60_000 });
      });

      router.post('/quick-login', limit, (req, res) => {
        const value = Number(req.body?.value);
        if (!Number.isInteger(value) || !quickAnswers(new Date(), req.body?.offset).includes(value)) return res.status(401).json({ error: '选项已过期，请重新选择。' });
        issueAccessSession(req, res);
        res.json({ authenticated: true });
      });
    }

    router.post('/login', limit, async (req, res) => {
      const password = req.body?.password;
      const error = role === 'admin' ? '管理员密码不正确。' : '访问口令不正确。';
      if (!validPassword(password)) return res.status(401).json({ error });
      if (pendingLogins >= maxPendingLogins) return res.status(503).json({ error: '请求较多，请稍后再试。' });
      const credential = passwords[role];
      pendingLogins++;
      let verified;
      try {
        verified = await verifyPassword(password, credential);
      } finally {
        pendingLogins--;
      }
      if (!verified || credential !== passwords[role]) return res.status(401).json({ error });

      if (role === 'access') issueAccessSession(req, res);
      else {
        const session = { token: randomBytes(32).toString('base64url'), expiresAt: Date.now() + settings.lifetime };
        sessions.set(session.token, session);
        res.cookie(settings.cookie, session.token, { ...cookieOptions(req, role), maxAge: settings.lifetime });
      }
      res.json({ authenticated: true });
    });

    if (role === 'access') router.post('/invite', limit, (req, res) => {
      const { code, token } = req.body ?? {};
      const roomId = redeemInvite(code, token);
      if (!roomId) return res.status(403).json({ error: '邀请链接已失效，请好友重新发送。' });
      const name = roomCookie(code);
      const session = signedSession(name, roomId);
      res.cookie(name, session.token, { ...cookieOptions(req, role), maxAge: settings.lifetime });
      res.json({ authenticated: true });
    });

    if (role === 'admin') {
      installAdmin?.(router, (req, res, next) => {
        if (!readSession(req, role)) return res.status(401).json({ error: '管理会话已过期，请重新登录。' });
        next();
      });
      router.post('/logout', (req, res) => {
        const session = readSession(req, role);
        if (session) sessions.delete(session.token);
        res.clearCookie(settings.cookie, cookieOptions(req, role)).json({ authenticated: false });
      });

      // Changing the administrator credential must never rotate the access
      // signing key or disconnect ordinary rooms. Share the write lock with
      // the existing access-password endpoint to prevent lost updates.
      router.put('/admin-password', limit, async (req, res) => {
        const session = readSession(req, role);
        if (!session) return res.status(401).json({ error: '管理会话已过期，请重新登录。' });
        const { currentPassword, password, confirmation } = req.body ?? {};
        if (!validPassword(currentPassword)) return res.status(403).json({ error: '当前管理员密码不正确。' });
        if (!validPassword(password)) return res.status(400).json({ error: '管理员密码至少需要 8 个字符，最多 256 字节。' });
        if (password !== confirmation) return res.status(400).json({ error: '两次输入的新密码不一致。' });
        if (rotating) return res.status(409).json({ error: '口令正在更新，请稍后再试。' });
        rotating = true;
        try {
          if (!await verifyPassword(currentPassword, passwords.admin)) {
            return res.status(403).json({ error: '当前管理员密码不正确。' });
          }
          if (password === currentPassword) return res.status(400).json({ error: '新密码不能与当前密码相同。' });
          if (await verifyPassword(password, passwords.access)) {
            return res.status(400).json({ error: '访问口令和管理员密码必须不同。' });
          }
          const next = { ...passwords, admin: await hashPassword(password) };
          if (readSession(req, role) !== session) {
            return res.status(401).json({ error: '管理会话已过期，请重新登录。' });
          }
          await writeAuthFile(file, next);
          passwords = next;
          // Invalidate all admin sessions (including those on other devices).
          sessions.clear();
          res.clearCookie(settings.cookie, cookieOptions(req, role)).json({ ok: true });
        } finally {
          rotating = false;
        }
      });

      router.put('/password', async (req, res) => {
        const session = readSession(req, role);
        if (!session) return res.status(401).json({ error: '管理会话已过期，请重新登录。' });
        const password = req.body?.password;
        if (!validPassword(password)) return res.status(400).json({ error: '访问口令至少需要 8 个字符，最多 256 字节。' });
        if (rotating) return res.status(409).json({ error: '口令正在更新，请稍后再试。' });
        rotating = true;
        try {
          if (await verifyPassword(password, passwords.admin)) {
            return res.status(400).json({ error: '访问口令和管理员密码必须不同。' });
          }
          const next = { ...passwords, access: await hashPassword(password) };
          if (readSession(req, role) !== session) {
            return res.status(401).json({ error: '管理会话已过期，请重新登录。' });
          }
          await writeAuthFile(file, next);
          passwords = next;
          revokeAccess('访问口令已更新，请重新验证。');
          res.json({ ok: true });
        } finally {
          rotating = false;
        }
      });
    }

    router.use((error, _req, res, _next) => {
      const invalidBody = error.status === 400 || error.status === 413;
      res.status(invalidBody ? error.status : 500).json({
        error: invalidBody ? '请求内容无效。' : '认证服务暂时不可用，请稍后再试。',
      });
    });
    app.use(settings.endpoint, router);
  }

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const session of sessions.values()) {
      if (session.expiresAt <= now) sessions.delete(session.token);
    }
  }, 15_000);
  cleanup.unref();

  return {
    accessSession: (req, code) => readSession(req, 'access', code),
    roomGrant,
    close: () => clearInterval(cleanup),
  };
}
