import { useState } from 'react';
import { Bomb, Clock3, Flag, Play, RotateCcw, Trophy, Users, Minimize2 } from 'lucide-react';
import { MatchPlayers } from './MatchPlayers.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import './number-games.css';

const width = 8;

const resultDetails = { score: '安全格已经全部揭开', draw: '双方得分相同', forfeit: '对手认输' };

export function MinesweeperView({ room, connected, send, confirm, invite, fullscreen }) {
  const { match } = room;
  const state = match?.state;
  const ownSeat = room.seats.find(seat => seat.playerId === room.selfId);
  const host = room.hostId === room.selfId;
  const active = Boolean(match && !match.result);
  const canStart = room.seats.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const myTurn = active && ownSeat?.id === state.turn;
  const [pending, setPending] = useState(false);
  const result = match?.result;

  async function reveal(index) {
    if (pending || !state || !myTurn) return;
    setPending(true);
    try { await send('match:play', { type: 'reveal', index, id: state.id, version: state.version, turnId: match.clock?.id }); }
    finally { setPending(false); }
  }

  let status = canStart ? (host ? '玩家已就绪' : '等待房主开局') : '等待玩家入座';
  let detail = '轮流揭开方格，安全格得分，踩到地雷扣 3 分。';
  let Icon = Users;
  if (result) {
    const summary = describeMatchResult(match, room.selfId, reason => resultDetails[reason] ?? '本局结束');
    status = summary.title;
    detail = summary.detail;
    Icon = summary.outcome === 'win' ? Trophy : Flag;
  } else if (active) {
    status = match.paused ? '等待玩家重连' : myTurn ? '轮到你揭开' : '等待对手揭开';
    detail = match.paused ? '棋局已暂停，玩家回来后继续。' : '揭开安全区域，尽量取得更高分。';
    Icon = Clock3;
  }

  return (
    <section className="play-panel number-panel minesweeper-panel" aria-label="扫雷对战">
      <div className={'play-status' + (myTurn ? ' my-turn' : '')}>
        <span className="play-status-icon"><Icon size={20} /></span>
        <div role="status"><strong>{status}</strong><span>{detail}</span></div>
        {active && ownSeat && <button className="button button-outline" disabled={!connected}
          onClick={() => confirm({ title: '确定认输？', text: '这局将结束，对手获胜。', label: '认输', action: () => send('match:forfeit') })}><Flag size={16} />认输</button>}
        {fullscreen?.isFullscreen && (
          <button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏"
            onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>
        )}
      </div>
      <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active ? state.turn : null} />
      <div className="mine-content">
        <div className="mine-score"><span>红方 <b>{state?.scores.red ?? 0}</b></span><span>已揭开 <b>{state?.safeRevealed ?? 0}/{state?.safeTotal ?? 54}</b></span><span>蓝方 <b>{state?.scores.blue ?? 0}</b></span></div>
        <div className="mine-board" role="grid" aria-label="扫雷棋盘">
          {(state?.board ?? Array.from({ length: width * width }, () => ({ revealed: false }))).map((cell, index) => {
            const disabled = !active || !myTurn || pending || cell.revealed;
            return <button key={index} type="button" role="gridcell" className={'mine-cell' + (cell.revealed ? ' revealed' : '') + (cell.exploded ? ' exploded' : '')}
              disabled={disabled} aria-label={cell.revealed ? (cell.mine ? '地雷' : cell.adjacent ? cell.adjacent + ' 个相邻地雷' : '安全空格') : '未揭开方格'}
              onClick={() => reveal(index)}>{cell.revealed ? cell.mine ? <Bomb size={17} /> : cell.adjacent || '' : ''}</button>;
          })}
        </div>
        {!active && host && <button className="button button-primary number-start" disabled={!connected || !canStart || pending}
          onClick={async () => { setPending(true); try { await send('match:start'); } finally { setPending(false); } }}>
          {result ? <RotateCcw size={17} /> : <Play size={17} />}{result ? '再来一局' : '开始游戏'}
        </button>}
        {!active && !canStart && <button className="text-button number-invite" onClick={invite}>邀请朋友加入</button>}
      </div>
    </section>
  );
}
