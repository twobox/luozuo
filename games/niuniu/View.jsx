import { useEffect, useState } from 'react';
import {
  CircleHelp, Clock3, Coins, Crown, Eye, Play, RotateCcw, Spade, Trophy, Volume2, VolumeX, Minimize2,
} from 'lucide-react';
import { Avatar } from './RoomUI.jsx';
import { Dialog } from '../../src/components/Common.jsx';
import { FloatingSoundControl } from './FloatingSoundControl.jsx';
import { seatPlayerLabel } from '../../src/playerLabel.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { useGameSound } from '../../src/useGameSound.js';
import { betMultipliers, cardFace, robMultipliers } from './cards.js';
import { betNotes, niuniuActionNotes, niuniuActionSpeech } from './sounds.js';
import './niuniu.css';

const phaseLabels = {
  rob: '抢庄阶段',
  bet: '闲家下注',
  reveal: '亮牌比牛',
};

const timeoutHints = {
  rob: '超时不抢',
  bet: '超时押1倍',
  reveal: '超时亮牌',
};

const forfeitLabels = {
  left: '离开房间',
  timedOut: '断线超时',
  resigned: '认输',
};

function Card({ card, mini = false }) {
  if (card === undefined || card === null) {
    return <span className={'nn-card nn-back' + (mini ? ' nn-mini' : '')} aria-hidden="true" />;
  }
  const { face, suit, label, red } = cardFace(card);
  return (
    <span className={'nn-card' + (mini ? ' nn-mini' : '') + (red ? ' nn-red' : '')} role="img" aria-label={label}>
      <span className="nn-corner" aria-hidden="true">
        <strong>{face}</strong>
        <span>{suit}</span>
      </span>
      {!mini && <span className="nn-pip" aria-hidden="true">{suit}</span>}
    </span>
  );
}

function HandCards({ cards, info, mini = false }) {
  if (info?.group3?.length === 3 && info?.group2?.length === 2) {
    return (
      <div className={'nn-hand-grouped' + (mini ? ' nn-hand-mini' : '')}>
        <div className="nn-group">
          {info.group3.map(card => <Card key={card} card={card} mini={mini} />)}
        </div>
        <div className="nn-group">
          {info.group2.map(card => <Card key={card} card={card} mini={mini} />)}
        </div>
      </div>
    );
  }
  return (
    <div className={'nn-hand-row' + (mini ? ' nn-hand-mini' : '')}>
      {(cards ?? [null, null, null, null, null]).map((card, index) => (
        <Card key={card ?? 'back-' + index} card={card} mini={mini} />
      ))}
    </div>
  );
}

function TurnClock({ remaining, running, phase }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(remaining / 1000));
  useEffect(() => {
    const end = performance.now() + remaining;
    function tick() {
      setSeconds(Math.ceil(Math.max(0, running ? end - performance.now() : remaining) / 1000));
    }
    tick();
    if (!running) return;
    const timer = setInterval(tick, 150);
    return () => clearInterval(timer);
  }, [remaining, running]);
  const low = running && seconds <= 4;
  return (
    <span className={'nn-timer' + (low ? ' nn-timer-low' : '')} role="timer" aria-label={'剩余 ' + seconds + ' 秒'}>
      <Clock3 size={15} aria-hidden="true" />
      {seconds} 秒 · {timeoutHints[phase] ?? '超时处理'}
    </span>
  );
}

function formatAction(entry, nameBySeat) {
  const actor = nameBySeat(entry.seat);
  if (entry.type === 'rob') return entry.multiplier === 0 ? `${actor} 不抢庄` : `${actor} 抢庄 ${entry.multiplier} 倍`;
  if (entry.type === 'banker') return `${actor} 成为本局庄家（${entry.multiplier} 倍）`;
  if (entry.type === 'bet') return `${actor} 下注 ${entry.multiplier} 倍`;
  if (entry.type === 'reveal') return `${actor} 亮牌：${entry.handName}`;
  return '';
}

