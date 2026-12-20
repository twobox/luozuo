import { useEffect, useRef, useState } from 'react';
import {
  Bot, ChevronDown, Crown, Eye, Gamepad2, Link2, LogOut, Maximize2, MessageCircle, Minimize2, Settings2,
  Mic, MicOff, Send, Smile, UserRoundPlus, Users, Volume2, WifiOff,
} from 'lucide-react';
import { categories, chatVoices, defaultGame, gameById, games, reactions } from '../../shared/games.js';
import { gameViews } from '../gameViews.js';
import { request } from '../socket.js';
import { useVoice } from '../useVoice.js';
import { Avatar, Dialog, InviteDialog } from './Common.jsx';
import { GameArt } from './Lobby.jsx';
import { SeatMarker } from './MatchPlayers.jsx';

const botGames = new Set(['gomoku', 'doudizhu', 'guess-number', 'minesweeper', 'zhajinhua', 'niuniu', 'paodekuai', 'fengxin-mahjong', 'texas-holdem']);
const configurableGames = new Set(['guess-number', 'zhajinhua', 'niuniu', 'paodekuai', 'fengxin-mahjong', 'texas-holdem']);
const botPresetsByGame = {
  'texas-holdem': {
    prefix: '德州小落',
    levels: [
      ['easy', '休闲', '偏稳健跟注与过牌，适合熟悉德州节奏。'],
      ['standard', '标准', '结合起手牌力与底池赔率理性加注和弃牌。'],
      ['hard', '挑战', '积极施压并结合适度诈唬，对抗更刺激。'],
    ],
  },
  'fengxin-mahjong': {
    prefix: '麻将小落',
    levels: [
      ['easy', '休闲', '稳健留精与基础碰杠，适合熟悉奉新麻将。'],
      ['standard', '标准', '懂得听牌选张、合理吃碰与副精杠。'],
      ['hard', '挑战', '积极冲关听大口，吃碰杠胡节奏更紧凑。'],
    ],
  },
  doudizhu: {
    prefix: '斗地主小落',
    levels: [
      ['easy', '休闲', '稳健叫分与基础出牌，适合轻松体验。'],
      ['standard', '标准', '懂得农民配合与牌型压制。'],
      ['hard', '挑战', '积极抢分控场，关键时刻果断炸弹。'],
    ],
  },
  paodekuai: {
    prefix: '跑得快小落',
    levels: [
      ['easy', '休闲', '基础顺接出牌，适合熟悉紧邻压牌规则。'],
      ['standard', '标准', '合理搭配癞子与顺子，避免手留单王。'],
      ['hard', '挑战', '积极控牌与果断出炸，节奏更快。'],
    ],
  },
  zhajinhua: {
    prefix: '金花小落',
    levels: [
      ['easy', '休闲', '偏保守跟牌，适合熟悉规则。'],
      ['standard', '标准', '看牌后按牌力跟注、加注与比牌。'],
      ['hard', '挑战', '更积极加注并结合适度诈唬。'],
    ],
  },
  niuniu: {
    prefix: '牛牛小落',
    levels: [
      ['easy', '休闲', '稳健抢庄与保守下注，适合熟悉玩法。'],
      ['standard', '标准', '根据前四张牌评估抢庄与押注倍数。'],
      ['hard', '挑战', '高牌力更积极抢庄与加倍押注。'],
    ],
  },
  default: {
    prefix: '小落',
    levels: [
      ['easy', '休闲', '优先落子和防守，适合熟悉玩法。'],
      ['standard', '标准', '平衡进攻和防守。'],
      ['hard', '挑战', '更重视连续进攻和关键点。'],
    ],
  },
};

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
              <SeatMarker seat={seat} />
              <div className="seat-name">
                <strong>{member?.name ?? '空座位'} {member && room.hostId === member.id && <Crown size={14} className="crown" aria-label="房主" />}</strong>
                <span>{seat.label} · {seat.detail}{member?.bot ? ' · 机器人 · ' + member.botDifficultyName : self ? ' · 你' : ''}{!active && member && seat.ready ? ' · 已准备' : ''}{typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}{member && !member.online ? ' · 已离线' : ''}</span>
              </div>
              {!member && !active && <div className="seat-actions">
                <button className="button button-small" disabled={!connected}
                  onClick={() => send('room:seat', { seatId: seat.id })}><UserRoundPlus size={14} /> 入座</button>
                {room.hostId === room.selfId && botGames.has(room.game) &&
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
              className={'observer' + (member.online ? '' : ' offline')}><Avatar name={member.name} />
              <span>{member.name}{member.id === room.selfId ? ' · 你' : ''}</span>
              {member.id === room.hostId && <Crown size={13} className="crown" aria-label="房主" />}</span>)}</div>
          </div>
        )}
      </div>
    </section>
  );
}

