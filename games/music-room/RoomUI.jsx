import { useEffect, useRef, useState } from 'react';
import { Check, Clock3, Copy, Download, Headphones, RefreshCw, Share2 } from 'lucide-react';
import QRCode from 'qrcode';
import { avatarById, defaultAvatarId } from '../../shared/avatars.js';
import { Dialog } from '../../src/components/Common.jsx';

export function InviteDialog({ code, url, expiresAt, onClose, onRefresh, refreshing, connected }) {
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
    try { await navigator.share({ title: '落座 · 一起听歌', text: '来音乐房一起听歌吧！', url }); }
    catch (error) {
      if (error.name !== 'AbortError') { setMessage('暂时无法分享，请复制邀请链接。'); }
    }
  }
  function saveQr() {
    if (!valid() || !image) return;
    const link = document.createElement('a');
    link.href = image; link.download = 'luozuo-music-' + code + '.png'; link.click();
    setMessage('已请求保存二维码');
  }

  return <Dialog title="邀请好友" className="music-invite-dialog" onClose={onClose}>
    <div className="music-invite-heading"><span className="music-invite-icon"><Headphones size={25}/></span>
      <div><strong>一起听歌</strong><span>音乐房 · {code}</span></div>
    </div>
    <div className="music-invite-qr-area">
      <div className={'music-invite-qr' + (expired ? ' expired' : '')}>
        {image && !expired ? <img src={image} alt="扫码加入音乐房" width={220} height={220} draggable={false}/> :
          <div className="music-invite-qr-empty">{expired ? '邀请已过期' : failedUrl === url ? '二维码生成失败，可使用链接邀请' : '正在生成二维码…'}</div>}
      </div>
      <p>{expired ? '重新生成后好友即可扫码入房' : '好友可扫码或使用邀请链接加入房间'}</p>
      <span className="music-invite-deadline"><Clock3 size={15}/>{expired ? '已过期' : '有效至 ' + deadline}</span>
    </div>
    <label className="music-invite-link"><span>邀请链接</span><input ref={ref} inputMode="url" readOnly value={url} onFocus={event => event.target.select()}/></label>
    {expired ? <button className="button button-primary music-invite-main" disabled={!connected || refreshing} onClick={onRefresh}><RefreshCw size={18}/>{refreshing?'正在生成…':'重新生成邀请'}</button> :
      <div className="music-invite-actions">
        <button className="button button-primary" onClick={copy}>{copied ? <Check size={18}/> : <Copy size={18}/>} {copied ? '已复制链接' : '复制邀请链接'}</button>
        {canShare && <button className="button button-outline" onClick={share}><Share2 size={18}/> 分享好友</button>}
      </div>}
    {!expired && image && <button type="button" className="text-button music-invite-save" onClick={saveQr}><Download size={17}/> 保存二维码</button>}
    {message && <p className="music-invite-message" role="status">{message}</p>}
  </Dialog>;
}

export function Avatar({ name, member }) {
  const preset = avatarById.get(member?.avatarId) ?? avatarById.get(defaultAvatarId(member?.id ?? name));
  return <span className={'avatar music-avatar-' + preset.color} role="img" aria-label={preset.label}>{preset.glyph}</span>;
}
