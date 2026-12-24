import './room.css';
import './room-experience.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot, ChevronDown, Crown, Eye, Gamepad2, Link2, LogOut, Maximize2, MessageCircle, Minimize2, Settings2,
  UserRoundPlus, Users, WifiOff,
} from 'lucide-react';
import { BOT_NAME, botDifficultyOptions, botSupported } from '../../shared/bots.js';
import { categories, gameById, games } from '../../shared/games.js';
import { request } from '../../src/socket.js';
import { Dialog, RoomHeaderContent } from '../../src/components/Common.jsx';
import { Avatar, InviteDialog } from './RoomUI.jsx';
import { SeatMarker } from './MatchPlayers.jsx';
import { FengxinMahjongView as GameView } from './View.jsx';
import { RoomChat, useUnreadChat } from './RoomChat.jsx';
import { ChatPreview } from './ChatPreview.jsx';
import { FloatingVoiceControl } from './FloatingVoiceControl.jsx';
import { memberStatus, normalizeVolume } from './roomPresentation.js';

const IS_VOICE_ROOM = false;
const INLINE_FULLSCREEN = false;

function Players({ room, connected, send, onAddBot, onRemoveBot, voice }) {
  const active = Boolean(room.match && !room.match.result);
  const observers = room.members.filter(member => !room.seats.some(seat => seat.playerId === member.id));
  const speaking = member => Boolean(voice.activeSpeakerIds?.includes(member.id));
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
          const managed = active && Boolean(room.match?.managedSeats?.[seat.id]);
          const disconnected = active && Boolean(room.match?.disconnectManagedSeats?.[seat.id]);
          const status = memberStatus(member, { managed, disconnected, speaking: member && speaking(member) });
          return (
            <div className="seat-row" key={seat.id}>
              <SeatMarker seat={seat} />
              {member && <Avatar member={member} managed={managed} disconnected={disconnected} speaking={speaking(member)} />}
              <div className="seat-name">
                <strong>{member?.name ?? '空座位'} {member && room.hostId === member.id && <Crown size={14} className="crown" aria-label="房主" />}</strong>
                <span>{seat.label}{seat.detail ? ' · ' + seat.detail : ''}{member?.bot && member.botDifficultyName ? ' · ' + member.botDifficultyName : self ? ' · 你' : ''}{!active && member && seat.ready ? ' · 已准备' : ''}{typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}{status ? ' · ' + status : ''}</span>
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
            <div className="template-audience">{observers.map(member => <div key={member.id}
              className={'template-audience-member' + (member.online ? '' : ' offline')}>
              <Avatar member={member} speaking={speaking(member)} />
              <strong title={member.name}>{member.name}{member.id === room.selfId ? ' · 你' : ''}{member.id === room.hostId && <Crown size={13} className="crown" aria-label="房主" />}</strong>
              <span>{memberStatus(member, { speaking: speaking(member) })}</span>
            </div>)}</div>
          </div>
        )}
      </div>
    </section>
  );
}

function usePlayFullscreen() {
  const stageRef = useRef(null);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const isFullscreen = nativeFullscreen || pseudoFullscreen;

  useEffect(() => {
    const onChange = () => setNativeFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!pseudoFullscreen) return undefined;
    const onKey = event => { if (event.key === 'Escape') setPseudoFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pseudoFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      try { await document.exitFullscreen(); } catch { setNativeFullscreen(false); }
      return;
    }
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      return;
    }
    if (typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback to CSS fullscreen when native API is blocked (e.g. iOS Safari)
      }
    }
    setPseudoFullscreen(true);
  }, [pseudoFullscreen]);

  return { stageRef, isFullscreen, toggleFullscreen };
}

function PlayStage({ children, fullscreen, inlineFullscreen = false }) {
  const { stageRef, isFullscreen, toggleFullscreen } = fullscreen;

  return (
    <div ref={stageRef} className={'play-stage' + (isFullscreen ? ' is-fullscreen' : '')}>
      {children}
      {isFullscreen && !inlineFullscreen && (
        <button
          type="button"
          className="stage-fullscreen-btn"
          aria-label="退出全屏"
          title="退出全屏"
          onClick={() => void toggleFullscreen()}
        >
          <Minimize2 size={19} />
        </button>
      )}
    </div>
  );
}

export function Room({ room, ...props }) {
  return <RoomContent key={room.code} room={room} {...props} />;
}

