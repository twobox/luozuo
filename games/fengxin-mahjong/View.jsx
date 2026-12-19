import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Flag, Music, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { useGameSound } from '../../src/useGameSound.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { playCardSelectSound, playGameSfx, playGameVoice } from '../../src/gameAudio.js';
import { playerLabel } from '../../src/playerLabel.js';
import { kindLabel, kindShort, tileKind } from './tiles.js';
import { mahjongActionNotes, mahjongActionSpeech } from './sounds.js';
import './mahjong.css';

const SEAT_ORDER = ['east', 'south', 'west', 'north'];
const WIN_TYPE_LABELS = {
  zimo: '自摸胡牌',
  dianpao: '点炮胡牌',
  qianggang: '抢杠胡',
  gangkai: '杠上开花',
  tianhu: '天胡',
  dihu: '地胡',
  draw: '海底流局',
};

function TileFace({ tileId, kind: rawKind, jing, small = false, hidden = false, highlight = false, selected = false, clickable = false, onClick, onDoubleClick }) {
  if (hidden) {
    return <span className={'mj-tile mj-tile-back' + (small ? ' mj-tile-sm' : '')} aria-hidden="true" />;
  }
  const kind = rawKind !== undefined ? rawKind : tileKind(tileId);
  const info = kindShort(kind);
  const isMain = jing && kind === jing.main;
  const isSub = jing && kind === jing.sub;
  const classes = [
    'mj-tile',
    `mj-suit-${info.suit}`,
    small ? 'mj-tile-sm' : '',
    isMain ? 'mj-jing-main' : isSub ? 'mj-jing-sub' : '',
    highlight ? 'mj-tile-highlight' : '',
    selected ? 'mj-tile-selected' : '',
    clickable ? 'mj-tile-clickable' : '',
  ].filter(Boolean).join(' ');

  const content = (
    <>
      {isMain && <i className="mj-jing-tag main">正</i>}
      {isSub && <i className="mj-jing-tag sub">副</i>}
      <span className="mj-tile-top">{info.top}</span>
      {info.bottom && <span className="mj-tile-bottom">{info.bottom}</span>}
    </>
  );

  if (clickable) {
    return (
      <button type="button" className={classes} onClick={onClick} onDoubleClick={onDoubleClick} aria-label={kindLabel(kind)}>
        {content}
      </button>
    );
  }
  return <span className={classes} aria-label={kindLabel(kind)}>{content}</span>;
}

