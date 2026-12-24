import { useState } from 'react';
import {
  ArrowDownUp, BookOpen, Bot, Clock3, Flag, Handshake, Minus, Play, RotateCcw, ScrollText,
  Trophy, Undo2, Users, Volume2, VolumeX, Minimize2,
} from 'lucide-react';
import { BoardOfferActions } from './BoardOfferActions.jsx';
import { MatchPlayers } from './MatchPlayers.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import { useGameSound } from '../../src/useGameSound.js';
import { Board } from './Board.jsx';
import { MoveRecord, XiangqiHelp } from './Dialogs.jsx';
import { legalTargets, openingBoard, sideLabels, sideOf } from './board.js';
import { canUndo } from './rules.js';
import { xiangqiActionNotes } from './sounds.js';
import './xiangqi.css';

const opening = openingBoard();
const emptyTargets = new Set();
const offerLabels = { undo: '悔棋', draw: '求和' };
const resultDetails = {
  checkmate: '将死',
  stalemate: '困毙 · 无合法走法',
  'perpetual-check': '长将判负',
  repetition: '同一局面三次出现',
  'no-capture': '连续 60 回合未吃子',
  agreement: '双方同意和棋',
};

function matchStatus({ match, canStart, host, myTurn, side, selfId }) {
  if (match?.result) {
    const { outcome, title, detail } = describeMatchResult(match, selfId, reason => resultDetails[reason]);
    return [outcome === 'loss' ? Flag : outcome === 'draw' ? Minus : Trophy, title, detail];
  }
  if (!match) {
    if (!canStart) return [Users, '等待玩家入座', '可以添加机器人，或通过右上角邀请好友。'];
    return [Users, host ? '玩家已就绪' : '等待房主开局', '红方先手。'];
  }
  if (match.paused) return [Clock3, '等待玩家重连', '棋局已暂停，玩家回来后继续。'];

  const { turn, history, offer, notice } = match.state;
  const last = history.at(-1);
  const turnLabel = sideLabels[turn];
  const title = last?.check ? (myTurn ? '你被将军了' : turnLabel + '被将军')
    : myTurn ? '轮到你走棋' : '等待' + turnLabel + '走棋';
  const latest = last ? '上一步 · ' + last.label : '红方先手';
  if (offer) {
    const label = offerLabels[offer.kind];
    return [offer.kind === 'draw' ? Handshake : Undo2,
      offer.from === side ? '已发出' + label + '请求' : side ? '对方请求' + label : '等待确认' + label,
      offer.kind === 'undo' ? '同意后回到申请者上一次走棋之前。' : title];
  }
  if (notice) {
    const label = offerLabels[notice.kind];
    const message = notice.type === 'accept' ? '已悔棋' : notice.type === 'cancel' ? '已撤销' + label + '请求' : label + '请求已拒绝';
    return [Clock3, title, message];
  }
  return [Clock3, title, latest];
}

export function XiangqiView({ room, connected, send, confirm, fullscreen, onAddBot }) {
  const { match } = room;
  const state = match?.state;
  const side = room.seats.find(seat => seat.playerId === room.selfId)?.id;
  const host = room.hostId === room.selfId;
  const emptySeat = room.seats.find(seat => !seat.playerId);
  const canStart = room.seats.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const active = Boolean(match && !match.result);
  const myTurn = active && side === state.turn;
  const available = connected && active && !match.paused;
  const offer = state?.offer;
  const turn = available && offer?.kind !== 'undo' ? state.turn : null;
  const board = state?.board ?? opening;
  const [selection, setSelection] = useState(null);
  const [orientation, setOrientation] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [pending, setPending] = useState(false);
  const enabled = Boolean(turn && myTurn && !pending);
  const selected = enabled && selection?.id === state.id && selection.version === state.version ? selection.index : null;
  const targets = selected === null ? emptyTargets : legalTargets(board, side, selected);
  const flipped = orientation && orientation.seat === side ? orientation.flipped : side === 'black';
  const sound = useGameSound({ match, connected, myTurn: Boolean(turn && turn === side), selfId: room.selfId,
    actionNotes: xiangqiActionNotes });
  const [Icon, status, detail] = matchStatus({
    match, host, canStart, myTurn, side, selfId: room.selfId,
  });
  const canOffer = available && Boolean(side) && !pending && !offer;

  async function submit(event, payload) {
    setPending(true);
    try { await send(event, payload); } finally { setPending(false); }
  }

  function act(type, fields) {
    return submit('match:play', { ...fields, id: state.id, version: state.version, type });
  }

  function choose(index) {
    if (index === null || index === selected) setSelection(null);
    else if (targets.has(index)) void act('move', { from: selected, to: index });
    else if (sideOf(board[index]) === side) setSelection({ index, id: state.id, version: state.version });
    else setSelection(null);
  }

  return (
    <section className="play-panel xiangqi-panel" aria-label="中国象棋对局">
      <div className={'play-status' + (enabled ? ' my-turn' : '')}>
        <span className="play-status-icon"><Icon size={20} /></span>
        <div className="xiangqi-status" role="status"><strong>{status}</strong><span>{detail}</span></div>
        {!active && host && emptySeat && onAddBot ? <button className="button button-primary start-button"
          disabled={!connected} onClick={() => onAddBot(emptySeat.id)}><Bot size={17} />添加机器人</button> : !active && host && <button className="button button-primary start-button"
          disabled={!connected || !canStart || pending} onClick={() => submit('match:start')}>
          {match?.result ? <RotateCcw size={17} /> : <Play size={17} />}{match?.result ? '再来一局' : '开始游戏'}
        </button>}
        {active && side && (offer
          ? <BoardOfferActions requesting={offer.from === side} label={offerLabels[offer.kind]} disabled={!available || pending} act={act} />
          : <button className="button button-outline" disabled={!connected} onClick={() => confirm({
            title: '确定认输？', text: '这局将结束，对方获胜。', label: '认输', action: () => send('match:forfeit'),
          })}><Flag size={16} />认输</button>)}
        {fullscreen?.isFullscreen && (
          <button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏"
            onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>
        )}
      </div>
      <MatchPlayers {...{ seats: room.seats, members: room.members, selfId: room.selfId, turn }} />
      <div className="xiangqi-stage">
        <Board {...{ board, flipped, selected, targets }} last={state?.history.at(-1)}
          enabled={enabled ? side : null} onChoose={choose} />
      </div>
      <div className="xiangqi-toolbar" role="group" aria-label="象棋操作">
        <button className="icon-button" type="button" disabled={!canOffer || !canUndo(state, side)}
          onClick={() => act('undo')}><Undo2 size={18} />悔棋</button>
        <button className="icon-button" type="button" disabled={!canOffer}
          onClick={() => act('draw')}><Handshake size={18} />求和</button>
        <button className="icon-button" type="button" onClick={() => setDialog('record')}><ScrollText size={18} />棋谱</button>
        <button className="icon-button" type="button" onClick={() => setOrientation({ seat: side, flipped: !flipped })}>
          <ArrowDownUp size={18} />翻转
        </button>
        <button className="icon-button game-sound" type="button" aria-label="游戏音效" aria-pressed={sound.enabled}
          onClick={sound.toggle}>{sound.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />}音效</button>
        <button className="icon-button" type="button" onClick={() => setDialog('rules')}><BookOpen size={18} />规则</button>
      </div>
      {dialog === 'record' && <MoveRecord history={state?.history ?? []} onClose={() => setDialog(null)} />}
      {dialog === 'rules' && <XiangqiHelp onClose={() => setDialog(null)} />}
    </section>
  );
}
