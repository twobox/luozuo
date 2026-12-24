import { useEffect, useState } from 'react';
import {
  CircleHelp, Clock3, Coins, Eye, Flame, Play, RotateCcw, Spade, Swords, Trophy, Volume2, VolumeX, X, Minimize2,
} from 'lucide-react';
import { Avatar } from './RoomUI.jsx';
import { Dialog } from '../../src/components/Common.jsx';
import { FloatingSoundControl } from './FloatingSoundControl.jsx';
import { seatPlayerLabel } from '../../src/playerLabel.js';
import { useGameBgm } from '../../src/useGameBgm.js';
import { useGameSound } from '../../src/useGameSound.js';
import { callCost, cardFace, compareCost, raiseCost } from './cards.js';
import { chipNotes, zhajinhuaActionNotes, zhajinhuaActionSpeech } from './sounds.js';
import './zhajinhua.css';

const statusLabels = {
  folded: '已弃牌',
  lost: '比牌出局',
};

const reasonLabels = {
  showdown: '封顶开牌比大小',
  compare: '比牌决出胜负',
  fold: '其余玩家弃牌',
};

const forfeitLabels = {
  left: '离开房间',
  timedOut: '断线超时',
  resigned: '认输',
};

function Card({ card, mini = false, onClick, title }) {
  if (card === undefined || card === null) {
    const className = 'zjh-card zjh-back' + (mini ? ' zjh-mini' : '') + (onClick ? ' zjh-clickable' : '');
    if (onClick) {
      return <button type="button" className={className} onClick={onClick} title={title} aria-label={title ?? '点击看牌'} />;
    }
    return <span className={className} aria-hidden="true" />;
  }
  const { face, suit, label, red } = cardFace(card);
  return (
    <span className={'zjh-card' + (mini ? ' zjh-mini' : '') + (red ? ' zjh-red' : '')} role="img" aria-label={label}>
      <span className="zjh-corner" aria-hidden="true">
        <strong>{face}</strong>
        <span>{suit}</span>
      </span>
      {!mini && <span className="zjh-pip" aria-hidden="true">{suit}</span>}
    </span>
  );
}

function TurnClock({ remaining, running }) {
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
  const low = running && seconds <= 5;
  return (
    <span className={'zjh-timer' + (low ? ' zjh-timer-low' : '')} role="timer" aria-label={'剩余 ' + seconds + ' 秒，超时自动弃牌'}>
      <Clock3 size={15} aria-hidden="true" />
      {seconds} 秒 · {low ? '即将弃牌' : '超时弃牌'}
    </span>
  );
}

function formatAction(action, nameBySeat) {
  const actor = nameBySeat(action.seat);
  if (action.type === 'look') return `${actor} 看牌`;
  if (action.type === 'call') return `${actor} ${action.seen ? '明跟' : '闷跟'} ${action.amount}`;
  if (action.type === 'raise') return `${actor} 加注至 ${action.unit}（投入 ${action.amount}）`;
  if (action.type === 'fold') return `${actor} 弃牌`;
  if (action.type === 'compare') {
    const target = nameBySeat(action.target);
    const winner = nameBySeat(action.winner);
    return `${actor} 与 ${target} 比牌（投入 ${action.amount}），${winner} 胜`;
  }
  return '';
}

function RulesDialog({ onClose }) {
  return (
    <Dialog title="炸金花玩法" icon={Spade} onClose={onClose}>
      <ol className="guide-list">
        <li><strong>基本流程</strong><span>支持 2–6 人。开局每人投入底注并发 3 张暗牌，轮流选择看牌、跟注、加注、比牌或弃牌。</span></li>
        <li><strong>牌型大小</strong><span>豹子（三张同点）&gt; 顺金（同花顺）&gt; 金花（同花）&gt; 顺子 &gt; 对子 &gt; 散牌。A-K-Q 为最大顺子，A-2-3 为最小顺子。</span></li>
        <li><strong>特殊规则</strong><span>不同花色的 2-3-5 遇到豹子时可以吃掉豹子；遇到其他牌型按普通散牌计算。</span></li>
        <li><strong>闷牌与看牌</strong><span>未看牌（闷牌）按当前单注投入；看牌后跟注和加注费用翻倍。看牌不消耗当前回合，可在看牌后再决定操作。</span></li>
        <li><strong>比牌与封顶</strong><span>第 2 轮起可向在局对手发起比牌，费用为当前跟注额的 2 倍，牌型完全相同时发起方判负。达到封顶轮数时自动开牌比大小。</span></li>
        <li><strong>超时处理</strong><span>每回合限时 25 秒，超时自动弃牌。仅剩一名在局玩家时直接赢得全部彩池。</span></li>
      </ol>
    </Dialog>
  );
}

