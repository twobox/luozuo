import { useEffect, useRef, useState } from 'react';
import {
  Bot, CircleHelp, Clock3, Crown, Flag, Layers, Lightbulb, Maximize2, Minimize2, Play, RotateCcw,
  Spade, Sparkles, Trophy, X,
} from 'lucide-react';
import { Avatar } from './RoomUI.jsx';
import { Dialog } from '../../src/components/Common.jsx';
import { FloatingSoundControl } from './FloatingSoundControl.jsx';
import { FloatingVoiceControl } from './FloatingVoiceControl.jsx';
import { playCardSelectSound, playCountdownBeep, playTurnSwitchSound } from '../../src/gameAudio.js';
import { seatPlayerLabel } from '../../src/playerLabel.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { useGameSound } from '../../src/useGameSound.js';
import { cardFace, interpretations, suggestPlays } from './cards.js';
import { cardNotes, paodekuaiActionNotes, paodekuaiActionSpeech } from './sounds.js';
import './paodekuai-v2.css';

const forfeitLabels = {
  left: '离开房间',
  timedOut: '断线超时',
  resigned: '认输',
};

function Card({ card, selected, onSelect, onDragStart, disabled, mini = false }) {
  if (card === undefined || card === null) {
    return <span className={'pdk-card pdk-back' + (mini ? ' pdk-mini' : '')} aria-hidden="true" />;
  }
  const { face, suit, label, red, wild } = cardFace(card);
  const classes = 'pdk-card'
    + (mini ? ' pdk-mini' : '')
    + (red ? ' pdk-red' : '')
    + (wild ? ' pdk-wild' : '')
    + (selected ? ' pdk-selected' : '');

  const content = (
    <>
      <span className="pdk-corner" aria-hidden="true">
        <strong>{face}</strong>
        <span>{suit}</span>
      </span>
      {wild && !mini && <span className="pdk-wild-tag" aria-hidden="true">癞</span>}
    </>
  );

  if (!onSelect) return <span className={classes} role="img" aria-label={label}>{content}</span>;
  return (
    <button
      type="button"
      data-card={card}
      className={classes}
      aria-label={label + (wild ? '（癞子）' : '')}
      aria-pressed={selected}
      disabled={disabled}
      onPointerDown={event => {
        if (disabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
        onDragStart?.(card);
      }}
      onClick={event => {
        if (event.detail === 0) onSelect(card);
      }}
    >
      {content}
    </button>
  );
}

function HandCards({ cards, chosen = [], onSelect, onReplaceSelected, disabled }) {
  const drag = useRef(null);
  const containerRef = useRef(null);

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
    const s = drag.current;
    if (!s || s.lastIndex === endIndex) return;
    s.lastIndex = endIndex;
    const lo = Math.min(s.startIndex, endIndex);
    const hi = Math.max(s.startIndex, endIndex);
    const next = new Set(s.baseSet);
    for (let i = lo; i <= hi; i += 1) {
      const c = cards[i];
      if (s.mode) next.add(c);
      else next.delete(c);
    }
    const nextArr = cards.filter(c => next.has(c));
    if (nextArr.length !== s.lastCount) {
      playCardSelectSound(nextArr.length > s.lastCount);
      s.lastCount = nextArr.length;
    }
    onReplaceSelected?.(nextArr);
  }

  function startDrag(card, event) {
    const startIndex = cards.indexOf(card);
    if (startIndex < 0) return;
    const mode = !chosen.includes(card);
    drag.current = { startIndex, lastIndex: -1, mode, baseSet: new Set(chosen), lastCount: chosen.length };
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
    <div
      ref={containerRef}
      className="pdk-hand card-deal-anim pdk-deal-anim"
      role="group"
      aria-label="你的手牌"
      onPointerMove={onReplaceSelected ? moveDrag : undefined}
    >
      {cards.map(card => (
        <Card
          key={card}
          card={card}
          selected={chosen.includes(card)}
          onSelect={onSelect}
          onDragStart={startDrag}
          disabled={disabled}
        />
      ))}
    </div>
  );
}

