import { useEffect, useRef, useState } from 'react';
import { Clock3, Crown, Spade, Trophy, RotateCcw, ArrowLeft } from 'lucide-react';
import { Avatar } from './RoomUI.jsx';
import { cardFace, rankLabel } from './cards.js';
import { playedCards } from './presentation.js';
import { playCardSelectSound, playCountdownBeep } from '../../src/gameAudio.js';

export function Card({ card, asRank, selected, onSelect, onDragStart, disabled, mini = false }) {
  if (card === undefined || card === null) return <span className="pdk-card pdk-back" aria-hidden="true" />;
  const { face, suit, label, red, wild } = cardFace(card);
  const assignment = asRank !== undefined ? rankLabel(asRank) : null;
  const classes = 'pdk-card' + (assignment ? ' pdk-assigned' : '') + (mini ? ' pdk-mini' : '') + (red ? ' pdk-red' : '')
    + (wild ? ' pdk-wild' : '') + (selected ? ' pdk-selected' : '');
  const content = <>
    <span className="pdk-corner" aria-hidden="true"><strong>{face}</strong><span>{suit}</span></span>
    {!mini && !assignment && <span className="pdk-card-art" aria-hidden="true">{wild ? <Spade size="1em" /> : suit}</span>}
    {assignment ? <span className="pdk-wild-assignment" aria-hidden="true">代{assignment}</span> : wild && !mini && <span className="pdk-wild-tag" aria-hidden="true">癞</span>}
  </>;
  if (!onSelect) return <span className={classes} data-played-card={card} role="img" aria-label={label + (assignment ? "，代 " + assignment : "")}>{content}</span>;
  return <button type="button" data-card={card} className={classes}
    aria-label={label + (wild ? '（癞子）' : '')} aria-pressed={selected} disabled={disabled}
    onPointerDown={event => {
      if (!disabled && (event.pointerType !== 'mouse' || event.button === 0)) onDragStart(card, event);
    }}
    onClick={event => { if (event.detail === 0) onSelect(card); }}>
    <span className="pdk-hand-face">{content}</span>
  </button>;
}

export function CardRow({ cards, combo, mini = false, className = '', label }) {
  return <div className={'pdk-card-row ' + className} role={label ? 'group' : undefined} aria-label={label}
    data-count={cards.length} style={{ '--card-count': cards.length }}>
    {playedCards(cards, combo).map(({card, asRank}) => <Card key={card} card={card} asRank={asRank} mini={mini} />)}
  </div>;
}

