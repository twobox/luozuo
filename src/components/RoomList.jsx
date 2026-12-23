import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, History, Plus, Users } from 'lucide-react';
import { isSocialRoom } from '../../shared/games.js';
import { request } from '../socket.js';

export function RoomList({ game, connected, policy, recent, canRestore, onRecent, onBack, onCreate, onJoin }) {
  const [rooms, setRooms] = useState(null);
  const [error, setError] = useState('');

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
  }, [connected, game.id]);

  const showRecent = Boolean(recent && !rooms?.some(room => room.code === recent.code));
  const voiceRoom = isSocialRoom(game.id);
  return (
    <main className="container room-directory">
      <button className="text-button room-directory-back" onClick={onBack}><ArrowLeft size={17} /> 游戏大厅</button>
      <div className="room-directory-heading">
        <h1>{game.name}{voiceRoom ? '' : '房间'}</h1>
        <button className="button button-primary" disabled={policy?.enabled === false || policy?.configured === false} onClick={onCreate}><Plus size={18} /> 创建房间</button>
      </div>
      {(policy?.enabled === false || policy?.configured === false) && <p className="room-directory-message" role="status">{policy.enabled === false ? '管理员已暂停创建此类房间，现有房间仍可加入。' : '音乐服务尚未配置，请联系管理员。'}</p>}
      {showRecent && <section className="recent-room-banner" aria-label="上次房间">
        <div className="room-directory-details">
          <strong>上次房间 · {recent.code}</strong>
          <span><History size={15} aria-hidden="true" /> {recent.empty ? '空房保留中（不显示在大厅），原链接仍有效' : '仅邀请房间，点击可重新进入'}</span>
        </div>
        <button className="button button-outline" type="button" disabled={!connected} onClick={() => onRecent(recent.code)}>
          返回房间
        </button>
      </section>}
      {(!connected || error || !rooms) && <p className="room-directory-message" role="status">{!connected ? '正在连接…' : error || '正在加载房间…'}</p>}
      {connected && !error && rooms?.length === 0 && <p className="room-directory-message">
        {showRecent ? '当前没有其他公开房间，可以返回上次房间或创建新桌。' : '还没有公开活跃房间，可以创建房间等朋友。'}
      </p>}
      {rooms?.length > 0 && <ul className="room-directory-list">
        {rooms.map(room => {
          const observe = !voiceRoom && (room.playing || room.occupied === room.seats);
          const returning = Boolean(canRestore?.(room.code));
          const status = room.reconnecting ? '重连中' : voiceRoom
            ? room.full ? '已满' : '等人加入'
            : room.playing ? '对局中' : observe ? '已满座' : '等人加入';
          return <li key={room.code}>
            <div className="room-directory-details">
              <strong dir="auto">{room.title}</strong>
              <span><Users size={15} aria-hidden="true" /> {voiceRoom ? `在线 ${room.online ?? room.occupied}/${room.seats}` : `入座 ${room.occupied}/${room.seats}`} · {status}
                {room.reconnecting ? ' · ' + room.reconnecting + ' 人保留座位' : ''}
                {room.spectators ? ' · ' + room.spectators + ' 人观战' : ''}</span>
            </div>
            <button className="button button-outline" type="button" disabled={!connected || (room.full && !returning)}
              onClick={() => onJoin(room.code, observe)}>
              {returning ? <History size={16} aria-hidden="true" /> : observe && !room.full && <Eye size={16} aria-hidden="true" />}
              {returning ? '返回房间' : room.full ? '房间已满' : observe ? '观战' : '加入'}
            </button>
          </li>;
        })}
      </ul>}
    </main>
  );
}
