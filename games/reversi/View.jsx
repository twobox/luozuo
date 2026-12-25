import { useRef, useState } from 'react';
import { BookOpen, Bot, Clock3, Flag, Minus, Play, RotateCcw, Trophy, Users, Volume2, VolumeX, Minimize2 } from 'lucide-react';
import { describeMatchResult } from '../../src/matchResult.js';
import { Dialog } from '../../src/components/Common.jsx';
import { useGameSound } from '../../src/useGameSound.js';
import { MatchPlayers } from './MatchPlayers.jsx';
import { discCounts, legalMoves, openingBoard, size } from './rules.js';
import './reversi.css';

const opening = openingBoard();
const names = { black: '黑棋', white: '白棋' };

function Board({ board, enabled, side, state, onMove }) {
  const grid = useRef(null);
  const [focused, setFocused] = useState(19);
  const targets = new Set(enabled ? legalMoves(board, side) : []);
  function moveFocus(event, i) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -size, ArrowDown: size }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = i + delta;
    if (next < 0 || next >= board.length || delta === -1 && i % size === 0 || delta === 1 && i % size === size - 1) return;
    grid.current.children[next]?.focus();
  }
  return <div className="reversi-frame">
    <div className="reversi-file-labels" aria-hidden="true">{Array.from({length: size}, (_, i) => <span key={i}>{String.fromCharCode(65 + i)}</span>)}</div>
    <div className="reversi-board-row">
      <div className="reversi-rank-labels" aria-hidden="true">{Array.from({length: size}, (_, i) => <span key={i}>{i + 1}</span>)}</div>
      <div className="reversi-board" ref={grid} role="group" aria-label="八乘八黑白棋盘，方向键移动选格">
        {board.map((disc, i) => {
          const legal = targets.has(i);
          const label = String.fromCharCode(65 + i % size) + (Math.floor(i / size) + 1)
            + (disc ? ' ' + names[disc] : legal ? ' 可落子' : ' 空位');
          return <button key={i} type="button" data-index={i} data-legal={legal || undefined}
            className={'reversi-cell' + (legal ? ' legal' : '')} aria-label={label} aria-disabled={!legal}
            tabIndex={focused === i ? 0 : -1} onFocus={() => setFocused(i)} onKeyDown={event => moveFocus(event, i)}
            onClick={() => { if (legal) onMove(i); }}>
            {disc ? <span className={'reversi-disc ' + disc + (state?.last === i ? ' last' : '')} data-side={disc} aria-hidden="true" />
              : legal && <span className="reversi-target" aria-hidden="true" />}
          </button>;
        })}
      </div>
    </div>
  </div>;
}

function Score({ board }) {
  const counts = discCounts(board);
  return <div className="reversi-score" aria-label={'黑棋 ' + counts.black + ' 枚，白棋 ' + counts.white + ' 枚'}>
    <div><i className="reversi-mini black" aria-hidden="true" /><span>黑棋</span><strong>{counts.black}</strong></div>
    <div><i className="reversi-mini white" aria-hidden="true" /><span>白棋</span><strong>{counts.white}</strong></div>
    <span className="reversi-meter" aria-hidden="true"><i style={{width: (100 * counts.black / (counts.black + counts.white)) + '%'}} /></span>
  </div>;
}

