import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LoaderCircle, Shield } from 'lucide-react';
import { Logo } from './components/Common.jsx';
import { socket } from './socket.js';
import { recentRoom, roomCodeFromPath } from './roomHistory.js';
import './styles.css';
import './access.css';

const GameApp = lazy(() => import('./main.jsx'));
const Dashboard = lazy(() => import('./components/AdminPanel.jsx').then(module => ({ default: module.AdminPanel })));
const admin = /^\/admin\/?$/.test(window.location.pathname);
const endpoint = admin ? '/api/admin' : '/api/auth';
const adminPasswordChanged = '管理员密码已更新，请使用新密码重新登录。';

async function authRequest(path, method = 'GET', data) {
  const options = { method, cache: 'no-store' };
  if (method !== 'GET') {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data ?? {});
  }
  let response;
  let result;
  try {
    response = await fetch(endpoint + path, options);
    result = await response.json();
  } catch {
    throw new Error('暂时无法连接，请稍后再试。');
  }
  if (!response.ok) {
    const error = new Error(result.error || '操作失败，请重试。');
    error.status = response.status;
    throw error;
  }
  return result;
}

function AccessFrame({ children, dashboard }) {
  return (
    <div className={'access-page' + (dashboard ? ' admin-layout' : '')}>
      <header className="site-header">
        <div className="container header-inner">
          <Logo onClick={() => window.location.assign('/')} />
          {admin && <a className="text-button access-home" href="/"><ArrowLeft size={16} /> 返回大厅</a>}
        </div>
      </header>
      <main className="access-main"><section className="access-card">{children}</section></main>
    </div>
  );
}

function PasswordField({ label, name, value, onChange, autoComplete, autoFocus }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="password-input">
        <input id={id} type={visible ? 'text' : 'password'} required maxLength={256} {...{ name, value, onChange, autoComplete, autoFocus }} />
        <button type="button" className="icon-button" aria-label={(visible ? '隐藏' : '显示') + label} onClick={() => setVisible(current => !current)}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </span>
    </div>
  );
}

function QuickAccess({ onAuthenticated }) {
  const [options, setOptions] = useState(null);
  const [expiresAt, setExpiresAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [, tick] = useState(0);

  async function refresh() {
    try {
      const offset = -new Date().getTimezoneOffset();
      const result = await authRequest('/quick-options?offset=' + offset);
      setOptions(result.options);
      setExpiresAt(result.expiresAt);
      setError('');
    } catch (error) { setError(error.message); }
  }

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 15_000);
    const clock = setInterval(() => tick(value => value + 1), 1000);
    return () => { clearInterval(timer); clearInterval(clock); };
  }, []);

  async function choose(value) {
    if (busy) return;
    if (seconds <= 0) { await refresh(); return; }
    setBusy(true);
    setError('');
    try {
      await authRequest('/quick-login', 'POST', { value, offset: -new Date().getTimezoneOffset() });
      onAuthenticated();
    } catch (error) {
      setError(error.message);
      await refresh();
    } finally { setBusy(false); }
  }

  const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  return <section className="quick-access" aria-labelledby="quick-access-title">
    <h2 id="quick-access-title">快捷进入</h2>
    <p>请选择当下有效的选项。</p>
    <div className="quick-options" role="group" aria-label="快捷进入选项">
      {options?.map(value => <button key={value} type="button" className="button button-outline" disabled={busy} onClick={() => choose(value)}>{value}</button>)}
    </div>
    <span className="quick-expiry" role="status">{options ? seconds + ' 秒后更新' : '正在加载选项…'}</span>
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}