function RulesDialog({ onClose }) {
  return (
    <Dialog title="牛牛玩法" icon={Spade} onClose={onClose}>
      <ol className="guide-list">
        <li><strong>明牌抢庄</strong><span>支持 2–6 人。发牌后先看前 4 张牌，轮流决定不抢或抢 1–3 倍。最高倍者坐庄，同倍随机定庄。</span></li>
        <li><strong>闲家下注与补牌</strong><span>定庄后，闲家轮流选择 1、2、3 或 5 倍底分下注，随后发第 5 张牌进入亮牌比牛。</span></li>
        <li><strong>凑十算牛</strong><span>A 计 1 点，2–10 按牌面计点，J/Q/K 均计 10 点。任选 3 张之和为 10 的倍数即「有牛」，余下 2 张之和的个位数为牛几（0 为牛牛）。</span></li>
        <li><strong>牌型与倍数</strong><span>五小牛（5 倍）&gt; 炸弹牛（4 倍）&gt; 五花牛（4 倍）&gt; 牛牛（3 倍）&gt; 牛七至牛九（2 倍）&gt; 牛一至牛六、无牛（1 倍）。同牌型比最大单牌点数（K 最大、A 最小）及花色（♠ &gt; ♥ &gt; ♣ &gt; ♦）。</span></li>
        <li><strong>胜负计分</strong><span>每位闲家分别与庄家比牌，得分 = 底分 × 庄家倍数 × 闲家下注倍数 × 胜方牌型倍数，全局零和结算。</span></li>
        <li><strong>超时处理</strong><span>每回合限时 15 秒，超时自动执行不抢 / 押 1 倍 / 亮牌。</span></li>
      </ol>
    </Dialog>
  );
}

