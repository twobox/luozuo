import './room.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, Bot, Check, ChevronDown, Crown, Eye, Flag, Gamepad2, History, Link2, LogOut, MessageCircle, Settings2, X,
  Mic, MicOff, Send, Smile, UserRoundPlus, Users, Volume2, WifiOff,
} from 'lucide-react';
import { BOT_NAME, botDifficultyOptions, botSupported } from '../../shared/bots.js';
import { categories, chatVoices, gameById, games } from '../../shared/games.js';
import { request } from '../../src/socket.js';
import { Dialog } from '../../src/components/Common.jsx';
import { Avatar, AvatarPicker, InviteDialog } from './RoomUI.jsx';
import { validAvatarId } from './avatars.js';
import { SeatMarker } from './MatchPlayers.jsx';
import { PaodekuaiV2View as GameView } from './View.jsx';
import { MobileChatOverlay, chatPosition, useChatPreview, usePhoneChat, usePhoneChatLayout } from './MobileChat.jsx';
import { isChatReaction, reactionPayload, v2Reactions } from './chatReactions.js';

const IS_VOICE_ROOM = false;
const V2_VOICE_VOLUME_KEY = 'luozuo:paodekuai-v2:voice-volume';
const AVATAR_KEY = 'luozuo:paodekuai-v2:avatar';
function savedAvatar() { try { return localStorage.getItem(AVATAR_KEY); } catch { return null; } }
const SHARED_VOICE_VOLUME_KEY = 'luozuo.voice-volume';

// Shared transport accepts fractional levels, but older game controls expect
// integer levels. Keep V2's precise preference independent of those controls.
function useV2Voice(voice) {
  const sharedAtEntry = useRef(voice.volume);
  const sharedSetter = voice.setVolume;
  const [volume, setVolume] = useState(() => {
    try {
      const saved = localStorage.getItem(V2_VOICE_VOLUME_KEY);
      return saved !== null && Number.isFinite(Number(saved))
        ? Math.max(0, Math.min(4, Number(saved))) : voice.volume;
    } catch { return voice.volume; }
  });
  const apply = useCallback(next => {
    let original;
    try { original = localStorage.getItem(SHARED_VOICE_VOLUME_KEY); } catch { /* unavailable storage */ }
    sharedSetter(next);
    try {
      if (original === null) localStorage.removeItem(SHARED_VOICE_VOLUME_KEY);
      else if (original !== undefined) localStorage.setItem(SHARED_VOICE_VOLUME_KEY, original);
    } catch { /* unavailable storage */ }
  }, [sharedSetter]);
  useEffect(() => {
    apply(volume);
  }, [apply, volume]);
  useEffect(() => () => {
    // Restore the previous shared level when switching to another game.
    apply(sharedAtEntry.current);
  }, [apply]);
  return { ...voice, volume, setVolume(next) {
    setVolume(next);
    try { localStorage.setItem(V2_VOICE_VOLUME_KEY, String(next)); } catch { /* unavailable storage */ }
  } };
}




