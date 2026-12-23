import { useMemo, useRef, useState } from 'react';
import { Bot, Check, ChevronDown, Crown, Flag, Link2, MessageCircle, Mic, Minimize2, Play, RotateCcw, UserRoundPlus, WifiOff } from 'lucide-react';
import { campNames, hasLegalMove, minPlayers, seats } from './rules.js';
import { goalCount, previewBoard, seatsForView, targetsFor, viewRotation } from './boardGeometry.js';
import { CheckersBoard, pieceColors } from './Board.jsx';
import { Avatar } from './RoomUI.jsx';
import './checkers.css';

const label = seat => seats.find(item => item.id === seat)?.label ?? '';
const noTargets = { steps: [], jumps: [] };

function PlayerCard({ slot, seat, member, room, board, turn, active, connected, send }) {
  const self = member?.id === room.selfId;
  const current = turn === seat.id && active;
  const count = member ? goalCount(board, seat.id) : 0;
  const style = { '--checkers-camp': pieceColors[seat.id][1], '--checkers-camp-dark': pieceColors[seat.id][2] };
  if (!member) return active ? <div className={`checkers-player-slot slot-${slot}`} /> :
    <button className={`checkers-player-slot checkers-empty-seat slot-${slot}`} style={style}
      disabled={!connected} onClick={() => send('room:seat', { seatId: seat.id })} aria-label={`入座${seat.label}`}>
      <UserRoundPlus size={15} /><span>{seat.label} · 入座</span>
    </button>;
  return <div className={`checkers-player-slot checkers-player slot-${slot}${current ? ' is-turn' : ''}${self ? ' is-self' : ''}${member.online ? '' : ' is-offline'}`}
    style={style} data-seat={seat.id} aria-current={current || undefined}>
    <div className="checkers-player-avatar">
      {member.bot ? <span className="avatar checkers-bot-avatar" aria-label={`机器人 · ${member.botDifficultyName}`}><Bot size={16} /></span>
        : <Avatar name={member.name} />}
      <i className="checkers-player-camp" aria-hidden="true" />
    </div>
    <div className="checkers-player-copy">
      <div className="checkers-player-name" title={member.bot ? `${member.name} · ${member.botDifficultyName}` : member.name}>
        <strong>{member.name}</strong>{self && <span className="checkers-you">你</span>}
        {member.bot && <span className="checkers-bot-level">{member.botDifficultyName}</span>}
        {room.hostId === member.id && <Crown size={12} aria-label="房主" />}
      </div>
      <div className="checkers-player-meta">
        <span>{seat.label}</span>
        {active || room.match?.result ? <span className="checkers-progress" title={`已到达目标营地 ${count}/10`}>{count}/10</span> : null}
        {!member.online ? <WifiOff size={12} aria-label="已离线" /> : member.voice ? <Mic size={12} aria-label="语音中" /> : null}
      </div>
    </div>
    {current && <span className="checkers-turn-dot" aria-label="正在行棋" />}
  </div>;
}