function TurnClock({ remaining, running, beepOnLow = true }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(remaining / 1000));
  const lastBeepRef = useRef(null);
  useEffect(() => {
    lastBeepRef.current = null;
    const end = performance.now() + remaining;
    function tick() {
      setSeconds(Math.ceil(Math.max(0, running ? end - performance.now() : remaining) / 1000));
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

  const urgent = running && seconds <= 3;
  const low = running && seconds <= 5;
  return (
    <span className={'pdk-timer' + (urgent ? ' pdk-timer-urgent' : low ? ' pdk-timer-low' : '')} role="timer" aria-label={'剩余 ' + seconds + ' 秒'}>
      <Clock3 size={13} aria-hidden="true" />
      {seconds}s
    </span>
  );
}

function RulesDialog({ onClose }) {
  return (
    <Dialog title="跑得快 V2 玩法" icon={Spade} onClose={onClose}>
      <ol className="guide-list">
        <li><strong>抽牌定庄与发牌</strong><span>开局每人随机抽 1 张牌，点数最大者当庄家（大王 &gt; 小王 &gt; 2 &gt; A &gt; … &gt; 3）。庄家摸 6 张牌并先出，其他人摸 5 张。</span></li>
        <li><strong>紧邻压牌规则</strong><span>普通单张、对子必须严格大 1 点才能压（如 3 必须用 4 或 2 压，5 必须用 6 或 2 压）；2 为最大牌，可压任意单张，对 2 可压任意对子。</span></li>
        <li><strong>顺子与连对</strong><span>3 张及以上连续单牌为顺子（3–A，2 不进顺子），2 对及以上为连对。顺子/连对必须紧邻大 1 点压牌（如 3-4-5 必须用 4-5-6 或炸弹压）。</span></li>
        <li><strong>炸弹</strong><span>3 张同点即为 3 炸，4 张为 4 炸，5 张为 5 炸（可用癞子凑）。炸弹压所有非炸弹，张数越多越大，同张数比点数。每出一个炸弹总倍数翻倍。</span></li>
        <li><strong>大小王癞子</strong><span>大小王可当作任意牌配合其他牌组成对子、顺子、连对或炸弹，但不能单独出（也不能作为最后一张单独出）。含癞子有多种组合时（如 4、5、王 可组 3-4-5 或 4-5-6），可点选指定牌型。</span></li>
        <li><strong>摸牌与胜负</strong><span>其余玩家都不出时，原赢家从牌堆摸 1 张牌重新领出。率先出完手牌者获胜，按各输家剩余牌数与炸弹倍数零和计分。</span></li>
      </ol>
    </Dialog>
  );
}

function OpponentSeat({ seat, state, totalScore, isTurn, clock, clockRunning, turnId }) {
  const { id, label, member } = seat;
  const name = member?.name;
  const nameTitle = member?.bot ? `${name} · 机器人 · ${member.botDifficultyName}` : name;
  const isBanker = state?.banker === id;
  const count = state?.counts?.[id];
  const drawCard = state?.draws?.[id];

  return (
    <div className={'pdk-seat' + (isTurn ? ' pdk-acting' : '') + (!name ? ' pdk-vacant' : '')} aria-current={isTurn || undefined}>
      <div className="pdk-seat-head">
        {name ? <Avatar name={name} /> : <span className="pdk-empty-avatar" aria-hidden="true"><Spade size={15} /></span>}
        <div className="pdk-seat-meta">
          <strong title={nameTitle}>
            {isBanker && <Crown size={13} className="pdk-crown" aria-label="庄家" />}
            {name ?? '空座位'}
            {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
          </strong>
          <span>{label}{member?.bot ? ' · 机器人' : ''}{typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}{member && !member.online ? ' · 离线' : ''}</span>
        </div>
        <div className="pdk-seat-side">
          {isTurn && clock && (
            <TurnClock key={turnId} remaining={clock.remaining} running={clockRunning} beepOnLow />
          )}
          {count !== undefined && (
            <span className={'pdk-count' + (count === 1 ? ' pdk-last' : '')}>{count}<small>张</small></span>
          )}
        </div>
      </div>
      <div className="pdk-seat-foot">
        {drawCard !== undefined && <span className="pdk-draw-tag">抽 {cardFace(drawCard).suit}{cardFace(drawCard).face}</span>}
      </div>
    </div>
  );
}

export function PaodekuaiV2View({ room, connected, send, confirm, invite, fullscreen, voice }) {
  const { match } = room;
  const state = match?.state;
  const result = match?.result;
  const active = Boolean(match && !result);
  const host = room.hostId === room.selfId;

  const [rulesOpen, setRulesOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [selection, setSelection] = useState({ turnId: null, cards: [] });
  const [pickedComboKey, setPickedComboKey] = useState(null);
  const [hint, setHint] = useState({ turnId: null, index: -1 });
  const [autoPass, setAutoPass] = useState(false);
  const [recentHistory, setRecentHistory] = useState([]);
  const historyRef = useRef({ id: null, key: null });

  const memberFor = id => room.members.find(member => member.id === id);
  const seats = room.seats.map((seat, index) => ({
    ...seat,
    member: memberFor(match ? match.players[index] : seat.playerId),
  }));
  const ownIndex = match
    ? match.players.indexOf(room.selfId)
    : seats.findIndex(seat => seat.playerId === room.selfId);
  const ownSeat = seats[ownIndex] ?? null;
  const otherSeats = ownSeat
    ? [...seats.slice(ownIndex + 1), ...seats.slice(0, ownIndex)]
    : seats;

  const allReady = room.seats.length >= 2 && room.seats.every(seat => Boolean(memberFor(seat.playerId)?.online));
  const turn = active ? state.turn : null;
  const myTurn = Boolean(ownSeat && turn === ownSeat.id);
  const managed = Boolean(ownSeat && match?.managedSeats?.[ownSeat.id]);
  const available = active && connected && !match.paused;
  const turnId = match?.clock?.id;
  const hand = state?.hand ?? [];
  const chosen = turnId === selection.turnId ? selection.cards : [];
  const target = state?.trick?.combo ?? null;

  const sound = useGameSound({
    match,
    connected,
    myTurn: available && myTurn,
    selfId: room.selfId,
    actionNotes: paodekuaiActionNotes,
    actionSpeech: paodekuaiActionSpeech,
    won: result?.winnerId === room.selfId,
    previewNotes: cardNotes,
  });

  const drawing = active && state?.phase === 'draw';
  const allCombos = !drawing && chosen.length ? interpretations(chosen, null) : [];
  const legalCombos = !drawing && chosen.length ? interpretations(chosen, target) : [];
  const activeCombo = legalCombos.find(c => c.key === pickedComboKey) ?? legalCombos[0] ?? null;
  const suggestions = available && myTurn && !drawing && !managed ? suggestPlays(hand, target) : [];
  const enabled = available && myTurn && !managed && !pending;

  useEffect(() => {
    if (!legalCombos.length) setPickedComboKey(null);
    else if (!legalCombos.some(c => c.key === pickedComboKey)) setPickedComboKey(legalCombos[0].key);
  }, [chosen.join(','), target?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  function nameBySeat(seatId, fallback) {
    if (!seatId) return fallback || '';
    const seat = seats.find(item => item.id === seatId);
    if (seat?.member) return seatPlayerLabel(seat);
    return fallback || seat?.label || seatId;
  }

  async function submit(event, payload) {
    if (pending || !connected) return;
    setPending(true);
    try {
      const ok = await send(event, payload);
      if (ok && event === 'match:play') {
        setSelection({ turnId: null, cards: [] });
        setPickedComboKey(null);
      }
    } finally {
      setPending(false);
    }
  }

  function act(payload) {
    if (!state) return;
    return submit('match:play', { ...payload, id: state.id, version: state.version, turnId });
  }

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

  // 切换回合提示音（与报牌语音错开 720ms）
  const prevTurnRef = useRef(null);
  useEffect(() => {
    if (!available || !state?.turn) {
      prevTurnRef.current = null;
      return;
    }
    if (prevTurnRef.current && prevTurnRef.current !== state.turn && state.turn !== ownSeat?.id) {
      playTurnSwitchSound(0.72);
    }
    prevTurnRef.current = state.turn;
  }, [available, state?.turn, ownSeat?.id]);

  // 只有玩家主动开启后，吃不起牌才会短暂自动不出。
  const cannotBeat = Boolean(autoPass && enabled && !drawing && suggestions.length === 0 && chosen.length === 0);
  const actRef = useRef(null);
  actRef.current = act;
  const [autoPassRemaining, setAutoPassRemaining] = useState(0);
  useEffect(() => {
    if (!cannotBeat || !turnId) {
      setAutoPassRemaining(0);
      return undefined;
    }
    const delay = 3000;
    const deadline = Date.now() + delay;
    const update = () => setAutoPassRemaining(Math.ceil(Math.max(0, deadline - Date.now()) / 1000));
    update();
    const clock = setInterval(update, 100);
    const timer = setTimeout(() => {
      setAutoPassRemaining(0);
      void actRef.current?.({ type: 'pass' });
    }, delay);
    return () => {
      clearInterval(clock);
      clearTimeout(timer);
    };
  }, [cannotBeat, turnId]);

  function showHint() {
    if (!suggestions.length) return;
    const index = hint.turnId !== turnId ? 0 : (hint.index + 1) % suggestions.length;
    setHint({ turnId, index });
    const next = suggestions[index];
    setSelection({ turnId, cards: next.cards });
    setPickedComboKey(next.combo.key);
    playCardSelectSound(true);
  }

  let selectionLabel = '';
  if (chosen.length) {
    if (!allCombos.length) selectionLabel = '无效牌型（大小王不能单出）';
    else if (!legalCombos.length) selectionLabel = allCombos[0].label + ' · 压不过桌面牌';
    else selectionLabel = activeCombo ? `${activeCombo.label} · 已选 ${chosen.length} 张` : '';
  } else if (cannotBeat) {
    selectionLabel = `${autoPassRemaining || 3} 秒后自动不出`;
  } else if (enabled && !drawing && suggestions.length === 0) {
    selectionLabel = '当前没有可压牌';
  }

  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true, volume: 0.24 });
  const base = state?.base ?? room.settings?.base ?? 1;
  const multiplier = result?.multiplier ?? 2 ** (state?.bombs ?? 0);
  const canPass = enabled && (Boolean(target) || suggestions.length === 0);

  useEffect(() => {
    if (!state?.id) {
      if (historyRef.current.id !== null) {
        historyRef.current = { id: null, key: null };
        setRecentHistory([]);
      }
      return;
    }
    if (historyRef.current.id !== state.id) {
      historyRef.current = { id: state.id, key: null };
      setRecentHistory([]);
    }
    const key = `${state.id}:${state.version}`;
    if (historyRef.current.key === key) return;
    historyRef.current.key = key;
    const action = state.lastAction;
    if (action?.type !== 'play' && action?.type !== 'pass') return;
    setRecentHistory(previous => [...previous, {
      key,
      seat: action.seat,
      type: action.type,
      combo: action.combo,
    }].slice(-4));
  }, [state?.id, state?.version, state?.lastAction]);

  return (
    <section className="play-panel pdk-panel" aria-label="跑得快 V2 牌桌">
      <div className="pdk-toolbar">
        <div className="pdk-stakes">
          <span className="pdk-stake">底分 {base}</span>
          {state && <span className="pdk-stake"><Layers size={13} aria-hidden="true" /> 牌堆 {state.stockCount} 张</span>}
          {state && <span className="pdk-stake">{multiplier} 倍{state.bombs > 0 ? ` · 炸弹 ${state.bombs}` : ''}</span>}
        </div>
        <div className="pdk-tools">
          {fullscreen && (
            <button
              type="button"
              className="icon-button"
              aria-label={fullscreen.isFullscreen ? '退出全屏' : '牌桌全屏'}
              title={fullscreen.isFullscreen ? '退出全屏' : '牌桌全屏'}
              onClick={() => void fullscreen.toggleFullscreen()}
            >
              {fullscreen.isFullscreen ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
            </button>
          )}
          <FloatingSoundControl
            bgmLevel={bgm.level}
            soundLevel={sound.level}
            onBgmChange={bgm.setLevel}
            onSoundChange={sound.setLevel}
          />
          <FloatingVoiceControl voice={voice} connected={connected} />
          <button type="button" className="icon-button" aria-label="跑得快 V2 玩法" title="跑得快 V2 玩法" onClick={() => setRulesOpen(true)}>
            <CircleHelp size={19} />
          </button>
          {active && ownSeat && (
            <button
              type="button"
              className={'icon-button pdk-manage-tool' + (managed ? ' pdk-managing' : '')}
              disabled={!connected || pending}
              aria-label={managed ? '取消托管' : '托管'}
              aria-pressed={managed}
              title={managed ? '取消托管' : '托管'}
              onClick={() => submit('match:manage', { enabled: !managed })}
            >
              <Bot size={18} />
            </button>
          )}
          {active && ownSeat && (
            <button type="button" className="icon-button" disabled={!connected} aria-label="认输" title="认输"
              onClick={() => confirm({
                title: '确定认输？',
                text: '认输后本局将提前结束并按剩余牌结算。',
                label: '认输',
                action: () => send('match:forfeit'),
              })}>
              <Flag size={17} />
            </button>
          )}
        </div>
      </div>

      <div className="pdk-table">
        <div className="pdk-opponents" aria-label="其他玩家">
          {otherSeats.map(seat => (
            <OpponentSeat
              key={seat.id}
              seat={seat}
              state={state}
              totalScore={seat.member ? room.scores?.[seat.member.id] : undefined}
              isTurn={active && state?.turn === seat.id}
              clock={match?.clock}
              clockRunning={available}
              turnId={turnId}
            />
          ))}
        </div>

        <div className="pdk-arena">
          {!match && (
            <div className="pdk-lobby-box">
              <h2>跑得快 V2 · {room.seats.length} 人桌</h2>
              <p>{allReady ? '所有座位已就绪，点击开局抽牌定庄。' : '等待玩家入座或添加机器人后开局。'}</p>
              <div className="pdk-lobby-actions">
                {host && (
                  <button type="button" className="button pdk-primary" disabled={!connected || !allReady || pending}
                    onClick={() => submit('match:start')}>
                    <Play size={16} /> 开始游戏
                  </button>
                )}
                {!allReady && (
                  <button type="button" className="button pdk-secondary" disabled={!connected} onClick={invite}>
                    邀请好友
                  </button>
                )}
              </div>
            </div>
          )}

          {active && drawing && (
            <div className="pdk-draw-stage">
              <div className="pdk-lead-banner pdk-draw-banner">
                <Crown size={18} className="pdk-crown" aria-hidden="true" />
                <span>首轮抽牌定庄 · 每人抽 1 张亮牌，点数最大者坐庄</span>
                <small className="pdk-phase-progress">{Object.keys(state.draws ?? {}).length}/{state.players.length} 已亮牌</small>
              </div>
              <div className="pdk-draw-pool" role="group" aria-label="抽牌定庄牌堆">
                {(state.drawPool ?? []).map((card, index) => {
                  const picker = state.drawPicks?.[index];
                  const canPick = enabled && !picker;
                  return (
                    <div className="pdk-draw-slot" key={index}>
                      {picker ? (
                        <Card card={card} />
                      ) : canPick ? (
                        <button
                          type="button"
                          className="pdk-card pdk-back pdk-draw-btn"
                          aria-label={`抽取第 ${index + 1} 张暗牌`}
                          onClick={() => act({ type: 'draw', index })}
                        >
                          <span>抽牌</span>
                        </button>
                      ) : (
                        <span className="pdk-card pdk-back" aria-hidden="true" />
                      )}
                      <small className="pdk-draw-owner">{picker ? nameBySeat(picker) : '待抽'}</small>
                    </div>
                  );
                })}
              </div>
              <div className="pdk-turn-row">
                <strong role="status">
                  {match.paused ? '等待玩家重连…' : myTurn ? '轮到你点击上方暗牌抽牌亮牌' : `等待 ${nameBySeat(turn)} 抽牌`}
                </strong>
                {match.clock && <TurnClock key={turnId} remaining={match.clock.remaining} running={available} phase="draw" hasTrick={false} />}
              </div>
            </div>
          )}

          {active && !drawing && (
            <div className="pdk-center-area">
              <div className="pdk-trick">
                {state.trick ? (
                  <>
                    <span className="pdk-trick-label">
                      {nameBySeat(state.trick.seat)} · <strong>{state.trick.combo.label}</strong>
                    </span>
                    <div className="pdk-trick-cards">
                      {state.trick.cards.map(card => <Card key={card} card={card} mini />)}
                    </div>
                  </>
                ) : (
                  <div className="pdk-lead-banner">
                    <Crown size={20} className="pdk-crown" aria-hidden="true" />
                    <span>
                      {(state.lastAction?.type === 'banker' || state.lastAction?.type === 'deal')
                        ? (state.draws?.[state.banker] !== undefined
                          ? `抽牌定庄：${nameBySeat(state.banker)}（${cardFace(state.draws[state.banker]).suit}${cardFace(state.draws[state.banker]).face}）摸 6 张先出`
                          : `上局胜者 ${nameBySeat(state.banker)} 坐庄，摸 6 张先出`)
                        : state.lastAction?.drewSeat
                          ? `${nameBySeat(state.lastAction.drewSeat)} 摸一张牌，重新领出`
                          : `${nameBySeat(state.turn)} 重新领出`}
                    </span>
                  </div>
                )}
              </div>

              <div className="pdk-turn-row">
                <strong role="status">
                  {match.paused
                    ? '等待玩家重连…'
                    : managed && myTurn
                      ? '托管中，自动操作'
                      : myTurn
                        ? (target ? '轮到你压牌' : '由你领出')
                        : `等待 ${nameBySeat(turn)} 出牌`}
                </strong>
                {match.clock && <TurnClock key={turnId} remaining={match.clock.remaining} running={available} phase="play" hasTrick={Boolean(target)} />}
              </div>
              {recentHistory.length > 0 && (
                <ol className="pdk-history-strip" aria-label="最近出牌" aria-live="polite">
                  {recentHistory.map((item, index) => (
                    <li key={`${item.at}-${index}`}>
                      <strong>{nameBySeat(item.seat)}</strong>
                      <span>{item.type === 'pass' ? '不出' : item.combo?.label ?? '出牌'}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {result && (
            <div className="pdk-settlement">
              <div className="pdk-result-title">
                <Trophy size={22} aria-hidden="true" />
                <h2>{result.winnerId === room.selfId ? '你赢了！' : `${nameBySeat(result.winner, result.winnerName)} 获胜`}</h2>
                {ownSeat && (
                  <span className={'pdk-badge ' + (result.winnerId === room.selfId ? 'pdk-badge-win' : 'pdk-badge-muted')}>
                    {result.winnerId === room.selfId ? '胜利' : '落败'}
                  </span>
                )}
              </div>
              <p className="pdk-result-sub">
                {result.forfeit
                  ? `${result.forfeit.playerName} ${forfeitLabels[result.forfeit.cause] ?? '提前结束'}`
                  : `底分 ${base} · ${multiplier} 倍${state?.bombs > 0 ? ` · 炸弹 ${state.bombs} 次` : ''}`}
              </p>
              {result.scores && (
                <ul className="pdk-scores" aria-label="本局得分">
                  <li className="pdk-scores-heading" aria-hidden="true">
                    <span>玩家</span>
                    <small>牌况 · 累计</small>
                    <strong>本局</strong>
                  </li>
                  {seats.map(seat => {
                    const score = result.scores[seat.id] ?? 0;
                    const total = seat.member ? room.scores?.[seat.member.id] : undefined;
                    const left = state?.remainingHands?.[seat.id]?.length ?? 0;
                    const detail = result.scoreDetails?.[seat.id];
                    return (
                      <li key={seat.id}>
                        <span title={nameBySeat(seat.id)}>
                          {state?.banker === seat.id && <Crown size={13} className="pdk-crown" aria-label="庄家" />}
                          {nameBySeat(seat.id)}
                        </span>
                        <small>
                          {left === 0 ? '已出完' : `剩 ${left} 张`}
                          {detail?.spring ? ' · 春天×2' : ''}
                          {detail?.bombMultiplier > 1 ? ` · 炸弹×${detail.bombMultiplier}` : ''}
                          {typeof total === 'number' ? ` · 累计 ${total > 0 ? '+' : ''}${total}` : ''}
                        </small>
                        <strong className={score > 0 ? 'pdk-positive' : score < 0 ? 'pdk-negative' : ''}>
                          {score > 0 ? '+' : ''}{score}
                        </strong>
                      </li>
                    );
                  })}
                </ul>
              )}
              {host && (
                <button type="button" className="button pdk-primary pdk-rematch" disabled={!connected || !allReady || pending}
                  onClick={() => submit('match:start')}>
                  <RotateCcw size={16} /> 再来一局
                </button>
              )}
              {!host && <p className="pdk-rematch-hint">等待房主开始下一局</p>}
            </div>
          )}
        </div>

        {ownSeat && !result && (
          <div className="pdk-footer">
            {active && !drawing && legalCombos.length > 1 && (
              <div className="pdk-wild-picker" role="group" aria-label="选择癞子组成的牌型">
                <span><Sparkles size={14} aria-hidden="true" /> 选择癞子牌型：</span>
                {legalCombos.map(option => (
                  <button
                    key={option.key}
                    type="button"
                    className={'button pdk-mini-btn ' + (activeCombo?.key === option.key ? 'pdk-primary' : 'pdk-secondary')}
                    onClick={() => setPickedComboKey(option.key)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}

            {active && !drawing && (
              <div className="pdk-actions" role="group" aria-label="出牌操作">
                <label className={'pdk-auto-pass' + (autoPass ? ' is-enabled' : '')}>
                  <input
                    type="checkbox"
                    checked={autoPass}
                    onChange={event => setAutoPass(event.target.checked)}
                  />
                  <span>无牌可压时自动不出</span>
                </label>
                <button type="button" className="button pdk-secondary" disabled={!canPass} onClick={() => act({ type: 'pass' })}>
                  不出
                </button>
                <button type="button" className="button pdk-secondary" disabled={!enabled || !suggestions.length} onClick={showHint}>
                  <Lightbulb size={16} /> 提示
                </button>
                <button
                  type="button"
                  className="button pdk-primary"
                  disabled={!enabled || !activeCombo}
                  onClick={() => act({ type: 'play', cards: chosen, combo: activeCombo })}
                >
                  出牌{activeCombo ? `（${activeCombo.label}）` : ''}
                </button>
              </div>
            )}

            <div className={'pdk-self-head' + (myTurn ? ' pdk-self-acting' : '')}>
              <div className="pdk-self-meta">
                <strong>
                  {state?.banker === ownSeat.id && <Crown size={14} className="pdk-crown" aria-label="庄家" />}
                  {ownSeat.member?.name ?? '你'} <small>你 · {ownSeat.label} · 手牌 {hand.length} 张{ownSeat.member && typeof room.scores?.[ownSeat.member.id] === 'number' ? ` · 累计 ${room.scores[ownSeat.member.id] > 0 ? '+' : ''}${room.scores[ownSeat.member.id]}` : ''}</small>
                </strong>
                {myTurn && match?.clock && (
                  <TurnClock key={turnId} remaining={match.clock.remaining} running={available} beepOnLow />
                )}
                {state?.draws?.[ownSeat.id] !== undefined && (
                  <span className="pdk-draw-tag">抽 {cardFace(state.draws[ownSeat.id]).suit}{cardFace(state.draws[ownSeat.id]).face}</span>
                )}
              </div>
              <div className="pdk-self-tools">
                {active && (
                  <div className="pdk-selection-info">
                    <span role="status">{managed ? '托管中' : selectionLabel}</span>
                    {chosen.length > 0 && (
                      <button type="button" className="icon-button" aria-label="清空选牌" title="清空选牌"
                        onClick={() => { setSelection({ turnId, cards: [] }); setPickedComboKey(null); }}>
                        <X size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {active && !drawing && (
              <HandCards
                key={state.id}
                cards={hand}
                chosen={chosen}
                disabled={!enabled}
                onSelect={toggleCard}
                onReplaceSelected={replaceSelected}
              />
            )}
          </div>
        )}
      </div>

      {rulesOpen && <RulesDialog onClose={() => setRulesOpen(false)} />}
    </section>
  );
}
