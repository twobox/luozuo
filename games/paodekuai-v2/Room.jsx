import './room.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Bot, ChevronDown, Crown, Eye, Flag, Gamepad2, Link2, LogOut, MessageCircle, Settings2, X,
  Mic, MicOff, Send, Smile, UserRoundPlus, Users, Volume2, WifiOff,
} from 'lucide-react';
import { BOT_NAME, botDifficultyOptions, botSupported } from '../../shared/bots.js';
import { categories, chatVoices, gameById, games, reactions } from '../../shared/games.js';
import { request } from '../../src/socket.js';
import { Dialog } from '../../src/components/Common.jsx';
import { Avatar, AvatarPicker, InviteDialog } from './RoomUI.jsx';
import { validAvatarId } from './avatars.js';
import { SeatMarker } from './MatchPlayers.jsx';
import { PaodekuaiV2View as GameView } from './View.jsx';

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




function Players({ room, connected, send, onAddBot, onRemoveBot, onInvite, inviting }) {
  const active = Boolean(room.match && !room.match.result);
  const observers = room.members.filter(member => !room.seats.some(seat => seat.playerId === member.id));
  return (
    <section className="side-panel" aria-label="玩家">
      <div className="side-heading">
        <h2><Users size={18} /> 房间成员</h2>
        <div className="side-heading-right">
          <span>{room.members.filter(member => member.online).length} 人在线</span>
          <button type="button" className="button button-small button-primary" disabled={!connected || inviting} onClick={onInvite}>
            <Link2 size={14} /> 邀请好友
          </button>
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

function RoomChat({ room, connected, send, immersive, chatOpen, onClose, onLeave, myTurn, voiceVolume }) {
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showVoices, setShowVoices] = useState(false);
  const [voiceCooldown, setVoiceCooldown] = useState(0);
  const [pending, setPending] = useState(false);
  const messages = useRef(null);
  const chatInput = useRef(null);
  const seenVoiceIds = useRef(null);
  const activeAudio = useRef(null);
  const lastId = room.messages.at(-1)?.id;

  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [lastId, chatOpen]);
  useEffect(() => {
    if (!chatOpen) { setShowEmoji(false); setShowVoices(false); }
  }, [chatOpen]);
  useEffect(() => {
    // Don't lose a player's draft or hide the table behind a software keyboard
    // on the arrival of their turn. Keep the draft mounted when chat closes.
    if (immersive && myTurn && window.matchMedia('(max-width: 900px), (orientation: landscape) and (max-height: 550px)').matches) chatInput.current?.blur();
  }, [immersive, myTurn]);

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

  async function submit(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || pending) return;
    setPending(true);
    if (await send('chat:send', { text: value })) {
      setText(current => current.trim() === value ? '' : current);
      if (immersive && window.matchMedia('(max-width: 900px), (orientation: landscape) and (max-height: 550px)').matches) {
        chatInput.current?.blur(); onClose();
      }
    }
    setPending(false);
  }

  async function sendVoice(item) {
    if (!connected || voiceCooldown > 0) return;
    setShowVoices(false);
    if (await send('chat:send', { voice: item.id })) {
      setVoiceCooldown(3);
      if (immersive && window.matchMedia('(max-width: 900px), (orientation: landscape) and (max-height: 550px)').matches) onClose();
    }
  }

  return (
    <section className={'side-panel chat-panel' + (immersive ? ' pdk-inline-chat' : '')} aria-label="房间聊天">
      <div className="side-heading">
        {immersive && <button type="button" className="icon-button pdk-chat-exit" aria-label="退出房间" title="退出房间" onClick={onLeave}><ArrowLeft size={21}/></button>}
        <h2><MessageCircle size={17} /> 房间聊天</h2>
        {immersive && <button type="button" className="icon-button pdk-close-chat" aria-label="关闭聊天面板" title="关闭聊天" onClick={onClose}><X size={20}/></button>}
      </div>
      <div className="messages" ref={messages} role="log" aria-label="聊天记录">
        {immersive && !room.messages.some(message => message.kind !== 'system') && <p className="pdk-chat-empty">暂无聊天消息</p>}
        {room.messages.map(message => message.kind === 'system'
          ? <p key={message.id} className="system-message">{message.text}</p>
          : <div key={message.id} className={'chat-message' + (message.from === room.selfId ? ' own' : '')}>
            <Avatar name={message.name} member={room.members.find(member => member.id === message.from)} />
            <div><span className="message-name">{message.name}</span>
              {message.kind === 'voice'
                ? <button type="button" className="message-text voice-msg" title="点击重听"
                  onClick={() => playChatAudio(message.src)}>
                  <Volume2 size={14} aria-hidden="true" /><span>{message.text}</span>
                </button>
                : <p className={'message-text' + (message.kind === 'reaction' ? ' reaction' : '')}>{message.text}</p>}
            </div>
          </div>)}
      </div>
      <form className="chat-form" onSubmit={submit}>
        {showEmoji && <div className="emoji-picker" aria-label="选择表情">
          {immersive && <button type="button" className="pdk-close-picker" aria-label="关闭表情" onClick={() => setShowEmoji(false)}><X size={17}/></button>}
          {reactions.map(emoji => <button type="button" key={emoji} onClick={() => {
            setShowEmoji(false);
            void send('chat:send', { reaction: emoji }).then(ok => { if (ok && immersive && window.matchMedia('(max-width: 900px), (orientation: landscape) and (max-height: 550px)').matches) onClose(); });
          }}>{emoji}</button>)}
        </div>}
        {showVoices && <div className="voice-picker" aria-label="选择快捷语音">
          {immersive && <button type="button" className="pdk-close-picker" aria-label="关闭快捷语音" onClick={() => setShowVoices(false)}><X size={17}/></button>}
          {chatVoices.map(item => <button type="button" key={item.id} disabled={voiceCooldown > 0}
            onClick={() => void sendVoice(item)}>
            <Volume2 size={13} aria-hidden="true" /><span>{item.text}</span>
          </button>)}
          {voiceCooldown > 0 && <p className="voice-cooldown-tip">发送冷却中（{voiceCooldown}s）</p>}
        </div>}
        <button type="button" className="icon-button" aria-label="发送表情" aria-expanded={showEmoji} disabled={!connected}
          onClick={() => { setShowVoices(false); setShowEmoji(current => !current); }}><Smile size={19} /></button>
        <button type="button" className="icon-button" aria-label="快捷语音" title={voiceCooldown > 0 ? `冷却中（${voiceCooldown}s）` : '快捷语音'}
          aria-expanded={showVoices} disabled={!connected}
          onClick={() => { setShowEmoji(false); setShowVoices(current => !current); }}><Volume2 size={19} /></button>
        <input ref={chatInput} aria-label="聊天消息" placeholder="说点什么…" maxLength={400} value={text} onChange={event => setText(event.target.value)} />
        <button className="icon-button chat-send" aria-label="发送消息" disabled={!connected || !text.trim() || pending}><Send size={17} /></button>
      </form>
    </section>
  );
}

