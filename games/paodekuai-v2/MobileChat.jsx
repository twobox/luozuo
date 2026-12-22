import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { PHONE_CHAT_QUERY, phoneChatLayout } from './mobileChatLayout.js';

const PREVIEW_KEY = 'luozuo:paodekuai-v2:chat-preview';
export function usePhoneChat() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_CHAT_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(PHONE_CHAT_QUERY);
    const update = () => setPhone(media.matches);
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return phone;
}

export function useChatPreview(messages, immersive) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(PREVIEW_KEY) !== 'off'; } catch { return true; }
  });
  const known = useRef(new Set(messages.map(message => message.id)));
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    const fresh = messages.filter(message => message.kind !== 'system' && !known.current.has(message.id));
    known.current = new Set(messages.map(message => message.id));
    if (!immersive || !enabled) { setRecent(current => current.length ? [] : current); return; }
    if (!fresh.length) return;
    const expires = Date.now() + 7000;
    setRecent(current => [...current.filter(message => message.expires > Date.now()),
      ...fresh.map(message => ({ ...message, expires }))].slice(-3));
  }, [messages, immersive, enabled]);
  useEffect(() => {
    if (!recent.length) return;
    const delay = Math.max(0, Math.min(...recent.map(message => message.expires)) - Date.now());
    const timer = setTimeout(() => setRecent(current => current.filter(message => message.expires > Date.now())), delay + 5);
    return () => clearTimeout(timer);
  }, [recent]);
  return { recent: enabled ? recent : [], enabled, toggle() {
    setEnabled(value => {
      const next = !value;
      try { localStorage.setItem(PREVIEW_KEY, next ? 'on' : 'off'); } catch { /* optional preference */ }
      return next;
    });
  } };
}

// Read live visible geometry; do not reserve a new grid track or shrink a
// seat. Resize/orientation and turn/phase changes share one animation frame.
export function usePhoneChatLayout(root, enabled, phase, version, seatCount) {
  const [layout, setLayout] = useState(null);
  const anchor = useRef(null);
  useLayoutEffect(() => {
    if (!enabled || !root.current) { anchor.current = null; setLayout(null); return; }
    const main = root.current;
    let frame = 0;
    let disposed = false;
    const selector = '.pdk-seat, .pdk-center-area, .pdk-draw-stage, .pdk-settlement, .pdk-lobby-box';
    const measure = () => {
      if (disposed) return;
      const r = main.getBoundingClientRect();
      const toolbar = main.querySelector('.pdk-toolbar');
      if (!toolbar || !r.width || !r.height) return;
      const t = toolbar.getBoundingClientRect();
      const preview = main.querySelector('.pdk-mobile-chat-preview')?.getBoundingClientRect();
      const footer = main.querySelector('.pdk-footer, .pdk-draw-self')?.getBoundingClientRect();
      const toBox = el => {
        const a = el.getBoundingClientRect();
        return { x: a.left - r.left, y: a.top - r.top, right: a.right - r.left, bottom: a.bottom - r.top };
      };
      const obstacles = [...main.querySelectorAll(selector)].filter(el => el.getClientRects().length).map(toBox);
      const viewport = window.visualViewport;
      const style = getComputedStyle(main.querySelector('.pdk-panel'));
      const key = [Math.round(r.width), Math.round(r.height), phase, seatCount].join(':');
      const previous = anchor.current?.key === key ? anchor.current.layout : null;
      const next = phoneChatLayout({
        seatCount, previous,
        width: r.width, height: r.height, top: (preview?.bottom ?? t.bottom) - r.top,
        toolbarTop: t.top - r.top, toolbarBottom: t.bottom - r.top,
        previewTop: (preview?.top ?? t.bottom) - r.top, previewHeight: preview?.height || 18,
        footerTop: (footer?.top ?? r.bottom) - r.top, obstacles,
        visibleBottom: viewport ? Math.min(r.height, viewport.offsetTop + viewport.height - r.top) : r.height,
        visibleTop: viewport ? Math.max(0, viewport.offsetTop - r.top) : 0,
        insetLeft: parseFloat(style.paddingLeft) || 0, insetRight: parseFloat(style.paddingRight) || 0,
      });
      if (!next.keyboard) anchor.current = { key, layout: next };
      setLayout(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    const queue = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(queue);
    resize.observe(main);
    for (const node of main.querySelectorAll('.pdk-toolbar, .pdk-board, .pdk-footer, .pdk-draw-self, .pdk-mobile-chat-preview, ' + selector)) resize.observe(node);
    window.addEventListener('resize', queue);
    window.visualViewport?.addEventListener('resize', queue);
    window.visualViewport?.addEventListener('scroll', queue);
    measure();
    return () => {
      disposed = true; cancelAnimationFrame(frame); resize.disconnect();
      window.removeEventListener('resize', queue);
      window.visualViewport?.removeEventListener('resize', queue);
      window.visualViewport?.removeEventListener('scroll', queue);
    };
  }, [root, enabled, phase, version, seatCount]);
  return layout;
}
export function chatPosition(box) {
  return box ? { left: box.x, top: box.y, width: box.width, height: box.height } : undefined;
}

export function MobileChatOverlay({ layout, recent, open, unread, hasDraft, selfId, onOpen }) {
  if (!layout) return null;
  return <>
    {!open && recent.length > 0 && <div className="pdk-floating-messages" style={{ ...chatPosition(layout.messages), '--pdk-message-height': Math.min(20, layout.messages.height) + 'px' }} aria-live="polite" aria-label="实时聊天消息">
      {recent.slice(-layout.messages.lines).map(message => <div key={message.id} className="pdk-floating-message" style={{'--pdk-fade-delay': Math.max(0, message.expires - Date.now() - 350) + 'ms'}}>
        <strong>{message.from === selfId ? '你' : message.name}</strong><span>{message.text}</span>
      </div>)}
    </div>}
    {!open && layout.entry && <button type="button" className="pdk-floating-chat-trigger" style={chatPosition(layout.entry)}
      aria-label="聊天" aria-expanded={false} title="聊天" onClick={onOpen}>
      <MessageCircle size={21}/>{unread && <i className="pdk-chat-dot" aria-label="有新消息"/>}{hasDraft && <i className="pdk-chat-draft-dot" aria-label="有未发送草稿"/>}
    </button>}
  </>;
}
