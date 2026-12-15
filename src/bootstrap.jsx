import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, Shield } from 'lucide-react';
import { Logo } from './components/Common.jsx';
import { socket } from './socket.js';
import './styles.css';
import './access.css';

const GameApp = lazy(() => import('./main.jsx'));
const admin = /^\/admin\/?$/.test(window.location.pathname);
const endpoint = admin ? '/api/admin' : '/api/auth';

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

function AccessFrame({ children }) {
  return (
    <div className="access-page">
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
      <h1>{admin ? '管理后台' : '输入访问口令'}</h1>
      <p className="access-description">{admin ? '使用管理员密码登录，管理好友的访问口令。'
        : window.location.pathname.startsWith('/room/') ? '输入好友分享的口令，验证后继续加入房间。' : '输入好友分享的口令进入游戏大厅。'}</p>
      <form onSubmit={submit}>
        <PasswordField label={admin ? '管理员密码' : '访问口令'} name="password" value={password} autoFocus
          autoComplete="current-password" onChange={event => { setPassword(event.target.value); setError(''); }} />
        {(error || message) && <p className="form-error" role="alert">{error || message}</p>}
        <button className="button button-primary form-button" disabled={busy}>
          {busy ? '正在验证…' : admin ? '登录后台' : '继续'} <ArrowRight size={18} />
        </button>
      </form>
    </>
  );
}

function AdminPanel({ onSignedOut }) {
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

  async function signOut() {
    setBusy(true);
    try {
      await authRequest('/logout', 'POST');
      onSignedOut();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="admin-top">
        <span className="dialog-icon"><Shield size={24} /></span>
        <button className="text-button" onClick={signOut} disabled={busy}><LogOut size={17} /> 退出后台</button>
      </div>
      <h1>访问口令</h1>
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

function GameSession({ onRevoked, refreshStatus }) {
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

  return <Suspense fallback={<AccessFrame><p className="access-loading" role="status"><LoaderCircle className="spinning" size={19} /> 正在打开游戏…</p></AccessFrame>}><GameApp /></Suspense>;
}

function AccessGate() {
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');
  const requestId = useRef(0);

  const onRevoked = useCallback((reason = '') => {
    requestId.current++;
    setStatus('locked');
    setMessage(reason);
  }, []);

  const onAuthenticated = useCallback(() => {
    requestId.current++;
    setStatus('ready');
    setMessage('');
  }, []);

  const refreshStatus = useCallback(async (initial = false) => {
    const id = ++requestId.current;
    if (initial) setStatus('loading');
    try {
      const result = await authRequest('/session');
      if (requestId.current !== id) return;
      if (result.authenticated) onAuthenticated();
      else if (initial) onRevoked();
      else onRevoked(admin ? '管理会话已过期，请重新登录。' : '请重新输入访问口令。');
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

  if (!admin && status === 'ready') return <GameSession {...{ onRevoked, refreshStatus }} />;
  return (
    <AccessFrame>
      {status === 'ready' && <AdminPanel onSignedOut={onRevoked} />}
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