function OpponentSeat({ seat, state, totalScore, isTurn, selectable, onSelect }) {
  const { id, label, member } = seat;
  const name = member?.name;
  const nameTitle = member?.bot ? `${name} · 机器人 · ${member.botDifficultyName}` : name;
  const status = state?.status?.[id];
  const seen = state?.seen?.[id];
  const bet = state?.bets?.[id];
  const cards = state?.hands?.[id];
  const handType = state?.handTypes?.[id];
  const inactive = status && status !== 'active';

  const statusText = status === 'active'
    ? (seen ? '已看牌' : '闷牌')
    : statusLabels[status] ?? null;

  const content = (
    <>
      <div className="zjh-seat-head">
        {name ? <Avatar member={member} /> : <span className="zjh-empty-avatar" aria-hidden="true"><Spade size={15} /></span>}
        <div className="zjh-seat-meta">
          <strong title={nameTitle}>
            {name ?? '空座位'}
            {member?.bot && <span className="bot-difficulty" title={`机器人 · ${member.botDifficultyName}`}>{member.botDifficultyName}</span>}
          </strong>
          <span>{label}{member?.bot ? ' · 机器人' : ''}{typeof totalScore === 'number' ? ` · 累计 ${totalScore > 0 ? '+' : ''}${totalScore}` : ''}{member && !member.online ? ' · 离线' : ''}</span>
        </div>
        {bet !== undefined && <span className="zjh-bet-pill"><Coins size={12} aria-hidden="true" />{bet}</span>}
      </div>
      {state && (
        <div className="zjh-seat-body">
          <div className="zjh-mini-hand">
            {(cards ?? [null, null, null]).map((card, index) => (
              <Card key={card ?? 'back-' + index} card={card} mini />
            ))}
          </div>
          <div className="zjh-seat-tags">
            {statusText && <span className={'zjh-badge ' + (inactive ? 'zjh-badge-out' : seen ? 'zjh-badge-seen' : 'zjh-badge-blind')}>{statusText}</span>}
            {handType && <span className="zjh-badge zjh-badge-type">{handType}</span>}
          </div>
        </div>
      )}
      {selectable && <span className="zjh-pick-hint"><Swords size={13} aria-hidden="true" /> 点击比牌</span>}
    </>
  );

  const classes = 'zjh-seat'
    + (isTurn ? ' zjh-acting' : '')
    + (inactive ? ' zjh-out' : '')
    + (!name ? ' zjh-vacant' : '')
    + (selectable ? ' zjh-selectable' : '');

  if (selectable) {
    return (
      <button type="button" className={classes} onClick={() => onSelect(id)}>
        {content}
      </button>
    );
  }
  return <div className={classes} aria-current={isTurn || undefined}>{content}</div>;
}

