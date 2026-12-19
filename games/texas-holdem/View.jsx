import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Coins, Flag, Music, Trophy, Volume2, VolumeX } from 'lucide-react';
import { useGameSound } from '../../src/useGameSound.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { playGameSfx, playGameVoice } from '../../src/gameAudio.js';
import { playerLabel } from '../../src/playerLabel.js';
import { cardFace } from './cards.js';
import { holdemActionNotes, holdemActionSpeech } from './sounds.js';
import './texas-holdem.css';

const PHASE_NAMES = {
  preflop: '翻前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  done: '结算',
};

const MOVE_LABELS = {
  sb: '小盲',
  bb: '大盲',
  check: '过牌',
  call: '跟注',
  bet: '下注',
  raise: '加注',
  allin: '全下',
  fold: '弃牌',
};

function PokerCard({ card, hidden = false, small = false, highlight = false }) {
  if (hidden || card === undefined || card === null) {
    return <span className={'th-card th-card-back' + (small ? ' th-card-sm' : '')} aria-hidden="true" />;
  }
  const { suit, face, red, label } = cardFace(card);
  return (
    <span
      className={'th-card' + (red ? ' th-red' : '') + (small ? ' th-card-sm' : '') + (highlight ? ' th-card-hi' : '')}
      role="img"
      aria-label={label}
    >
      <span className="th-card-corner">
        <strong>{face}</strong>
        <span>{suit}</span>
      </span>
      <span className="th-card-center" aria-hidden="true">{suit}</span>
    </span>
  );
}

