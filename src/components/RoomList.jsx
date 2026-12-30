import { useEffect, useState } from 'react';
import { ArrowLeft, Bot, Check, Clock3, Copy, DoorOpen, Eye, Headphones, History, ListFilter, LoaderCircle, Mic, Music2, Plus, RefreshCw, Users, UserRound } from 'lucide-react';
import { isSocialRoom, MUSIC_ROOM_ID } from '../../shared/games.js';
import { directoryEntries, matchesDirectoryFilter, seatSummary } from '../roomDirectory.js';
import { request } from '../socket.js';
import './roomDirectory.css';

const seatIcons = { human: UserRound, bot: Bot, reconnecting: Clock3, empty: Plus };
const seatLabels = { human: '真人', bot: '机器人', reconnecting: '重连保留', empty: '空座' };
const actions = {
  return: { label: '返回房间', icon: History },
  join: { label: '加入', icon: DoorOpen },
  watch: { label: '观战', icon: Eye },
  full: { label: '房间已满' },
};

function SeatDetails({ room }) {
  const { states, counts } = seatSummary(room);
  const detail = [
    counts.human && counts.human + ' 位真人',
    counts.bot && counts.bot + ' 个机器人',
    counts.reconnecting && counts.reconnecting + ' 人重连',
    counts.empty && (room.playing ? '空 ' : '剩 ') + counts.empty + ' 座',
  ].filter(Boolean);
  return <div className="rd-occupancy">
    <div className="rd-seat-line">
      <div className="rd-seats" aria-hidden="true">
        {states.map((state, i) => {
          const Icon = seatIcons[state];
          return <span key={i} className={'rd-seat rd-seat-' + state} title={seatLabels[state]}><Icon size={15} strokeWidth={1.8} /></span>;
        })}
      </div>
      <span className="rd-count" aria-label={'入座 ' + room.occupied + '/' + room.seats}>{room.occupied}<span>/{room.seats}</span></span>
    </div>
    <div className="rd-detail-line">{detail.map(text => <span key={text} className="rd-seat-count">{text}</span>)}{room.spectators > 0 && <span className="rd-spectators"><Eye size={13} /> {room.spectators} 人观战</span>}</div>
  </div>;
}

function SocialDetails({ room, music }) {
  const online = room.online ?? room.occupied;
  const voice = room.voiceOnline ?? 0;
  const track = room.music;
  return <div className="rd-occupancy rd-social">
    <div className="rd-social-line">
      <Users size={17} aria-hidden="true" />
      <span className="rd-count">{online}<span>/{room.seats} 在线</span></span>
      <div className="rd-capacity" aria-hidden="true">
        <span style={{ width: Math.min(100, online / room.seats * 100) + '%' }} />
        <span className="rd-capacity-reserved" style={{ width: Math.min(100, (room.reconnecting ?? 0) / room.seats * 100) + '%' }} />
      </div>
    </div>
    <div className="rd-detail-line">
      {!music && !room.scoreRoom && <span className="rd-spectators"><Mic size={14} /> {voice ? voice + ' 人语音中' : '暂无人开启语音'}</span>}
      {room.scoreRoom && <span>{room.occupied} 位计分玩家 · {room.spectators} 台展示设备</span>}
      {room.reconnecting > 0 && <span>{room.reconnecting} 人{room.scoreRoom?'离线':'重连'}</span>}
    </div>
    {music && <div className="rd-track">
      <span className="rd-track-icon"><Music2 size={16} /></span>
      <div className="rd-track-info">
        <span>{track ? track.paused ? '已暂停' : '正在播放' : '暂无歌曲'}</span>
        {track && <strong dir="auto" title={[track.title, track.artist].filter(Boolean).join(' · ')}>{[track.title, track.artist].filter(Boolean).join(' · ')}</strong>}
      </div>
    </div>}
  </div>;
}

async function copyRoomCode(code) {
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(code); return; } catch { /* fallback below */ }
  }
  const previous = document.activeElement;
  const field = document.createElement('textarea');
  field.value = code;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none';
  document.body.appendChild(field);
  try {
    field.select();
    if (!document.execCommand('copy')) throw new Error('copy failed');
  } finally {
    field.remove();
    previous?.focus({ preventScroll: true });
  }
}