function OpponentSeat({ seat, state, totalScore, isTurn }) {
  const { id, label, member } = seat;
  const name = member?.name;
  const nameTitle = member?.bot ? `${name} · 机器人 · ${member.botDifficultyName}` : name;
  const isBanker = state?.banker === id;
  const rob = state?.robs?.[id];
  const bet = state?.bets?.[id];
  const cards = state?.hands?.[id];
  const info = state?.handInfo?.[id];

  let statusTag = null;
  if (state?.phase === 'rob' && rob !== null && rob !== undefined) {
    statusTag = rob === 0 ? '不抢' : `抢 ${rob} 倍`;
  } else if (bet !== null && bet !== undefined) {
    statusTag = `押 ${bet} 倍`;
  } else if (isBanker) {
    statusTag = `庄 ${state.bankerMultiplier} 倍`;
  }

  return (
    <div className={'nn-seat' + (isTurn ? ' nn-acting' : '') + (!name ? ' nn-vacant' : '')} aria-current={isTurn || undefined}>
      <div className="nn-seat-head">
        {name ? <Avatar member={member} /> : <span className="nn-empty-avatar" aria-hidden="true"><Spade size={15} /></span>}
        <div className="nn-seat-meta">
          <strong title={nameTitle}>
            {isBanker && <Crown size={13} className="nn-crown" aria-label="庄家" />}
            {name ?? '空座位'}
            {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
          </strong>
          <span>{label}{member?.bot ? ' · 机器人' : ''}{typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}{member && !member.online ? ' · 离线' : ''}</span>
        </div>
        {statusTag && <span className={'nn-badge ' + (isBanker ? 'nn-badge-banker' : 'nn-badge-muted')}>{statusTag}</span>}
      </div>
      {state && (
        <div className="nn-seat-body">
          <HandCards cards={cards} info={info} mini />
          {info && <span className="nn-badge nn-badge-niu">{info.name} · {info.multiplier}倍</span>}
        </div>
      )}
    </div>
  );
}

export function NiuniuView({ room, connected, send, invite, fullscreen }) {
  const { match } = room;
  const state = match?.state;
  const result = match?.result;
  const active = Boolean(match && !result);
  const host = room.hostId === room.selfId;

  const [showRules, setShowRules] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const isOwnTurn = Boolean(active && !match.paused && ownSeat && state?.turn === ownSeat.id);
  const ownScore = ownSeat && result?.scores ? result.scores[ownSeat.id] : null;
  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true, volume: 0.24 });
  const sound = useGameSound({
    match,
    connected,
    myTurn: isOwnTurn,
    selfId: room.selfId,
    won: ownScore !== null ? ownScore > 0 : result?.winnerId === room.selfId,
    actionNotes: niuniuActionNotes,
    actionSpeech: niuniuActionSpeech,
    previewNotes: betNotes,
  });

  function nameBySeat(seatId, fallback) {
    if (!seatId) return fallback || '';
    const seat = seats.find(item => item.id === seatId);
    if (seat?.member) return seatPlayerLabel(seat);
    return fallback || seat?.label || seatId;
  }

  async function act(payload) {
    if (!state || busy || !connected) return;
    setBusy(true);
    try {
      await send('match:play', {
        ...payload,
        id: state.id,
        version: state.version,
        turnId: match.clock?.id,
      });
    } finally {
      setBusy(false);
    }
  }

  async function startMatch() {
    if (busy || !connected) return;
    setBusy(true);
    try {
      await send('match:start');
    } finally {
      setBusy(false);
    }
  }

  const base = state?.base ?? room.settings?.base ?? 1;
  const ownCards = ownSeat ? state?.hands?.[ownSeat.id] : null;
  const ownInfo = ownSeat ? state?.handInfo?.[ownSeat.id] : null;
  const ownIsBanker = Boolean(ownSeat && state?.banker === ownSeat.id);
  const ownBet = ownSeat ? state?.bets?.[ownSeat.id] : null;

  return (
    <section className="play-panel nn-panel" aria-label="牛牛牌桌">
      <div className="nn-toolbar">
        <div className="nn-stakes">
          <span className="nn-stake">底分 {base}</span>
          {state && <span className="nn-stake">{phaseLabels[state.phase]}</span>}
          {state?.banker && <span className="nn-stake">庄家 {nameBySeat(state.banker)} · {state.bankerMultiplier}倍</span>}
        </div>
        <div className="nn-tools">
          <FloatingSoundControl bgmLevel={bgm.level} soundLevel={sound.level} onBgmChange={bgm.setLevel} onSoundChange={sound.setLevel} />
          <button type="button" className="icon-button" aria-label="玩法规则" title="玩法规则" onClick={() => setShowRules(true)}>
            <CircleHelp size={19} />
          </button>
          {fullscreen?.isFullscreen && (
            <button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏"
              onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>
          )}
        </div>
      </div>

      <div className="nn-table">
        <div className="nn-opponents" aria-label="其他玩家">
          {otherSeats.map(seat => (
            <OpponentSeat
              key={seat.id}
              seat={seat}
              state={state}
              totalScore={seat.member ? room.scores?.[seat.member.id] : undefined}
              isTurn={active && state?.turn === seat.id}
            />
          ))}
        </div>

        <div className="nn-arena">
          {!match && (
            <div className="nn-lobby-box">
              <h2>抢庄牛牛 · {room.seats.length} 人桌</h2>
              <p>{allReady ? '所有座位已就绪，可以开始发牌。' : '等待玩家入座或添加机器人后开局。'}</p>
              <div className="nn-lobby-actions">
                {host && (
                  <button type="button" className="button nn-primary" disabled={!connected || !allReady || busy} onClick={startMatch}>
                    <Play size={16} /> 开始对局
                  </button>
                )}
                {!allReady && (
                  <button type="button" className="button nn-secondary" disabled={!connected} onClick={invite}>
                    邀请好友
                  </button>
                )}
              </div>
            </div>
          )}

          {active && (
            <div className="nn-phase-area">
              <div className="nn-phase-pill">
                <Coins size={18} aria-hidden="true" />
                <strong>{phaseLabels[state.phase]}</strong>
              </div>
              <div className="nn-turn-row">
                {match.paused
                  ? <span className="nn-turn-label">等待掉线玩家重连…</span>
                  : <span className="nn-turn-label">
                    {isOwnTurn ? '轮到你操作' : `等待 ${nameBySeat(state.turn)} 操作`}
                  </span>}
                {match.clock && <TurnClock remaining={match.clock.remaining} running={!match.paused} phase={state.phase} />}
              </div>
              {state.history.length > 0 && (
                <ul className="nn-feed" aria-label="牌局动态">
                  {state.history.slice(-3).map((entry, idx) => (
                    <li key={idx}>{formatAction(entry, nameBySeat)}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {result && (
            <div className="nn-settlement">
              <div className="nn-result-title">
                <Trophy size={22} aria-hidden="true" />
                <h2>
                  {result.scores
                    ? (ownScore !== null
                      ? (ownScore > 0 ? '本局盈利！' : ownScore < 0 ? '本局落败' : '本局打平')
                      : `${nameBySeat(result.winner, result.winnerName)} 领跑`)
                    : '对局提前结束'}
                </h2>
                {ownScore !== null && (
                  <span className={'nn-badge ' + (ownScore > 0 ? 'nn-badge-win' : 'nn-badge-muted')}>
                    {ownScore > 0 ? '+' + ownScore : ownScore}
                  </span>
                )}
              </div>
              <p className="nn-result-sub">
                {result.forfeit
                  ? `${result.forfeit.playerName} ${forfeitLabels[result.forfeit.cause] ?? '提前结束'}`
                  : `庄家 ${nameBySeat(result.banker)}（${result.bankerHand} · ${result.bankerMultiplier}倍）`}
              </p>
              {result.scores && (
                <ul className="nn-scores" aria-label="本局得分">
                  {seats.map(seat => {
                    const score = result.scores[seat.id] ?? 0;
                    const total = seat.member ? room.scores?.[seat.member.id] : undefined;
                    const info = state?.handInfo?.[seat.id];
                    const isBanker = seat.id === result.banker;
                    const betMul = state?.bets?.[seat.id];
                    return (
                      <li key={seat.id}>
                        <span title={nameBySeat(seat.id)}>
                          {isBanker && <Crown size={13} className="nn-crown" aria-label="庄家" />}
                          {nameBySeat(seat.id)}
                        </span>
                        <small>{info?.name ?? '—'}{isBanker ? ' · 庄' : betMul ? ` · 押${betMul}倍` : ''}{typeof total === 'number' ? ` · 累计 ${total > 0 ? '+' : ''}${total}` : ''}</small>
                        <strong className={score > 0 ? 'nn-positive' : score < 0 ? 'nn-negative' : ''}>
                          {score > 0 ? '+' : ''}{score}
                        </strong>
                      </li>
                    );
                  })}
                </ul>
              )}
              {host && (
                <button type="button" className="button nn-primary nn-rematch" disabled={!connected || !allReady || busy} onClick={startMatch}>
                  <RotateCcw size={16} /> 再来一局
                </button>
              )}
            </div>
          )}
        </div>

        {ownSeat && (
          <div className="nn-footer">
            <div className="nn-self-row">
              <div className="nn-self-info">
                <strong>
                  {ownIsBanker && <Crown size={14} className="nn-crown" aria-label="庄家" />}
                  {ownSeat.member?.name ?? '你'} <small>你 · {ownSeat.label}{ownSeat.member && typeof room.scores?.[ownSeat.member.id] === 'number' ? ` · 累计 ${room.scores[ownSeat.member.id] > 0 ? '+' : ''}${room.scores[ownSeat.member.id]}` : ''}</small>
                </strong>
                <div className="nn-self-tags">
                  {ownIsBanker && <span className="nn-badge nn-badge-banker">庄家 · {state.bankerMultiplier}倍</span>}
                  {!ownIsBanker && ownBet && <span className="nn-badge nn-badge-muted">已押 {ownBet} 倍</span>}
                  {ownInfo && <span className="nn-badge nn-badge-niu">{ownInfo.name} · {ownInfo.multiplier}倍</span>}
                </div>
              </div>
              {state && (
                <div key={state.id} className="nn-own-hand card-deal-anim nn-deal-anim" aria-label="你的手牌">
                  <HandCards cards={ownCards} info={ownInfo} />
                </div>
              )}
            </div>

            {isOwnTurn && state.phase === 'rob' && (
              <div className="nn-actions" role="group" aria-label="抢庄操作">
                {robMultipliers.map(multiplier => (
                  <button
                    key={multiplier}
                    type="button"
                    className={'button ' + (multiplier === 0 ? 'nn-secondary' : 'nn-primary')}
                    disabled={busy || !connected}
                    onClick={() => act({ type: 'rob', multiplier })}
                  >
                    {multiplier === 0 ? '不抢' : `抢 ${multiplier} 倍`}
                  </button>
                ))}
              </div>
            )}

            {isOwnTurn && state.phase === 'bet' && (
              <div className="nn-actions" role="group" aria-label="下注操作">
                {betMultipliers.map(multiplier => (
                  <button
                    key={multiplier}
                    type="button"
                    className="button nn-primary"
                    disabled={busy || !connected}
                    onClick={() => act({ type: 'bet', multiplier })}
                  >
                    <Coins size={15} /> 押 {multiplier} 倍
                  </button>
                ))}
              </div>
            )}

            {isOwnTurn && state.phase === 'reveal' && (
              <div className="nn-actions" role="group" aria-label="亮牌操作">
                <button
                  type="button"
                  className="button nn-primary"
                  disabled={busy || !connected}
                  onClick={() => act({ type: 'reveal' })}
                >
                  <Eye size={16} /> 亮牌比牛{ownInfo ? `（${ownInfo.name}）` : ''}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showRules && <RulesDialog onClose={() => setShowRules(false)} />}
    </section>
  );
}
