import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, MessageCircle, Send, Smile, Volume2, X } from 'lucide-react';
import { chatVoices } from '../../shared/games.js';
import { Avatar } from './RoomUI.jsx';
import {
  CHAT_LIMIT, CHAT_VOICE_COOLDOWN_MS, chatLength, chatReactions, chatTextPayload,
  cooldownSeconds, draftAfterSend, followsLatest, isChatReaction, limitChatText,
  newOtherMessages, reactionPayload,
} from './chatModel.js';

// Mount once per room. Hiding a pane must not destroy its draft or replay history.
export function useUnreadChat(room, visible) {
  const previous = useRef(room.messages);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const fresh = newOtherMessages(previous.current, room.messages, room.selfId);
    previous.current = room.messages;
    if (visible) setUnread(0);
    else if (fresh.length) setUnread(count => count + fresh.length);
  }, [room.messages, room.selfId, visible]);
  return unread;
}

export function RoomChat({ room, connected, send, visible = true, shortcutVolume = 4, previewEnabled, onPreviewChange, onClose }) {
  const [text, setText] = useState('');
  const [picker, setPicker] = useState(null);
  const [atBottom, setAtBottom] = useState(true);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const composing = useRef(false);
  const messages = useRef(null);
  const input = useRef(null);
  const wasVisible = useRef(false);
  const follow = useRef(true);
  const previousVoiceMessages = useRef(room.messages);
  const activeAudio = useRef(null);
  const audioVolume = Math.max(0, Math.min(4, Number(shortcutVolume) || 0)) / 4;
  const lastId = room.messages.at(-1)?.id;

  function jumpLatest() {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    follow.current = true;
    setAtBottom(true);
  }
  function trackScroll() {
    if (!visible || !messages.current) return;
    follow.current = followsLatest(messages.current);
    setAtBottom(follow.current);
  }
  useLayoutEffect(() => {
    if (!visible) { wasVisible.current = false; return; }
    if (!wasVisible.current || follow.current) jumpLatest();
    wasVisible.current = true;
  }, [visible, lastId]);
  useEffect(() => {
    if (!visible) { setPicker(null); input.current?.blur(); }
  }, [visible]);

  function stopChatAudio() {
    if (activeAudio.current) {
      activeAudio.current.pause();
      activeAudio.current = null;
    }
  }
  function playChatAudio(src) {
    if (!src || audioVolume <= 0) return;
    stopChatAudio();
    try {
      const audio = new Audio(src);
      audio.volume = audioVolume;
      activeAudio.current = audio;
      void audio.play().catch(() => {});
    } catch { /* Browser may restrict autoplay. */ }
  }
  useEffect(() => {
    if (activeAudio.current) {
      if (audioVolume <= 0) stopChatAudio();
      else activeAudio.current.volume = audioVolume;
    }
  }, [audioVolume]);
  useEffect(() => {
    const previous = previousVoiceMessages.current;
    previousVoiceMessages.current = room.messages;
    const known = new Set(previous.map(message => message.id));
    const latest = room.messages.findLast(message => message.kind === 'voice' && !known.has(message.id));
    if (connected && latest) playChatAudio(latest.src);
  }, [room.messages, connected]);
  useEffect(() => () => stopChatAudio(), []);

  useEffect(() => {
    if (!cooldownUntil) return;
    const update = () => {
      const remaining = cooldownSeconds(cooldownUntil);
      setCooldown(remaining);
      if (!remaining) setCooldownUntil(0);
    };
    update();
    const timer = setInterval(update, 200);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  async function transmit(payload, onSuccess) {
    if (!connected || busy.current || !payload) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (await send('chat:send', payload)) onSuccess?.();
      else setError('未发送成功，请重试。');
    } catch { setError('未发送成功，请重试。'); }
    finally { busy.current = false; setPending(false); }
  }
  function submit(event) {
    event.preventDefault();
    if (composing.current) return;
    const submitted = text;
    void transmit(chatTextPayload(submitted), () => setText(current => draftAfterSend(current, submitted)));
  }
  function sendVoice(item) {
    if (cooldownSeconds(cooldownUntil) > 0) return;
    void transmit({ voice: item.id }, () => {
      setPicker(null);
      setCooldown(3);
      setCooldownUntil(Date.now() + CHAT_VOICE_COOLDOWN_MS);
    });
  }
  function togglePicker(next) {
    input.current?.blur();
    setPicker(current => current === next ? null : next);
  }
  return (
    <section className="music-panel music-chat" aria-label="房间聊天">
      <div className="music-panel-header">
        <h2><MessageCircle size={17} /> 房间聊天</h2>
        {onClose && <button type="button" className="icon-button" aria-label="关闭聊天" onClick={onClose}><X size={18}/></button>}
        {!atBottom && <button className="text-button template-jump" type="button" onClick={jumpLatest}><ArrowDown size={14} /> 回到最新</button>}
      </div>
      <div className="music-messages" ref={messages} role="log" aria-label="聊天记录" onScroll={trackScroll}>
        {!room.messages.length && <p className="template-chat-empty">暂无聊天消息</p>}
        {room.messages.map(message => message.kind === 'system'
          ? <p key={message.id} className="music-system">{message.text}</p>
          : <div key={message.id} className={'music-message' + (message.from === room.selfId ? ' own' : '')}>
            <Avatar name={message.name} member={room.members.find(member => member.id === message.from)} />
            <div><span className="message-name">{message.name}</span>
              {message.kind === 'voice'
                ? <button type="button" className="message-text voice-msg" title="点击重听" onClick={() => playChatAudio(message.src)}>
                  <Volume2 size={14} aria-hidden="true" /><span>{message.text}</span>
                </button>
                : <p className={'message-text' + (isChatReaction(message) ? ' reaction' : '')}>{message.text}</p>}
            </div>
          </div>)}
      </div>
      {error && <p className="template-chat-feedback" role="status">{error}</p>}
      {chatLength(text) >= CHAT_LIMIT - 20 && <p className="template-chat-feedback">{chatLength(text)}/{CHAT_LIMIT}</p>}
      <form className="music-chat-form" onSubmit={submit}>
        {picker && <div className={picker === 'emoji' ? 'music-reactions music-emoji-picker' : 'music-reactions music-voice-picker'} aria-label={picker === 'emoji' ? '选择表情' : '选择快捷语音'}>
          <div className="template-picker-heading"><strong>{picker === 'emoji' ? '表情' : '快捷语音'}</strong><button type="button" className="icon-button" aria-label="关闭选择面板" onClick={() => setPicker(null)}><X size={17} /></button></div>
          {picker === 'emoji' ? <div className="template-emoji-grid">
            {chatReactions.map(({ emoji, label }) => <button type="button" key={emoji} aria-label={'发送表情：' + label} title={label} disabled={!connected || pending}
              onClick={() => void transmit(reactionPayload(emoji), () => setPicker(null))}>{emoji}</button>)}
          </div> : <>
            {chatVoices.map(item => <button type="button" key={item.id} disabled={!connected || cooldown > 0 || pending} onClick={() => sendVoice(item)}>
              <Volume2 size={13} aria-hidden="true" /><span>{item.text}</span>
            </button>)}
            {cooldown > 0 && <p className="voice-cooldown-tip">发送冷却中（{cooldown}s）</p>}
          </>}
        </div>}
        <button type="button" className="icon-button" aria-label="发送表情" aria-expanded={picker === 'emoji'} disabled={!connected || pending}
          onClick={() => togglePicker('emoji')}><Smile size={19} /></button>
        <input ref={input} aria-label="聊天消息" placeholder="说点什么…" value={text}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={event => { composing.current = false; setText(limitChatText(event.currentTarget.value)); }}
          onChange={event => setText(composing.current ? event.target.value : limitChatText(event.target.value))} />
        <button type="submit" className="icon-button chat-send" aria-label="发送消息" disabled={!connected || !chatTextPayload(text) || pending}><Send size={17} /></button>
        <button type="button" className="icon-button" aria-label="快捷语音" aria-expanded={picker === 'voice'} disabled={!connected || pending}
          title={cooldown > 0 ? `冷却中（${cooldown}s）` : '快捷语音'} onClick={() => togglePicker('voice')}><Volume2 size={19} /></button>
      </form>
      {onPreviewChange && <label className="template-preview-setting"><input type="checkbox" checked={previewEnabled} onChange={event => onPreviewChange(event.target.checked)}/> 显示实时消息预览</label>}
    </section>
  );
}
