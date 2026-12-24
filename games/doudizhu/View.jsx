import { useEffect, useRef, useState } from 'react';
import { Check, CircleHelp, Clock3, Crown, Flag, Lightbulb, Music, RotateCcw, Spade, Trophy, Undo2, Volume2, VolumeX, X, Minimize2 } from 'lucide-react';
import { Avatar } from './RoomUI.jsx';
import { Dialog } from '../../src/components/Common.jsx';
import { FloatingSoundControl } from './FloatingSoundControl.jsx';
import { playCardSelectSound, playCountdownBeep, playTurnSwitchSound } from '../../src/gameAudio.js';
import { seatPlayerLabel } from '../../src/playerLabel.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { useGameSound } from '../../src/useGameSound.js';
import { cardFace, classify, combinationNames, suggestPlays } from './cards.js';
import { cardNotes, doudizhuActionNotes, doudizhuActionSpeech } from './sounds.js';
import './doudizhu.css';

const roleName = (state, seat) => state.landlord === seat ? '地主' : '农民';
const sideName = side => side === 'landlord' ? '地主' : '农民';
const undoNotices = {
  accept: '已悔棋',
  decline: '悔棋请求被拒绝',
  cancel: '悔棋请求已撤回',
  expired: '悔棋请求已超时',
  surrender_decline: '队友拒绝了投降，继续战斗！',
  surrender_cancel: '已撤回投降请求',
};