function Players({ room, connected, send, onAddBot, onRemoveBot }) {
  const active = Boolean(room.match && !room.match.result);
  const observers = room.members.filter(member => !room.seats.some(seat => seat.playerId === member.id));
  return (
    <section className="side-panel" aria-label="玩家">
      <div className="side-heading">
        <h2><Users size={18} /> 房间成员</h2>
        <div className="side-heading-right">
          <span>{room.members.filter(member => member.online).length} 人在线</span>
        </div>
      </div>
      <div className="seats">
        {room.seats.map(seat => {
          const member = room.members.find(item => item.id === seat.playerId);
          const self = member?.id === room.selfId;
          const totalScore = member ? room.scores?.[member.id] : undefined;
          return (
            <div className="seat-row" key={seat.id}>
              {member ? <Avatar member={member} managed={active && room.match.managedSeats?.[seat.id]}/> : <SeatMarker seat={seat} />}
              <div className="seat-name">
                <strong>{member?.name ?? '空座位'} {member && room.hostId === member.id && <Crown size={14} className="crown" aria-label="房主" />}</strong>
                <span>{seat.label} · {seat.detail}{member?.bot ? ' · 机器人 · ' + member.botDifficultyName : self ? ' · 你' : ''}{!active && member && seat.ready ? ' · 已准备' : ''}{typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}{member && !member.online ? ' · 已离线' : ''}</span>
              </div>
              {!member && !active && <div className="seat-actions">
                <button className="button button-small" disabled={!connected}
                  onClick={() => send('room:seat', { seatId: seat.id })}><UserRoundPlus size={14} /> 入座</button>
                {room.hostId === room.selfId && botSupported(room.game) &&
                  <button className="button button-small" disabled={!connected} onClick={() => onAddBot(seat.id)}><Bot size={14} /> 机器人</button>}
              </div>}
              {member?.bot && !active && room.hostId === room.selfId && <button className="button button-small" disabled={!connected}
                onClick={() => onRemoveBot(member.id)}>移除</button>}
              {self && !active && <button className="icon-button" title="离座观战" aria-label="离座观战" disabled={!connected}
                onClick={() => send('room:seat', { seatId: null })}><Eye size={17} /></button>}
              {member && (!self || active) && <i title={member.online ? '在线' : '离线'} className={'presence' + (member.online ? ' online' : '')} />}
            </div>
          );
        })}
        {observers.length > 0 && (
          <div className="observers">
            {room.seats.length > 0 && <span><Eye size={15} /> 观战 {observers.length}</span>}
            <div>{observers.map(member => <span key={member.id} title={member.online ? '在线' : '离线'}
              className={'observer' + (member.online ? '' : ' offline')}><Avatar member={member} />
              <span>{member.name}{member.id === room.selfId ? ' · 你' : ''}</span>
              {member.id === room.hostId && <Crown size={13} className="crown" aria-label="房主" />}</span>)}</div>
          </div>
        )}
      </div>
    </section>
  );
}

