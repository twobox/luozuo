import { useRef, useState } from 'react';
import { Bot, Link2, WifiOff, UserRound } from 'lucide-react';
import { avatarById, avatarPresets, defaultAvatarId } from './avatars.js';
import { Dialog } from '../../src/components/Common.jsx';

export function InviteDialog({ code, url, expiresAt, onClose }) {
  const ref = useRef(null);
  const [message, setMessage] = useState('');
  const deadline = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(expiresAt);

  async function copy() {
    if (Date.now() >= expiresAt) { setMessage('邀请链接已过期，请关闭后重新邀请。'); return; }
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(url);
      else {
        ref.current.select();
        if (!document.execCommand('copy')) throw new Error('Copy failed');
      }
      setMessage('已复制邀请链接');
    } catch {
      ref.current.focus();
      ref.current.select();
      setMessage('已选中链接，可以长按复制。');
    }
  }

  return (
    <Dialog title="邀请好友入房" icon={Link2} onClose={onClose}>
      <p className="dialog-description">好友可在 {deadline} 前通过链接免输访问口令进入本房间。</p>
      <label className="field">房间号<input readOnly value={code} onFocus={event => event.target.select()} /></label>
      <label className="field">邀请链接<input ref={ref} inputMode="url" readOnly value={url} onFocus={event => event.target.select()} /></label>
      {message && <p className="dialog-description" role="status">{message}</p>}
      <button className="button button-primary form-button" onClick={copy}>复制邀请链接</button>
    </Dialog>
  );
}

export function Avatar({ name, member, avatar, managed = false, disconnected = false, bot = false }) {
  const isBot = bot || member?.bot;
  const preset = avatarById.get(avatar || member?.pdkAvatar) ?? avatarById.get(defaultAvatarId(member?.id ?? name));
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
  const current = member?.pdkAvatar || defaultAvatarId(member?.id ?? member?.name);
  return <Dialog title="选择头像" icon={UserRound} onClose={onClose}>
    <div className="pdk-avatar-picker" role="group" aria-label="内置头像">
      {avatarPresets.map(item => <button type="button" key={item.id} aria-label={item.label + '头像'} aria-pressed={current === item.id}
        disabled={pending} onClick={() => onChoose(item.id)}><Avatar avatar={item.id}/><span>{item.label}</span></button>)}
    </div>
  </Dialog>;
}
