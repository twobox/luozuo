import { useState } from 'react';
import { ArrowDown, BookOpen, Bot, Clock3, Flag, Minus, Play, RotateCcw, Trophy, Users, Volume2, VolumeX, Minimize2 } from 'lucide-react';
import { describeMatchResult } from '../../src/matchResult.js';
import { Dialog } from '../../src/components/Common.jsx';
import { useGameSound } from '../../src/useGameSound.js';
import { MatchPlayers } from './MatchPlayers.jsx';
import { columns, rows, landingIndex, openingBoard } from './rules.js';
import './connect-four.css';

const opening = openingBoard();
const names = { red: '红方', yellow: '黄方' };

function Board({ board, state, side, enabled, onDrop }) {
  return <div className="connect-four-frame">
    <div className="connect-four-board" role="group" aria-label="七列六行四子棋盘，点击一列落子">
      {Array.from({length: columns}, (_, column) => {
        const landing = landingIndex(board, column), playable = enabled && landing !== -1;
        const empty = Array.from({length: rows}, (_, row) => row * columns + column).filter(i => !board[i]).length;
        return <button type="button" key={column} data-column={column} data-legal={playable || undefined}
          className={'connect-four-column' + (playable ? ' legal' : '')} aria-disabled={!playable}
          aria-label={'第' + (column + 1) + '列，' + (empty ? '空余' + empty + '格' + (playable ? '，可落子' : '') : '已满')}
          onClick={() => { if (playable) onDrop(column); }}>
          <span className="connect-four-column-header" aria-hidden="true"><ArrowDown size={14} /><span>{column + 1}</span></span>
          {Array.from({length: rows}, (_, row) => {
            const index = row * columns + column;
            const disc = board[index];
            return <span className="connect-four-cell" key={index} data-index={index} data-side={disc || undefined} aria-hidden="true">
              <span className={'connect-four-disc' + (disc ? ' ' + disc : ' empty') + (playable && index === landing ? ' landing ' + side : '')
                + (state?.last === index ? ' last' : '') + (state?.line.includes(index) ? ' winning' : '')} />
            </span>;
          })}
        </button>;
      })}
    </div>
    <div className="connect-four-base" aria-hidden="true" />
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
    const summary = describeMatchResult(match, room.selfId, (_, outcome) => outcome === 'draw' ? '棋盘已满，双方都未连成四子。'
      : outcome === 'win' ? '你连成了四子' : '获胜方连成了四子');
    status = summary.title; detail = summary.detail;
    Icon = summary.outcome === 'draw' ? Minus : summary.outcome === 'loss' ? Flag : Trophy;
  } else if (active) {
    Icon = Clock3;
    status = match.paused ? '等待玩家重连' : myTurn ? '轮到你了' : '等待' + names[state.turn] + '落子';
    detail = match.paused ? '棋局暂停，玩家回来后继续。' : myTurn ? '点击任意未满列，棋子自动下落' : '已下 ' + state.moves + ' 手';
  } else if (canStart) {
    status = host ? '玩家已就绪' : '等待房主开局';
    detail = '红方先手，率先连成四子获胜。';
  }
  return <section className="play-panel" aria-label="四子棋对局">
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
    <div className="connect-four-stage">
      <Board board={board} state={state} side={side} enabled={enabled}
        onDrop={column => submit('match:play', { type: 'drop', column, id: state.id, version: state.version })} />
    </div>
    <div className="connect-four-toolbar" role="group" aria-label="四子棋操作">
      <span>7 列 × 6 行</span>
      <button className="icon-button game-sound" type="button" aria-label="游戏音效" aria-pressed={sound.enabled}
        onClick={sound.toggle}>{sound.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />}音效</button>
      <button className="icon-button" type="button" onClick={() => setHelp(true)}><BookOpen size={18} />规则</button>
    </div>
    {help && <Dialog title="四子棋规则" icon={BookOpen} onClose={() => setHelp(false)}>
      <ul className="connect-four-help">
        <li>棋盘共七列六行，红方先手，双方轮流向未满的一列投放棋子。</li>
        <li>棋子自动落到这一列最下方空格，不能浮在空中。</li>
        <li>率先在横、竖或任一斜方向连成至少四子的玩家获胜；棋盘填满仍无人连成四子则和棋。</li>
        <li>不设回合限时；重连后继续原局。再来一局交换红黄先后手。</li>
      </ul>
    </Dialog>}
  </section>;
}
