import { useEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { newOtherMessages } from './chatModel.js';

// Optional passive preview. The parent owns a stable, non-obstructing slot.
// For an immersive floating position, the game must choose safe anchors based
// on the actual board/footer and visualViewport; never hardcode V2 geometry.
export function ChatPreview({ room, enabled, chatVisible, onOpen }) {
  const previous = useRef(room.messages);
  const [recent, setRecent] = useState(null);
  useEffect(() => {
    const fresh = newOtherMessages(previous.current, room.messages, room.selfId);
    previous.current = room.messages;
    if (!enabled || chatVisible) { setRecent(null); return; }
    const last = fresh.at(-1);
    if (last) setRecent(last);
  }, [room.messages, room.selfId, enabled, chatVisible]);
  useEffect(() => {
    if (!recent) return;
    const timer = setTimeout(() => setRecent(null), 7000);
    return () => clearTimeout(timer);
  }, [recent]);
  return <div className="template-chat-preview-slot" hidden={!enabled || chatVisible} aria-live="polite">
    {enabled && !chatVisible && recent && <button type="button" className="template-chat-preview" onClick={onOpen} aria-label={`打开聊天：${recent.name}：${recent.text}`}>
      <MessageCircle size={15} aria-hidden="true"/><strong>{recent.name}：</strong><span>{recent.text}</span>
    </button>}
  </div>;
}
