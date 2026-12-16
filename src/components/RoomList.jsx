import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, Plus, Users } from 'lucide-react';
import { request } from '../socket.js';

export function RoomList({ game, connected, onBack, onCreate, onJoin }) {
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

  return (
    <main className="container room-directory">
      <button className="text-button room-directory-back" onClick={onBack}><ArrowLeft size={17} /> 游戏大厅</button>
      <div className="room-directory-heading">
        <h1>{game.name}房间</h1>
        <button className="button button-primary" onClick={onCreate}><Plus size={18} /> 创建房间</button>
      </div>
      {(!connected || error || !rooms) && <p className="room-directory-message" role="status">{!connected ? '正在连接…' : error || '正在加载房间…'}</p>}
      {connected && !error && rooms?.length === 0 && <p className="room-directory-message">还没有房间，可以创建一桌等朋友。</p>}
      {rooms?.length > 0 && <ul className="room-directory-list">
        {rooms.map(room => {
          const observe = room.playing || room.occupied === room.seats;
          const status = room.empty ? '空房' : room.reconnecting ? '重连中' : room.playing ? '对局中' : observe ? '已满座' : '等人加入';
          return <li key={room.code}>
            <div className="room-directory-details">
              <strong dir="auto">{room.title}</strong>
              <span><Users size={15} aria-hidden="true" /> 入座 {room.occupied}/{room.seats} · {status}
                {room.reconnecting ? ' · ' + room.reconnecting + ' 人保留座位' : ''}
                {room.spectators ? ' · ' + room.spectators + ' 人观战' : ''}</span>
            </div>
            <button className="button button-outline" type="button" disabled={!connected || room.full}
              onClick={() => onJoin(room.code, observe)}>
              {observe && !room.full && <Eye size={16} aria-hidden="true" />}
              {room.full ? '房间已满' : observe ? '观战' : '加入'}
            </button>
          </li>;
        })}
      </ul>}
    </main>
  );
}
