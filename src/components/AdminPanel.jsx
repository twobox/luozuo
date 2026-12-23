import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, ChevronDown, Headphones, KeyRound, LogOut, Mic, RefreshCw, Server, Settings2, Shield, Users } from 'lucide-react';
import { gameById, isSocialRoom } from '../../shared/games.js';
import './admin.css';

const tabs = [['overview', '运行状态', Activity], ['services', '服务接入', Server], ['rooms', '房间管理', Settings2], ['access', '访问管理', KeyRound]];
const empty = { url: '', username: '', password: '', bitrate: 192 };
function Status({ message, error }) {
  return (error || message) && <p role={error ? 'alert' : 'status'} className={error ? 'form-error' : 'admin-success'}>{!error && <CheckCircle2 size={16}/>} {error || message}</p>;
}
function ServiceCard({ kind, value, execute, onUpdate }) {
  const music = kind === 'music';
  const [draft, setDraft] = useState({ ...value, password: '', secret: '' });
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [libraries, setLibraries] = useState(null);
  const [clear, setClear] = useState(false);
  const field = (key, next) => { setDraft(previous => ({ ...previous, [key]: next })); setMessage(''); setError(''); setLibraries(null); };
  async function submit(action) {
    setBusy(action); setMessage(''); setError(''); setLibraries(null);
    try {
      const body = music ? { url: draft.url, username: draft.username, password: draft.password, bitrate: Number(draft.bitrate), clearPassword: clear }
        : { url: draft.url, appId: draft.appId, secret: draft.secret, clearSecret: clear, useEnvironment: action === 'environment' };
      const result = await execute('/settings/' + kind + (action === 'test' ? '/test' : ''), action === 'test' ? 'POST' : 'PUT', body);
      if (action === 'test') { setLibraries(result.libraries); setMessage('连接成功，已验证账号及可访问曲库。'); }
      else { onUpdate(result); setDraft({ ...result[kind], password: '', secret: '' }); setClear(false); setMessage('配置已保存。'); }
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }
  const Icon = music ? Headphones : Mic;
  return <section className="admin-section">
    <div className="admin-section-head"><span className="admin-service-icon"><Icon size={23}/></span><div><h2>{music ? 'Navidrome 音乐服务' : 'LiveKit 语音服务'}</h2><p>{music ? '音乐房共享此账号可访问的曲库。' : value.source === 'environment' ? '当前使用部署环境变量，保存后可覆盖。' : '当前使用后台保存的配置。'}</p></div><span className={'admin-pill ' + (value.url && (music ? value.hasPassword : value.hasSecret) ? 'ready' : '')}>{value.url && (music ? value.hasPassword : value.hasSecret) ? '已配置' : '未配置'}</span></div>
    <form onSubmit={e => { e.preventDefault(); void submit('save'); }}>
      <div className="admin-fields">
        <label className="field admin-wide">{music ? '服务器地址' : '控制服务地址'}<input value={draft.url} onChange={e => field('url', e.target.value)} type="url" placeholder={music ? 'http://音乐服务器:4533' : 'https://语音控制服务'} autoComplete="off" /></label>
        <label className="field">{music ? '用户名' : 'App ID'}<input value={music ? draft.username : draft.appId} onChange={e => field(music ? 'username' : 'appId', e.target.value)} autoComplete="off" /></label>
        <label className="field">{music ? '密码' : 'App Secret'}<input type="password" value={music ? draft.password : draft.secret} onChange={e => { setClear(false); field(music ? 'password' : 'secret', e.target.value); }} placeholder={(music ? value.hasPassword : value.hasSecret) ? '已保存，留空保持不变' : '请输入'} autoComplete="new-password" disabled={clear}/></label>
        {(music ? value.hasPassword : value.hasSecret) && <label className="admin-check"><input type="checkbox" checked={clear} onChange={e => { setClear(e.target.checked); field(music ? 'password' : 'secret', ''); }}/> 清除已保存的{music ? '密码' : '密钥'}</label>}
        {music && <label className="field admin-wide">播放音质<select value={draft.bitrate} onChange={e => field('bitrate', e.target.value)}>{[0, 96, 128, 192, 256, 320].map(rate => <option key={rate} value={rate}>{rate ? rate + ' kbps · MP3' : '原始音质（推荐用于精确进度跳转）'}</option>)}</select><small>转码流的进度跳转取决于服务端支持；如同步不准，请试试原始音质。</small></label>}
      </div>
      <Status {...{ message, error }}/>
      {libraries && <div className="admin-libraries"><strong>账号可访问的曲库</strong>{libraries.length ? libraries.map(folder => <span key={folder.id}>{folder.name}</span>) : <span>没有返回曲库</span>}<p>请在 Navidrome 端为落座专用账号分配允许共享的曲库。</p></div>}
      <div className="admin-actions">
        {music ? <button type="button" className="button button-outline" disabled={!!busy} onClick={() => submit('test')}>{busy === 'test' ? '测试中…' : '测试连接'}</button>
          : value.source !== 'environment' && <button type="button" className="button button-outline" disabled={!!busy} onClick={() => submit('environment')}>恢复环境变量</button>}
        <button className="button button-primary" disabled={!!busy}>{busy === 'save' ? '保存中…' : '保存配置'}</button>
      </div>
    </form>
  </section>;
}

function RoomPolicy({ id, value, execute, onUpdate }) {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(value.enabled);
  const [capacity, setCapacity] = useState(value.capacity);
  const [password, setPassword] = useState('');
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const result = await execute('/settings/rooms/' + id, 'PUT', { enabled, capacity: Number(capacity), password, clearPassword: clear });
      onUpdate(result); setPassword(''); setClear(false); setMessage('已保存');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="admin-policy">
    <button className="admin-policy-toggle" type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}>
      <div><strong>{gameById.get(id)?.name ?? id}</strong><small>{value.passwordRequired ? '创建需口令' : '无需创建口令'}{isSocialRoom(id) ? ' · 上限 ' + value.capacity + ' 人' : ''}</small></div>
      <span className={'admin-pill ' + (value.enabled ? 'ready' : '')}>{value.enabled ? '开启' : '关闭'}</span><ChevronDown size={18} className={open ? 'admin-rotate' : ''}/>
    </button>
    {open && <form className="admin-policy-form" onSubmit={save}>
      <label className="admin-check"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)}/> 允许创建新房间</label>
      {isSocialRoom(id) && <label className="field">新房间人数上限<select value={capacity} onChange={e => setCapacity(e.target.value)}>{Array.from({ length: 15 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n} 人</option>)}</select></label>}
      <label className="field">创建口令<input type="password" autoComplete="new-password" value={password} placeholder={value.passwordRequired ? '已设置，留空保持不变' : '留空则无需口令'} disabled={clear} onChange={e => setPassword(e.target.value)} maxLength={256}/></label>
      {value.passwordRequired && <label className="admin-check"><input type="checkbox" checked={clear} onChange={e => { setClear(e.target.checked); setPassword(''); }}/> 取消创建口令</label>}
      <Status {...{ message, error }}/><button className="button button-primary" disabled={busy}>{busy ? '保存中…' : '保存房间设置'}</button>
    </form>}
  </div>;
}