export function GameView({ room, connected, send, confirm, fullscreen, onAddBot }) {
  const { match } = room;
  const state = match?.state;
  const side = room.seats.find(seat => seat.playerId === room.selfId)?.id;
  const host = room.hostId === room.selfId;
  const active = Boolean(match && !match.result);
  const emptySeat = room.seats.find(seat => !seat.playerId);
  const canStart = room.seats.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const [pending, setPending] = useState(false);
  const [help, setHelp] = useState(false);
  const myTurn = active && side === state.turn;
  const enabled = connected && active && myTurn && !match.paused && !pending;
  const board = state?.board ?? opening;
  const sound = useGameSound({ match, connected, myTurn: Boolean(active && !match.paused && myTurn), selfId: room.selfId });
  async function submit(event, payload) {
    if (pending) return;
    setPending(true);
    try { await send(event, payload); } finally { setPending(false); }
  }

  let status = '等待玩家入座', detail = '添加机器人，或从右上角邀请好友。', Icon = Users;
  if (match?.result) {
    const summary = describeMatchResult(match, room.selfId, () => {
      const scores = discCounts(board);
      return '黑棋 ' + scores.black + ' 枚 · 白棋 ' + scores.white + ' 枚';
    });
    status = summary.title; detail = summary.detail;
    Icon = summary.outcome === 'draw' ? Minus : summary.outcome === 'loss' ? Flag : Trophy;
  } else if (active) {
    Icon = Clock3;
    status = match.paused ? '等待玩家重连' : myTurn ? '轮到你了' : '等待' + names[state.turn] + '落子';
    detail = match.paused ? '棋局暂停，玩家回来后继续。' : state.skipped
      ? names[state.skipped] + '无合法落点，自动跳过。'
      : myTurn ? '请选择带标记的空格' : '已下 ' + state.moves + ' 手';
  } else if (canStart) {
    status = host ? '玩家已就绪' : '等待房主开局';
    detail = '黑棋先手，双方轮流翻棋。';
  }

  return <section className="play-panel" aria-label="黑白棋对局">
    <div className={'play-status' + (enabled ? ' my-turn' : '')}>
      <span className="play-status-icon"><Icon size={20} /></span>
      <div role="status"><strong>{status}</strong><span>{detail}</span></div>
      {!active && host && emptySeat ? <button className="button button-primary start-button" disabled={!connected || pending}
        onClick={() => onAddBot(emptySeat.id)}><Bot size={17} />添加机器人</button> :
        !active && host && <button className="button button-primary start-button" disabled={!connected || !canStart || pending}
          onClick={() => submit('match:start')}>{match?.result ? <RotateCcw size={17} /> : <Play size={17} />}
          {match?.result ? '再来一局' : '开始游戏'}</button>}
      {active && side && <button className="button button-outline" disabled={!connected || pending}
        onClick={() => confirm({ title: '确定认输？', text: '这局将结束，对方获胜。', label: '认输',
          action: () => send('match:forfeit') })}><Flag size={16} />认输</button>}
      {fullscreen?.isFullscreen && <button type="button" className="icon-button fullscreen-exit"
        aria-label="退出全屏" title="退出全屏" onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>}
    </div>
    <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active && !match.paused ? state.turn : null} />
    <Score board={board} />
    <div className="reversi-stage">
      <Board board={board} enabled={enabled} side={side} state={state}
        onMove={index => submit('match:play', { type: 'move', index, id: state.id, version: state.version })} />
    </div>
    <div className="reversi-toolbar" role="group" aria-label="黑白棋操作">
      <span>棋子较多者获胜</span>
      <button className="icon-button game-sound" type="button" aria-label="游戏音效" aria-pressed={sound.enabled}
        onClick={sound.toggle}>{sound.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />}音效</button>
      <button className="icon-button" type="button" onClick={() => setHelp(true)}><BookOpen size={18} />规则</button>
    </div>
    {help && <Dialog title="黑白棋规则" icon={BookOpen} onClose={() => setHelp(false)}>
      <ul className="reversi-help">
        <li>双方在八乘八棋盘上落子，黑棋先手。</li>
        <li>一手棋必须在横、竖或斜方向夹住至少一枚对方棋子；夹住的棋子全部翻为己方。</li>
        <li>无合法落点时自动跳过；双方都无法落子时结束。棋子数较多者获胜，相同则和棋。</li>
        <li>不设回合限时；重连后继续原局。再来一局时交换黑白先后手。</li>
      </ul>
    </Dialog>}
  </section>;
}
