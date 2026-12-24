import { useEffect, useRef, useState } from 'react';
import { Bot, Check, Clock3, Copy, Download, Link2, RefreshCw, Share2, WifiOff, UserRound } from 'lucide-react';
import QRCode from 'qrcode';
import { avatarById, avatarPresets, defaultAvatarId } from './avatars.js';
import { Dialog } from '../../src/components/Common.jsx';

export function InviteDialog({ code, url, expiresAt, onClose, onRefresh, refreshing, connected, roomName = "游戏房" }) {
  const ref = useRef(null);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(Date.now);
  const [qr, setQr] = useState(null);
  const [failedUrl, setFailedUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const deadline = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(expiresAt);
  const expired = now >= expiresAt;
  const image = qr?.url === url ? qr.image : '';
  const canShare = typeof navigator.share === 'function';

  useEffect(() => {
    let cancelled = false;
    // Generate locally: the private invitation never leaves the browser.
    QRCode.toDataURL(url, { errorCorrectionLevel: 'M', width: 512, margin: 4 }).then(
      image => { if (!cancelled) setQr({ url, image }); },
      () => { if (!cancelled) setFailedUrl(url); },
    );
    return () => { cancelled = true; };
  }, [url]);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [expiresAt]);
  useEffect(() => { setCopied(false); setMessage(''); }, [url]);

  function valid() {
    if (Date.now() < expiresAt) return true;
    setNow(Date.now()); setMessage('邀请已过期，请重新生成。'); return false;
  }
  async function copy() {
    if (!valid()) return;
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(url);
      else {
        ref.current.select();
        if (!document.execCommand('copy')) throw new Error('Copy failed');
      }
      setMessage('已复制邀请链接'); setCopied(true);
    } catch {
      ref.current.focus();
      ref.current.select();
      setMessage('已选中链接，可以长按复制。');
    }
  }
  async function share() {
    if (!valid()) return;
    try { await navigator.share({ title: '落座 · ' + roomName, text: '来一起玩吧！', url }); }
    catch (error) {
      if (error.name !== 'AbortError') { setMessage('暂时无法分享，请复制邀请链接。'); }
    }
  }
  function saveQr() {
    if (!valid() || !image) return;
    const link = document.createElement('a');
    link.href = image; link.download = 'luozuo-room-' + code + '.png'; link.click();
    setMessage('已请求保存二维码');
  }

  return <Dialog title="邀请好友" className="room-invite-dialog" onClose={onClose}>
    <div className="room-invite-heading"><span className="room-invite-icon"><Link2 size={25}/></span>
      <div><strong>{roomName}</strong><span>房间 · {code}</span></div>
    </div>
    <div className="room-invite-qr-area">
      <div className={'room-invite-qr' + (expired ? ' expired' : '')}>
        {image && !expired ? <img src={image} alt="扫码加入房间" width={220} height={220} draggable={false}/> :
          <div className="room-invite-qr-empty">{expired ? '邀请已过期' : failedUrl === url ? '二维码生成失败，可使用链接邀请' : '正在生成二维码…'}</div>}
      </div>
      <p>{expired ? '重新生成后好友即可扫码入房' : '好友可扫码或使用邀请链接加入房间'}</p>
      <span className="room-invite-deadline"><Clock3 size={15}/>{expired ? '已过期' : '有效至 ' + deadline}</span>
    </div>
    <label className="room-invite-link"><span>邀请链接</span><input ref={ref} inputMode="url" readOnly value={url} onFocus={event => event.target.select()}/></label>
    {expired ? <button className="button button-primary room-invite-main" disabled={!connected || refreshing} onClick={onRefresh}><RefreshCw size={18}/>{refreshing?'正在生成…':'重新生成邀请'}</button> :
      <div className="room-invite-actions">
        <button className="button button-primary" onClick={copy}>{copied ? <Check size={18}/> : <Copy size={18}/>} {copied ? '已复制链接' : '复制邀请链接'}</button>
        {canShare && <button className="button button-outline" onClick={share}><Share2 size={18}/> 分享好友</button>}
      </div>}
    {!expired && image && <button type="button" className="text-button room-invite-save" onClick={saveQr}><Download size={17}/> 保存二维码</button>}
    {message && <p className="room-invite-message" role="status">{message}</p>}
  </Dialog>;
}

export function Avatar({ name, member, avatar, managed = false, disconnected = false, bot = false }) {
  const isBot = bot || member?.bot;
  const preset = avatarById.get(avatar || member?.avatarId || member?.pdkAvatar) ?? avatarById.get(defaultAvatarId(member?.id ?? name));
  const offline = disconnected || (member && !member.online && !isBot);
  const status = isBot ? '机器人' : managed ? (offline ? '掉线托管' : '托管中') : offline ? '离线' : null;
  return <span className={'avatar pdk-avatar pdk-avatar-' + (isBot ? 'bot' : preset.color)} title={status ?? preset.label}>
    {isBot ? <Bot size="58%" aria-hidden="true"/> : <span aria-hidden="true">{preset.glyph}</span>}
    {!isBot && status && <span className={'pdk-avatar-status' + (managed ? ' is-managed' : '')} role="img" aria-label={status}>
      {managed ? <Bot size="75%" aria-hidden="true"/> : <WifiOff size="70%" aria-hidden="true"/>}
    </span>}
  </span>;
}

export function AvatarPicker({ member, onChoose, onClose, pending }) {
  const current = member?.avatarId || member?.pdkAvatar || defaultAvatarId(member?.id ?? member?.name);
  return <Dialog title="选择头像" icon={UserRound} onClose={onClose}>
    <div className="pdk-avatar-picker" role="group" aria-label="内置头像">
      {avatarPresets.map(item => <button type="button" key={item.id} aria-label={item.label + '头像'} aria-pressed={current === item.id}
        disabled={pending} onClick={() => onChoose(item.id)}><Avatar avatar={item.id}/><span>{item.label}</span></button>)}
    </div>
  </Dialog>;
}
