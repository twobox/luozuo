import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleHelp, DoorOpen, Link2, X } from 'lucide-react';

export function Logo({ onClick }) {
  return (
    <button className="logo" onClick={onClick} aria-label="落座 · 返回大厅">
      <span className="logo-icon" aria-hidden="true"><i /><i /></span>
      <span>落座<span className="logo-dot">.</span></span>
    </button>
  );
}

export function Header({ home, showGuide, showJoin, inRoom }) {
  return (
    <header className={'site-header' + (inRoom ? ' room-header' : '')}>
      <div className="container header-inner">
        <Logo onClick={home} />
        <nav aria-label="主导航">
          <button className={'nav-item ' + (!inRoom ? 'nav-active' : '')} onClick={home}>
            {inRoom && <ArrowLeft size={17} className="room-back-arrow" aria-hidden="true" />}游戏大厅
          </button>
          <button className="nav-item guide-nav" onClick={showGuide}>玩法指南</button>
        </nav>
        {inRoom
          ? <button className="text-button header-action mobile-guide" onClick={showGuide}><CircleHelp size={17} /> 玩法指南</button>
          : <button className="button button-outline header-action" onClick={showJoin}><DoorOpen size={17} /> <span>加入房间</span></button>}
      </div>
    </header>
  );
}

export function Dialog({ title, icon: Icon, children, onClose, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={'dialog ' + className} aria-labelledby="dialog-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="dialog-shell">
        <button className="icon-button dialog-close" aria-label="关闭" onClick={onClose}><X size={21} /></button>
        {Icon && <span className="dialog-icon"><Icon size={25} /></span>}
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function Guide({ onClose }) {
  return (
    <Dialog title="怎么玩？" icon={CircleHelp} onClose={onClose}>
      <ol className="guide-list">
        <li><strong>找到房间</strong><span>在大厅选择游戏，可以加入、观战或创建房间。首次开房或入房时填写昵称，之后此浏览器会沿用。</span></li>
        <li><strong>邀请好友</strong><span>分享限时邀请链接，好友打开即可进房。也可以从首页返回上次房间。</span></li>
        <li><strong>入座开局</strong><span>五子棋和中国象棋需要两人，斗地主需要三人。座位坐满后，由房主开局。五子棋黑棋先手，先连成五子获胜。中国象棋红方先手，下一步无棋可走的一方判负。斗地主可在房间内查看牌型和叫分规则。</span></li>
        <li><strong>观战和重连</strong><span>其他朋友可以观战、聊天。对局中断线会保留座位，用原标签页重连即可继续。</span></li>
      </ol>
      <button className="button button-primary form-button" onClick={onClose}>明白了 <ArrowRight size={17} /></button>
    </Dialog>
  );
}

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