function RoomChat({ room, connected, send }) {
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showVoices, setShowVoices] = useState(false);
  const [voiceCooldown, setVoiceCooldown] = useState(0);
  const [pending, setPending] = useState(false);
  const messages = useRef(null);
  const seenVoiceIds = useRef(null);
  const activeAudio = useRef(null);
  const lastId = room.messages.at(-1)?.id;

  useEffect(() => { messages.current.scrollTop = messages.current.scrollHeight; }, [lastId]);

  function playChatAudio(src) {
    if (!src) return;
    try {
      if (activeAudio.current) {
        activeAudio.current.pause();
        activeAudio.current.currentTime = 0;
      }
      const audio = new Audio(src);
      audio.volume = 0.9;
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
    if (await send('chat:send', { text: value })) setText(current => current.trim() === value ? '' : current);
    setPending(false);
  }

  async function sendVoice(item) {
    if (!connected || voiceCooldown > 0) return;
    setShowVoices(false);
    if (await send('chat:send', { voice: item.id })) {
      setVoiceCooldown(3);
    }
  }

  return (
    <section className="side-panel chat-panel" aria-label="房间聊天">
      <div className="side-heading"><h2><MessageCircle size={17} /> 房间聊天</h2></div>
      <div className="messages" ref={messages} role="log" aria-label="聊天记录">
        {room.messages.map(message => message.kind === 'system'
          ? <p key={message.id} className="system-message">{message.text}</p>
          : <div key={message.id} className={'chat-message' + (message.from === room.selfId ? ' own' : '')}>
            <Avatar name={message.name} />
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
          {reactions.map(emoji => <button type="button" key={emoji} onClick={() => {
            setShowEmoji(false);
            void send('chat:send', { reaction: emoji });
          }}>{emoji}</button>)}
        </div>}
        {showVoices && <div className="voice-picker" aria-label="选择快捷语音">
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
        <input aria-label="聊天消息" placeholder="说点什么…" maxLength={400} value={text} onChange={event => setText(event.target.value)} />
        <button className="icon-button chat-send" aria-label="发送消息" disabled={!connected || !text.trim() || pending}><Send size={17} /></button>
      </form>
    </section>
  );
}

function VoiceAction({ room, connected, iceServers, notify }) {
  const voice = useVoice({ ...room, connected, iceServers, notify });
  const count = voice.voiceMembers.length;
  return (
    <div className="voice-header-actions" aria-label="房间语音">
      {voice.enabled && (
        <button
          type="button"
          className="button button-outline voice-mute-btn"
          aria-label={voice.muted ? '开启麦克风' : '静音麦克风'}
          title={voice.muted ? '开启麦克风' : '静音麦克风'}
          onClick={voice.toggleMute}
        >
          {voice.muted ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
      )}
      <button
        type="button"
        className={'button ' + (voice.enabled ? 'button-outline' : 'button-primary')}
        onClick={voice.toggle}
        disabled={!connected || voice.busy}
      >
        <Volume2 size={17} />
        <span>
          {voice.busy ? '连接中…' : voice.enabled ? `退出语音${count ? ` (${count})` : ''}` : `加入语音${count ? ` (${count})` : ''}`}
        </span>
      </button>
    </div>
  );
}

function PlayStage({ children }) {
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

  async function toggleFullscreen() {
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
  }

  return (
    <div ref={stageRef} className={'play-stage' + (isFullscreen ? ' is-fullscreen' : '')}>
      {children}
      <button
        type="button"
        className="stage-fullscreen-btn"
        aria-label={isFullscreen ? '退出全屏' : '牌桌全屏'}
        title={isFullscreen ? '退出全屏' : '牌桌全屏'}
        onClick={() => void toggleFullscreen()}
      >
        {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
      </button>
    </div>
  );
}

export function Room({ room, connected, iceServers, send, notify, leave, confirm }) {
  const game = gameById.get(room.game);
  const GameView = gameViews.get(room.game);
  const [choose, setChoose] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [inviting, setInviting] = useState(false);
  const [botDialog, setBotDialog] = useState(null);
  const [settingsDialog, setSettingsDialog] = useState(false);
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
    <main className="container room-page">
      <div className="room-title-row">
        <div className="room-title">
          <h1>{game.name}</h1>
          <div className="room-label">房间 <b>{room.code}</b></div>
        </div>
        <div className="room-actions">
          {host && <button className="button button-outline switch-game" disabled={active || !connected} aria-label="切换游戏"
            title={active ? '这局结束后才能切换游戏' : '切换游戏'} onClick={() => setChoose(true)}>
            <Gamepad2 size={17} /><span>切换游戏</span><ChevronDown size={15} className="switch-chevron" />
          </button>}
          {host && configurableGames.has(room.game) && <button className="button button-outline settings-button" disabled={active || !connected}
            aria-label="房间设置" title={active ? '这局结束后才能修改设置' : '房间设置'} onClick={() => setSettingsDialog(true)}><Settings2 size={17} /><span>设置</span></button>}
          <VoiceAction {...{ room, connected, iceServers, notify }} />
        </div>
      </div>
      {!connected && <div className="reconnect" role="status"><WifiOff size={18} /> 连接中断，正在尝试重连。房间会暂时保留你的座位。</div>}
      <div className="room-grid">
        <div className="room-main">
          <PlayStage>
            {GameView ? <GameView key={room.game} {...{ room, connected, send, confirm, invite }} />
              : <section className="play-panel placeholder-panel">
                <div className="placeholder-art"><GameArt game={game} /></div>
                <h2>{game.name}还在筹备中</h2>
                <p>{game.description}</p>
                {host ? <button className="button button-primary" disabled={!connected}
                  onClick={() => send('room:game', { game: defaultGame.id })}>切换到{defaultGame.name}</button>
                  : <p>等待房主切换游戏。</p>}
              </section>}
          </PlayStage>
        </div>
        <aside className="room-side">
          <Players {...{ room, connected, send, inviting }} onInvite={invite} onAddBot={seatId => setBotDialog({ seatId })}
            onRemoveBot={botId => send('room:bot', { action: 'remove', botId })} />
          <RoomChat {...{ room, connected, send }} />
          <button className="text-button leave-button" onClick={leave}><LogOut size={16} /> 退出房间</button>
        </aside>
      </div>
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
      {botDialog && (() => {
        const preset = botPresetsByGame[room.game] ?? botPresetsByGame.default;
        return <Dialog title="添加机器人" icon={Bot} onClose={() => setBotDialog(null)}>
          <p className="dialog-description">机器人会自动入座并按选择的难度行动。</p>
          <div className="bot-picker">
            {preset.levels.map(([difficulty, label, detail]) =>
              <button key={difficulty} type="button" onClick={async () => {
                if (await send('room:bot', { difficulty, seatId: botDialog.seatId })) setBotDialog(null);
              }}>
                <strong>{preset.prefix} · {label}</strong><span>{detail}</span>
              </button>)}
          </div>
        </Dialog>;
      })()}
      {settingsDialog && (room.game === 'zhajinhua'
        ? <ZhajinhuaSettingsDialog room={room} send={send} onClose={() => setSettingsDialog(false)} />
        : room.game === 'fengxin-mahjong'
          ? <FengxinMahjongSettingsDialog room={room} send={send} onClose={() => setSettingsDialog(false)} />
          : room.game === 'texas-holdem'
            ? <TexasHoldemSettingsDialog room={room} send={send} onClose={() => setSettingsDialog(false)} />
            : (room.game === 'niuniu' || room.game === 'paodekuai')
              ? <BaseScoreSettingsDialog title={room.game === 'paodekuai' ? '跑得快设置' : '牛牛设置'} room={room} send={send} onClose={() => setSettingsDialog(false)} />
              : <GuessSettingsDialog room={room} send={send} onClose={() => setSettingsDialog(false)} />)}
    </main>
  );
}

function GuessSettingsDialog({ room, send, onClose }) {
  const [players, setPlayers] = useState(room.settings?.players ?? room.seats.length);
  const [min, setMin] = useState(room.settings?.min ?? 1);
  const [max, setMax] = useState(room.settings?.max ?? 100);
  const [pending, setPending] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try { if (await send('room:settings', { players, min, max })) onClose(); }
    finally { setPending(false); }
  }
  return <Dialog title="猜数字设置" icon={Settings2} onClose={onClose}>
    <p className="dialog-description">开局前可以调整人数和数字范围，当前对局结束后也能修改。</p>
    <form className="entry-form" onSubmit={save}>
      <label className="field">参与人数<select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6, 7, 8].map(value => <option key={value} value={value}>{value} 人</option>)}</select></label>
      <div className="settings-range"><label className="field">最小值<input type="number" min="1" max="999999" value={min} onChange={event => setMin(Number(event.target.value))} /></label>
        <label className="field">最大值<input type="number" min="2" max="1000000" value={max} onChange={event => setMax(Number(event.target.value))} /></label></div>
      <button className="button button-primary form-button" disabled={pending}>保存设置 <Settings2 size={17} /></button>
    </form>
  </Dialog>;
}