function RoomChat({ room, connected, send, immersive, chatOpen, onClose, onLeave, mobileChat, previewEnabled, onTogglePreview, onDraftChange, onHistoryVisibilityChange, unreadChat, turnLabel, voiceVolume }) {
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showVoices, setShowVoices] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [voiceCooldown, setVoiceCooldown] = useState(0);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [sendFeedback, setSendFeedback] = useState('');
  const messages = useRef(null);
  const historyWasVisible = useRef(false);
  const followsLatest = useRef(true);
  const chatInput = useRef(null);
  const composing = useRef(false);
  const seenVoiceIds = useRef(null);
  const activeAudio = useRef(null);
  const lastId = room.messages.at(-1)?.id;

  const historyVisible = !immersive || (chatOpen && (!mobileChat || showHistory));
  useEffect(() => { onHistoryVisibilityChange(historyVisible); }, [historyVisible, onHistoryVisibilityChange]);
  useEffect(() => {
    if (!sendFeedback) return;
    const timer = setTimeout(() => setSendFeedback(''), 1600);
    return () => clearTimeout(timer);
  }, [sendFeedback]);

  function jumpLatest() {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    followsLatest.current = true;
    setAtBottom(true);
  }
  function trackScroll() {
    if (!historyVisible || !messages.current) return;
    const { scrollHeight, scrollTop, clientHeight } = messages.current;
    followsLatest.current = scrollHeight - scrollTop - clientHeight <= 24;
    setAtBottom(followsLatest.current);
  }
  // On opening history we show the latest message. While someone is
  // reading older messages, new messages never steal their scroll position.
  useLayoutEffect(() => {
    if (!historyVisible) { historyWasVisible.current = false; return; }
    if (!historyWasVisible.current || followsLatest.current) jumpLatest();
    historyWasVisible.current = true;
  }, [lastId, historyVisible]);
  useEffect(() => { onDraftChange(Boolean(text.trim())); }, [text, onDraftChange]);
  useEffect(() => {
    if (!chatOpen) { setShowEmoji(false); setShowVoices(false); setShowHistory(false); setSendFeedback(''); }
  }, [chatOpen]);
  useEffect(() => {
    if (!mobileChat) setShowHistory(false);
  }, [mobileChat]);

  function closePanels() {
    setShowEmoji(false); setShowVoices(false); setShowHistory(false);
  }
  function togglePanel(panel) {
    if (mobileChat) chatInput.current?.blur();
    const open = { history: showHistory, emoji: showEmoji, voice: showVoices }[panel];
    closePanels();
    if (!open) ({ history: setShowHistory, emoji: setShowEmoji, voice: setShowVoices }[panel])(true);
  }

  useEffect(() => {
    if (activeAudio.current) activeAudio.current.volume = voiceVolume / 4;
  }, [voiceVolume]);

  function playChatAudio(src) {
    if (!src) return;
    try {
      if (activeAudio.current) {
        activeAudio.current.pause();
        activeAudio.current.currentTime = 0;
      }
      const audio = new Audio(src);
      audio.volume = voiceVolume / 4;
      activeAudio.current = audio;
      void audio.play().catch(() => {});
    } catch { /* ignore autoplay restriction */ }
  }

  useEffect(() => {
    if (seenVoiceIds.current === null) {
      seenVoiceIds.current = new Set(room.messages.filter(m => m.kind === 'voice').map(m => m.id));
      return;
    }
    const fresh = room.messages.filter(m => m.kind === 'voice' && !seenVoiceIds.current.has(m.id));
    if (!fresh.length) return;
    for (const item of fresh) seenVoiceIds.current.add(item.id);
    playChatAudio(fresh.at(-1).src);
  }, [room.messages]);

  useEffect(() => () => {
    if (activeAudio.current) {
      activeAudio.current.pause();
      activeAudio.current = null;
    }
  }, []);

  useEffect(() => {
    if (voiceCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setVoiceCooldown(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [voiceCooldown > 0]);

  // A pending ref gates fast taps/Enter before React renders disabled state.
  // Only the confirmed text is cleared; a newer draft always survives.
  async function deliver(payload, onSuccess, isText = false) {
    if (!connected || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setSendFeedback('');
    try {
      if (await send('chat:send', payload)) {
        onSuccess();
        if (mobileChat) setSendFeedback('sent');
      } else if (mobileChat) setSendFeedback(isText ? 'failed' : 'tool-failed');
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || [...value].length > 200 || composing.current) return;
    void deliver({ text: value }, () => setText(current => current.trim() === value ? '' : current), true);
  }

  function sendVoice(item) {
    if (voiceCooldown > 0) return;
    void deliver({ voice: item.id }, () => { setShowVoices(false); setVoiceCooldown(3); });
  }

  function sendReaction(emoji) {
    void deliver(reactionPayload(emoji), () => setShowEmoji(false));
  }

  return (
    <section className={'side-panel chat-panel' + (immersive ? ' pdk-inline-chat' : '') + (mobileChat && showHistory ? ' pdk-chat-history-open' : '')} aria-label="房间聊天">
      <div className="side-heading">
        {immersive && <button type="button" className="icon-button pdk-chat-exit" aria-label="退出房间" title="退出房间" onClick={onLeave}><ArrowLeft size={21}/></button>}
        <h2><MessageCircle size={17} /> 房间聊天</h2>
        {!mobileChat && !atBottom && historyVisible && <button type="button" className="pdk-history-jump" onClick={jumpLatest}>回到最新</button>}
        {immersive && !mobileChat && <button type="button" className="icon-button pdk-close-chat" aria-label="关闭聊天面板" title="关闭聊天" onClick={onClose}><X size={20}/></button>}
      </div>
      <div className="messages" ref={messages} role="log" aria-label="聊天记录" onScroll={trackScroll}>
        {mobileChat && <div className="pdk-history-header">
          <div className="pdk-history-title"><strong>聊天记录</strong>
            <button type="button" className="pdk-preview-switch" role="switch" aria-label="显示悬浮消息" aria-checked={previewEnabled} onClick={onTogglePreview}>
              <span>悬浮消息</span><i aria-hidden="true"/>
            </button>
            <button type="button" className="pdk-close-picker" aria-label="关闭聊天记录" onClick={() => setShowHistory(false)}><X size={18}/></button>
          </div>
          {!atBottom && <button type="button" className="pdk-history-jump" onClick={jumpLatest}>回到最新</button>}
        </div>}
        {immersive && (mobileChat ? !room.messages.some(message => message.kind !== 'system') : !room.messages.length) && <p className="pdk-chat-empty">暂无聊天消息</p>}
        {(mobileChat ? room.messages.filter(message => message.kind !== 'system') : room.messages).map(message => message.kind === 'system'
          ? <p key={message.id} className="system-message">{message.text}</p>
          : <div key={message.id} className={'chat-message' + (message.from === room.selfId ? ' own' : '')}>
            <Avatar name={message.name} member={room.members.find(member => member.id === message.from)} />
            <div><span className="message-name">{message.name}</span>
              {message.kind === 'voice'
                ? <button type="button" className="message-text voice-msg" title="点击重听"
                  onClick={() => playChatAudio(message.src)}>
                  <Volume2 size={14} aria-hidden="true" /><span>{message.text}</span>
                </button>
                : <p className={'message-text' + (isChatReaction(message) ? ' reaction pdk-v2-reaction' : '')}>{message.text}</p>}
            </div>
          </div>)}
      </div>
      <form className="chat-form" onSubmit={submit}>
        {showEmoji && <div className="emoji-picker pdk-emoji-picker" aria-label="选择表情">
          <div className="pdk-picker-heading"><strong>表情</strong><button type="button" className="pdk-close-picker" aria-label="关闭表情" onClick={() => setShowEmoji(false)}><X size={18}/></button></div>
          <div className="pdk-emoji-grid">
            {v2Reactions.map(({ emoji, label }) => <button type="button" key={emoji} title={label} aria-label={'发送表情：' + label}
              disabled={pending || !connected} onClick={() => void sendReaction(emoji)}>{emoji}</button>)}
          </div>
        </div>}
        {showVoices && <div className="voice-picker pdk-voice-picker" aria-label="选择快捷语音">
          <div className="pdk-picker-heading"><strong>快捷语音</strong><button type="button" className="pdk-close-picker" aria-label="关闭快捷语音" onClick={() => setShowVoices(false)}><X size={18}/></button></div>
          {chatVoices.map(item => <button type="button" key={item.id} disabled={voiceCooldown > 0 || pending}
            onClick={() => void sendVoice(item)}>
            <Volume2 size={13} aria-hidden="true" /><span>{item.text}</span>
          </button>)}
          {voiceCooldown > 0 && <p className="voice-cooldown-tip">发送冷却中（{voiceCooldown}s）</p>}
        </div>}
        <button type="button" className="icon-button pdk-emoji-tool pdk-chat-tool" aria-label="发送表情" aria-expanded={showEmoji} disabled={!connected}
          onClick={() => togglePanel('emoji')}><Smile size={19}/>{mobileChat && <span>表情</span>}</button>
        <button type="button" className="icon-button pdk-voice-tool pdk-chat-tool" aria-label="快捷语音" title={voiceCooldown > 0 ? '冷却中（' + voiceCooldown + 's）' : '快捷语音'}
          aria-expanded={showVoices} disabled={!connected} onClick={() => togglePanel('voice')}><Volume2 size={19}/>{mobileChat && <span>{voiceCooldown > 0 ? '语音 ' + voiceCooldown + 's' : '快捷语音'}</span>}</button>
        {mobileChat && <button type="button" className="icon-button pdk-history-tool pdk-chat-tool" aria-label="聊天记录" aria-expanded={showHistory} onClick={() => togglePanel('history')}>
          <History size={18}/><span>聊天记录</span>{unreadChat && <i className="pdk-chat-dot" aria-label="有新消息"/>}
        </button>}
        {mobileChat && <button type="button" className={'icon-button pdk-close-chat pdk-chat-tool' + (turnLabel ? ' pdk-chat-return' : '')}
          aria-label="关闭聊天面板" title={turnLabel || '关闭聊天'} onClick={onClose}>
          {turnLabel ? <ArrowDown size={18}/> : <X size={18}/>}<span>{turnLabel || '关闭'}</span>
        </button>}
        <input className="pdk-chat-input" ref={chatInput} aria-label="聊天消息" placeholder="说点什么…" value={text}
          enterKeyHint="send" autoComplete="off"
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={event => { composing.current = false; setText([...event.currentTarget.value].slice(0,200).join("")); }}
          onFocus={() => { if (mobileChat) closePanels(); }} onChange={event => {
            setSendFeedback('');
            setText(composing.current ? event.target.value : [...event.target.value].slice(0,200).join(""));
          }} />
        <button type="submit" className="icon-button chat-send" aria-label="发送消息" disabled={!connected || !text.trim() || pending}
          data-status={mobileChat && ((!text.trim() && sendFeedback === 'sent') || sendFeedback === 'failed') ? sendFeedback : undefined}
          onPointerDown={event => {
            if (mobileChat && document.activeElement === chatInput.current) event.preventDefault();
          }}>
          {mobileChat && !text.trim() && sendFeedback === 'sent' ? <Check size={17}/> : <Send size={17}/>}
          {mobileChat && <span>{pending ? '发送中' : !text.trim() && sendFeedback === 'sent' ? '已发送' : sendFeedback === 'failed' ? '重试' : '发送'}</span>}
        </button>
        {mobileChat && <span className="pdk-chat-status" role="status">{pending ? '正在发送' : sendFeedback === 'sent' ? '已发送' : sendFeedback === 'failed' ? '发送失败，草稿已保留' : sendFeedback === 'tool-failed' ? '发送失败，请重试' : ''}</span>}
      </form>
    </section>
  );
}

export function Room({ room, connected, send, notify, leave, confirm, voice: sharedVoice, userPreferences }) {
  const voice = useV2Voice(sharedVoice);
  const shortcutKey = 'luozuo:paodekuai-v2:shortcut-volume';
  const [shortcutVolume, setShortcutVolume] = useState(() => {
    try { const saved = localStorage.getItem(shortcutKey); return saved === null || !Number.isFinite(Number(saved)) ? (userPreferences?.shortcutVoiceLevel ?? 4) : Math.max(0, Math.min(4, Number(saved))); }
    catch { return userPreferences?.shortcutVoiceLevel ?? 4; }
  });
  function changeShortcutVolume(next) {
    setShortcutVolume(next);
    try { localStorage.setItem(shortcutKey, String(next)); } catch { /* optional */ }
  }
  const game = gameById.get(room.game);
  const [choose, setChoose] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [botDialog, setBotDialog] = useState(null);
  const [settingsDialog, setSettingsDialog] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [hasChatDraft, setHasChatDraft] = useState(false);
  const [chatHistoryVisible, setChatHistoryVisible] = useState(false);
  const [roomInfoOpen, setRoomInfoOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [avatarPending, setAvatarPending] = useState(false);
  const avatarSynced = useRef(null);
  const root = useRef(null);
  const selfMember = room.members.find(member => member.id === room.selfId);
  // Reuse the preference on this browser across V2 rooms. The server publishes
  // only the validated preset ID, not the browser's storage or an image URL.
  useEffect(() => {
    if (!connected || !selfMember) { avatarSynced.current = null; return; }
    const key = room.code + ':' + room.selfId;
    if (avatarSynced.current === key) return;
    avatarSynced.current = key;
    const saved = savedAvatar();
    if (validAvatarId(saved) && saved !== selfMember.pdkAvatar) void send('pdk-v2:avatar', { avatar: saved });
  }, [connected, room.code, room.selfId, selfMember?.pdkAvatar, send]);
  async function chooseAvatar(avatar) {
    if (avatarPending || !connected) return;
    setAvatarPending(true);
    try {
      if (await send('room:profile', { avatarId: avatar })) {
        try { localStorage.setItem(AVATAR_KEY, avatar); } catch { /* optional preference */ }
        setAvatarOpen(false);
      }
    } finally { setAvatarPending(false); }
  }
  const [returnedMatch, setReturnedMatch] = useState(null);
  const host = room.hostId === room.selfId;
  const active = Boolean(room.match && !room.match.result);
  const immersive = Boolean(room.match && (active || returnedMatch !== room.match.state.id));
  const ownSeat = room.seats.find(seat => seat.playerId === room.selfId);
  const myTurn = active && ownSeat?.id === room.match.state.turn;
  const phone = usePhoneChat();
  const mobileChat = immersive && phone;
  const layout = usePhoneChatLayout(root, mobileChat, room.match?.result ? 'finished' : room.match?.state.phase, room.match?.state.version, room.seats.length);
  const chatPreview = useChatPreview(room.messages, mobileChat);
  const lastChat = room.messages.findLast(message => message.kind !== 'system' && message.from !== room.selfId);
  const lastChatId = lastChat?.id ?? null;
  function closeChat() {
    if (mobileChat) root.current?.querySelector('.chat-form input[aria-label="聊天消息"]')?.blur();
    setChatOpen(false);
  }
  function toggleChat() {
    if (chatOpen) { closeChat(); return; }
    // A tap reveals tools and the input, but only tapping the text field
    // invokes the system keyboard. Reactions/history need no keyboard.
    setChatOpen(true);
  }
  const [seenChatId, setSeenChatId] = useState(lastChatId);
  const unreadChat = Boolean(lastChatId && lastChatId !== seenChatId);
  useEffect(() => {
    if (!immersive || (chatOpen && (!mobileChat || chatHistoryVisible))) setSeenChatId(lastChatId);
  }, [lastChatId, chatOpen, immersive, mobileChat, chatHistoryVisible]);

  useEffect(() => {
    if (!immersive) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [immersive]);
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = event => { if (event.key === 'Escape' && !event.isComposing) closeChat(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen, mobileChat]);

  function returnToRoom() {
    setChatOpen(false);
    setRoomInfoOpen(false);
    setReturnedMatch(room.match?.state.id);
  }

  async function invite() {
    if (inviting) return;
    setInviting(true);
    try {
      const response = await request('room:invite');
      const url = new URL('/room/' + room.code, window.location.origin);
      url.hash = 'invite=' + response.invite.token;
      setInvitation({ url: url.href, expiresAt: response.invite.expiresAt });
    } catch (error) { notify(error.message); }
    finally { setInviting(false); }
  }

  return (
    <main ref={root} className={'container room-page room-scope-paodekuai-v2' + (immersive ? ' pdk-immersive' : '') + (immersive && chatOpen && !mobileChat ? ' pdk-chat-open' : '') + (mobileChat ? ' pdk-mobile-chat' : '') + (mobileChat && chatOpen ? ' pdk-mobile-composing' : '')}>
      <div className="room-title-row">
        <div className="room-title">
          <h1>{game.name}</h1>
          <div className="room-label">房间 <b>{room.code}</b></div>
        </div>
        <div className="room-actions">
          <button className="button button-outline pdk-avatar-tool" disabled={!connected} aria-label="选择头像" title="选择头像" onClick={() => setAvatarOpen(true)}><Avatar member={selfMember}/></button>
          {host && !IS_VOICE_ROOM && <button className="button button-outline switch-game" disabled={active || !connected} aria-label="切换游戏"
            title={active ? '这局结束后才能切换游戏' : '切换游戏'} onClick={() => setChoose(true)}>
            <Gamepad2 size={17} /><span>切换游戏</span><ChevronDown size={15} className="switch-chevron" />
          </button>}
          {!immersive && <button type="button" className="button button-outline pdk-invite-tool" disabled={!connected || inviting} onClick={invite} aria-label="邀请好友" title="邀请好友"><Link2 size={18}/><span>邀请好友</span></button>}
          {host && <button className="button button-outline settings-button" disabled={active || !connected}
            aria-label="房间设置" title={active ? '这局结束后才能修改设置' : '房间设置'} onClick={() => setSettingsDialog(true)}><Settings2 size={17} /><span>设置</span></button>}
        </div>
      </div>
      {!connected && <div className="reconnect" role="status"><WifiOff size={18} /> 连接中断，正在尝试重连。房间会暂时保留你的座位。</div>}
      <div className="room-grid">
        <div className="room-main">
          <div className="play-stage">
            <GameView key={room.game} {...{ room, connected, send, confirm, invite, inviting, voice, immersive, chatOpen, unreadChat }} mobileChat={mobileChat} hasChatDraft={hasChatDraft} floatChatEntry={Boolean(mobileChat && layout?.entry)}
              shortcutVolume={shortcutVolume} onShortcutVolumeChange={changeShortcutVolume} onAvatar={() => setAvatarOpen(true)} onRoom={toggleChat} onRoomInfo={() => setRoomInfoOpen(true)}
              onLeave={leave} onReturnToRoom={returnToRoom} />
          </div>
        </div>
        <aside className="room-side" aria-label="房间与聊天"
          style={mobileChat && layout ? { ...chatPosition(layout.composer), '--pdk-popup-height': layout.popupHeight + 'px' } : undefined}
          data-expand={mobileChat ? layout?.expand : undefined}
          data-compact={mobileChat ? Boolean(layout?.compact) : undefined}>
          {!immersive && !IS_VOICE_ROOM && <Players {...{ room, connected, send }} onAddBot={seatId => setBotDialog({ seatId })}
            onRemoveBot={botId => send('room:bot', { action: 'remove', botId })} />}
          <RoomChat key="room-chat" {...{ room, connected, send, immersive, chatOpen, mobileChat, unreadChat }} voiceVolume={shortcutVolume}
            turnLabel={mobileChat && myTurn ? (room.match.state.phase === 'draw' ? '去抽牌' : '去出牌') : ''} onHistoryVisibilityChange={setChatHistoryVisible}
            previewEnabled={chatPreview.enabled} onTogglePreview={chatPreview.toggle} onDraftChange={setHasChatDraft} onClose={closeChat} onLeave={leave} />
          {!immersive && <button className="text-button leave-button" onClick={leave}><LogOut size={16} /> 退出房间</button>}
        </aside>
      </div>
      {mobileChat && <MobileChatOverlay layout={layout} recent={chatPreview.recent} open={chatOpen} unread={unreadChat} hasDraft={hasChatDraft} selfId={room.selfId} onOpen={toggleChat}/>}
      {avatarOpen && <AvatarPicker member={selfMember} onChoose={chooseAvatar} pending={avatarPending} onClose={() => setAvatarOpen(false)}/>}
      {roomInfoOpen && immersive && <Dialog title={'房间 ' + room.code} icon={Users} onClose={() => setRoomInfoOpen(false)}>
        <div className="pdk-room-info-content">
          <Players {...{ room, connected, send }}
            onAddBot={seatId => { setRoomInfoOpen(false); setBotDialog({ seatId }); }}
            onRemoveBot={botId => send('room:bot', { action: 'remove', botId })} />
          <button type="button" className="button button-outline" disabled={!connected} onClick={() => { setRoomInfoOpen(false); setAvatarOpen(true); }}><Avatar member={selfMember}/> 选择头像</button>
          {active && ownSeat && <button type="button" className="button button-outline" disabled={!connected}
            onClick={() => { setRoomInfoOpen(false); confirm({ title: '确定认输？', text: '认输后本局将提前结束并按剩余牌结算。', label: '认输', action: () => send('match:forfeit') }); }}><Flag size={16}/> 认输</button>}
          {!active && <button type="button" className="button button-outline" onClick={returnToRoom}>返回房间</button>}
        </div>
      </Dialog>}
      {choose && <Dialog title="切换游戏" icon={Gamepad2} onClose={() => setChoose(false)}>
        <p className="dialog-description">房间号和邀请链接可以继续使用。</p>
        <div className="game-picker">
          {categories.map(([id, name]) => <div key={id}>
            <h3>{name}</h3>
            {games.filter(item => item.category === id).map(item => <button key={item.id} disabled={item.id === room.game}
              onClick={async () => { if (await send('room:game', { game: item.id })) setChoose(false); }}>
              <strong>{item.name}</strong><span>{item.id === room.game ? '当前游戏' : item.available ? '可开玩' : '筹备中'}</span>
            </button>)}
          </div>)}
        </div>
      </Dialog>}
      {invitation && <InviteDialog code={room.code} {...invitation} roomName={game.name} onClose={() => setInvitation(null)} onRefresh={invite} refreshing={inviting} connected={connected} />}
      {botDialog && (
        <Dialog title="添加机器人" icon={Bot} onClose={() => setBotDialog(null)}>
          <p className="dialog-description">{BOT_NAME}会自动入座并按选择的难度行动。</p>
          <div className="bot-picker">
            {botDifficultyOptions(room.game).map(option =>
              <button key={option.id} type="button" aria-label={`添加${option.label}难度机器人`} onClick={async () => {
                if (await send('room:bot', { difficulty: option.id, seatId: botDialog.seatId })) setBotDialog(null);
              }}>
                <strong>{option.label}</strong><span>{option.description}</span>
              </button>)}
          </div>
        </Dialog>
      )}
      {settingsDialog && <BaseScoreSettingsDialog title="跑得快 V2 设置" room={room} send={send} onClose={() => setSettingsDialog(false)} />}
    </main>
  );
}

function BaseScoreSettingsDialog({ title, room, send, onClose }) {
  const [players, setPlayers] = useState(room.settings?.players ?? room.seats.length);
  const [base, setBase] = useState(room.settings?.base ?? 1);
  const [pending, setPending] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try { if (await send('room:settings', { players, base })) onClose(); }
    finally { setPending(false); }
  }
  return <Dialog title={title} icon={Settings2} onClose={onClose}>
    <p className="dialog-description">开局前可以调整人数和底分，当前对局结束后也能修改。</p>
    <form className="entry-form" onSubmit={save}>
      <div className="settings-range">
        <label className="field">参与人数
          <select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value} 人</option>)}</select>
        </label>
        <label className="field">底分
          <select value={base} onChange={event => setBase(Number(event.target.value))}>{[1, 2, 5, 10].map(value => <option key={value} value={value}>{value} 分</option>)}</select>
        </label>
      </div>
      <button className="button button-primary form-button" disabled={pending}>保存设置 <Settings2 size={17} /></button>
    </form>
  </Dialog>;
}