function useCountdown(clock, paused) {
  const [now, setNow] = useState(Date.now());
  const baseRef = useRef({ id: null, at: Date.now(), remaining: 0 });
  useEffect(() => {
    if (!clock) return;
    baseRef.current = { id: clock.id, at: Date.now(), remaining: clock.remaining };
    setNow(Date.now());
    if (paused) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [clock?.id, clock?.remaining, paused]);
  if (!clock) return null;
  const elapsed = paused ? 0 : now - baseRef.current.at;
  return Math.max(0, Math.ceil((baseRef.current.remaining - elapsed) / 1000));
}

export function TexasHoldemView({ room, connected, send, confirm }) {
  const match = room.match;
  const state = match?.state;
  const result = match?.result;
  const active = Boolean(match && !result);

  const memberById = useMemo(() => new Map(room.members.map(m => [m.id, m])), [room.members]);
  const selfSeatObj = room.seats.find(s => s.playerId === room.selfId);
  const selfSeat = selfSeatObj?.id ?? null;

  const [busy, setBusy] = useState(false);
  const [raiseTo, setRaiseTo] = useState(0);

  const seconds = useCountdown(match?.clock, match?.paused);

  const sound = useGameSound({ match, active, notes: holdemActionNotes });
  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true, volume: 0.22 });

  const prevStateRef = useRef(null);
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;
    if (!state || !sound.enabled) return;
    const speech = holdemActionSpeech(state, prev);
    if (!speech) return;
    if (speech.sfx) playGameSfx(speech.sfx, 0.72, speech.sfxDurationMs ?? 0);
    if (speech.voice) playGameVoice(speech.voice, speech.text);
  }, [state, sound.enabled]);

  const myTurn = Boolean(active && state && selfSeat && state.turn === selfSeat && state.status[selfSeat] === 'active');
  const myStack = (state && selfSeat) ? (state.stacks[selfSeat] ?? 0) : 0;
  const myBet = (state && selfSeat) ? (state.streetBets[selfSeat] ?? 0) : 0;
  const toCall = state ? Math.max(0, state.currentBet - myBet) : 0;
  const maxTo = myBet + myStack;
  const minTo = state ? Math.min(maxTo, state.currentBet === 0 ? state.bigBlind : state.currentBet + state.minRaise) : 0;
  const canRaise = Boolean(myTurn && myStack > toCall && maxTo >= minTo);

  useEffect(() => {
    if (canRaise) setRaiseTo(minTo);
  }, [state?.version, canRaise, minTo]);

  function seatInfo(seatId) {
    const seat = room.seats.find(s => s.id === seatId);
    const member = seat?.playerId ? memberById.get(seat.playerId) : null;
    const totalScore = member ? room.scores?.[member.id] : undefined;
    return { seat, member, totalScore };
  }

  function seatName(seatId, fallback) {
    const { seat, member } = seatInfo(seatId);
    if (member) return playerLabel(member, seat?.label ?? '');
    return fallback || seat?.label || seatId || '';
  }

  async function act(payload) {
    if (!connected || busy || !state) return;
    setBusy(true);
    try {
      await send('match:play', { ...payload, version: state.version, turnId: match?.clock?.id });
    } finally {
      setBusy(false);
    }
  }

  async function toggleReady() {
    if (!connected || busy || !selfSeatObj) return;
    setBusy(true);
    try {
      await send('room:ready', { ready: !selfSeatObj.ready });
    } finally {
      setBusy(false);
    }
  }

  async function forfeit() {
    if (!await confirm({ title: '确认认输？', message: '认输后本局将立即结束。', confirmText: '认输' })) return;
    await send('match:forfeit', {});
  }

  const readyCount = room.seats.filter(s => s.playerId && s.ready).length;
  const allSeated = room.seats.every(s => Boolean(s.playerId));
  const seatIds = room.seats.map(s => s.id);
  const opponents = selfSeat ? seatIds.filter(id => id !== selfSeat) : seatIds;

  // 最佳 5 张牌高亮集合（自己或结算赢家）
  const highlightSet = useMemo(() => {
    const set = new Set();
    if (result && state?.settlement?.winners?.length) {
      for (const w of state.settlement.winners) {
        const best = state.settlement.hands?.[w];
        if (best?.cards) best.cards.forEach(c => set.add(c));
      }
    } else if (state?.currentHand?.cards) {
      state.currentHand.cards.forEach(c => set.add(c));
    }
    return set;
  }, [result, state?.settlement, state?.currentHand]);

  const smallBlind = room.settings?.smallBlind ?? 5;
  const startingStack = room.settings?.startingStack ?? 500;

  function renderSeatCard(seatId, isSelf = false) {
    const { seat, member, totalScore } = seatInfo(seatId);
    const isTurn = active && state?.turn === seatId;
    const isFolded = state?.status?.[seatId] === 'folded';
    const isAllIn = state?.status?.[seatId] === 'allin';
    const isWinner = Boolean(result && state?.settlement?.winners?.includes(seatId));
    const hole = state?.holes?.[seatId];
    const move = state?.lastMove?.[seatId];
    const evalHand = result ? state?.settlement?.hands?.[seatId] : (isSelf ? state?.currentHand : null);

    return (
      <div
        key={seatId}
        className={[
          'th-seat',
          isSelf ? 'th-seat-self' : '',
          isTurn ? 'is-turn' : '',
          isFolded ? 'is-folded' : '',
          isWinner ? 'is-winner' : '',
        ].filter(Boolean).join(' ')}
      >
        <div className="th-seat-top">
          <strong className="th-name">{member ? playerLabel(member, seat?.label ?? '') : '空座位'}{isSelf ? '（你）' : ''}</strong>
          <div className="th-badges">
            {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
            {state?.dealer === seatId && <span className="th-pill dealer">D</span>}
            {state?.sbSeat === seatId && <span className="th-pill blind">SB</span>}
            {state?.bbSeat === seatId && <span className="th-pill blind">BB</span>}
            {!active && member && seat?.ready && <span className="th-pill ready">已准备</span>}
          </div>
        </div>

        <div className="th-seat-meta">
          {state ? (
            <span className="th-stack"><Coins size={13} /> {state.stacks[seatId]}</span>
          ) : (
            <span className="th-stack">{seat?.label}</span>
          )}
          {typeof totalScore === 'number' && (
            <span className={'th-total' + (totalScore > 0 ? ' pos' : totalScore < 0 ? ' neg' : '')}>
              累计 {totalScore > 0 ? `+${totalScore}` : totalScore}
            </span>
          )}
        </div>

        {state && (
          <div key={isSelf ? `${state.dealer}-${state.startingStack}-${state.holes[seatId]?.join(',') ?? 'back'}` : undefined}
            className={'th-seat-cards' + (isSelf && state.phase === 'preflop' ? ' card-deal-anim th-deal-anim' : '')}>
            {hole ? (
              hole.map(c => <PokerCard key={c} card={c} small={!isSelf} highlight={highlightSet.has(c)} />)
            ) : (
              <>
                <PokerCard hidden small={!isSelf} />
                <PokerCard hidden small={!isSelf} />
              </>
            )}
          </div>
        )}

        <div className="th-seat-foot">
          {state && state.streetBets[seatId] > 0 && (
            <span className="th-bet-chip">本街 {state.streetBets[seatId]}</span>
          )}
          {move && (
            <span className={'th-move-tag ' + move.type}>
              {MOVE_LABELS[move.type] ?? move.type}
              {move.amount ? ` ${move.amount}` : ''}
            </span>
          )}
          {isAllIn && !move?.type?.includes('allin') && <span className="th-move-tag allin">全下</span>}
          {evalHand && <span className="th-hand-tag">{evalHand.name}</span>}
        </div>
      </div>
    );
  }

  // 快捷加注档位
  const quickRaises = useMemo(() => {
    if (!canRaise || !state) return [];
    const list = [
      { label: state.currentBet === 0 ? `下注 ${minTo}` : `最小加注 ${minTo}`, to: minTo },
    ];
    const halfPot = Math.min(maxTo, Math.max(minTo, state.currentBet + Math.round(state.pot * 0.5)));
    const fullPot = Math.min(maxTo, Math.max(minTo, state.currentBet + state.pot));
    if (halfPot > minTo && halfPot < maxTo) list.push({ label: `1/2池 ${halfPot}`, to: halfPot });
    if (fullPot > halfPot && fullPot < maxTo) list.push({ label: `满池 ${fullPot}`, to: fullPot });
    return list;
  }, [canRaise, state, minTo, maxTo]);

  return (
    <section className="play-panel th-panel" aria-label="德州扑克牌桌">
      <div className="th-toolbar">
        <div className="th-toolbar-left">
          <span className="th-chip">盲注 {smallBlind}/{smallBlind * 2}</span>
          <span className="th-chip">起始筹码 {startingStack}</span>
          {state && <span className="th-chip phase">{PHASE_NAMES[state.phase] ?? state.phase}</span>}
        </div>
        <div className="th-toolbar-right">
          {active && seconds !== null && (
            <span className={'th-clock' + (seconds <= 5 ? ' urgent' : '')}>
              <Clock size={14} /> {seconds}s
            </span>
          )}
          <button
            type="button"
            className={'icon-button th-audio-btn' + (bgm.enabled ? '' : ' muted')}
            aria-label={bgm.enabled ? '关闭背景音乐' : '开启背景音乐'}
            aria-pressed={bgm.enabled}
            title={bgm.enabled ? '关闭背景音乐' : '开启背景音乐'}
            onClick={bgm.toggle}
          >
            <Music size={17} />
          </button>
          <button
            type="button"
            className={'icon-button th-audio-btn' + (sound.enabled ? '' : ' muted')}
            aria-label={sound.enabled ? '静音音效与语音' : '开启音效与语音'}
            aria-pressed={sound.enabled}
            title={sound.enabled ? '静音音效与语音' : '开启音效与语音'}
            onClick={sound.toggle}
          >
            {sound.enabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          {active && selfSeat && (
            <button type="button" className="button button-small button-outline" disabled={!connected} onClick={forfeit}>
              <Flag size={14} /> 认输
            </button>
          )}
        </div>
      </div>

      <div className="th-table">
        {/* 对手座位 */}
        <div className="th-opponents">
          {opponents.map(id => renderSeatCard(id, false))}
        </div>

        {/* 中央公共牌与底池 */}
        <div className="th-center">
          {state ? (
            <>
              <div className="th-pot-pill">
                <Coins size={16} />
                <span>底池 <b>{state.pot}</b></span>
                {state.currentBet > 0 && <small>当前注 {state.currentBet}</small>}
              </div>
              <div className="th-board" aria-label="公共牌">
                {Array.from({ length: 5 }).map((_, i) => (
                  <PokerCard
                    key={i}
                    card={state.community[i]}
                    hidden={state.community[i] === undefined}
                    highlight={state.community[i] !== undefined && highlightSet.has(state.community[i])}
                  />
                ))}
              </div>
              {active && state.turn && (
                <p className="th-turn-hint">
                  轮到 <b>{seatName(state.turn)}</b> 行动
                </p>
              )}
            </>
          ) : (
            <div className="th-lobby-box">
              <h3>德州扑克</h3>
              <p>翻前 · 翻牌 · 转牌 · 河牌 · 边池精准结算</p>
              <p className="th-ready-tip">
                {allSeated
                  ? `已准备 ${readyCount} / ${room.seats.length} 人，全员准备后自动发牌`
                  : `${room.seats.length} 人入座并全部准备后自动发牌`}
              </p>
              {selfSeatObj && (
                <button
                  type="button"
                  className={'button ' + (selfSeatObj.ready ? 'button-outline' : 'button-primary')}
                  disabled={!connected || busy}
                  onClick={toggleReady}
                >
                  <CheckCircle2 size={17} /> {selfSeatObj.ready ? '取消准备' : '准备'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 自己座位与操作栏 */}
        {selfSeat && (
          <div className="th-self-area">
            {renderSeatCard(selfSeat, true)}

            {myTurn && (
              <div className="th-controls" role="region" aria-label="德州扑克操作">
                <div className="th-controls-row">
                  <button type="button" className="button th-btn-fold" disabled={busy}
                    onClick={() => act({ type: 'fold' })}>弃牌</button>

                  {toCall === 0 ? (
                    <button type="button" className="button th-btn-check" disabled={busy}
                      onClick={() => act({ type: 'check' })}>过牌</button>
                  ) : (
                    <button type="button" className="button th-btn-call" disabled={busy}
                      onClick={() => act({ type: 'call' })}>
                      {toCall >= myStack ? `全下跟注 ${myStack}` : `跟注 ${toCall}`}
                    </button>
                  )}

                  {quickRaises.map(item => (
                    <button key={item.to} type="button" className="button th-btn-raise" disabled={busy}
                      onClick={() => act({ type: 'raise', to: item.to })}>
                      {item.label}
                    </button>
                  ))}

                  <button type="button" className="button th-btn-allin" disabled={busy || myStack <= 0}
                    onClick={() => act({ type: 'allin' })}>
                    全下 {maxTo}
                  </button>
                </div>

                {canRaise && maxTo > minTo && (
                  <div className="th-slider-row">
                    <input
                      type="range"
                      aria-label="自定义加注额"
                      min={minTo}
                      max={maxTo}
                      step={state.smallBlind}
                      value={raiseTo}
                      onChange={e => setRaiseTo(Number(e.target.value))}
                    />
                    <button type="button" className="button button-small button-primary" disabled={busy}
                      onClick={() => act({ type: 'raise', to: raiseTo })}>
                      加注到 {raiseTo}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 结算面板 */}
        {result && state?.settlement && (
          <div className="th-settlement" role="dialog" aria-label="本局结算">
            <div className="th-settlement-head">
              <h3>
                <Trophy size={18} />
                {state.settlement.pots.map((p, idx) => (
                  <span key={idx}>
                    {idx > 0 ? ' · ' : ' '}
                    {p.winners.map(w => seatName(w, w)).join('、')} 赢得 {p.amount}（{p.handName}）
                  </span>
                ))}
              </h3>
            </div>
            <div className="th-score-grid">
              {state.players.map(p => {
                const { totalScore } = seatInfo(p);
                const delta = state.settlement.scores[p] ?? 0;
                const hand = state.settlement.hands?.[p];
                return (
                  <div key={p} className={'th-score-item' + (state.settlement.winners.includes(p) ? ' win' : '')}>
                    <strong>{seatName(p, p)}</strong>
                    <small>{hand ? hand.name : (state.status[p] === 'folded' ? '已弃牌' : '未摊牌')}</small>
                    <span className={delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}>
                      本局 {delta > 0 ? `+${delta}` : delta}
                    </span>
                    <small>累计 {typeof totalScore === 'number' ? (totalScore > 0 ? `+${totalScore}` : totalScore) : 0}</small>
                  </div>
                );
              })}
            </div>
            {selfSeatObj && (
              <div className="th-settlement-actions">
                <button
                  type="button"
                  className={'button ' + (selfSeatObj.ready ? 'button-outline' : 'button-primary')}
                  disabled={!connected || busy}
                  onClick={toggleReady}
                >
                  <CheckCircle2 size={17} /> {selfSeatObj.ready ? '已准备，等待其他玩家…' : '准备下一局'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