function ZhajinhuaSettingsDialog({ room, send, onClose }) {
  const [players, setPlayers] = useState(room.settings?.players ?? room.seats.length);
  const [ante, setAnte] = useState(room.settings?.ante ?? 1);
  const [maxRounds, setMaxRounds] = useState(room.settings?.maxRounds ?? 10);
  const [pending, setPending] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try { if (await send('room:settings', { players, ante, maxRounds })) onClose(); }
    finally { setPending(false); }
  }
  return <Dialog title="炸金花设置" icon={Settings2} onClose={onClose}>
    <p className="dialog-description">开局前可以调整人数、底注和封顶轮数，当前对局结束后也能修改。</p>
    <form className="entry-form" onSubmit={save}>
      <label className="field">参与人数
        <select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(value => <option key={value} value={value}>{value} 人</option>)}</select>
      </label>
      <div className="settings-range">
        <label className="field">底注
          <select value={ante} onChange={event => setAnte(Number(event.target.value))}>{[1, 2, 5, 10].map(value => <option key={value} value={value}>{value} 分</option>)}</select>
        </label>
        <label className="field">封顶轮数
          <select value={maxRounds} onChange={event => setMaxRounds(Number(event.target.value))}>{[5, 10, 20].map(value => <option key={value} value={value}>{value} 轮</option>)}</select>
        </label>
      </div>
      <button className="button button-primary form-button" disabled={pending}>保存设置 <Settings2 size={17} /></button>
    </form>
  </Dialog>;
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