export function HandCards({ cards, chosen, onSelect, onReplaceSelected, disabled }) {
  const drag = useRef(null);
  const container = useRef(null);
  useEffect(() => {
    function endDrag(event) {
      if (!drag.current || event.pointerId !== drag.current.pointerId) return;
      drag.current = null;
      if (container.current?.hasPointerCapture(event.pointerId)) {
        try { container.current.releasePointerCapture(event.pointerId); } catch { /* already released */ }
      }
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);
  function applySweep(index) {
    const current = drag.current;
    if (!current || current.lastIndex === index) return;
    current.lastIndex = index;
    const next = new Set(current.base);
    for (let i = Math.min(current.start, index); i <= Math.max(current.start, index); i++) {
      if (current.mode) next.add(cards[i]); else next.delete(cards[i]);
    }
    const selected = cards.filter(card => next.has(card));
    if (selected.length !== current.count) {
      playCardSelectSound(selected.length > current.count);
      current.count = selected.length;
    }
    onReplaceSelected(selected);
  }
  function startDrag(card, event) {
    const start = cards.indexOf(card);
    if (start < 0 || !event.isPrimary || drag.current) return;
    const slots = [...container.current.querySelectorAll('[data-card]')].map(node => node.getBoundingClientRect());
    drag.current = { start, lastIndex: -1, mode: !chosen.includes(card), base: new Set(chosen), count: chosen.length, slots, pointerId: event.pointerId, cardsKey: cards.join(',') };
    // Capture the real pointer so a touch sweep continues even as a card rises.
    try { container.current?.setPointerCapture(event.pointerId); } catch { /* pointer already released */ }
    applySweep(start);
  }
  function moveDrag(event) {
    if (!drag.current || disabled || drag.current.pointerId !== event.pointerId) return;
    if (drag.current.cardsKey !== cards.join(',')) { drag.current = null; return; }
    const { slots } = drag.current;
    // Use the original slots, including the small gaps. Raised faces and card
    // animation never change the underlying gesture's coordinates.
    const first = slots[0], last = slots.at(-1);
    if (!first || event.clientY < first.top - 24 || event.clientY > first.bottom + 20) return;
    if (event.clientX < first.left - 14 || event.clientX > last.right + 14) return;
    const index = slots.reduce((best, r, i) => Math.abs(event.clientX - (r.left + r.right) / 2) <
      Math.abs(event.clientX - (slots[best].left + slots[best].right) / 2) ? i : best, 0);
    applySweep(index);
  }
  return <div ref={container} className="pdk-hand pdk-card-row" role="group" aria-label="你的手牌"
    data-count={cards.length} style={{ '--card-count': cards.length }} onPointerMove={moveDrag} onLostPointerCapture={event => {
      if (drag.current?.pointerId === event.pointerId) drag.current = null;
    }}>
    {cards.map(card => <Card key={card} card={card} selected={chosen.includes(card)} onSelect={onSelect}
      onDragStart={startDrag} disabled={disabled} />)}
  </div>;
}

export function TurnClock({ remaining, running, beepOnLow = false }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(remaining / 1000));
  const lastBeep = useRef(null);
  useEffect(() => {
    const end = performance.now() + remaining;
    function tick() { setSeconds(Math.ceil(Math.max(0, running ? end - performance.now() : remaining) / 1000)); }
    tick();
    if (!running) return;
    const timer = setInterval(tick, 150);
    return () => clearInterval(timer);
  }, [remaining, running]);
  useEffect(() => {
    if (running && beepOnLow && seconds > 0 && seconds <= 3 && lastBeep.current !== seconds) {
      lastBeep.current = seconds;
      playCountdownBeep(seconds);
    }
  }, [seconds, running, beepOnLow]);
  return <span className={'pdk-timer' + (running && seconds <= 5 ? ' pdk-timer-urgent' : '')}
    role="timer" aria-label={'剩余 ' + seconds + ' 秒'}><Clock3 size={12} aria-hidden="true" />{seconds}s</span>;
}

export function LastAction({ action, drawing, drawCard, completed, label }) {
  return <div className={'pdk-last-action' + (action?.type === 'play' ? ' pdk-last-play' : action?.type === 'pass' ? ' pdk-last-pass' : '') + (completed ? ' pdk-completed' : '')} aria-label={label}>
    {drawing ? (drawCard === undefined ? <span className="pdk-action-empty">待抽牌</span>
      : <CardRow cards={[drawCard]} mini className="pdk-seat-cards" />)
      : action?.type === 'play' ? <CardRow cards={action.cards} combo={action.combo} mini className="pdk-seat-cards" label={action.combo?.label} />
        : action?.type === 'pass' ? <span className="pdk-pass-tag">不出</span>
          : <span className="pdk-action-empty">—</span>}
  </div>;
}

export function OpponentSeat({ seat, state, action, completed, totalScore, isTurn, clock, clockRunning, position, drawing, active, managed, disconnected }) {
  const { id, label, member } = seat;
  const count = state?.counts?.[id];
  const score = typeof totalScore === 'number' ? totalScore : 0;
  const scoreText = '累计 ' + (score > 0 ? '+' : '') + score;
  const banker = state?.banker === id;
  const ownsTarget = active && !drawing && (state?.trick?.seat === id || (!state?.trick && completed && state?.tableDisplay?.completed?.trick?.seat === id));
  return <article className={'pdk-seat' + (ownsTarget ? ' pdk-owns-target' : '') + (isTurn ? ' pdk-acting' : '') + (count === 1 && !drawing ? ' pdk-one-card' : '') + (action?.type === 'pass' && !ownsTarget ? ' pdk-passed' : '')}
    data-seat={id} data-place={position} aria-current={isTurn || undefined} aria-label={label + (member?.name ? ' ' + member.name : '')}>
    <div className="pdk-seat-head">
      {member ? <Avatar member={member} managed={managed} disconnected={disconnected}/> : <span className="pdk-empty-avatar"><Spade size={15} /></span>}
      <div className="pdk-seat-meta">
        <strong title={member?.name}><span className="pdk-seat-number">{label.replace('号位','号')}</span><span className="pdk-seat-name">{member?.name ?? '空座位'}</span> {banker && <Crown size={12} className="pdk-crown" aria-label="庄家" />}</strong>
        <small className="pdk-seat-score" title={scoreText + (member && !member.online ? ' · 离线' : '')}>
          <span className="pdk-score-value" data-sign={score > 0 ? 'positive' : score < 0 ? 'negative' : 'zero'}>{scoreText}</span>
          {member && !member.online && <span className="pdk-seat-offline"> · 离线</span>}
        </small>
      </div>
      {count !== undefined && !drawing && <div className="pdk-seat-count">
        <strong className="pdk-count">{count}<small>张</small></strong>
        {count === 1 && <span className="pdk-last-one">报单</span>}
      </div>}
    </div>
    <span className="pdk-draw-indicator pdk-card pdk-back" aria-hidden="true"><Spade size={14}/></span>
    <div className="pdk-seat-status">
      {isTurn && clock ? <TurnClock key={clock.id} remaining={clock.remaining} running={clockRunning} />
        : ownsTarget ? <span className="pdk-leading">出牌</span> : <span aria-hidden="true">&nbsp;</span>}
    </div>
    <LastAction action={action} drawing={drawing} drawCard={state?.draws?.[id]} completed={completed} label={label + '本轮操作'} />
  </article>;
}

const forfeitLabels = { left: '离开房间', timedOut: '断线超时', resigned: '认输' };
export function Settlement({ result, state, room, seats, nameBySeat, base, multiplier, host, allReady, connected, pending, onRematch, onRoom, immersive }) {
  return <section className="pdk-settlement" aria-label="本局结算">
    <div className="pdk-result-header">
      <Trophy size={30} aria-hidden="true" />
      <h2>{result.winnerId === room.selfId ? '你赢了！' : result.winner ? nameBySeat(result.winner, result.winnerName) + ' 获胜' : '本局结束'}</h2>
      <p>{result.forfeit ? result.forfeit.playerName + ' ' + (forfeitLabels[result.forfeit.cause] ?? '提前结束') : '底分 ' + base + ' · ' + multiplier + ' 倍'}</p>
    </div>
    <div className="pdk-score-scroll">
      <div className="pdk-score-heading"><span>玩家 / 剩余手牌</span><span>本局</span><span>累计</span></div>
      <ul className="pdk-scores" aria-label="本局得分">
        {seats.map(seat => {
          const score = result.scores?.[seat.id] ?? 0;
          const total = room.scores?.[seat.playerId ?? seat.member?.id] ?? 0;
          const cards = state?.remainingHands?.[seat.id] ?? [];
          return <li key={seat.id}>
            <div className="pdk-score-player">
              <div className="pdk-score-name"><Avatar member={seat.member} name={nameBySeat(seat.id)}/>{state?.banker === seat.id && <Crown size={13} className="pdk-crown" />}{nameBySeat(seat.id)}
                {(seat.playerId ?? seat.member?.id) === room.selfId && <small>你</small>} <small>{state?.phase === 'draw' ? '未发牌' : cards.length ? '剩 ' + cards.length + ' 张' : '已出完'}</small></div>
              {cards.length > 0 && <CardRow cards={cards} mini className="pdk-score-cards" label={nameBySeat(seat.id) + '剩余手牌'} />}
            </div>
            <strong className={score > 0 ? 'pdk-positive' : score < 0 ? 'pdk-negative' : ''}>{score > 0 ? '+' : ''}{score}</strong>
            <strong className={total > 0 ? 'pdk-positive' : total < 0 ? 'pdk-negative' : ''}>{total > 0 ? '+' : ''}{total}</strong>
          </li>;
        })}
      </ul>
    </div>
    <div className="pdk-result-actions">
      {immersive && <button type="button" className="button pdk-secondary" onClick={onRoom}><ArrowLeft size={16} /> 返回房间</button>}
      {host ? <button type="button" className="button pdk-primary" disabled={!connected || !allReady || pending} onClick={onRematch}><RotateCcw size={16}/> 再来一局</button>
        : <span className="pdk-rematch-hint">等待房主开始下一局</span>}
    </div>
  </section>;
}
