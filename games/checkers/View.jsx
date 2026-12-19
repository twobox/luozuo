import { useState } from 'react';
import { Flag, Play, Trophy, Users } from 'lucide-react';
import { minPlayers, playable, seats, size } from './rules.js';
import './checkers.css';

const playableSet = new Set(playable);

export function CheckersView({ room, connected, send, confirm, invite }) {
  const state = room.match?.state; const own = room.seats.find(s => s.playerId === room.selfId);
  const host = room.hostId === room.selfId; const active = Boolean(room.match && !room.match.result);
  const [pending, setPending] = useState(false); const result = room.match?.result;
  const seated = room.seats.filter(s => s.playerId);
  const ready = seated.length >= minPlayers && seated.every(s => room.members.some(m => m.id === s.playerId && m.online));
  const play = async payload => { setPending(true); try { await send('match:play', { ...payload, type: 'move', id: state.id, version: state.version }); } finally { setPending(false); } };
  const [from, setFrom] = useState(null); const selected = state?.selected ?? from;
  return <section className="checkers-panel" aria-label="跳棋对局">
    <header className="checkers-status"><div><strong>{result ? (result.winner === own?.id ? '你赢了' : '对局结束') : active ? (state.turn === own?.id ? '轮到你了' : `等待${seats.find(s => s.id === state.turn)?.label ?? ''}`) : '等待开局'}</strong><span>{active ? `${state.moves} 步 · ${state.players.length} 人对战` : '六方星形棋盘，沿线移动或连续跳跃'}</span></div>
      {!active && host && <button className="button button-primary" disabled={!connected || !ready || pending} onClick={() => send('match:start')}>{result ? <><Play size={16}/>再来一局</> : <><Play size={16}/>开始游戏</>}</button>}
      {active && own && <button className="button button-outline" onClick={() => confirm({ title: '确定认输？', text: '这局将结束。', label: '认输', action: () => send('match:forfeit') })}><Flag size={16}/>认输</button>}</header>
    <div className="checkers-players"><Users size={16}/>{(state?.players ?? room.seats.map(s => s.id)).map(p => <span key={p} className={state?.turn === p ? 'current' : ''}>{seats.find(s => s.id === p)?.label ?? p}</span>)}</div>
    <div className="checkers-board">{Array.from({ length: size * size }, (_, i) => playableSet.has(i) ? <button key={i} className={`checkers-cell ${state?.board[i] ?? ''} ${selected === i ? 'selected' : ''}`} disabled={!active || state.turn !== own?.id} onClick={() => { if (selected != null && selected !== i) { play({ from: selected, to: i, continueJump: true }); setFrom(null); } else setFrom(i); }}>{state?.board[i] && <i/>}</button> : <span key={i}/>)}</div>
    {!active && <button className="text-button" onClick={invite}>邀请朋友加入</button>}
  </section>;
}
