import { useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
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

export function Avatar({ name }) {
  let sum = 0;
  for (const character of name) sum += character.codePointAt(0);
  return <span className={'avatar avatar-' + sum % 5} aria-hidden="true">{[...name][0]}</span>;
}