export function AdminPanel({ request, onSignedOut, accessForm, adminPasswordForm }) {
  const [tab, setTab] = useState('overview');
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function execute(path, method, data) {
    try { return await request(path, method, data); }
    catch (error) { if (error.status === 401) onSignedOut(error.message); throw error; }
  }
  async function refresh() {
    setBusy(true); setError('');
    try { setSettings(await execute('/settings')); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  const update = result => setSettings(previous => ({ ...previous, ...result }));
  async function logout() {
    try { await execute('/logout', 'POST'); onSignedOut(); } catch (e) { setError(e.message); }
  }
  return <div className="admin-dashboard">
    <header className="admin-heading"><div><span className="admin-eyebrow"><Shield size={17}/> 落座管理</span><h1>管理后台</h1></div><button type="button" className="button button-outline" onClick={logout}><LogOut size={17}/> 退出后台</button></header>
    <nav className="admin-nav" aria-label="后台功能">{tabs.map(([id, label, Icon]) => <button type="button" key={id} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><Icon size={19}/>{label}</button>)}</nav>
    <Status error={error}/>
    {!settings ? <button className="button button-outline" disabled={busy} onClick={refresh}>{busy ? '正在加载…' : '重新加载'}</button> :
      <div className="admin-content">
        {tab === 'overview' && <>
          <div className="admin-stat-grid">{[[Users, settings.stats.online, '房间在线人数'], [Activity, settings.stats.rooms, '活跃房间'], [Headphones, settings.stats.musicRooms, '音乐房']].map(([Icon, n, label]) => <div className="admin-stat" key={label}><Icon size={20}/><strong>{n}</strong><span>{label}</span></div>)}</div>
          <section className="admin-section"><div className="admin-section-head"><div><h2>服务状态</h2><p>配置状态，不代表服务已连接。</p></div><button className="icon-button" aria-label="刷新运行状态" disabled={busy} onClick={refresh}><RefreshCw size={18}/></button></div>
            <button className="admin-service-link" onClick={() => setTab('services')}><Headphones size={20}/><strong>Navidrome</strong><span className={'admin-pill ' + (settings.music.url && settings.music.hasPassword ? 'ready' : '')}>{settings.music.url && settings.music.hasPassword ? '已配置' : '待配置'}</span></button>
            <button className="admin-service-link" onClick={() => setTab('services')}><Mic size={20}/><strong>LiveKit</strong><span className={'admin-pill ' + (settings.voice.url && settings.voice.hasSecret ? 'ready' : '')}>{settings.voice.url && settings.voice.hasSecret ? '已配置' : '待配置'}</span></button>
          </section>
        </>}
        {tab === 'services' && <><ServiceCard kind="music" value={settings.music ?? empty} execute={execute} onUpdate={update}/><ServiceCard kind="voice" value={settings.voice} execute={execute} onUpdate={update}/></>}
        {tab === 'rooms' && <section className="admin-section"><div className="admin-section-head"><div><h2>房间创建设置</h2><p>只限制创建新房间，不影响已有房间及好友邀请。音乐操作权限由房主在房间内设置。</p></div></div><div className="admin-policies">{Object.entries(settings.rooms).sort(([a], [b]) => Number(isSocialRoom(b)) - Number(isSocialRoom(a))).map(([id, value]) => <RoomPolicy key={id} {...{ id, value, execute }} onUpdate={update}/>)}</div></section>}
        {tab === 'access' && <><section className="admin-section">{adminPasswordForm}</section><section className="admin-section">{accessForm}</section></>}
      </div>}
  </div>;
}
