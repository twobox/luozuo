import { useState } from 'react';
import { Clock3, Flag, Hash, Play, RotateCcw, Trophy, Users, Minimize2 } from 'lucide-react';
import { MatchPlayers } from './MatchPlayers.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import { roomPlayerLabel, roomSeatLabel } from '../../src/playerLabel.js';
import './number-games.css';

const resultDetails = {
  correct: '猜中了目标数字',
  forfeit: '对手认输',
};

function hintLabel(hint) {
  if (hint === 'higher') return '再大一些';
  if (hint === 'lower') return '再小一些';
  return '猜中了';
}

export function GuessNumberView({ room, connected, send, confirm, fullscreen }) {
  const { match } = room;
  const state = match?.state;
  const ownSeat = room.seats.find(seat => seat.playerId === room.selfId);
  const host = room.hostId === room.selfId;
  const active = Boolean(match && !match.result);
  const canStart = room.seats.every(seat => room.members.some(member => member.id === seat.playerId && member.online));
  const myTurn = active && ownSeat && state.lastSeat !== ownSeat.id;
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const result = match?.result;

  async function submit(event) {
    event.preventDefault();
    if (pending || !state || !myTurn) return;
    setPending(true);
    try {
      const ok = await send('match:play', { type: 'guess', value: Number(value), id: state.id, version: state.version, turnId: match.clock?.id });
      if (ok) setValue('');
    } finally { setPending(false); }
  }

  let status = canStart ? (host ? '玩家已就绪' : '等待房主开局') : '等待玩家入座';
  const configuredMin = room.settings?.min ?? 1;
  const configuredMax = room.settings?.max ?? 100;
  let detail = `多人抢答 ${configuredMin} 到 ${configuredMax} 的整数，猜中目标即可获胜。`;
  let Icon = Users;
  if (result) {
    const summary = describeMatchResult(match, room.selfId, reason => resultDetails[reason] ?? '本局结束',
      (id, fallback) => roomPlayerLabel(room, id, fallback));
    status = summary.title;
    detail = summary.detail + ' · 目标数字 ' + result.target;
    Icon = summary.outcome === 'win' ? Trophy : Flag;
  } else if (active) {
    status = match.paused ? '等待玩家重连' : myTurn ? '可以抢答' : '等待其他玩家先猜';
    detail = match.paused ? '棋局已暂停，玩家回来后继续。' : `当前范围 ${state.min}–${state.max} · 不能连续猜两次`;
    Icon = Clock3;
  }

  return (
    <section className="play-panel number-panel guess-number-panel" aria-label="猜数字对局">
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
      <div className="number-content">
        <div className="number-range"><span>当前范围</span><strong>{state ? state.min + ' – ' + state.max : configuredMin + ' – ' + configuredMax}</strong></div>
        {active && ownSeat && myTurn && <form className="number-form" onSubmit={submit}>
          <label htmlFor="guess-value">输入你的猜测</label>
          <div><input id="guess-value" type="number" min={state.min} max={state.max} value={value}
            onChange={event => setValue(event.target.value)} placeholder={state.min + '–' + state.max} autoComplete="off" required />
            <button className="button button-primary" disabled={pending || !value}><Hash size={17} />猜</button></div>
        </form>}
        {!active && host && <button className="button button-primary number-start" disabled={!connected || !canStart || pending}
          onClick={async () => { setPending(true); try { await send('match:start'); } finally { setPending(false); } }}>
          {result ? <RotateCcw size={17} /> : <Play size={17} />}{result ? '再来一局' : '开始游戏'}
        </button>}
        {active && !ownSeat && <p className="number-observing">观战中，可以查看双方的猜测记录。</p>}
        <ol className="guess-history" aria-label="猜测记录">
          {state?.guesses.map((guess, index) => <li key={index} className={guess.seat === ownSeat?.id ? 'own' : ''}>
            <span>{roomSeatLabel(room, guess.seat, '玩家')} 猜了 <strong>{guess.value}</strong></span>
            <b className={'guess-hint ' + guess.hint}>{hintLabel(guess.hint)}</b>
          </li>)}
        </ol>
      </div>
    </section>
  );
}
