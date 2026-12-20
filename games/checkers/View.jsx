import { useState } from 'react';
import { Check, Flag, Play, Users } from 'lucide-react';
import { campFor, campNames, connections, jumpTargets, legalTargets, minPlayers, positions, seats } from './rules.js';
import './checkers.css';

const campPolygons = [
  ['red', '50,0 33,24 67,24'], ['orange', '67,24 101,24 84,50'],
  ['yellow', '84,50 101,76 67,76'], ['blue', '67,76 33,76 50,101'],
  ['green', '33,76 -1,76 16,50'], ['purple', '16,50 -1,24 33,24'],
];
const boardInset = 8;
const boardSpan = 84;
const boardPosition = value => boardInset + value * boardSpan / 100;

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
  const ownId = own?.id;
  const myTurn = active && state?.turn === ownId;
  const selected = state?.jumping ? state.last : from;
  const destinations = selected != null && myTurn ? legalTargets(state.board, selected) : [];
  const canEndJump = Boolean(state?.jumping && myTurn && selected != null);

  const play = async (payload, keepJumping) => {
    setPending(true);
    try {
      const ok = await send('match:play', { ...payload, type: 'move', id: state.id, version: state.version });
      if (ok) setFrom(keepJumping ? payload.to : null);
    }
    finally { setPending(false); }
  };

  async function endJump() {
    setPending(true);
    try {
      if (await send('match:play', { type: 'end-jump', id: state.id, version: state.version })) setFrom(null);
    } finally {
      setPending(false);
    }
  }

  return <section className="checkers-panel" aria-label="跳棋对局">
    <header className="checkers-status">
      <div>
        <strong>{result ? (result.winner === ownId ? '你赢了' : '对局结束') : active ? (state.jumping && myTurn ? '继续跳跃' : myTurn ? '轮到你了' : `等待${seats.find(seat => seat.id === state.turn)?.label ?? ''}`) : '等待开局'}</strong>
        <span>{active ? state.jumping && myTurn ? '同一枚棋子继续跳，或结束本回合' : `${state.moves} 步 · ${state.players.length} 人对战` : '六方星形棋盘，沿线移动或连续跳跃'}</span>
      </div>
      {!active && host && <button className="button button-primary" disabled={!connected || !ready || pending} onClick={() => send('match:start')}>
        {result ? <><Play size={16} />再来一局</> : <><Play size={16} />开始游戏</>}
      </button>}
      {canEndJump && <button className="button button-outline" disabled={pending} onClick={endJump}><Check size={16} />结束连跳</button>}
      {active && own && <button className="button button-outline" disabled={pending} onClick={() => confirm({ title: '确定认输？', text: '这局将结束。', label: '认输', action: () => send('match:forfeit') })}><Flag size={16} />认输</button>}
    </header>
    <div className="checkers-players"><Users size={16} />{(state?.players ?? room.seats.map(seat => seat.id)).map(player => <span key={player} className={state?.turn === player ? 'current' : ''}>{seats.find(seat => seat.id === player)?.label ?? player}</span>)}</div>
    <div className="checkers-board" aria-label="标准六角星形跳棋棋盘">
      <svg className="checkers-lines" viewBox="0 0 100 100" aria-hidden="true">
        <g transform={`translate(${boardInset} ${boardInset}) scale(${boardSpan / 100})`}>
          <polygon className="checkers-star-surface" points="50,-1 67,24 101,24 84,50 101,76 67,76 50,101 33,76 -1,76 16,50 -1,24 33,24" />
          {campPolygons.map(([camp, points]) => <polygon key={camp} className={`checkers-camp-fill camp-${camp}`} points={points} />)}
          {connections.map(([fromIndex, toIndex]) => <line key={`${fromIndex}-${toIndex}`}
            x1={positions[fromIndex].left} y1={positions[fromIndex].top}
            x2={positions[toIndex].left} y2={positions[toIndex].top} />)}
        </g>
      </svg>
      {positions.map((position, index) => {
        const camp = campFor(index);
        const piece = state?.board[index];
        const campLabel = camp === undefined ? '棋位' : seats[camp].label;
        const legal = destinations.includes(index);
        const lastMove = state?.last === index;
        return <button
          key={index}
          type="button"
          className={`checkers-cell camp-${campNames[camp]} ${piece ?? ''} ${selected === index ? 'selected' : ''} ${legal ? 'legal' : ''} ${lastMove ? 'last-move' : ''}`}
          style={{ '--left': `${boardPosition(position.left)}%`, '--top': `${boardPosition(position.top)}%` }}
          disabled={!active || !myTurn || pending}
          aria-pressed={selected === index}
          aria-label={`${campLabel}${piece ? ' · ' + seats.find(seat => seat.id === piece)?.label : ' · 空位'}${legal ? ' · 可落子' : ''}${lastMove ? ' · 上一步' : ''}`}
          onClick={() => {
            if (!active || !myTurn || pending) return;
            if (legal && selected != null) {
              const jumping = jumpTargets(state.board, selected).includes(index);
              play({ from: selected, to: index, continueJump: jumping }, jumping);
            } else if (!state.jumping && piece === ownId) {
              setFrom(selected === index ? null : index);
            }
          }}
        >{piece && <i />}</button>;
      })}
    </div>
    {!active && <button className="text-button" onClick={invite}>邀请朋友加入</button>}
  </section>;
}