export function ZhajinhuaView({ room, connected, send, invite, fullscreen }) {
  const { match } = room;
  const state = match?.state;
  const result = match?.result;
  const active = Boolean(match && !result);
  const host = room.hostId === room.selfId;

  const [showRules, setShowRules] = useState(false);
  const [raising, setRaising] = useState(false);
  const [comparing, setComparing] = useState(false);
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
  const bgm = useGameBgm({ src: '/voices/doudizhu/bgm.mp3', active: true, volume: 0.24 });
  const sound = useGameSound({
    match,
    connected,
    myTurn: isOwnTurn,
    selfId: room.selfId,
    actionNotes: zhajinhuaActionNotes,
    actionSpeech: zhajinhuaActionSpeech,
    previewNotes: chipNotes,
  });
  const activeOpponents = state && ownSeat
    ? state.players.filter(seatId => seatId !== ownSeat.id && state.status[seatId] === 'active')
    : [];

  useEffect(() => {
    if (!isOwnTurn) {
      setRaising(false);
      setComparing(false);
    }
  }, [isOwnTurn, state?.version]);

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
      const ok = await send('match:play', {
        ...payload,
        id: state.id,
        version: state.version,
        turnId: match.clock?.id,
      });
      if (ok) {
        setRaising(false);
        setComparing(false);
      }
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

  const ownCards = ownSeat ? state?.hands?.[ownSeat.id] : null;
  const ownSeen = Boolean(ownSeat && state?.seen?.[ownSeat.id]);
  const ownStatus = ownSeat ? state?.status?.[ownSeat.id] : null;
  const ownHandType = ownSeat ? state?.handTypes?.[ownSeat.id] : null;
  const currentCall = isOwnTurn ? callCost(state, ownSeat.id) : 0;
  const currentCompare = isOwnTurn ? compareCost(state, ownSeat.id) : 0;
  const canLook = isOwnTurn && !ownSeen;
  const canStartCompare = isOwnTurn && state.canCompare && activeOpponents.length > 0;
  const raiseOptions = isOwnTurn ? (state.raiseLevels ?? []) : [];

  const ante = state?.ante ?? room.settings?.ante ?? 1;
  const maxRounds = state?.maxRounds ?? room.settings?.maxRounds ?? 10;

  return (
    <section className="play-panel zjh-panel" aria-label="炸金花牌桌">
      <div className="zjh-toolbar">
        <div className="zjh-stakes">
          <span className="zjh-stake">底注 {ante}</span>
          {state && <span className="zjh-stake">单注 {state.unit}</span>}
          <span className="zjh-stake">{state ? `第 ${state.round}/${maxRounds} 轮` : `封顶 ${maxRounds} 轮`}</span>
        </div>
        <div className="zjh-tools">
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

      <div className="zjh-table">
        <div className="zjh-opponents" aria-label="其他玩家">
          {otherSeats.map(seat => (
            <OpponentSeat
              key={seat.id}
              seat={seat}
              state={state}
              totalScore={seat.member ? room.scores?.[seat.member.id] : undefined}
              isTurn={active && state?.turn === seat.id}
              selectable={comparing && activeOpponents.includes(seat.id)}
              onSelect={target => act({ type: 'compare', target })}
            />
          ))}
        </div>

        <div className="zjh-arena">
          {!match && (
            <div className="zjh-lobby-box">
              <h2>炸金花 · {room.seats.length} 人桌</h2>
              <p>{allReady ? '所有座位已就绪，可以开始发牌。' : '等待玩家入座或添加机器人后开局。'}</p>
              <div className="zjh-lobby-actions">
                {host && (
                  <button type="button" className="button zjh-primary" disabled={!connected || !allReady || busy} onClick={startMatch}>
                    <Play size={16} /> 开始对局
                  </button>
                )}
                {!allReady && (
                  <button type="button" className="button zjh-secondary" disabled={!connected} onClick={invite}>
                    邀请好友
                  </button>
                )}
              </div>
            </div>
          )}

          {active && (
            <div className="zjh-pot-area">
              <div className="zjh-pot-badge">
                <Coins size={20} aria-hidden="true" />
                <span>彩池</span>
                <strong>{state.pot}</strong>
              </div>
              <div className="zjh-turn-row">
                {match.paused
                  ? <span className="zjh-turn-label">等待掉线玩家重连…</span>
                  : <span className="zjh-turn-label">
                    {isOwnTurn ? '轮到你行动' : `轮到 ${nameBySeat(state.turn)} 行动`}
                  </span>}
                {match.clock && <TurnClock remaining={match.clock.remaining} running={!match.paused} />}
              </div>
              {comparing && (
                <div className="zjh-compare-banner" role="status">
                  <span><Swords size={15} aria-hidden="true" /> 请点击上方在局对手发起比牌（投入 {currentCompare}）</span>
                  <button type="button" className="button zjh-secondary zjh-mini-btn" onClick={() => setComparing(false)}>
                    <X size={14} /> 取消
                  </button>
                </div>
              )}
              {state.history.length > 0 && (
                <ul className="zjh-feed" aria-label="牌局动态">
                  {state.history.slice(-3).map((entry, idx) => (
                    <li key={idx}>{formatAction(entry, nameBySeat)}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {result && (
            <div className="zjh-settlement">
              <div className="zjh-result-title">
                <Trophy size={22} aria-hidden="true" />
                <h2>{result.winnerId === room.selfId ? '你赢了！' : `${nameBySeat(result.winner, result.winnerName)} 获胜`}</h2>
                {ownSeat && <span className={'zjh-badge ' + (result.winnerId === room.selfId ? 'zjh-badge-win' : 'zjh-badge-out')}>
                  {result.winnerId === room.selfId ? '胜利' : '落败'}
                </span>}
                {result.winningHand && <span className="zjh-badge zjh-badge-type">{result.winningHand}</span>}
              </div>
              <p className="zjh-result-sub">
                {result.forfeit
                  ? `${result.forfeit.playerName} ${forfeitLabels[result.forfeit.cause] ?? '提前结束'}`
                  : reasonLabels[result.reason] ?? '本局结束'} · 彩池 {result.pot ?? state?.pot ?? 0}
              </p>
              {result.scores && (
                <ul className="zjh-scores" aria-label="本局得分">
                  {seats.map(seat => {
                    const score = result.scores[seat.id] ?? 0;
                    const total = seat.member ? room.scores?.[seat.member.id] : undefined;
                    const type = state?.handTypes?.[seat.id];
                    return (
                      <li key={seat.id}>
                        <span title={nameBySeat(seat.id)}>{nameBySeat(seat.id)}</span>
                        <small>{type ?? statusLabels[state?.status?.[seat.id]] ?? '未亮牌'}{typeof total === 'number' ? ` · 累计 ${total > 0 ? '+' : ''}${total}` : ''}</small>
                        <strong className={score > 0 ? 'zjh-positive' : score < 0 ? 'zjh-negative' : ''}>
                          {score > 0 ? '+' : ''}{score}
                        </strong>
                      </li>
                    );
                  })}
                </ul>
              )}
              {host && (
                <button type="button" className="button zjh-primary zjh-rematch" disabled={!connected || !allReady || busy} onClick={startMatch}>
                  <RotateCcw size={16} /> 再来一局
                </button>
              )}
            </div>
          )}
        </div>

        {ownSeat && (
          <div className="zjh-footer">
            <div className="zjh-self-row">
              <div className="zjh-self-info">
                <strong>
                  {ownSeat.member?.name ?? '你'} <small>你 · {ownSeat.label}{ownSeat.member && typeof room.scores?.[ownSeat.member.id] === 'number' ? ` · 累计 ${room.scores[ownSeat.member.id] > 0 ? '+' : ''}${room.scores[ownSeat.member.id]}` : ''}</small>
                </strong>
                <div className="zjh-seat-tags">
                  {state && (
                    <span className={'zjh-badge ' + (ownStatus !== 'active' ? 'zjh-badge-out' : ownSeen ? 'zjh-badge-seen' : 'zjh-badge-blind')}>
                      {ownStatus === 'active' ? (ownSeen ? '已看牌' : '闷牌') : statusLabels[ownStatus]}
                    </span>
                  )}
                  {ownHandType && <span className="zjh-badge zjh-badge-type">{ownHandType}</span>}
                  {state && <span className="zjh-bet-pill"><Coins size={12} aria-hidden="true" />已投 {state.bets[ownSeat.id]}</span>}
                </div>
              </div>
              {state && (
                <div key={state.id} className="zjh-own-hand card-deal-anim zjh-deal-anim" aria-label="你的手牌">
                  {(ownCards ?? [null, null, null]).map((card, index) => (
                    <Card
                      key={card ?? 'own-back-' + index}
                      card={card}
                      onClick={canLook ? () => act({ type: 'look' }) : undefined}
                      title={canLook ? '点击看牌' : undefined}
                    />
                  ))}
                </div>
              )}
            </div>

            {isOwnTurn && raising && raiseOptions.length > 0 && (
              <div className="zjh-raise-bar" role="group" aria-label="选择加注档位">
                <span>选择单注：</span>
                {raiseOptions.map(unit => (
                  <button
                    key={unit}
                    type="button"
                    className="button zjh-secondary zjh-mini-btn"
                    disabled={busy || !connected}
                    onClick={() => act({ type: 'raise', unit })}
                  >
                    单注 {unit}（投 {raiseCost(state, ownSeat.id, unit)}）
                  </button>
                ))}
                <button type="button" className="button zjh-secondary zjh-mini-btn" onClick={() => setRaising(false)}>
                  取消
                </button>
              </div>
            )}

            {isOwnTurn && (
              <div className="zjh-actions" role="group" aria-label="操作区">
                {canLook && (
                  <button type="button" className="button zjh-secondary" disabled={busy || !connected} onClick={() => act({ type: 'look' })}>
                    <Eye size={16} /> 看牌
                  </button>
                )}
                <button type="button" className="button zjh-primary" disabled={busy || !connected} onClick={() => act({ type: 'call' })}>
                  <Coins size={16} /> {ownSeen ? '明跟' : '闷跟'} {currentCall}
                </button>
                {raiseOptions.length > 0 && (
                  <button
                    type="button"
                    className={'button zjh-secondary' + (raising ? ' zjh-btn-active' : '')}
                    disabled={busy || !connected}
                    onClick={() => { setComparing(false); setRaising(v => !v); }}
                  >
                    <Flame size={16} /> 加注
                  </button>
                )}
                <button
                  type="button"
                  className={'button zjh-secondary' + (comparing ? ' zjh-btn-active' : '')}
                  disabled={busy || !connected || !canStartCompare}
                  title={state.canCompare ? `消耗 ${currentCompare} 发起比牌` : '第 2 轮起才能比牌'}
                  onClick={() => {
                    setRaising(false);
                    if (activeOpponents.length === 1) {
                      void act({ type: 'compare', target: activeOpponents[0] });
                    } else {
                      setComparing(v => !v);
                    }
                  }}
                >
                  <Swords size={16} /> {state.canCompare ? `比牌 ${currentCompare}` : '第2轮比牌'}
                </button>
                <button type="button" className="button zjh-danger" disabled={busy || !connected} onClick={() => act({ type: 'fold' })}>
                  弃牌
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