function RoomCode({ code, notify }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return <button type="button" className={'rd-code' + (copied ? ' rd-copied' : '')}
    aria-label={'复制房间号 ' + code} title="复制房间号" onClick={async () => {
      try { await copyRoomCode(code); setCopied(true); notify('已复制房间号'); }
      catch { notify('复制失败，请手动复制房间号 ' + code); }
    }}>
    <span>房间号</span> <span className="rd-code-value">{code}</span>
    {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
  </button>;
}

function DirectoryRow({ entry, social, music, connected, notify, onJoin }) {
  const { room, recent, status, action } = entry;
  const { label, icon: Icon } = actions[action];
  return <li className={'rd-row' + (recent || action === 'return' ? ' rd-row-recent' : '')}>
    <div className="rd-identity">
      <div className="rd-room-name">
        <strong dir="auto">{room.title}</strong>
        {(recent || action === 'return') && <span className="rd-recent-label"><History size={12} /> {recent ? '上次房间' : '可恢复'}</span>}
      </div>
      <RoomCode code={room.code} notify={notify} />
    </div>
    <div className="rd-state">
      <span className={'rd-status rd-status-' + status.tone}><i aria-hidden="true" />{status.label}</span>
      {social ? <SocialDetails room={room} music={music} /> : <SeatDetails room={room} />}
    </div>
    <button type="button" className={'button rd-action ' + (action === 'join' || action === 'return' ? 'button-primary' : 'button-outline')}
      disabled={!connected || action === 'full'} onClick={() => onJoin(room.code, action === 'watch')}>
      {Icon && <Icon size={17} aria-hidden="true" />}{label}
    </button>
  </li>;
}

export function RoomList({ game, connected, policy, recent, canRestore, onRecent, onBack, onCreate, onJoin, onJoinCode, notify }) {
  const [rooms, setRooms] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const result = await request('room:list', { game: game.id });
        if (!cancelled) { setRooms(result.rooms); setError(''); }
      } catch (error) {
        if (!cancelled) setError(error.message);
      } finally { pending = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 4000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [connected, game.id, retry]);

  const social = isSocialRoom(game.id);
  const music = game.id === MUSIC_ROOM_ID;
  const canCreate = policy?.enabled !== false && policy?.configured !== false;
  const showRecent = Boolean(recent && !rooms?.some(room => room.code === recent.code));
  const entries = directoryEntries(rooms, { social, recentCode: recent?.code, canRestore });
  const visible = entries.filter(entry => matchesDirectoryFilter(entry, filter));
  const filters = [['all', '全部'], ['join', '可加入'], ...(!social ? [['watch', '可观战']] : [])];
  const EmptyIcon = music ? Headphones : game.id === 'score-room' ? Users : social ? Mic : Users;

  return (
    <main className={'container room-directory' + (game.id==='score-room'?' room-scope-score-room score-directory':'')}>
      <button className="text-button room-directory-back" onClick={onBack}><ArrowLeft size={17} /> 游戏大厅</button>
      <div className="room-directory-heading">
        <div><h1>{game.name}{social ? '' : '房间'}</h1><p>{game.players} · {game.categoryName}</p></div>
        <button className="button button-primary" disabled={!canCreate} onClick={onCreate}><Plus size={19} /> 创建房间</button>
      </div>
      {!canCreate && <p className="rd-policy" role="status">{policy.enabled === false ? '管理员已暂停创建此类房间，现有房间仍可加入。' : '音乐服务尚未配置，请联系管理员。'}</p>}
      {showRecent && <section className="recent-room-banner" aria-label="上次房间">
        <span className="rd-recent-icon"><History size={21} /></span>
        <div className="rd-recent-info">
          <span className="rd-recent-label">上次房间</span>
          <strong dir="auto">{recent.title || recent.code}</strong>
          <span className="rd-recent-note">{recent.empty ? '房间保留中，仍可返回' : '仅邀请或暂未出现在公开列表中'} · {recent.code}</span>
        </div>
        <button className="button button-outline" type="button" disabled={!connected} onClick={() => onRecent(recent.code)}>返回房间</button>
      </section>}
      <section aria-labelledby="rd-list-title">
        <div className="rd-toolbar">
          <div className="rd-list-title"><h2 id="rd-list-title">公开房间</h2>{rooms !== null && <span>{entries.length} 个</span>}</div>
          {entries.length > 0 && <div className="rd-filters" aria-label="房间筛选">
            {filters.map(([id, label]) => <button key={id} type="button" className={'rd-filter' + (filter === id ? ' rd-filter-active' : '')}
              aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<span>{entries.filter(entry => matchesDirectoryFilter(entry, id)).length}</span></button>)}
          </div>}
        </div>
        {(!connected || error || rooms === null) && <div className="rd-message" role="status">
          {!connected || (!error && rooms === null) ? <LoaderCircle className="spinning" size={17} /> : <RefreshCw size={16} />}
          <span>{!connected ? '正在连接…' : error ? '房间列表更新失败：' + error : '正在加载房间…'}</span>
          {connected && error && <button type="button" className="text-button" onClick={() => setRetry(value => value + 1)}>重试</button>}
        </div>}
        {connected && !error && entries.length === 0 && rooms !== null && <div className="rd-empty">
          <span className="rd-empty-icon"><EmptyIcon size={36} strokeWidth={1.5} /></span>
          <h3>还没有公开房间</h3>
          <p>{showRecent ? '可以返回上次房间，或输入好友发来的房间号。' : canCreate ? '自己创建一个房间，或者输入好友发来的房间号。' : '如果好友已有房间，可以输入对方发来的房间号。'}</p>
          <div className="rd-empty-actions">
            {canCreate && <button type="button" className="button button-primary" onClick={onCreate}><Plus size={18} /> 创建房间</button>}
            <button type="button" className="button button-outline" onClick={onJoinCode}><DoorOpen size={17} /> 输入房间号</button>
          </div>
        </div>}
        {entries.length > 0 && visible.length === 0 && <div className="rd-empty rd-filter-empty">
          <span className="rd-empty-icon"><ListFilter size={28} strokeWidth={1.5} /></span>
          <h3>暂无{filter === 'watch' ? '可观战' : '可加入'}的房间</h3>
          <button className="button button-outline" type="button" onClick={() => setFilter('all')}>查看全部</button>
        </div>}
        {visible.length > 0 && <ul className="room-directory-list">
          {visible.map(entry => <DirectoryRow key={entry.room.code} {...{ entry, social, music, connected, notify, onJoin }} />)}
        </ul>}
      </section>
    </main>
  );
}
