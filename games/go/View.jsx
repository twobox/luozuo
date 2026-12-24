import { useRef, useState } from 'react';
import { Bot, Clock3, Flag, Minus, Play, RotateCcw, Trophy, Undo2, Users, Volume2, VolumeX, Minimize2 } from 'lucide-react';
import { describeResult } from './result.js';
import { canUndo, size } from './rules.js';
import { useGameSound } from '../../src/useGameSound.js';
import { BoardOfferActions } from './BoardOfferActions.jsx';
import { MatchPlayers } from './MatchPlayers.jsx';
import './go.css';

const blank = Array(size * size).fill(null);
const stars = [3, 9, 15].flatMap(y => [3, 9, 15].map(x => y * size + x));
const undoNotices = { accept: '已悔棋', decline: '悔棋申请被拒绝', cancel: '悔棋申请已撤回' };

function Board({ state, enabled, side, onPlay }) {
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
    <div className="go-board-frame">
      <div className="go-board-intersections" aria-label="十九路围棋棋盘，方向键移动选点" ref={boardRef}>
        {board.map((stone, index) => {
          const blocked = !enabled || Boolean(stone);
          const column = index % size;
          const row = Math.floor(index / size);
          const line = state?.line?.includes(index) ?? false;
          return (
            <button key={index} type="button" className="go-intersection"
              style={{ '--column': column, '--row': row }}
              tabIndex={index === focused ? 0 : -1}
              aria-label={String.fromCharCode(65 + column) + (row + 1) + (stone === 'black' ? ' 黑棋' : stone === 'white' ? ' 白棋' : ' 空位')}
              aria-disabled={blocked} onFocus={() => setFocused(index)}
              onKeyDown={event => moveFocus(event, index)}
              onClick={() => { if (!blocked) onPlay(index); }}>
              {stone
                ? <span className={'board-stone go-board-stone ' + stone + (state.last === index ? ' last-move' : '') + (line ? ' winning' : '')} />
                : <>{stars.includes(index) && <i className="go-board-star" />}{!blocked && <i className={'board-stone go-board-stone go-ghost ' + side} />}</>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function GoView({ room, connected, send, confirm, fullscreen, onAddBot }) {
  const { match } = room;
  const state = match?.state;
  const ownSeat = room.seats.find(seat => seat.playerId === room.selfId);
  const host = room.hostId === room.selfId;
  const emptySeat = room.seats.find(seat => !seat.playerId);
  const canStart = room.seats.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const active = Boolean(match && !match.result);
  const [pending, setPending] = useState(false);
  const available = connected && active && !match.paused;
  const offer = state?.offer;
  const myTurn = active && ownSeat?.id === state.turn;
  const turn = available && !offer ? state.turn : null;
  const enabled = available && myTurn && !offer && !pending;
  const result = match?.result;
  const sound = useGameSound({ match, connected, myTurn: Boolean(turn && turn === ownSeat?.id), selfId: room.selfId });

  async function submit(event, payload) {
    setPending(true);
    try { await send(event, payload); } finally { setPending(false); }
  }

  function act(type, fields) {
    return submit('match:play', { ...fields, type, id: state.id, version: state.version });
  }

  let status = '等待玩家入座';
  let detail = '可以添加机器人，或通过右上角邀请好友。';
  let Icon = Users;
  if (result) {
    const summary = describeResult(match, room.selfId);
    Icon = summary.outcome === 'loss' ? Flag : summary.outcome === 'draw' ? Minus : Trophy;
    status = summary.title;
    detail = summary.detail;
  } else if (active) {
    Icon = Clock3;
    const side = state.turn === 'black' ? '黑棋' : '白棋';
    status = match.paused ? '等待玩家重连' : myTurn ? '轮到你了' : '等待' + side + '落子';
    detail = match.paused ? '棋局已暂停，玩家回来后继续。' : undoNotices[state.notice] ?? ('已下 ' + state.moves + ' 手');
    if (offer && !match.paused) {
      Icon = Undo2;
      status = offer.from === ownSeat?.id ? '等待对方同意悔棋' : ownSeat ? '对方申请悔棋' : '等待确认悔棋';
      detail = '同意后回到申请者上一次落子之前。';
    }
  } else if (canStart) {
    status = host ? '玩家已就绪' : '等待房主开局';
    detail = '黑棋先手，围棋按地盘计分。';
  }

  return (
    <section className="play-panel" aria-label="围棋对局">
      <div className={'play-status' + (enabled ? ' my-turn' : '')}>
        <span className="play-status-icon"><Icon size={20} /></span>
        <div role="status"><strong>{status}</strong><span>{detail}</span></div>
        {!active && host && emptySeat && onAddBot ? <button className="button button-primary start-button"
          disabled={!connected} onClick={() => onAddBot(emptySeat.id)}><Bot size={17} />添加机器人</button> : !active && host && <button className="button button-primary start-button"
          disabled={!connected || !canStart || pending} onClick={() => submit('match:start')}>
          {result ? <RotateCcw size={17} /> : <Play size={17} />}{result ? '再来一局' : '开始游戏'}
        </button>}
        {active && ownSeat && (offer
          ? <BoardOfferActions requesting={offer.from === ownSeat.id} label="悔棋" disabled={!available || pending} act={act} />
          : <button className="button button-outline resign-button" disabled={!connected} onClick={() => confirm({
          title: '确定认输？', text: '这局将结束，对方获胜。', label: '认输', action: () => send('match:forfeit'),
        })}><Flag size={16} />认输</button>)}
        {active && ownSeat && !offer && <button className="button button-outline" disabled={!enabled || pending} onClick={() => act('pass')}>停着</button>}
        {fullscreen?.isFullscreen && (
          <button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏"
            onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>
        )}
      </div>
      <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={turn} />
      <div className="go-board-stage">
        <Board state={state} enabled={enabled} side={ownSeat?.id} onPlay={index => act('move', { index })} />
      </div>
      <div className="go-board-footer">
        {!active && <span>19 × 19 棋盘</span>}
        <span className="go-board-rule">围地取势 · 黑棋先手</span>
        <div className="go-board-footer-actions">
          {active && ownSeat && <button className="icon-button" type="button"
            disabled={!available || pending || offer || !canUndo(state, ownSeat.id)}
            onClick={() => act('undo')}><Undo2 size={18} aria-hidden="true" />悔棋</button>}
          <button className="icon-button game-sound" type="button" aria-label="游戏音效" aria-pressed={sound.enabled}
            title={sound.enabled ? '关闭游戏音效' : '开启游戏音效'} onClick={sound.toggle}>
            {sound.enabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
            音效
          </button>
        </div>
      </div>
    </section>
  );
}