export function Room({ room, connected, send, notify, leave, confirm, voice: sharedVoice }) {
  const voice = useV2Voice(sharedVoice);
  const game = gameById.get(room.game);
  const [choose, setChoose] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [botDialog, setBotDialog] = useState(null);
  const [settingsDialog, setSettingsDialog] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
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
      if (await send('pdk-v2:avatar', { avatar })) {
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
  useEffect(() => {
    if (immersive && myTurn && window.matchMedia('(max-width: 900px), (orientation: landscape) and (max-height: 550px)').matches) {
      // Only on the arrival of the turn, not when the player deliberately reopens chat.
      document.querySelector('.room-scope-paodekuai-v2 .chat-form input')?.blur();
      setChatOpen(false);
    }
  }, [immersive, myTurn]);
  const lastChat = room.messages.findLast(message => message.kind !== 'system');
  const lastChatId = lastChat?.id ?? null;
  const [preview, setPreview] = useState(null);
  const previewId = useRef(lastChatId);
  useEffect(() => {
    if (!immersive || !lastChat || previewId.current === lastChat.id) return;
    previewId.current = lastChat.id;
    if (lastChat.from === room.selfId) { setPreview(null); return; }
    setPreview(lastChat);
    const timer = setTimeout(() => setPreview(null), 6500);
    return () => clearTimeout(timer);
  }, [lastChatId, immersive, room.selfId]);
  // The mobile chat rail occupies only space reserved by the table. Keep the
  // toolbar and hand fixed, even while its content or the viewport changes.
  useEffect(() => {
    if (!immersive || !root.current) return;
    const main = root.current;
    const panel = main.querySelector('.pdk-panel');
    if (!panel) return;
    const update = () => {
      const toolbar = panel.querySelector('.pdk-toolbar');
      const footer = panel.querySelector('.pdk-footer, .pdk-draw-self');
      const rect = main.getBoundingClientRect();
      const top = toolbar?.getBoundingClientRect().bottom ?? rect.top;
      const bottom = footer?.getBoundingClientRect().top ?? rect.bottom;
      main.style.setProperty('--pdk-chat-top', Math.max(0, top - rect.top) + 'px');
      main.style.setProperty('--pdk-chat-bottom', Math.max(0, rect.bottom - bottom) + 'px');
    };
    const observer = new ResizeObserver(update);
    observer.observe(main);
    const bind = () => {
      for (const element of panel.querySelectorAll('.pdk-toolbar, .pdk-footer, .pdk-draw-self, .pdk-table')) observer.observe(element);
      update();
    };
    bind();
    const mutations = new MutationObserver(() => bind());
    mutations.observe(panel, { childList: true, subtree: false });
    const viewport = window.visualViewport;
    window.addEventListener('resize', update);
    viewport?.addEventListener('resize', update);
    return () => { observer.disconnect(); mutations.disconnect(); window.removeEventListener('resize', update); viewport?.removeEventListener('resize', update); };
  }, [immersive, chatOpen, Boolean(room.match?.result), room.match?.state.phase]);
  const [seenChatId, setSeenChatId] = useState(lastChatId);
  const unreadChat = Boolean(lastChatId && lastChatId !== seenChatId);
  useEffect(() => {
    if (chatOpen || !immersive) setSeenChatId(lastChatId);
  }, [lastChatId, chatOpen, immersive]);

  useEffect(() => {
    if (!immersive) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [immersive]);
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = event => { if (event.key === 'Escape') setChatOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen]);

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
    <main ref={root} className={'container room-page room-scope-paodekuai-v2' + (immersive ? ' pdk-immersive' : '') + (immersive && chatOpen ? ' pdk-chat-open' : '')}>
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
          {host && <button className="button button-outline settings-button" disabled={active || !connected}
            aria-label="房间设置" title={active ? '这局结束后才能修改设置' : '房间设置'} onClick={() => setSettingsDialog(true)}><Settings2 size={17} /><span>设置</span></button>}
        </div>
      </div>
      {!connected && <div className="reconnect" role="status"><WifiOff size={18} /> 连接中断，正在尝试重连。房间会暂时保留你的座位。</div>}
      <div className="room-grid">
        <div className="room-main">
          <div className="play-stage">
            <GameView key={room.game} {...{ room, connected, send, confirm, invite, voice, immersive, chatOpen, unreadChat, preview }}
              onAvatar={() => setAvatarOpen(true)} onRoom={() => setChatOpen(value => !value)} onRoomInfo={() => setRoomInfoOpen(true)}
              onLeave={leave} onReturnToRoom={returnToRoom} />
          </div>
        </div>
        <aside className="room-side" aria-label="房间与聊天">
          {!immersive && !IS_VOICE_ROOM && <Players {...{ room, connected, send, inviting }} onInvite={invite} onAddBot={seatId => setBotDialog({ seatId })}
            onRemoveBot={botId => send('room:bot', { action: 'remove', botId })} />}
          <RoomChat key="room-chat" {...{ room, connected, send, immersive, chatOpen, myTurn }} voiceVolume={voice.volume} onClose={() => setChatOpen(false)} onLeave={leave} />
          {!immersive && <button className="text-button leave-button" onClick={leave}><LogOut size={16} /> 退出房间</button>}
        </aside>
      </div>
      {avatarOpen && <AvatarPicker member={selfMember} onChoose={chooseAvatar} pending={avatarPending} onClose={() => setAvatarOpen(false)}/>}
      {roomInfoOpen && immersive && <Dialog title={'房间 ' + room.code} icon={Users} onClose={() => setRoomInfoOpen(false)}>
        <div className="pdk-room-info-content">
          <Players {...{ room, connected, send, inviting }} onInvite={() => { setRoomInfoOpen(false); void invite(); }}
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
      {invitation && <InviteDialog code={room.code} {...invitation} onClose={() => setInvitation(null)} />}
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