function TexasHoldemSettingsDialog({ room, send, onClose }) {
  const [players, setPlayers] = useState(room.settings?.players ?? room.seats.length);
  const [smallBlind, setSmallBlind] = useState(room.settings?.smallBlind ?? 5);
  const [startingStack, setStartingStack] = useState(room.settings?.startingStack ?? 500);
  const [pending, setPending] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try { if (await send('room:settings', { players, smallBlind, startingStack })) onClose(); }
    finally { setPending(false); }
  }
  return <Dialog title="德州扑克设置" icon={Settings2} onClose={onClose}>
    <p className="dialog-description">开局前可调整人数、盲注和起始筹码，当前对局结束后也能修改。</p>
    <form className="entry-form" onSubmit={save}>
      <label className="field">参与人数
        <select value={players} onChange={event => setPlayers(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(v => <option key={v} value={v}>{v} 人</option>)}</select>
      </label>
      <div className="settings-range">
        <label className="field">盲注（小/大）
          <select value={smallBlind} onChange={event => setSmallBlind(Number(event.target.value))}>
            {[1, 2, 5, 10].map(v => <option key={v} value={v}>{v} / {v * 2}</option>)}
          </select>
        </label>
        <label className="field">起始筹码
          <select value={startingStack} onChange={event => setStartingStack(Number(event.target.value))}>
            {[200, 500, 1000, 2000].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      </div>
      <button className="button button-primary form-button" disabled={pending}>保存设置 <Settings2 size={17} /></button>
    </form>
  </Dialog>;
}