function Login({ onAuthenticated, message }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const Icon = admin ? Shield : KeyRound;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await authRequest('/login', 'POST', { password });
      onAuthenticated();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <span className="dialog-icon"><Icon size={24} /></span>
      <h1>{admin ? '管理后台' : '进入落座'}</h1>
      <p className="access-description">{admin ? '使用管理员密码登录，管理服务与房间配置。'
        : window.location.pathname.startsWith('/room/') ? '选择快捷选项即可免输访问口令。' : '选择快捷选项进入游戏大厅。'}</p>
      {!admin && <QuickAccess onAuthenticated={onAuthenticated} />}
      {admin ? <form onSubmit={submit}>
        <PasswordField label="管理员密码" name="password" value={password} autoFocus
          autoComplete="current-password" onChange={event => { setPassword(event.target.value); setError(''); }} />
        {(error || message) && <p className={!error && message === adminPasswordChanged ? 'access-success' : 'form-error'} role={!error && message === adminPasswordChanged ? 'status' : 'alert'}>{error || message}</p>}
        <button className="button button-primary form-button" disabled={busy}>登录后台 <ArrowRight size={18} /></button>
      </form> : <details className="access-password-fallback">
        <summary>使用访问口令</summary>
        <form onSubmit={submit}>
          <PasswordField label="访问口令" name="password" value={password} autoComplete="current-password"
            onChange={event => { setPassword(event.target.value); setError(''); }} />
          {(error || message) && <p className="form-error" role="alert">{error || message}</p>}
          <button className="button button-outline form-button" disabled={busy}>{busy ? '正在验证…' : '继续'} <ArrowRight size={18} /></button>
        </form>
      </details>}
      {!admin && recentRoom() && !roomCodeFromPath() && <a className="text-button access-recent" href={'/room/' + recentRoom().code}>返回上次房间 <ArrowRight size={16} /></a>}
    </>
  );
}

function AccessPasswordForm({ onSignedOut }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function update(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setSaved(false);
    if (password !== confirmation) {
      setError('两次输入的口令不一致。');
      return;
    }
    setBusy(true);
    try {
      await authRequest('/password', 'PUT', { password });
      setPassword('');
      setConfirmation('');
      setSaved(true);
    } catch (error) {
      if (error.status === 401) onSignedOut(error.message);
      else setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>大厅访问口令</h2>
      <p className="access-description">保存后，旧口令立即失效。已在线的好友需要用新口令重新验证。</p>
      <form onSubmit={update}>
        <PasswordField label="新访问口令" name="new-password" value={password} autoComplete="new-password"
          onChange={event => { setPassword(event.target.value); setSaved(false); }} />
        <PasswordField label="确认新口令" name="confirm-password" value={confirmation} autoComplete="new-password"
          onChange={event => { setConfirmation(event.target.value); setSaved(false); }} />
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p className="access-success" role="status">访问口令已更新。</p>}
        <button className="button button-primary form-button" disabled={busy}>保存新口令 <ArrowRight size={18} /></button>
      </form>
    </>
  );
}

function AdminPasswordForm({ onSignedOut }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function update(event) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (password !== confirmation) { setError('两次输入的新密码不一致。'); return; }
    if (password === currentPassword) { setError('新密码不能与当前密码相同。'); return; }
    setBusy(true);
    try {
      await authRequest('/admin-password', 'PUT', { currentPassword, password, confirmation });
      setCurrentPassword(''); setPassword(''); setConfirmation('');
      onSignedOut(adminPasswordChanged);
    } catch (e) {
      if (e.status === 401) onSignedOut(e.message);
      else setError(e.message);
    } finally { setBusy(false); }
  }

  return <>
    <h2>管理员登录密码</h2>
    <p className="access-description">仅修改管理后台登录密码。保存后所有管理会话将退出，普通好友和正在进行的游戏不受影响。</p>
    <form onSubmit={update}>
      <PasswordField label="当前管理员密码" name="current-admin-password" value={currentPassword} autoComplete="current-password" onChange={e => setCurrentPassword(e.target.value)} />
      <PasswordField label="新管理员密码" name="new-admin-password" value={password} autoComplete="new-password" onChange={e => setPassword(e.target.value)} />
      <PasswordField label="确认新管理员密码" name="confirm-admin-password" value={confirmation} autoComplete="new-password" onChange={e => setConfirmation(e.target.value)} />
      <p className="access-description">至少 8 个字符，且不得与大厅访问口令相同。</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary form-button" disabled={busy}>{busy ? '保存中…' : '更新管理员密码并重新登录'} <ArrowRight size={18}/></button>
    </form>
  </>;
}

