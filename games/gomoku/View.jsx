import { useRef, useState } from 'react';
import { Clock3, Flag, Minus, Play, RotateCcw, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import { describeResult } from './result.js';
import { size } from './rules.js';
import { useGomokuSound } from './useGomokuSound.js';
import './gomoku.css';

const blank = Array(size * size).fill(null);
const stars = [3, 7, 11].flatMap(y => [3, 7, 11].map(x => y * size + x));

function Board({ state, enabled, side, onPlay, movePending }) {
  const boardRef = useRef(null);
  const [focused, setFocused] = useState(7 * size + 7);
  const board = state?.board ?? blank;

  function moveFocus(event, index) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -size, ArrowDown: size }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    if ((delta === -1 && index % size === 0) || (delta === 1 && index % size === size - 1)) return;
    const next = index + delta;
    if (next >= 0 && next < board.length) boardRef.current.children[next].focus();
  }

  return (
    <div className="board-frame">
      <div className="board-intersections" aria-label="十五路五子棋棋盘，方向键移动选点" ref={boardRef}>
        {board.map((stone, index) => {
          const blocked = !enabled || Boolean(stone) || movePending;
          const column = index % size;
          const row = Math.floor(index / size);
          const line = state?.line.includes(index);
          let classes = 'intersection';
          if (column === 0) classes += ' first-col';
          if (column === size - 1) classes += ' last-col';
          if (row === 0) classes += ' first-row';
          if (row === size - 1) classes += ' last-row';
          return (
            <button key={index} type="button" className={classes}
              tabIndex={index === focused ? 0 : -1}
              aria-label={String.fromCharCode(65 + column) + (row + 1) + (stone === 'black' ? ' 黑棋' : stone === 'white' ? ' 白棋' : ' 空位')}
              aria-disabled={blocked} onFocus={() => setFocused(index)}
              onKeyDown={event => moveFocus(event, index)}
              onClick={() => { if (!blocked) onPlay(index); }}>
              {stone
                ? <span className={'board-stone ' + stone + (state.last === index ? ' last-move' : '') + (line ? ' winning' : '')} />
                : <>{stars.includes(index) && <i className="board-star" />}{!blocked && <i className={'board-stone ghost ' + side} />}</>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MatchPlayers({ seats, members, selfId, turn }) {
  return (
    <ul className="match-players" aria-label="对局双方">
      {seats.map(seat => {
        const player = members.find(member => member.id === seat.playerId);
        const isTurn = turn === seat.id;
        return (
          <li key={seat.id} className={'match-player' + (isTurn ? ' taking-turn' : '')} aria-current={isTurn || undefined}>
            <span className={'seat-marker ' + seat.id} aria-hidden="true" />
            <div className="match-player-info">
              <div className="match-player-name">
                <strong title={player?.name}>{player?.name ?? '空座位'}</strong>
                {player?.id === selfId && <span className="match-self">你</span>}
              </div>
              <span className="match-side">{seat.label}{player && !player.online ? ' · 已离线' : ''}</span>
            </div>
            {isTurn && <span className="match-turn">行棋</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function GomokuView({ room, connected, send, confirm, invite }) {
  const { match } = room;
  const ownSeat = room.seats.find(seat => seat.playerId === room.selfId);
  const host = room.hostId === room.selfId;
  const canStart = room.seats.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const active = Boolean(match && !match.result);
  const [movePending, setMovePending] = useState(false);
  const [startPending, setStartPending] = useState(false);
  const myTurn = active && ownSeat?.id === match.state.turn;
  const enabled = connected && myTurn && !match.paused;
  const turn = connected && active && !match.paused ? match.state.turn : null;
  const result = match?.result;
  const sound = useGomokuSound({ match, connected, myTurn: turn === ownSeat?.id, selfId: room.selfId });

  let status = '等待玩家入座';
  let detail = '邀请一位朋友，或者等观战者入座。';
  let Icon = Users;
  if (result) {
    const summary = describeResult(match, room.selfId);
    Icon = summary.outcome === 'loss' ? Flag : summary.outcome === 'draw' ? Minus : Trophy;
    status = summary.title;
    detail = summary.detail;
  } else if (active) {
    Icon = Clock3;
    const side = match.state.turn === 'black' ? '黑棋' : '白棋';
    status = match.paused ? '等待玩家重连' : myTurn ? '轮到你了' : '等待' + side + '落子';
    detail = match.paused ? '棋局已暂停，玩家回来后继续。' : '已下 ' + match.state.moves + ' 手';
  } else if (canStart) {
    status = host ? '玩家已就绪' : '等待房主开局';
    detail = '黑棋先手，率先连成五子获胜。';
  }

  return (
    <section className="play-panel" aria-label="五子棋对局">
      <div className={'play-status' + (enabled ? ' my-turn' : '')}>
        <span className="play-status-icon"><Icon size={20} /></span>
        <div role="status"><strong>{status}</strong><span>{detail}</span></div>
        {!active && host && <button className="button button-primary start-button"
          disabled={!connected || !canStart || startPending} onClick={async () => {
            setStartPending(true);
            try { await send('match:start'); } finally { setStartPending(false); }
          }}>
          {result ? <RotateCcw size={17} /> : <Play size={17} />}{result ? '再来一局' : '开始游戏'}
        </button>}
        {active && ownSeat && <button className="button button-outline resign-button" disabled={!connected} onClick={() => confirm({
          title: '确定认输？', text: '这局将结束，对方获胜。', label: '认输', action: () => send('match:forfeit'),
        })}><Flag size={16} />认输</button>}
      </div>
      <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={turn} />
      <div className="board-stage">
        <Board state={match?.state} enabled={enabled} side={ownSeat?.id} movePending={movePending}
          onPlay={async index => {
            setMovePending(true);
            try { await send('match:play', { index }); } finally { setMovePending(false); }
          }} />
      </div>
      <div className="board-footer">
        <span>15 × 15 棋盘</span>
        {active || canStart ? <span className="board-rule">五子连珠 · 黑棋先手</span>
          : <button className="text-button" onClick={invite}>邀请朋友加入</button>}
        <button className="icon-button game-sound" type="button" aria-label="游戏音效" aria-pressed={sound.enabled}
          title={sound.enabled ? '关闭游戏音效' : '开启游戏音效'} onClick={sound.toggle}>
          {sound.enabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
          音效
        </button>
      </div>
    </section>
  );
}