export function CheckersView({ room, connected, send, confirm, invite, inviting, onAddBot, openChat, unread = 0, fullscreen }) {
  const state = room.match?.state;
  const own = room.seats.find(seat => seat.playerId === room.selfId);
  const ownId = own?.id;
  const host = room.hostId === room.selfId;
  const active = Boolean(room.match && !room.match.result);
  const paused = Boolean(room.match?.paused);
  const result = room.match?.result;
  const seated = room.seats.filter(seat => seat.playerId);
  const ready = seated.length >= minPlayers && seated.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const [selection, setSelection] = useState(null);
  const [viewSeat, setViewSeat] = useState('auto');
  const [pending, setPending] = useState(false);
  const requestInFlight = useRef(false);
  const myTurn = active && state?.turn === ownId;
  const canAct = myTurn && connected && !paused && !pending;
  const board = useMemo(() => state?.board ?? previewBoard(seated.map(seat => seat.id)), [state?.board, room.seats]);
  const noMove = useMemo(() => Boolean(myTurn && state && !state.jumping && !hasLegalMove(board, ownId)), [myTurn, state, board, ownId]);
  const opposite = ownId ? campNames[(campNames.indexOf(ownId) + 3) % campNames.length] : null;
  const suggestedBotSeat = room.seats.find(seat => seat.id === opposite && !seat.playerId) ?? room.seats.find(seat => !seat.playerId);
  const rotation = viewRotation(viewSeat === 'auto' ? ownId : viewSeat);
  const screenSeats = seatsForView(rotation).map(({ slot, seat }) => ({ slot, seat: room.seats.find(item => item.id === seat) }));
  const selected = myTurn && state
    ? state.jumping ? state.last : selection?.id === state.id && selection.version === state.version && state.board[selection.from] === ownId ? selection.from : null
    : null;
  const { steps, jumps } = canAct ? targetsFor(state, selected) : noTargets;
  const canEndJump = Boolean(myTurn && state?.jumping);
  const turnMember = room.members.find(member => member.id === room.seats.find(seat => seat.id === state?.turn)?.playerId);
  const activeTitle = !connected ? '正在重连' : paused ? '等待玩家重连' : myTurn ? state.jumping ? '继续连跳' : '轮到你了'
    : turnMember?.bot ? `${label(state.turn)} · ${turnMember.name}${state.jumping ? '连跳中' : '行棋中'}` : `等待 ${turnMember?.name ?? label(state?.turn)}`;
  const status = result ? (result.winner === ownId ? '你赢了' : result.winnerName ? `${result.winnerName} 获胜` : '对局结束')
    : active ? activeTitle : '等待开局';
  const detail = result ? result.forfeit ? `${result.forfeit.playerName} · ${result.forfeit.cause === 'left' ? '退出房间' : result.forfeit.cause === 'timedOut' ? '断线' : '认输'}`
    : result.reason === 'win' ? '对局结束' : '本局已结束'
    : active ? paused || !connected ? '座位已保留，恢复连接后继续' : `${state.moves} 步 · ${state.players.length} 人对局${state.jumping ? ` · 已连跳 ${state.jumpCount ?? 1} 次` : ''}`
    : `${seated.length}/6 人就座 · 至少 2 人开局`;
  const hint = active ? !connected || paused ? '连接恢复前不可行棋' : myTurn
    ? state.jumping ? '选择下一跳，或结束本回合' : noMove ? '没有合法落点，可跳过本回合' : selected != null ? '选择棋盘上的可落点' : '选择一枚己方棋子'
    : '其他玩家行棋中'
    : result ? '房主可以开启下一局' : host && suggestedBotSeat ? '添加机器人或邀请好友' : '选择阵营，邀请好友一起下棋';

  async function move(payload) {
    if (!canAct || requestInFlight.current) return;
    requestInFlight.current = true;
    setPending(true);
    try {
      if (await send('match:play', { ...payload, id: state.id, version: state.version })) setSelection(null);
    } finally {
      requestInFlight.current = false;
      setPending(false);
    }
  }

  function handleCell(index) {
    if (!canAct || requestInFlight.current) return;
    if (steps.includes(index) || jumps.includes(index)) {
      void move({ type: 'move', from: selected, to: index, continueJump: jumps.includes(index) });
    } else if (!state.jumping && board[index] === ownId) {
      setSelection(selected === index ? null : { id: state.id, version: state.version, from: index });
    }
  }

  return <section className="checkers-panel play-panel" aria-label="跳棋对局">
    <header className="checkers-status">
      <div className={`checkers-status-copy${myTurn && !paused && connected ? ' is-my-turn' : ''}`} aria-live="polite">
        <span className="checkers-status-dot" />
        <div><strong>{status}</strong><span>{detail}</span></div>
      </div>
      <div className="checkers-actions">
        {!active && host && <button className="button button-primary checkers-start" disabled={!connected || !ready || pending}
          onClick={() => send('match:start')}><Play size={16} />{result ? '再来一局' : '开始游戏'}</button>}
        <label className="checkers-view-select" title="棋盘视角">
          <RotateCcw size={15} aria-hidden="true" />
          <select aria-label="棋盘视角" value={viewSeat} onChange={event => setViewSeat(event.target.value)}>
            <option value="auto">{ownId ? '我的视角' : '默认视角'}</option>
            <option value="fixed">固定视角</option>
            {seats.map(seat => <option key={seat.id} value={seat.id}>{seat.label}视角</option>)}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>
        {active && own && <button className="icon-button checkers-forfeit" disabled={!connected || pending}
          title="认输" aria-label="认输" onClick={() => confirm({ title: '确定认输？', text: '这局将结束。', label: '认输', action: () => send('match:forfeit') })}><Flag size={18} /></button>}
        {fullscreen?.isFullscreen && <button className="icon-button checkers-exit-fullscreen" aria-label="退出全屏" onClick={fullscreen.toggleFullscreen}>
          <Minimize2 size={16} />退出全屏
        </button>}
      </div>
    </header>
    <div className="checkers-table">
      <div className="checkers-board-wrap">
        <CheckersBoard {...{ board, rotation, selected, steps, jumps, canAct }} jumping={Boolean(state?.jumping)}
          own={ownId} path={state?.lastPath ?? []} moveKey={state ? state.id + ':' + state.moves : ''} onCell={handleCell} />
      </div>
      {screenSeats.filter(item => item.seat).map(({ slot, seat }) => <PlayerCard key={seat.id} {...{ slot, seat, room, board, active, connected, send }}
        member={room.members.find(member => member.id === seat.playerId)} turn={state?.turn} />)}
    </div>
    <footer className="checkers-footer">
      <div className="checkers-hint">
        <span>{hint}</span>
        {selected != null && canAct && !state.jumping && <div className="checkers-legend">
          <span><i className="checkers-step-key" />移动</span><span><i className="checkers-jump-key">⌃</i>跳跃</span>
        </div>}
      </div>
      <div className="checkers-footer-actions">
        {canEndJump && <button className="button button-primary checkers-end-jump" disabled={!canAct} onClick={() => move({ type: 'end-jump' })}>
          <Check size={17} />结束连跳
        </button>}
        {noMove && <button className="button button-primary checkers-end-jump" disabled={!canAct} onClick={() => move({ type: 'pass' })}>
          <Check size={17} />跳过回合
        </button>}
        {!active && host && onAddBot && suggestedBotSeat && <button type="button" className="button button-outline checkers-add-bot"
          disabled={!connected} title={`添加${suggestedBotSeat.label}机器人`} aria-label={`添加${suggestedBotSeat.label}机器人`}
          onClick={() => onAddBot(suggestedBotSeat.id)}><Bot size={16} />机器人</button>}
        {!active && !result && <button className="icon-button" disabled={!connected || inviting} aria-label="邀请好友"
          title="邀请好友" onClick={invite}><Link2 size={19} /></button>}
        {openChat && !fullscreen?.isFullscreen && <button className="icon-button checkers-mobile-chat-launch" aria-label="打开聊天"
          onClick={openChat}><MessageCircle size={20} />{unread > 0 && <b>{Math.min(unread, 99)}</b>}</button>}
      </div>
    </footer>
  </section>;
}
