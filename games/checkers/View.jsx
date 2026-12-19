import { useState } from 'react';
import { Flag, Play, Trophy, Users } from 'lucide-react';
import { campFor, campNames, minPlayers, positions, seats } from './rules.js';
import './checkers.css';

export function CheckersView({ room, connected, send, confirm, invite }) {
  const state = room.match?.state;
  const own = room.seats.find(seat => seat.playerId === room.selfId);
  const host = room.hostId === room.selfId;
  const active = Boolean(room.match && !room.match.result);
  const [pending, setPending] = useState(false);
  const result = room.match?.result;
  const seated = room.seats.filter(seat => seat.playerId);
  const ready = seated.length >= minPlayers && seated.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const [from, setFrom] = useState(null);
  const selected = state?.selected ?? from;

  const play = async payload => {
    setPending(true);
    try { await send('match:play', { ...payload, type: 'move', id: state.id, version: state.version }); }
    finally { setPending(false); }
  };

  return <section className="checkers-panel" aria-label="跳棋对局">
    <header className="checkers-status">
      <div>
        <strong>{result ? (result.winner === own?.id ? '你赢了' : '对局结束') : active ? (state.turn === own?.id ? '轮到你了' : `等待${seats.find(seat => seat.id === state.turn)?.label ?? ''}`) : '等待开局'}</strong>
        <span>{active ? `${state.moves} 步 · ${state.players.length} 人对战` : '六方星形棋盘，沿线移动或连续跳跃'}</span>
      </div>
      {!active && host && <button className="button button-primary" disabled={!connected || !ready || pending} onClick={() => send('match:start')}>
        {result ? <><Play size={16} />再来一局</> : <><Play size={16} />开始游戏</>}
      </button>}
      {active && own && <button className="button button-outline" onClick={() => confirm({ title: '确定认输？', text: '这局将结束。', label: '认输', action: () => send('match:forfeit') })}><Flag size={16} />认输</button>}
    </header>
    <div className="checkers-players"><Users size={16} />{(state?.players ?? room.seats.map(seat => seat.id)).map(player => <span key={player} className={state?.turn === player ? 'current' : ''}>{seats.find(seat => seat.id === player)?.label ?? player}</span>)}</div>
    <div className="checkers-board" aria-label="标准六角星形跳棋棋盘">
      {positions.map((position, index) => {
        const camp = campFor(index);
        const piece = state?.board[index];
        const campLabel = camp === undefined ? '棋位' : seats[camp].label;
        return <button
          key={index}
          type="button"
          className={`checkers-cell camp-${campNames[camp]} ${piece ?? ''} ${selected === index ? 'selected' : ''}`}
          style={{ '--left': `${position.left}%`, '--top': `${position.top}%` }}
          disabled={!active || state.turn !== own?.id}
          aria-label={`${campLabel}${piece ? ' · ' + seats.find(seat => seat.id === piece)?.label : ' · 空位'}`}
          onClick={() => {
            if (selected != null && selected !== index) {
              play({ from: selected, to: index, continueJump: true });
              setFrom(null);
            } else setFrom(index);
          }}
        >{piece && <i />}</button>;
      })}
    </div>
    {!active && <button className="text-button" onClick={invite}>邀请朋友加入</button>}
  </section>;
}
