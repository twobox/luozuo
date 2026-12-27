import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Bot, CircleHelp, Crown, Ellipsis, Layers, Lightbulb, Link2, MessageCircle, Play,
  Spade, X, WifiOff,
} from 'lucide-react';
import { Dialog } from '../../src/components/Common.jsx';
import { Avatar } from './RoomUI.jsx';
import { FloatingSoundControl } from './FloatingSoundControl.jsx';
import { FloatingVoiceControl } from './FloatingVoiceControl.jsx';
import { Card, CardRow, HandCards, LastAction, OpponentSeat, Settlement, TurnClock } from './TableUI.jsx';
import { playCardSelectSound, playTurnSwitchSound } from '../../src/gameAudio.js';
import { seatPlayerLabel } from '../../src/playerLabel.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { useGameSound } from '../../src/useGameSound.js';
import { interpretations, suggestPlays } from './cards.js';
import { opponentPosition, presentationSeats } from './presentation.js';
import { useTableMotion } from './useTableMotion.js';
import { cardNotes, paodekuaiActionNotes, paodekuaiActionSpeech } from './sounds.js';
import './paodekuai-v2.css';

const AUTO_PASS_KEY = 'luozuo:paodekuai-v2:auto-pass';
function readAutoPass() {
  try { return localStorage.getItem(AUTO_PASS_KEY) === 'true'; } catch { return false; }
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

export function PaodekuaiV2View({ room, connected, send, confirm, invite, inviting, voice, onRoom, onRoomInfo, onLeave, onReturnToRoom, immersive, chatOpen, unreadChat, mobileChat, floatChatEntry, hasChatDraft, onAvatar, shortcutVolume, onShortcutVolumeChange }) {
  const { match } = room;
  const ownScore = room.scores?.[room.selfId] ?? 0;
  const ownScoreText = '累计 ' + (ownScore > 0 ? '+' : '') + ownScore;
  const state = match?.state;
  const result = match?.result;
  const active = Boolean(match && !result);
  const host = room.hostId === room.selfId;
  const [rulesOpen, setRulesOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  useEffect(() => {
    if (!moreOpen) return;
    const outside = e => { if (!moreRef.current?.contains(e.target)) setMoreOpen(false); };
    const escape = e => { if (e.key === 'Escape') setMoreOpen(false); };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape); };
  }, [moreOpen]);
  const [selection, setSelection] = useState({ matchId: null, cards: [] });
  const [pickedComboKey, setPickedComboKey] = useState(null);
  const [hint, setHint] = useState({ turnId: null, index: -1 });
  const [autoPass, setAutoPass] = useState(readAutoPass);
  const [autoPassRemaining, setAutoPassRemaining] = useState(0);
  const memberFor = id => room.members.find(member => member.id === id);
  const memberMemory = useRef({});
  for (const member of room.members) memberMemory.current[member.id] = member;
  const seats = presentationSeats(room, memberMemory.current);
  const ownIndex = match ? match.players.indexOf(room.selfId) : seats.findIndex(seat => seat.playerId === room.selfId);
  const ownSeat = seats[ownIndex] ?? null;
  const panelRef = useRef(null);
  const { finalMove, rememberHand } = useTableMotion({ root: panelRef, state, result, connected, ownSeat });
  const showBoard = active || finalMove;
  const otherSeats = ownSeat ? [...seats.slice(ownIndex + 1), ...seats.slice(0, ownIndex)] : seats;
  const allReady = room.seats.length >= 2 && room.seats.every(seat => Boolean(memberFor(seat.playerId)?.online));
  const turn = active ? state.turn : null;
  const myTurn = Boolean(ownSeat && turn === ownSeat.id);
  const managed = Boolean(ownSeat && match?.managedSeats?.[ownSeat.id]);
  const available = active && connected && !match.paused;
  const turnId = match?.clock?.id;
  const hand = state?.hand ?? [];
  // A preselection belongs to the match, not a turn. Revalidate it against both
  // the actual current hand and the latest target; only a legal my-turn play can submit.
  const chosen = selection.matchId === state?.id ? selection.cards.filter(card => hand.includes(card)) : [];
  const target = state?.trick?.combo ?? null;
  const drawing = active && state?.phase === 'draw';
  const canSelect = Boolean(ownSeat && available && !drawing && !managed && !pending);
  const enabled = available && myTurn && !managed && !pending;
  const legalCombos = !drawing && chosen.length ? interpretations(chosen, target) : [];
  const activeCombo = legalCombos.find(c => c.key === pickedComboKey) ?? legalCombos[0] ?? null;
  const suggestions = enabled && !drawing ? suggestPlays(hand, target) : [];
  const canPass = enabled && !drawing && (Boolean(target) || suggestions.length === 0);
  const cannotBeat = enabled && !drawing && suggestions.length === 0;
  const shouldAutoPass = Boolean(autoPass && cannotBeat && canPass);
  const display = state?.tableDisplay;
  const actions = display?.actions ?? state?.actions ?? {};
  const completed = display?.completed ?? null;

  const sound = useGameSound({
    match, connected, myTurn: available && myTurn, selfId: room.selfId,
    actionNotes: paodekuaiActionNotes, actionSpeech: paodekuaiActionSpeech,
    won: result?.winnerId === room.selfId, previewNotes: cardNotes,
  });
  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true, volume: 0.24 });
  const base = state?.base ?? room.settings?.base ?? 1;
  const multiplier = result?.multiplier ?? 2 ** (state?.bombs ?? 0);

  function setAutoPassPreference(value) {
    setAutoPass(value);
    try { localStorage.setItem(AUTO_PASS_KEY, String(value)); } catch { /* storage can be disabled */ }
  }

  function nameBySeat(seatId, fallback) {
    const seat = seats.find(item => item.id === seatId);
    if (seat?.member) return seatPlayerLabel(seat);
    return fallback || seat?.label || seatId || '';
  }

  async function submit(event, payload, automatic = false) {
    if (pendingRef.current || !connected) return;
    pendingRef.current = true;
    setPending(true);
    try {
      const ok = await send(event, payload);
      if (ok && event === 'match:play' && payload?.type === 'play') {
        setSelection({ matchId: null, cards: [] });
        setPickedComboKey(null);
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function act(payload, automatic = false) {
    if (!state || !enabled || pendingRef.current) return;
    if (payload.type === 'play') rememberHand(payload.cards);
    return submit('match:play', { ...payload, id: state.id, version: state.version, turnId }, automatic);
  }

  function replaceSelected(nextCards) {
    setHint({ turnId, index: -1 });
    setPickedComboKey(null);
    setSelection({ matchId: state?.id, cards: nextCards });
  }
  function toggleCard(card) {
    const selected = chosen.includes(card);
    playCardSelectSound(!selected);
    replaceSelected(selected ? chosen.filter(item => item !== card) : [...chosen, card]);
  }
  function showHint() {
    if (!suggestions.length) return;
    const index = hint.turnId !== turnId ? 0 : (hint.index + 1) % suggestions.length;
    const next = suggestions[index];
    setHint({ turnId, index });
    setSelection({ matchId: state.id, cards: next.cards });
    setPickedComboKey(next.combo.key);
    playCardSelectSound(true);
  }

  const prevTurnRef = useRef(null);
  useEffect(() => {
    if (!available || !state?.turn) { prevTurnRef.current = null; return; }
    if (prevTurnRef.current && prevTurnRef.current !== state.turn && state.turn !== ownSeat?.id) playTurnSwitchSound(0.72);
    prevTurnRef.current = state.turn;
  }, [available, state?.turn, ownSeat?.id]);

  // Re-check the exact turn at execution; stale timers must never send a pass
  // against the next player's turn. Preselected cards do not suppress an opt-in
  // pass when no legal move exists anywhere in the player's hand.
  const autoKey = state?.id + ':' + turnId + ':' + state?.version;
  const autoRef = useRef(null);
  autoRef.current = { key: autoKey, allowed: shouldAutoPass, act };
  useEffect(() => {
    if (!shouldAutoPass || !turnId) { setAutoPassRemaining(0); return; }
    const deadline = Date.now() + 3000;
    const update = () => setAutoPassRemaining(Math.ceil(Math.max(0, deadline - Date.now()) / 1000));
    update();
    const clock = setInterval(update, 100);
    const timer = setTimeout(() => {
      const current = autoRef.current;
      if (current?.key === autoKey && current.allowed) void current.act({ type: 'pass' }, true);
      setAutoPassRemaining(0);
    }, 3000);
    return () => { clearInterval(clock); clearTimeout(timer); };
  }, [shouldAutoPass, autoKey, turnId]);

  const turnText = finalMove ? '本局结束' : !connected ? '正在重连…' : match?.paused ? '等待重连…' : managed ? '托管中'
    : myTurn ? (drawing ? '轮到你抽牌' : target ? '轮到你压牌' : '由你领出')
      : '等待 ' + nameBySeat(turn) + (drawing ? ' 抽牌' : ' 出牌');
  const visibleTrick = state?.trick ?? completed?.trick;
  const topSeat = otherSeats.length % 2 === 1 || otherSeats.length === 6;

  return <section ref={panelRef} className={'pdk-panel' + (immersive ? ' pdk-panel-immersive' : '')} aria-label="跑得快 V2 牌桌">
    <header className="pdk-toolbar">
      <div className="pdk-toolbar-left">
        {immersive && <button type="button" className="icon-button pdk-exit-tool" aria-label="退出房间" title="退出房间" onClick={onLeave}><ArrowLeft size={23}/></button>}
        {immersive ? <button type="button" className="pdk-brand pdk-room-info-tool" aria-label="房间信息" title="房间信息与认输" onClick={onRoomInfo}><strong>跑得快 V2</strong><small>{room.code}</small></button>
          : <div className="pdk-brand"><strong>跑得快 V2</strong><small>{room.code}</small></div>}
      </div>
      <div className="pdk-stakes" aria-label="牌局信息">
        <span className="pdk-stake">底 <b>{base}</b></span>
        {state && !drawing && <span className="pdk-stake pdk-stock" aria-label="剩余牌堆"><Layers size={14} aria-hidden="true"/> <b>{state.stockCount}</b><span className="pdk-stake-unit">张</span></span>}
        {state && <span className="pdk-stake"><b>{multiplier} 倍</b>{state.bombs > 0 && <small className="pdk-bombs"> · 炸 {state.bombs}</small>}</span>}
      </div>
      <div className="pdk-tools">
        {immersive && <button type="button" className="icon-button pdk-invite-tool" disabled={!connected || inviting} onClick={invite} aria-label="邀请好友" title="邀请好友"><Link2 size={18}/></button>}
        <div ref={moreRef} className={'pdk-more' + (moreOpen ? ' is-open' : '')}>
          <button type="button" className="icon-button pdk-more-trigger" aria-label="更多工具" aria-expanded={moreOpen} onClick={() => setMoreOpen(v => !v)}><Ellipsis size={22}/></button>
          <div className="pdk-extra-tools">
        <FloatingSoundControl bgmLevel={bgm.level} soundLevel={sound.level} onBgmChange={bgm.setLevel} onSoundChange={sound.setLevel} />
        <FloatingVoiceControl voice={voice} connected={connected} {...{shortcutVolume,onShortcutVolumeChange}} />
        <button type="button" className="icon-button pdk-help" aria-label="跑得快 V2 玩法" title="玩法" onClick={() => { setMoreOpen(false); setRulesOpen(true); }}><CircleHelp size={19}/></button>
        {active && ownSeat && <>
          <button type="button" className={'icon-button pdk-manage-tool' + (managed ? ' pdk-managing' : '')}
            disabled={!connected || pending} aria-label={managed ? '取消托管' : '托管'} aria-pressed={managed}
            title={managed ? '取消托管' : '托管'} onClick={() => { setMoreOpen(false); void submit('match:manage', { enabled: !managed }); }}><Bot size={20}/></button>
        </>}
          </div>
        </div>
        {immersive && <button type="button" className={'icon-button pdk-room-tool' + (chatOpen ? ' pdk-chat-active' : '') + (mobileChat && floatChatEntry ? ' pdk-chat-entry-reserved' : '')} aria-label={chatOpen ? "关闭聊天" : "聊天"} aria-expanded={chatOpen} aria-hidden={mobileChat && floatChatEntry || undefined} tabIndex={mobileChat && floatChatEntry ? -1 : undefined} title={chatOpen ? "关闭聊天" : "聊天"} onClick={onRoom}><MessageCircle size={20}/>{unreadChat && !chatOpen && <i className="pdk-chat-dot" aria-label="有新消息"/>}{mobileChat && hasChatDraft && !chatOpen && <i className="pdk-chat-draft-dot" aria-label="有未发送草稿"/>}</button>}
      </div>
    </header>
    {immersive && <div className="pdk-mobile-chat-preview" aria-hidden="true"/>}
    <div className={'pdk-table' + (drawing ? ' pdk-drawing' : '') + (result && !finalMove ? ' pdk-finished' : '') + (!match ? ' pdk-lobby' : '')}>
      {result && !finalMove ? <Settlement {...{ result, state, room, seats, nameBySeat, base, multiplier, host, allReady, connected, pending, immersive }}
        onRematch={() => submit('match:start')} onRoom={onReturnToRoom} />
      : <>
        <div className={'pdk-board' + (topSeat ? ' pdk-has-top-seat' : '')} data-opponents={otherSeats.length}
          style={{ '--seat-columns': Math.max(1, Math.min(otherSeats.length, 3)) }}>
          <div className="pdk-opponents" aria-label="其他玩家">
            {otherSeats.map((seat, index) => <OpponentSeat key={seat.id} seat={seat} state={state} action={actions[seat.id]}
              completed={Boolean(completed)} totalScore={room.scores?.[seat.playerId ?? seat.member?.id]}
              isTurn={active && turn === seat.id} clock={match?.clock} clockRunning={available} drawing={drawing}
              active={showBoard} managed={active && match?.managedSeats?.[seat.id]} disconnected={Boolean(match?.disconnectManagedSeats?.[seat.id])} position={opponentPosition(otherSeats.length, index)} />)}
          </div>
          <div className="pdk-arena">
            {!match && <div className="pdk-lobby-box">
              <Spade size={29} className="pdk-crown" aria-hidden="true" />
              <h2>{room.seats.length} 人桌</h2>
              <p>{allReady ? '所有座位已就绪' : '等待玩家入座或添加机器人'}</p>
              <div className="pdk-lobby-actions">
                {host && <button type="button" className="button pdk-primary" disabled={!connected || !allReady || pending}
                  onClick={() => submit('match:start')}><Play size={16}/> 开始游戏</button>}
              </div>
            </div>}
            {active && drawing && <div className="pdk-draw-stage">
              <div className="pdk-draw-title"><Crown size={17} className="pdk-crown"/> 抽牌定庄 <small>{Object.keys(state.draws ?? {}).length}/{state.players.length} 已亮牌</small></div>
              <div className="pdk-draw-pool" style={{ '--pool-columns': (state.drawPool?.length ?? 6) <= 6 ? 3 : 4 }} role="group" aria-label="抽牌定庄牌堆">
                {(state.drawPool ?? []).map((card, index) => {
                  const picker = state.drawPicks?.[index];
                  return <div className="pdk-draw-slot" data-draw-index={index} key={index}>
                    {picker ? <Card card={card}/> : enabled ? <button type="button" className="pdk-card pdk-back pdk-draw-btn"
                      aria-label={'抽取第 ' + (index + 1) + ' 张暗牌'} onClick={() => act({ type: 'draw', index })}><Spade size={20}/><span>抽牌</span></button>
                      : <span className="pdk-card pdk-back" aria-hidden="true"><Spade size={19}/></span>}
                    <small>{picker ? (picker === ownSeat?.id ? '你' : nameBySeat(picker)) : '待抽'}</small>
                  </div>;
                })}
              </div>
              {!ownSeat && <div className="pdk-turn-row"><strong role="status">{turnText}</strong></div>}
            </div>}
            {showBoard && !drawing && <div className={'pdk-center-area' + (completed ? ' pdk-center-completed' : '')}>
              <div className="pdk-trick">
                {visibleTrick ? <>
                  <span className="pdk-trick-eyebrow">{completed ? '上一轮' : ''}</span>
                  <strong className="pdk-trick-label"><span className="pdk-trick-owner">{visibleTrick.seat === ownSeat?.id ? "你" : nameBySeat(visibleTrick.seat)}</span><span>{visibleTrick.combo.label}</span></strong>
                  <CardRow cards={visibleTrick.cards} combo={visibleTrick.combo} className="pdk-trick-cards" label={completed ? '上一轮最大牌' : '当前桌面牌'}/>
                </> : <>
                  <Crown size={26} className="pdk-crown" aria-hidden="true"/>
                  <strong className="pdk-trick-label">{state.lastAction?.type === 'banker' || state.lastAction?.type === 'deal' ? '庄家先出' : '新一轮领出'}</strong>
                  <span className="pdk-trick-eyebrow">{nameBySeat(turn)}</span>
                </>}
              </div>
              {completed && <span className="pdk-round-note">{nameBySeat(completed.trick.seat)}{completed.drewSeat ? ' · 摸1张，重新领出' : ' · 重新领出'}</span>}
              {!ownSeat && <div className="pdk-turn-row"><strong role="status">{turnText}</strong></div>}
            </div>}
          </div>
        </div>
        {ownSeat && drawing && <div className="pdk-draw-self">
          <div className="pdk-draw-identity"><button type="button" className="pdk-self-avatar-tool" aria-label="选择头像" disabled={!connected} onClick={onAvatar}><Avatar member={ownSeat.member} managed={managed}/></button><div className="pdk-self-meta"><strong title={ownSeat.member?.name}><span className="pdk-seat-name">{ownSeat.member?.name ?? '你'}</span> <small>你 · {ownSeat.label}</small></strong><small title={ownScoreText}>{ownScoreText}</small></div></div>
          <LastAction drawing drawCard={state.draws?.[ownSeat.id]} label="你的抽牌"/>
          <div className={'pdk-turn-row pdk-self-turn' + (myTurn ? ' pdk-my-turn' : '')}>
            <strong role="status">{pending && myTurn ? '抽牌中…' : turnText}</strong>
            {myTurn && !pending && match.clock && <TurnClock key={turnId} remaining={match.clock.remaining} running={available} beepOnLow/>}
          </div>
        </div>}
        {ownSeat && showBoard && !drawing && <div className={'pdk-footer' + (myTurn ? ' pdk-footer-my-turn' : '')}>
          <div className="pdk-meta-row">
            <div className={'pdk-self-head' + (visibleTrick?.seat === ownSeat.id ? ' pdk-owns-target' : '') + (myTurn ? ' pdk-acting' : '')} data-self-seat={ownSeat.id}>
              <button type="button" className="pdk-self-avatar-tool" aria-label="选择头像" disabled={!connected} onClick={onAvatar}><Avatar member={ownSeat.member} managed={managed}/></button>
              <div className="pdk-self-meta">
                <strong>{state.banker === ownSeat.id && <Crown size={13} className="pdk-crown" aria-label="庄家"/>}{ownSeat.member?.name ?? '你'} <small>你 · {ownSeat.label}</small></strong>
                <small title={ownScoreText}>手牌 {hand.length} 张 · {ownScoreText}</small>
              </div>
              <div className="pdk-self-action">{actions[ownSeat.id] && <small>{completed ? '上轮' : '本轮'}</small>}<LastAction action={actions[ownSeat.id]} completed={Boolean(completed)} label="我的最近操作"/></div>
            </div>
            <div className={'pdk-turn-row pdk-self-turn' + (myTurn ? ' pdk-my-turn' : '')}>
              {!connected && <WifiOff size={14}/>}<strong role="status">{turnText}</strong>
              {myTurn && !shouldAutoPass && !pending && match.clock && <TurnClock key={turnId} remaining={match.clock.remaining} running={available} beepOnLow/>}
              {legalCombos.length > 1 && <select className="pdk-combo-picker" value={activeCombo?.key ?? ''} disabled={!canSelect} aria-label="选择癞子组成的牌型"
                onChange={event => setPickedComboKey(event.target.value)}>{legalCombos.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select>}
            </div>
            <label className={'pdk-auto-pass' + (autoPass ? ' is-enabled' : '')}>
              <input type="checkbox" checked={autoPass} onChange={event => setAutoPassPreference(event.target.checked)} />
              <span title="没有符合规则的可压牌时，3 秒后自动不出">无牌自动不出</span>
            </label>
          </div>
          <div className="pdk-actions" role="group" aria-label="出牌操作">
            <button type="button" className={'button pdk-secondary' + (cannotBeat ? ' pdk-pass-primary' : '')} disabled={!canPass} aria-label="不出" onClick={() => act({ type: 'pass' })}>不出{shouldAutoPass && <small className="pdk-auto-countdown">{autoPassRemaining || 3}s</small>}</button>
            <button type="button" className="button pdk-secondary" disabled={!enabled || !suggestions.length} onClick={showHint}><Lightbulb size={16}/>提示</button>
            <button type="button" className="button pdk-primary" disabled={!enabled || !activeCombo} onClick={() => act({ type: 'play', cards: chosen, combo: activeCombo })}>出牌</button>
            <button type="button" className="pdk-clear" title="清空选牌" aria-label="清空选牌" disabled={!chosen.length || pending || finalMove} onClick={() => replaceSelected([])}><X size={19}/></button>
          </div>
          <HandCards key={state.id} cards={hand} chosen={chosen} disabled={!canSelect} onSelect={toggleCard} onReplaceSelected={replaceSelected} />
        </div>}
      </>}
    </div>
    {rulesOpen && <RulesDialog onClose={() => setRulesOpen(false)}/>}
  </section>;
}