function Card({ card, selected, onSelect, onDragStart, disabled, dealOffset }) {
  const style = dealOffset !== undefined ? { '--deal-offset': dealOffset } : undefined;
  if (card === undefined) return <span className="dd-card dd-back" style={style} aria-hidden="true" />;
  const { face, suit, label, red } = cardFace(card);
  const classes = 'dd-card' + (red ? ' dd-red' : '') + (card >= 52 ? ' dd-joker' : '');
  const content = <span className="dd-card-corner" aria-hidden="true">
    <strong>{face}</strong><span>{suit}</span>
  </span>;
  if (!onSelect) return <span className={classes} style={style} role="img" aria-label={label}>{content}</span>;
  return (
    <button type="button" data-card={card} style={style} className={classes + (selected ? ' dd-selected' : '')}
      aria-label={label} aria-pressed={selected} disabled={disabled}
      onPointerDown={event => {
        if (disabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
        event.preventDefault();
        onDragStart?.(card, event);
      }}
      onClick={event => {
        if (event.detail === 0) onSelect(card);
      }}>{content}</button>
  );
}

function CardRows({ cards, label, className = 'dd-cards', chosen = [], onSelect, onReplaceSelected, disabled }) {
  const drag = useRef(null);
  const containerRef = useRef(null);
  const split = cards.length > 10 ? Math.ceil(cards.length / 2) : cards.length;
  const rows = [cards.slice(0, split), cards.slice(split)].filter(row => row.length);

  useEffect(() => {
    function endDrag() { drag.current = null; }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  function applySweep(endIndex) {
    const state = drag.current;
    if (!state || state.lastIndex === endIndex) return;
    state.lastIndex = endIndex;
    const lo = Math.min(state.startIndex, endIndex);
    const hi = Math.max(state.startIndex, endIndex);
    const next = new Set(state.baseSet);
    for (let i = lo; i <= hi; i += 1) {
      const c = cards[i];
      if (state.mode) next.add(c);
      else next.delete(c);
    }
    const nextArr = cards.filter(c => next.has(c));
    if (nextArr.length !== state.lastCount) {
      playCardSelectSound(nextArr.length > state.lastCount);
      state.lastCount = nextArr.length;
    }
    onReplaceSelected?.(nextArr);
  }

  function startDrag(card, event) {
    const startIndex = cards.indexOf(card);
    if (startIndex < 0) return;
    const mode = !chosen.includes(card);
    const baseSet = new Set(chosen);
    drag.current = { startIndex, lastIndex: -1, mode, baseSet, lastCount: chosen.length };
    try { containerRef.current?.setPointerCapture?.(event.pointerId); } catch { /* ignore */ }
    applySweep(startIndex);
  }

  function moveDrag(event) {
    if (!drag.current || disabled) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-card]');
    if (!hit) return;
    const card = Number(hit.dataset.card);
    const idx = cards.indexOf(card);
    if (idx >= 0) applySweep(idx);
  }

  return (
    <div ref={containerRef} className={className} role="group" aria-label={label} style={{ '--cards': cards.length }}
      onPointerMove={onReplaceSelected ? moveDrag : undefined}>
      {rows.map((row, index) => {
        const rowOffset = index === 0 ? 0 : split;
        const center = (cards.length - 1) / 2;
        return <div className="dd-card-row" key={index} style={{ '--cards': row.length }}>
          {row.map((card, offset) => <Card key={card ?? 'back-' + offset} card={card}
            dealOffset={Number(((rowOffset + offset) - center).toFixed(2))}
            selected={chosen.includes(card)} onDragStart={onReplaceSelected ? startDrag : undefined}
            {...{ onSelect, disabled }} />)}
        </div>;
      })}
    </div>
  );
}

function TurnClock({ remaining, running, beepOnLow = false }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(remaining / 1000));
  const lastBeepRef = useRef(null);

  useEffect(() => {
    lastBeepRef.current = null;
    const end = performance.now() + remaining;
    function tick() {
      const next = Math.ceil(Math.max(0, running ? end - performance.now() : remaining) / 1000);
      setSeconds(next);
    }
    tick();
    if (!running) return undefined;
    const timer = setInterval(tick, 150);
    return () => clearInterval(timer);
  }, [remaining, running]);

  useEffect(() => {
    if (!running || !beepOnLow) return;
    if (seconds > 0 && seconds <= 3 && lastBeepRef.current !== seconds) {
      lastBeepRef.current = seconds;
      playCountdownBeep(seconds);
    }
  }, [seconds, running, beepOnLow]);

  return (
    <span className={'dd-timer' + (running && seconds <= 3 ? ' dd-timer-urgent' : running && seconds <= 5 ? ' dd-timer-low' : '')}
      role="timer" aria-label={'剩余 ' + seconds + ' 秒'}>
      <Clock3 size={13} aria-hidden="true" />{seconds}s
    </span>
  );
}

function Seat({ seat, state, turn, self, totalScore, showReady, clock, clockRunning, turnId }) {
  const { id, label, member, ready } = seat;
  const name = member?.name;
  const nameTitle = member?.bot ? `${name} · 机器人 · ${member.botDifficultyName}` : name;
  const acting = turn === id;
  const landlord = state?.landlord === id;
  const bid = state?.bids[id];
  let action = bid === undefined ? null : bid ? '叫 ' + bid + ' 分' : '不叫';
  if (state?.phase === 'play') action = null;
  if (showReady && member) action = ready ? '已准备' : '未准备';

  return (
    <div className={'dd-seat' + (acting ? ' dd-acting' : '') + (!name ? ' dd-vacant' : '') + (self ? ' dd-self' : '')}
      aria-current={acting || undefined}>
      <div className="dd-seat-id">
        {name ? <Avatar member={member} /> : <span className="dd-empty-avatar" aria-hidden="true"><Spade size={16} /></span>}
        <div className="dd-seat-info">
          <strong title={nameTitle}>
            {name ?? '空座位'}{self && <small>你</small>}
            {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
          </strong>
          <span className="dd-seat-role">
            {landlord && <Crown size={12} aria-hidden="true" />}
            {state?.landlord ? roleName(state, id) : label}
            {typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}
            {member && !member.online ? ' · 离线' : ''}
          </span>
        </div>
        {acting && clock && (
          <TurnClock key={turnId} remaining={clock.remaining} running={clockRunning} beepOnLow />
        )}
        {state && <span className={'dd-count' + (state.counts[id] === 1 ? ' dd-last-card' : '')}
          aria-label={'剩 ' + state.counts[id] + ' 张牌'}>{state.counts[id]}<small>张</small></span>}
      </div>
      {action && <span className={'dd-seat-action' + (showReady && ready ? ' dd-seat-ready' : '')}>{action}</span>}
    </div>
  );
}

function SeatPlayed({ action, align = 'center' }) {
  if (!action) return null;
  if (action.type === 'pass') {
    return <div className={`dd-seat-played dd-played-${align}`}><span className="dd-pass-bubble">不出</span></div>;
  }
  if (action.type === 'play' && action.cards?.length) {
    return (
      <div className={`dd-seat-played dd-played-${align}`}>
        <CardRows cards={action.cards} className="dd-cards dd-played-cards" label="已打出的牌" />
      </div>
    );
  }
  return null;
}

function Rules({ onClose }) {
  return (
    <Dialog title="斗地主玩法" icon={Spade} onClose={onClose}>
      <ol className="guide-list">
        <li><strong>叫分定地主</strong><span>每人发 17 张。轮到你时可以不叫，或报出高于当前叫分的 1–3 分。叫 3 分即成为地主，否则一轮后分数最高者拿底牌并先出。都不叫就重新发牌。</span></li>
        <li><strong>出牌与跟牌</strong><span>领出可以打任意有效牌型。跟牌须用同牌型、同张数且点数更大的牌，或用炸弹、王炸。连续两人不出后，由最后出牌的人重新领出。</span></li>
        <li><strong>认输规则</strong><span>地主可直接认输；两名真人农民认输需两人同时同意投降（队友为机器人时自动同意）。</span></li>
        <li><strong>悔棋</strong><span>打出牌后，下家行动前可以申请撤回。其余两位玩家须在 15 秒内同意，牌会回到你的手中，由你重新出牌。</span></li>
        <li><strong>牌型</strong><span>单张、对子、三张、三带一、三带二、顺子（至少五张）、连对（至少三对）、飞机（至少两组连续三张，可带等量单牌或不同点数的对子）、四带两单、四带两对。四张同点是炸弹，两张王是王炸。</span></li>
        <li><strong>获胜与记分</strong><span>地主出完地主赢，任一农民出完则两位农民同赢。叫分为底分，炸弹和王炸每打一次翻倍；春天/反春再翻倍。</span></li>
      </ol>
    </Dialog>
  );
}

function Settlement({ result, state, seats, ownSeat, match, room, ownReady, connected, pending, onToggleReady }) {
  const { winningSide, forfeit, scores, multiplier, spring } = result;
  const ownRole = ownSeat && (state.landlord === ownSeat.id ? 'landlord' : 'farmers');
  const ending = { left: '离开房间', timedOut: '重连超时', resigned: '认输' };
  return (
    <div className="dd-settlement">
      <div className="dd-result-title">
        <Trophy size={24} aria-hidden="true" />
        <h2>{winningSide ? sideName(winningSide) + '获胜' : '本局结束'}</h2>
        {ownRole && winningSide && <span>{ownRole === winningSide ? '胜利' : '落败'}</span>}
      </div>
      {forfeit && <p>{forfeit.playerName} · {ending[forfeit.cause]}{!winningSide && ' · 本局不计分'}</p>}
      {scores && <>
        <p>底分 {state.highest.points} · {multiplier} 倍{state.bombs > 0 && ' · 炸弹 ' + state.bombs + ' 次'}
          {spring && (spring === 'spring' ? ' · 春天' : ' · 反春')}</p>
        <ul className="dd-scores" aria-label="本局得分">
          {seats.map((seat, index) => {
            const id = match.players[index];
            const member = seats[index]?.member;
            const name = member ? seatPlayerLabel(seats[index]) : (forfeit?.playerId === id ? forfeit.playerName : '已离房');
            const score = scores[seat.id];
            const total = room.scores?.[id];
            return <li key={seat.id}><span title={name}>{name}</span><small>{roleName(state, seat.id)}{typeof total === 'number' ? ` · 累计 ${total > 0 ? '+' : ''}${total}` : ''}</small>
              <strong className={score > 0 ? 'dd-positive' : ''}>{score > 0 ? '+' : ''}{score}</strong></li>;
          })}
        </ul>
      </>}
      {ownSeat && (
        <button
          type="button"
          className={'button dd-start ' + (ownReady ? 'dd-secondary' : 'dd-primary')}
          disabled={!connected || pending}
          onClick={onToggleReady}
        >
          {ownReady ? <X size={17} /> : <RotateCcw size={17} />}
          {ownReady ? '取消准备' : '准备下一局'}
        </button>
      )}
    </div>
  );
}

function UndoActions({ offer, seat, disabled, act }) {
  if (offer.from === seat) {
    return <button type="button" className="button dd-secondary" disabled={disabled}
      onClick={() => act('cancel')}>撤回申请</button>;
  }
  if (offer.accepted.includes(seat)) return <span className="dd-undo-note" role="status">已同意，等待另一位玩家</span>;
  return <>
    <button type="button" className="button dd-secondary" disabled={disabled} onClick={() => act('decline')}>拒绝</button>
    <button type="button" className="button dd-primary" disabled={disabled} onClick={() => act('accept')}>同意悔棋</button>
  </>;
}

export function DoudizhuView({ room, connected, send, confirm, invite, fullscreen }) {
  const { match } = room;
  const state = match?.state;
  const memberFor = id => room.members.find(member => member.id === id);
  const seats = room.seats.map((seat, index) => ({ ...seat, member: memberFor(match ? match.players[index] : seat.playerId) }));
  const ownIndex = match ? match.players.indexOf(room.selfId) : seats.findIndex(seat => seat.playerId === room.selfId);
  const ownSeat = seats[ownIndex];
  const otherSeats = ownSeat ? [seats[(ownIndex + 2) % 3], seats[(ownIndex + 1) % 3]] : seats;
  function nameBySeat(seatId, fallback) {
    if (!seatId) return fallback || '';
    const seat = seats.find(item => item.id === seatId);
    if (seat?.member) return seatPlayerLabel(seat);
    return fallback || seat?.label || seatId;
  }
  const active = Boolean(match && !match.result);
  const canStart = room.seats.every(seat => memberFor(seat.playerId)?.online);
  const turn = active ? state.turn : null;
  const myTurn = Boolean(ownSeat && turn === ownSeat.id);
  const bidding = state?.phase === 'bid';
  const available = active && connected && !match.paused;
  const offer = state?.offer;
  const surrender = state?.surrender;
  const sound = useGameSound({
    match, connected, myTurn: available && myTurn && !offer, actionNotes: doudizhuActionNotes,
    actionSpeech: doudizhuActionSpeech,
    won: match?.result?.scores?.[ownSeat?.id] > 0, previewNotes: cardNotes,
  });
  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [selection, setSelection] = useState({ turnId: null, cards: [] });
  const [hint, setHint] = useState({ turnId: null, index: -1 });
  const dealSig = active ? `${match.players.join(',')}:${state.deal}` : null;
  const turnId = match?.clock?.id;
  const hand = state?.hand ?? [];
  const chosen = turnId === selection.turnId ? selection.cards : [];
  const target = state?.trick?.combo;
  const multiplier = match?.result?.multiplier ?? 2 ** (state?.bombs ?? 0);
  const { combo, allowed } = classify(chosen, target);
  const suggestions = available && myTurn && !bidding && !offer ? suggestPlays(hand, target) : [];
  const turnName = nameBySeat(turn);
  const enabled = available && myTurn && !pending && !offer;
  const canUndo = available && !pending && !offer && Boolean(ownSeat && state.undoFrom === ownSeat.id);

  // 切换回合提示音（非自己回合也给温和错峰提示，与出牌播报拉开 720ms 间隔）
  const prevTurnRef = useRef(null);
  useEffect(() => {
    if (!available || !turn) {
      prevTurnRef.current = null;
      return;
    }
    if (prevTurnRef.current && prevTurnRef.current !== turn && turn !== ownSeat?.id) {
      playTurnSwitchSound(0.72);
    }
    prevTurnRef.current = turn;
  }, [available, turn, ownSeat?.id]);

  // 吃不起牌时随机 3-5 秒自动选择不要
  const cannotBeat = Boolean(enabled && !bidding && target && suggestions.length === 0 && !surrender);
  const actRef = useRef(null);
  useEffect(() => {
    if (!cannotBeat || !turnId) return undefined;
    const waitMs = 3000 + Math.floor(Math.random() * 2001);
    const timer = setTimeout(() => {
      void actRef.current?.('pass');
    }, waitMs);
    return () => clearTimeout(timer);
  }, [cannotBeat, turnId]);

  const readyCount = room.seats.filter(seat => seat.playerId && seat.ready).length;
  const ownReady = Boolean(ownSeat && room.seats[ownIndex]?.ready);

  let status = canStart
    ? (ownSeat ? (ownReady ? `已准备，等待其他玩家（${readyCount}/3）` : `请点击准备（${readyCount}/3）`) : `等待玩家准备（${readyCount}/3）`)
    : `等待玩家入座（${room.seats.filter(seat => seat.playerId).length}/3）`;
  if (active) {
    if (match.paused || !connected) status = '等待玩家重连';
    else if (offer) {
      const from = nameBySeat(offer.from);
      status = offer.from === ownSeat?.id ? '等待其他玩家同意悔棋' : from + ' 申请悔棋';
    } else if (bidding) status = myTurn ? '轮到你叫分' : '等待 ' + turnName + ' 叫分';
    else if (myTurn) status = target ? '轮到你出牌' : '由你领出';
    else status = target ? '等待 ' + turnName + ' 出牌' : '由 ' + turnName + ' 领出';
  }
  let selectionLabel = '';
  if (chosen.length) {
    if (!combo) selectionLabel = '所选牌型不成立';
    else selectionLabel = combinationNames[combo.kind] + (allowed ? '' : ' · 压不过桌面牌');
  } else if (cannotBeat) selectionLabel = '要不起，即将自动不出…';

  async function submit(event, payload) {
    if (pending) return;
    setPending(true);
    try { await send(event, payload); } finally { setPending(false); }
  }

  function act(type, payload) {
    return submit('match:play', { type, turnId, ...payload });
  }
  actRef.current = act;

  function toggleCard(card) {
    setHint({ turnId, index: -1 });
    const willSelect = !chosen.includes(card);
    playCardSelectSound(willSelect);
    setSelection(prev => {
      const current = prev.turnId === turnId ? prev.cards : [];
      return { turnId, cards: current.includes(card) ? current.filter(item => item !== card) : [...current, card] };
    });
  }

  function replaceSelected(nextCards) {
    setHint({ turnId, index: -1 });
    setSelection({ turnId, cards: nextCards });
  }

  function showHint() {
    const index = hint.turnId !== turnId ? 0 : (hint.index + 1) % suggestions.length;
    setHint({ turnId, index });
    setSelection({ turnId, cards: suggestions[index] });
    playCardSelectSound(true);
  }

  const isFarmer = Boolean(state?.landlord && ownSeat && state.landlord !== ownSeat.id);
  const farmerTeammate = isFarmer ? seats.find(s => s.id !== state.landlord && s.id !== ownSeat.id)?.member : null;
  const needsTeammateAgree = Boolean(isFarmer && farmerTeammate && !farmerTeammate.bot);

  const bottomBlock = (
    <div className={'dd-bottom' + (active && !state?.bottom ? ' dd-dealing' : '') + (state?.bottom ? ' dd-bottom-revealed' : '')}>
      <span>地主牌</span>
      <CardRows
        key={dealSig ? `${dealSig}-${state?.bottom ? 'open' : 'closed'}` : 'idle'}
        cards={state?.bottom ?? Array(3).fill(undefined)}
        label={state?.bottom ? '地主底牌' : '三张底牌未公开'}
      />
    </div>
  );

  return (
    <section className="play-panel dd-panel" aria-label="斗地主对局">
      <div className="dd-toolbar">
        <div className="dd-stakes">
          {state?.highest
            ? <span className="dd-stake">{state.highest.points} 分{state.landlord && ' · ' + multiplier + ' 倍'}</span>
            : <span className="dd-stake dd-stake-idle">斗地主</span>}
        </div>
        <div className="dd-tools">
          <FloatingSoundControl bgmLevel={bgm.level} soundLevel={sound.level} onBgmChange={bgm.setLevel} onSoundChange={sound.setLevel} />
          <button className="icon-button" type="button" aria-label="斗地主玩法" title="斗地主玩法" onClick={() => setRulesOpen(true)}><CircleHelp size={19} /></button>
          {active && ownSeat && <button className="icon-button" type="button" disabled={!connected} aria-label="认输" title="认输"
            onClick={() => confirm({
              title: needsTeammateAgree ? '向队友发起投降？' : '确定认输？',
              text: !state.landlord
                ? '本局结束，不计分。'
                : needsTeammateAgree
                  ? '农民认输需要另一位农民同意，双方均同意后判地主获胜。'
                  : '认输后，你所在的一方立即判负。',
              label: needsTeammateAgree ? '发起投降' : '认输',
              action: () => send('match:forfeit'),
            })}><Flag size={17} /></button>}
          {fullscreen?.isFullscreen && (
            <button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏"
              onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>
          )}
        </div>
      </div>

      <div className="dd-table">
        {ownSeat ? (
          <div className="dd-opponents dd-opponents-with-bottom">
            <div className="dd-seat-col dd-col-left">
              <Seat key={otherSeats[0].id} seat={otherSeats[0]} {...{ state, turn, turnId }}
                clock={match?.clock} clockRunning={available}
                showReady={!active} totalScore={otherSeats[0].member ? room.scores?.[otherSeats[0].member.id] : undefined} />
              {active && !bidding && <SeatPlayed action={state?.actions?.[otherSeats[0].id]} align="left" />}
            </div>
            {bottomBlock}
            <div className="dd-seat-col dd-col-right">
              <Seat key={otherSeats[1].id} seat={otherSeats[1]} {...{ state, turn, turnId }}
                clock={match?.clock} clockRunning={available}
                showReady={!active} totalScore={otherSeats[1].member ? room.scores?.[otherSeats[1].member.id] : undefined} />
              {active && !bidding && <SeatPlayed action={state?.actions?.[otherSeats[1].id]} align="right" />}
            </div>
          </div>
        ) : (
          <div className="dd-top-observer">
            {bottomBlock}
            <div className="dd-opponents">{otherSeats.map(seat => (
              <div className="dd-seat-col" key={seat.id}>
                <Seat {...{ seat, state, turn, turnId }} clock={match?.clock} clockRunning={available}
                  showReady={!active} totalScore={seat.member ? room.scores?.[seat.member.id] : undefined} />
                {active && !bidding && <SeatPlayed action={state?.actions?.[seat.id]} align="center" />}
              </div>
            ))}</div>
          </div>
        )}

        <div className="dd-center">
          {match?.result ? (
            <Settlement
              result={match.result}
              {...{ state, seats, ownSeat, match, room, ownReady, connected, pending }}
              onToggleReady={() => submit('room:ready', { ready: !ownReady })}
            />
          ) : active ? <>
            {surrender && ownSeat && (surrender.from === ownSeat.id || surrender.target === ownSeat.id) && (
              <div className="dd-surrender-bar" role="alert">
                {surrender.target === ownSeat.id ? <>
                  <span>农民队友请求共同投降</span>
                  <button type="button" className="button button-small dd-secondary" disabled={pending}
                    onClick={() => act('surrender_decline')}>拒绝</button>
                  <button type="button" className="button button-small dd-primary" disabled={pending}
                    onClick={() => act('surrender_accept')}>同意投降</button>
                </> : <>
                  <span>已发起投降，等待队友同意…</span>
                  <button type="button" className="button button-small dd-secondary" disabled={pending}
                    onClick={() => act('surrender_cancel')}>撤回</button>
                </>}
              </div>
            )}
            <div className="dd-center-status">
              {bidding ? <>
                <Crown size={24} aria-hidden="true" />
                <strong>{state.highest ? '最高叫分 ' + state.highest.points + ' 分' : state.deal > 1 ? '无人叫分，已重新发牌' : '叫分定地主'}</strong>
              </> : !state.trick ? <>
                <Spade size={22} aria-hidden="true" />
                <strong>{state.passes === 2 ? '两家不出，重新领牌' : '地主先出牌'}</strong>
              </> : (
                <strong role="status" className="dd-status-pill">{status}</strong>
              )}
              {state.notice && <span className="dd-undo-note" role="status">{undoNotices[state.notice]}</span>}
            </div>
            {ownSeat && !bidding && <SeatPlayed action={state?.actions?.[ownSeat.id]} align="center" />}
          </> : <div className="dd-waiting">
            <span className="dd-waiting-mark"><Spade size={36} aria-hidden="true" /></span>
            <h2 role="status">{status}</h2>
            {!canStart && <p>三人入座并全部准备后自动发牌。</p>}
            {!canStart && <button type="button" className="dd-invite" onClick={invite}>邀请朋友加入</button>}
            {ownSeat && (
              <button
                type="button"
                className={'button dd-start ' + (ownReady ? 'dd-secondary' : 'dd-primary')}
                disabled={!connected || pending}
                onClick={() => submit('room:ready', { ready: !ownReady })}
              >
                {ownReady ? <X size={17} /> : <Check size={17} />}
                {ownReady ? '取消准备' : '准备'}
              </button>
            )}
          </div>}
        </div>

        {ownSeat && !match?.result && <div className="dd-player-area">
          {active && bidding && <div className="dd-controls" aria-label="叫分">
            {[0, 1, 2, 3].map(points => <button key={points} type="button" className={'button ' + (points === 3 ? 'dd-primary' : 'dd-secondary')}
              disabled={!enabled || (points > 0 && points <= (state.highest?.points ?? 0))}
              onClick={() => act('bid', { points })}>{points ? points + ' 分' : '不叫'}</button>)}
          </div>}
          {active && !bidding && (
            <div className="dd-controls" role="group" aria-label={offer ? '悔棋请求' : '出牌操作'}>
              {offer ? <UndoActions {...{ offer, act }} seat={ownSeat.id} disabled={!available || pending} /> : <>
                <button type="button" className="button dd-secondary" disabled={!canUndo}
                  onClick={() => act('undo')}><Undo2 size={16} />悔棋</button>
                <button type="button" className="button dd-secondary" disabled={!enabled || !target} onClick={() => act('pass')}>不出</button>
                <button type="button" className="button dd-secondary" disabled={!enabled || !suggestions.length} onClick={showHint}><Lightbulb size={16} />提示</button>
                <button type="button" className="button dd-primary" disabled={!enabled || !allowed} onClick={() => act('play', { cards: chosen })}>出牌</button>
              </>}
            </div>
          )}
          <div className="dd-hand-heading">
            <Seat seat={ownSeat} {...{ state, turn, turnId }} self clock={match?.clock} clockRunning={available}
              showReady={!active} totalScore={ownSeat.member ? room.scores?.[ownSeat.member.id] : undefined} />
            {active && !bidding && <div className="dd-selection">
              <span role="status">{selectionLabel}</span>
              {chosen.length > 0 && <button type="button" className="icon-button" aria-label="清空选牌" title="清空选牌"
                onClick={() => setSelection({ turnId, cards: [] })}><X size={16} /></button>}
            </div>}
          </div>
          {active && <CardRows key={dealSig ?? 'hand'} cards={hand} label="你的手牌" className="dd-hand dd-dealing" chosen={chosen}
            disabled={!enabled || bidding} onSelect={toggleCard} onReplaceSelected={replaceSelected} />}
        </div>}
        {!ownSeat && active && <p className="dd-observing">观战中</p>}
      </div>

      {state?.remainingHands && <details className="dd-review">
        <summary>查看剩余手牌</summary>
        {seats.map((seat, index) => <div className="dd-review-row" key={seat.id}>
          <span>{seats[index].member ? seatPlayerLabel(seats[index]) : '已离房'} · {roleName(state, seat.id)}</span>
          {state.remainingHands[seat.id].length ? <CardRows label="剩余手牌" cards={state.remainingHands[seat.id]} /> : <small>已出完</small>}
        </div>)}
      </details>}
      {rulesOpen && <Rules onClose={() => setRulesOpen(false)} />}
    </section>
  );
}