function MeldRow({ melds, jing }) {
  if (!melds?.length) return null;
  return (
    <div className="mj-melds">
      {melds.map((meld, idx) => (
        <div className="mj-meld-group" key={idx}>
          {meld.tiles.map((id, i) => (
            <TileFace
              key={id}
              tileId={id}
              jing={jing}
              small
              hidden={meld.type === 'anKong' && i < 3}
            />
          ))}
        </div>
      ))}
    </div>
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

export function FengxinMahjongView({ room, connected, send, confirm }) {
  const match = room.match;
  const state = match?.state;
  const result = match?.result;
  const active = Boolean(match && !result);

  const memberById = useMemo(() => new Map(room.members.map(m => [m.id, m])), [room.members]);
  const selfSeatObj = room.seats.find(s => s.playerId === room.selfId);
  const selfSeat = selfSeatObj?.id ?? null;

  const [selectedTile, setSelectedTile] = useState(null);
  const [busy, setBusy] = useState(false);

  const seconds = useCountdown(match?.clock, match?.paused);

  // 音效与背景音乐
  const sound = useGameSound({
    match,
    active,
    notes: mahjongActionNotes,
  });
  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true, volume: 0.22 });

  const prevStateRef = useRef(null);
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;
    if (!state || !sound.enabled) return;
    const speech = mahjongActionSpeech(state, prev);
    if (!speech) return;
    if (speech.sfx) playGameSfx(speech.sfx);
    if (speech.voice) playGameVoice(speech.voice, speech.text);
  }, [state, sound.enabled]);

  // 轮次变化时清理选中
  useEffect(() => {
    setSelectedTile(null);
  }, [state?.version]);

  // 计算以当前玩家为下方视角的四方座位：[bottom, right, top, left]
  const baseIdx = selfSeat ? SEAT_ORDER.indexOf(selfSeat) : 0;
  const perspective = [0, 1, 2, 3].map(offset => SEAT_ORDER[(baseIdx + offset) % 4]);
  const [bottomSeat, rightSeat, topSeat, leftSeat] = perspective;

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

  // 当前自己手牌（把刚摸的牌放到最右侧单独隔开）
  const myHandRaw = (state && selfSeat && state.hands[selfSeat]) ? state.hands[selfSeat] : [];
  const myDrawn = (state && selfSeat && state.turn === selfSeat && state.lastDrawn && myHandRaw.includes(state.lastDrawn))
    ? state.lastDrawn
    : null;
  const myHandMain = myDrawn ? myHandRaw.filter(id => id !== myDrawn) : myHandRaw;
  const myTurn = Boolean(active && state?.phase === 'play' && state.turn === selfSeat);
  const myClaim = active ? state?.myClaim : null;
  const selfActions = myTurn ? state?.selfActions : null;

  function renderOpponent(seatId, posClass) {
    const { seat, member, totalScore } = seatInfo(seatId);
    const isTurn = active && state?.turn === seatId;
    const isBanker = state?.banker === seatId;
    const count = state ? state.handCounts[seatId] : 0;
    const melds = state ? state.melds[seatId] : [];
    const revealedHand = result && state?.hands?.[seatId];

    return (
      <div className={`mj-seat mj-seat-${posClass}${isTurn ? ' is-turn' : ''}`}>
        <div className="mj-seat-badge">
          <span className="mj-wind">{seat?.label?.[0]}</span>
          {isBanker && <span className="mj-banker-pill">庄</span>}
          <strong className="mj-name">{member?.name ?? '空座位'}</strong>
          {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
          {!active && member && seat?.ready && <span className="mj-ready-pill">已准备</span>}
          {typeof totalScore === 'number' && (
            <span className={'mj-score-pill' + (totalScore > 0 ? ' pos' : totalScore < 0 ? ' neg' : '')}>
              {totalScore > 0 ? `+${totalScore}` : totalScore}
            </span>
          )}
        </div>
        {state && (
          <div className="mj-seat-tiles">
            <MeldRow melds={melds} jing={state.jing} />
            {revealedHand ? (
              <div className="mj-hand-mini">
                {revealedHand.map(id => <TileFace key={id} tileId={id} jing={state.jing} small />)}
              </div>
            ) : (
              <div className="mj-back-count" title={`剩余 ${count} 张手牌`}>
                {Array.from({ length: Math.min(count, posClass === 'top' ? 13 : 8) }).map((_, i) => (
                  <span key={i} className="mj-mini-back" />
                ))}
                <span className="mj-count-num">{count}张</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderDiscardRiver(seatId, posClass) {
    const list = state?.discards?.[seatId] ?? [];
    const latest = state?.lastDiscard;
    return (
      <div className={`mj-river mj-river-${posClass}`}>
        {list.map((id, idx) => (
          <TileFace
            key={id}
            tileId={id}
            jing={state.jing}
            small
            highlight={Boolean(latest && latest.seat === seatId && latest.tile === id && idx === list.length - 1)}
          />
        ))}
      </div>
    );
  }

  return (
    <section className="play-panel mj-panel" aria-label="奉新麻将牌桌">
      <div className="mj-toolbar">
        <div className="mj-toolbar-left">
          <span className="mj-chip">底分 {room.settings?.baseScore ?? 1}</span>
          <span className="mj-chip">小七对 ×{room.settings?.smallSevenMult ?? 4}</span>
          <span className="mj-chip">{room.settings?.sameSong === false ? '无下精' : '同一首歌'}</span>
        </div>
        <div className="mj-toolbar-right">
          {active && seconds !== null && (
            <span className={'mj-clock' + (seconds <= 5 ? ' urgent' : '')}>
              <Clock size={14} /> {seconds}s
            </span>
          )}
          <button
            type="button"
            className={'icon-button mj-audio-btn' + (bgm.enabled ? '' : ' muted')}
            aria-label={bgm.enabled ? '关闭背景音乐' : '开启背景音乐'}
            aria-pressed={bgm.enabled}
            title={bgm.enabled ? '关闭背景音乐' : '开启背景音乐'}
            onClick={bgm.toggle}
          >
            <Music size={17} />
          </button>
          <button
            type="button"
            className={'icon-button mj-audio-btn' + (sound.enabled ? '' : ' muted')}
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

      <div className="mj-table">
        {/* 上方（对家） */}
        <div className="mj-row-top">
          {renderOpponent(topSeat, 'top')}
        </div>

        {/* 中间三列：左（上家） + 牌桌中心 + 右（下家） */}
        <div className="mj-row-mid">
          {renderOpponent(leftSeat, 'left')}

          <div className="mj-center">
            {state ? (
              <>
                <div className="mj-center-hud">
                  <div className="mj-jing-box" title="上精：正精+2，副精+1，均可当百搭">
                    <span className="mj-jing-label"><Sparkles size={13} /> 上精</span>
                    <div className="mj-jing-pair">
                      <TileFace kind={state.jing.main} jing={state.jing} small />
                      <TileFace kind={state.jing.sub} jing={state.jing} small />
                    </div>
                  </div>
                  <div className="mj-wall-box">
                    <strong>余 {state.remaining} 张</strong>
                    <span>海底 {state.seaBottom} 张</span>
                    {active && state.turn && (
                      <em className="mj-turn-tip">
                        轮到 {seatName(state.turn)}
                      </em>
                    )}
                    {active && (state.phase === 'claim' || state.phase === 'robKong') && (
                      <em className="mj-turn-tip">等待吃碰杠胡响应…</em>
                    )}
                  </div>
                </div>

                <div className="mj-rivers-grid">
                  {renderDiscardRiver(topSeat, 'top')}
                  <div className="mj-rivers-mid">
                    {renderDiscardRiver(leftSeat, 'left')}
                    {renderDiscardRiver(rightSeat, 'right')}
                  </div>
                  {renderDiscardRiver(bottomSeat, 'bottom')}
                </div>
              </>
            ) : (
              <div className="mj-lobby-center">
                <h3>奉新麻将</h3>
                <p>字可成顺 · 正副精百搭 · 霸王精冲关 · 同一首歌</p>
                <p className="mj-ready-status">
                  {allSeated ? `已准备 ${readyCount} / 4 人，全员准备后自动发牌` : '四人入座并全部准备后自动发牌'}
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

          {renderOpponent(rightSeat, 'right')}
        </div>

        {/* 下方（自己或观战默认东风） */}
        <div className="mj-row-bottom">
          {(() => {
            const { seat, member, totalScore } = seatInfo(bottomSeat);
            const isBanker = state?.banker === bottomSeat;
            return (
              <div className={'mj-self-header' + (myTurn ? ' is-turn' : '')}>
                <div className="mj-seat-badge">
                  <span className="mj-wind">{seat?.label?.[0]}</span>
                  {isBanker && <span className="mj-banker-pill">庄</span>}
                  <strong className="mj-name">{member?.name ?? '空座位'}{selfSeat === bottomSeat ? '（你）' : ''}</strong>
                  {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
                  {!active && member && seat?.ready && <span className="mj-ready-pill">已准备</span>}
                  {typeof totalScore === 'number' && (
                    <span className={'mj-score-pill' + (totalScore > 0 ? ' pos' : totalScore < 0 ? ' neg' : '')}>
                      累计 {totalScore > 0 ? `+${totalScore}` : totalScore}
                    </span>
                  )}
                </div>
                {state?.waiting?.length > 0 && active && (
                  <div className="mj-waiting-bar" aria-label="听牌提示">
                    <span>听牌：</span>
                    {state.waiting.slice(0, 12).map(k => (
                      <em key={k} className="mj-wait-chip">{kindLabel(k)}</em>
                    ))}
                    {state.waiting.length > 12 && <em className="mj-wait-chip">+{state.waiting.length - 12}</em>}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 操作浮层：吃/碰/杠/胡 或 自己回合动作 */}
          {myClaim && (
            <div className="mj-action-bar claim-bar" role="region" aria-label="吃碰杠胡操作">
              <span className="mj-claim-prompt">
                {myClaim.phase === 'robKong' ? '抢杠胡：' : `${seatName(myClaim.from)} 打出 `}
                <b>{kindLabel(tileKind(myClaim.tile))}</b>
              </span>
              {myClaim.options.hu && (
                <button type="button" className="button mj-btn-hu" disabled={busy}
                  onClick={() => act({ type: 'claim', choice: 'hu' })}>胡！</button>
              )}
              {myClaim.options.mingKong && (
                <button type="button" className="button mj-btn-gang" disabled={busy}
                  onClick={() => act({ type: 'claim', choice: 'mingKong' })}>明杠</button>
              )}
              {myClaim.options.peng && (
                <button type="button" className="button mj-btn-peng" disabled={busy}
                  onClick={() => act({ type: 'claim', choice: 'peng' })}>碰</button>
              )}
              {myClaim.options.chi?.map((opt, idx) => (
                <button key={idx} type="button" className="button mj-btn-chi" disabled={busy}
                  onClick={() => act({ type: 'claim', choice: 'chi', optionIndex: idx })}>
                  吃 {opt.label}
                </button>
              ))}
              <button type="button" className="button button-outline" disabled={busy}
                onClick={() => act({ type: 'claim', choice: 'pass' })}>过</button>
            </div>
          )}

          {myTurn && (
            <div className="mj-action-bar" role="region" aria-label="出牌操作">
              {selfActions?.canHu && (
                <button type="button" className="button mj-btn-hu" disabled={busy}
                  onClick={() => act({ type: 'hu' })}>自摸胡！</button>
              )}
              {selfActions?.anKongs?.map(k => (
                <button key={`an-${k.kind}`} type="button" className="button mj-btn-gang" disabled={busy}
                  onClick={() => act({ type: 'anKong', kind: k.kind })}>
                  {k.isSubJing ? `副精杠 ${k.label} (+10)` : `暗杠 ${k.label}`}
                </button>
              ))}
              {selfActions?.buKongs?.map(k => (
                <button key={`bu-${k.kind}`} type="button" className="button mj-btn-gang" disabled={busy}
                  onClick={() => act({ type: 'buKong', kind: k.kind })}>
                  {k.isSubJing ? `副精补杠 ${k.label} (+10)` : `补杠 ${k.label}`}
                </button>
              ))}
              <button
                type="button"
                className="button button-primary"
                disabled={busy || !selectedTile}
                onClick={() => selectedTile && act({ type: 'discard', tile: selectedTile })}
              >
                {selectedTile ? `打出 ${kindLabel(tileKind(selectedTile))}` : '点击手牌出牌'}
              </button>
            </div>
          )}

          {/* 自己副露与手牌 */}
          {state && (
            <div className="mj-self-rack">
              <MeldRow melds={state.melds[bottomSeat]} jing={state.jing} />
              <div className="mj-hand">
                {(selfSeat === bottomSeat ? myHandMain : (state.hands[bottomSeat] ?? [])).map(id => (
                  <TileFace
                    key={id}
                    tileId={id}
                    jing={state.jing}
                    clickable={myTurn}
                    selected={selectedTile === id}
                    onClick={() => {
                      if (!myTurn) return;
                      if (selectedTile === id) act({ type: 'discard', tile: id });
                      else {
                        playCardSelectSound(true);
                        setSelectedTile(id);
                      }
                    }}
                    onDoubleClick={() => myTurn && act({ type: 'discard', tile: id })}
                  />
                ))}
                {myDrawn && (
                  <div className="mj-drawn-slot">
                    <TileFace
                      tileId={myDrawn}
                      jing={state.jing}
                      clickable={myTurn}
                      selected={selectedTile === myDrawn}
                      onClick={() => {
                        if (!myTurn) return;
                        if (selectedTile === myDrawn) act({ type: 'discard', tile: myDrawn });
                        else {
                          playCardSelectSound(true);
                          setSelectedTile(myDrawn);
                        }
                      }}
                      onDoubleClick={() => myTurn && act({ type: 'discard', tile: myDrawn })}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 结算面板 */}
        {result && state?.settlement && (
          <div className="mj-settlement" role="dialog" aria-label="本局结算">
            <div className="mj-settlement-head">
              <h3>
                {WIN_TYPE_LABELS[state.settlement.winType] ?? '本局结束'}
                {state.settlement.winner && ` · ${seatName(state.settlement.winner)} 胜出`}
              </h3>
              {state.settlement.huTags?.length > 0 && (
                <div className="mj-tags">
                  {state.settlement.huTags.map(tag => <span key={tag} className="mj-tag">{tag}</span>)}
                </div>
              )}
            </div>

            {state.downJing && (
              <div className="mj-down-jing">
                <span>同一首歌（下精）：翻出 <b>{kindLabel(state.downJing.flipped)}</b></span>
                <div className="mj-down-jing-tiles">
                  <span>正(+2): {state.downJing.mains.map(kindLabel).join('、')}</span>
                  <span>副(+1): {state.downJing.subs.map(kindLabel).join('、')}</span>
                </div>
              </div>
            )}

            <table className="mj-score-table">
              <thead>
                <tr>
                  <th>玩家</th>
                  <th>胡分</th>
                  <th>上精</th>
                  <th>下精</th>
                  <th>杠分</th>
                  <th>本局</th>
                  <th>累计</th>
                </tr>
              </thead>
              <tbody>
                {SEAT_ORDER.map(s => {
                  const { totalScore } = seatInfo(s);
                  const b = state.settlement.breakdown[s];
                  const fmt = v => (v > 0 ? `+${v}` : String(v));
                  const upNote = [
                    b.upJingDetail?.bawang ? '霸王' : '',
                    b.upJingDetail?.chongguanMult > 1 ? `冲关×${b.upJingDetail.chongguanMult}` : '',
                  ].filter(Boolean).join('/');
                  return (
                    <tr key={s} className={s === state.settlement.winner ? 'winner-row' : ''}>
                      <td>
                        {seatName(s, s)}
                        {s === state.banker && <em> 庄</em>}
                      </td>
                      <td>{fmt(b.hu)}</td>
                      <td>{fmt(b.upJing)}{upNote && <small> ({upNote})</small>}</td>
                      <td>{fmt(b.downJing)}</td>
                      <td>{fmt(b.kong)}</td>
                      <td className={b.total > 0 ? 'pos' : b.total < 0 ? 'neg' : ''}><strong>{fmt(b.total)}</strong></td>
                      <td>{typeof totalScore === 'number' ? fmt(totalScore) : '0'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {selfSeatObj && (
              <div className="mj-settlement-actions">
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