// Keep the same local chat instance while panes switch; reset only for a new room.
function RoomContent({ room, connected, send, notify, leave, confirm, voice, roomHeaderTarget, userPreferences }) {
  const game = gameById.get(room.game);
  const [choose, setChoose] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [botDialog, setBotDialog] = useState(null);
  const [settingsDialog, setSettingsDialog] = useState(false);
  const [sideTab, setSideTab] = useState('members');
  const sideRef = useRef(null);
  // A separate local shortcut voice preference; rename the template-specific key
  // when copying this room. Do not overwrite the global live voice preference.
  const shortcutVolumeKey = 'luozuo:fengxin-mahjong:shortcut-volume';
  const [shortcutVolume, setShortcutVolume] = useState(() => {
    try {
      const saved = localStorage.getItem(shortcutVolumeKey);
      return normalizeVolume(saved === null ? (userPreferences?.shortcutVoiceLevel ?? voice.volume) : Number(saved));
    } catch { return normalizeVolume(userPreferences?.shortcutVoiceLevel ?? voice.volume); }
  });
  const previewKey = 'luozuo:fengxin-mahjong:chat-preview';
  const [previewEnabled, setPreviewEnabled] = useState(() => {
    try { return localStorage.getItem(previewKey) !== 'off'; } catch { return true; }
  });
  function changePreview(enabled) {
    setPreviewEnabled(enabled);
    try { localStorage.setItem(previewKey, enabled ? 'on' : 'off'); } catch { /* optional preference */ }
  }
  const unread = useUnreadChat(room, sideTab === 'chat');
  function changeShortcutVolume(value) {
    const next = normalizeVolume(value);
    setShortcutVolume(next);
    try { localStorage.setItem(shortcutVolumeKey, String(next)); } catch { /* optional preference */ }
  }
  function openChat() {
    setSideTab('chat');
    // Small screens may place the side panel below the game; never focus the
    // text input automatically or move/resize the game stage.
    requestAnimationFrame(() => sideRef.current?.scrollIntoView({ block: 'nearest' }));
  }
  const fullscreen = usePlayFullscreen();
  const host = room.hostId === room.selfId;
  const active = Boolean(room.match && !room.match.result);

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
    <main className="container room-page room-scope-fengxin-mahjong">
      <RoomHeaderContent target={roomHeaderTarget}>
        <div className="room-scope-fengxin-mahjong template-header">
          <div className="room-title-row">
            <div className="room-title">
              <h1>{game.name}</h1>
              <div className="room-label">房间 <b>{room.code}</b><span>· {room.members.filter(member => member.online).length} 人在线</span></div>
            </div>
            <div className="room-actions">
              {host && !IS_VOICE_ROOM && <button className="button button-outline switch-game" disabled={active || !connected} aria-label="切换游戏"
                title={active ? '这局结束后才能切换游戏' : '切换游戏'} onClick={() => setChoose(true)}>
                <Gamepad2 size={17} /><span>切换游戏</span><ChevronDown size={15} className="switch-chevron" />
              </button>}
              {host && <button className="button button-outline settings-button" disabled={active || !connected}
            aria-label="房间设置" title={active ? '这局结束后才能修改设置' : '房间设置'} onClick={() => setSettingsDialog(true)}><Settings2 size={17} /><span>设置</span></button>}
              {!fullscreen.isFullscreen && !INLINE_FULLSCREEN && <button type="button" className="button button-outline room-fullscreen-btn"
                aria-label="游戏全屏" title="游戏全屏" onClick={() => void fullscreen.toggleFullscreen()}><Maximize2 size={19} /></button>}
              <button type="button" className="button button-outline template-toolbar" disabled={!connected || inviting} onClick={invite} aria-label="邀请好友" title="邀请好友"><Link2 size={18}/><span>邀请好友</span></button>
              {!INLINE_FULLSCREEN && <FloatingVoiceControl {...{ voice, connected, shortcutVolume }} onShortcutVolumeChange={changeShortcutVolume} />}
              <button type="button" className="icon-button template-chat-entry" onClick={openChat} aria-label={unread ? `房间聊天，${unread} 条未读消息` : '房间聊天'} title="房间聊天">
                <MessageCircle size={20}/>{unread > 0 && <span className="template-unread">{unread > 99 ? '99+' : unread}</span>}
              </button>
              <button type="button" className="icon-button" onClick={leave} aria-label="退出房间" title="退出房间"><LogOut size={19}/></button>
            </div>
          </div>
        </div>
      </RoomHeaderContent>
      {!connected && <div className="reconnect" role="status"><WifiOff size={18} /> 连接中断，正在尝试重连。{room.seats.length > 0 ? "房间会暂时保留你的座位。" : "恢复后将同步房间。"}</div>}
      <div className="room-grid">
        <div className="room-main">
          <PlayStage fullscreen={fullscreen} inlineFullscreen={INLINE_FULLSCREEN}>
            <GameView key={room.game} {...{ room, connected, send, confirm, invite, voice, fullscreen }} />
          </PlayStage>
          <ChatPreview {...{ room }} enabled={previewEnabled} chatVisible={sideTab === 'chat'} onOpen={openChat}/>
        </div>
        <aside className="room-side template-operation-desk" ref={sideRef} aria-label="房间操作台">
          <nav className="template-side-tabs" aria-label="房间面板">
            <button type="button" aria-pressed={sideTab === 'members'} onClick={() => setSideTab('members')}><Users size={17}/> 成员 <span>{room.members.filter(member => member.online).length}</span></button>
            <button type="button" aria-pressed={sideTab === 'chat'} onClick={() => setSideTab('chat')}><MessageCircle size={17}/> 聊天 {unread > 0 && <span className="template-unread" aria-label={unread + ' 条未读消息'}>{unread > 99 ? '99+' : unread}</span>}</button>
          </nav>
          <div className="template-side-pane" hidden={sideTab !== 'members'}>
            <Players {...{ room, connected, send, voice }} onAddBot={seatId => setBotDialog({ seatId })}
              onRemoveBot={botId => send('room:bot', { action: 'remove', botId })} />
          </div>
          <div className="template-side-pane" hidden={sideTab !== 'chat'}>
            <RoomChat {...{ room, connected, send, shortcutVolume, previewEnabled }} visible={sideTab === 'chat'} onPreviewChange={changePreview} />
          </div>
        </aside>
      </div>
      {choose && <Dialog title="切换游戏" icon={Gamepad2} onClose={() => setChoose(false)}>
        <p className="dialog-description">房间号和邀请链接可以继续使用。</p>
        <div className="game-picker">
          {categories.map(([id, name]) => <div key={id}>
            <h3>{name}</h3>
            {games.filter(item => item.category === id).map(item => <button key={item.id} disabled={item.id === room.game || !item.available || !connected}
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

      {settingsDialog && <FengxinMahjongSettingsDialog room={room} send={send} onClose={() => setSettingsDialog(false)} />}
    </main>
  );
}

function FengxinMahjongSettingsDialog({ room, send, onClose }) {
  const [baseScore, setBaseScore] = useState(room.settings?.baseScore ?? 1);
  const [smallSevenMult, setSmallSevenMult] = useState(room.settings?.smallSevenMult ?? 4);
  const [sameSong, setSameSong] = useState(room.settings?.sameSong ?? true);
  const [pending, setPending] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try { if (await send('room:settings', { baseScore, smallSevenMult, sameSong })) onClose(); }
    finally { setPending(false); }
  }
  return <Dialog title="奉新麻将设置" icon={Settings2} onClose={onClose}>
    <p className="dialog-description">开局前可调整底分、小七对倍数与同一首歌下精，当前对局结束后也能修改。</p>
    <form className="entry-form" onSubmit={save}>
      <div className="settings-range">
        <label className="field">底分
          <select value={baseScore} onChange={event => setBaseScore(Number(event.target.value))}>{[1, 2, 5].map(v => <option key={v} value={v}>{v} 分</option>)}</select>
        </label>
        <label className="field">小七对倍数
          <select value={smallSevenMult} onChange={event => setSmallSevenMult(Number(event.target.value))}>
            <option value={4}>×4（默认）</option>
            <option value={2}>×2</option>
          </select>
        </label>
      </div>
      <label className="field">同一首歌（下精）
        <select value={sameSong ? '1' : '0'} onChange={event => setSameSong(event.target.value === '1')}>
          <option value="1">开启（局末翻下精算分）</option>
          <option value="0">关闭</option>
        </select>
      </label>
      <button className="button button-primary form-button" disabled={pending}>保存设置 <Settings2 size={17} /></button>
    </form>
  </Dialog>;
}