function GameSession({ onRevoked, refreshStatus, accessRoom }) {
  useEffect(() => {
    const revoked = ({ message }) => onRevoked(message);
    const disconnected = reason => { if (reason === 'io server disconnect') void refreshStatus(); };
    const connectError = () => { void refreshStatus(); };
    socket.on('auth:required', revoked);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', connectError);
    return () => {
      socket.off('auth:required', revoked);
      socket.off('disconnect', disconnected);
      socket.off('connect_error', connectError);
    };
  }, [onRevoked, refreshStatus]);

  return <Suspense fallback={<AccessFrame><p className="access-loading" role="status"><LoaderCircle className="spinning" size={19} /> 正在打开游戏…</p></AccessFrame>}><GameApp accessRoom={accessRoom} /></Suspense>;
}

function AccessGate() {
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');
  const [accessRoom, setAccessRoom] = useState(null);
  const requestId = useRef(0);

  const onRevoked = useCallback((reason = '') => {
    requestId.current++;
    setStatus('locked');
    setMessage(reason);
  }, []);

  const onAuthenticated = useCallback((room = null) => {
    requestId.current++;
    setAccessRoom(room);
    setStatus('ready');
    setMessage('');
  }, []);

  const refreshStatus = useCallback(async (initial = false) => {
    const id = ++requestId.current;
    if (initial) setStatus('loading');
    try {
      const code = !admin && roomCodeFromPath();
      const invite = initial && code && new URLSearchParams(window.location.hash.slice(1)).get('invite');
      let inviteError;
      if (invite) {
        try {
          await authRequest('/invite', 'POST', { code, token: invite });
          history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch (error) { inviteError = error.message; }
      }
      const result = await authRequest(code ? '/session?room=' + code : '/session');
      if (requestId.current !== id) return;
      if (result.authenticated) onAuthenticated(result.room ?? null);
      else if (initial) onRevoked(inviteError);
      else onRevoked(admin ? '管理会话已过期，请重新登录。' : '访问会话已过期，请重新验证。');
    } catch (error) {
      if (initial && requestId.current === id) {
        setMessage(error.message);
        setStatus('error');
      }
    }
  }, [onAuthenticated, onRevoked]);

  useEffect(() => { void refreshStatus(true); }, [refreshStatus]);
  useEffect(() => {
    if (status !== 'ready') return;
    function resume() {
      if (document.visibilityState === 'visible') void refreshStatus();
    }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [refreshStatus, status]);

  if (!admin && status === 'ready') return <GameSession {...{ onRevoked, refreshStatus, accessRoom }} />;
  return (
    <AccessFrame dashboard={admin && status === 'ready'}>
      {status === 'ready' && <Suspense fallback={<p className="access-loading" role="status"><LoaderCircle className="spinning" size={19} /> 正在打开后台…</p>}><Dashboard request={authRequest} onSignedOut={onRevoked} accessForm={<AccessPasswordForm onSignedOut={onRevoked} />} adminPasswordForm={<AdminPasswordForm onSignedOut={onRevoked} />} /></Suspense>}
      {status === 'loading' && <p className="access-loading" role="status"><LoaderCircle className="spinning" size={19} /> 正在连接…</p>}
      {status === 'locked' && <Login {...{ onAuthenticated, message }} />}
      {status === 'error' && <>
        <p className="form-error" role="alert">{message}</p>
        <button className="button button-primary form-button" onClick={() => refreshStatus(true)}>重试</button>
      </>}
    </AccessFrame>
  );
}

createRoot(document.getElementById('root')).render(<AccessGate />);
