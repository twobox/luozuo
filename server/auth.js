import { randomBytes } from 'node:crypto';
import { Router, json } from 'express';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, validPassword, verifyPassword, writeAuthFile } from './auth-store.js';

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

export function installAuth(app, { auth, file, secureCookies, revokeAccess }) {
  let passwords = auth;
  let pendingLogins = 0;
  let rotating = false;
  const sessions = new Map();

  function readSession(req, role) {
    const name = sessionsByRole[role].cookie + '=';
    const cookie = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(name));
    const token = cookie?.slice(name.length);
    const session = sessions.get(token);
    if (session?.role === role && session.expiresAt > Date.now()) return session;
    return null;
  }

  function cookieOptions(req, role) {
    return {
      httpOnly: true, sameSite: 'lax', path: sessionsByRole[role].path,
      secure: secureCookies || req.secure || req.headers.origin?.startsWith('https://') || false,
    };
  }

  function revoke(session, reason) {
    sessions.delete(session.token);
    if (session.role === 'access') revokeAccess(session.token, reason);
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
    router.use(json({ limit: '2kb' }));

    router.get('/session', (req, res) => res.json({ authenticated: Boolean(readSession(req, role)) }));
    const limit = rateLimit({
      windowMs: 5 * 60_000,
      limit: 12,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      validate: { xForwardedForHeader: false },
      message: { error: '尝试次数过多，请稍后再试。' },
    });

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

      const previous = readSession(req, role);
      if (previous) {
        res.cookie(settings.cookie, previous.token, { ...cookieOptions(req, role), maxAge: previous.expiresAt - Date.now() });
      } else {
        const token = randomBytes(32).toString('base64url');
        sessions.set(token, { token, role, expiresAt: Date.now() + settings.lifetime });
        res.cookie(settings.cookie, token, { ...cookieOptions(req, role), maxAge: settings.lifetime });
      }
      res.json({ authenticated: true });
    });

    if (role === 'admin') {
      router.post('/logout', (req, res) => {
        const session = readSession(req, role);
        if (session) revoke(session);
        res.clearCookie(settings.cookie, cookieOptions(req, role)).json({ authenticated: false });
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
          for (const entry of sessions.values()) {
            if (entry.role === 'access') revoke(entry, '访问口令已更新，请重新输入。');
          }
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
      if (session.expiresAt <= now) revoke(session, '访问会话已过期，请重新输入口令。');
    }
  }, 15_000);
  cleanup.unref();

  return {
    accessSession: req => readSession(req, 'access'),
    close: () => clearInterval(cleanup),
  };
}
