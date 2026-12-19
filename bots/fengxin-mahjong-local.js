import { randomUUID } from 'node:crypto';
import { difficultyName, supportedDifficulty } from './gomoku-local.js';
import { findWaitingKinds, isJingKind, tileKind } from '../games/fengxin-mahjong/tiles.js';

const botNames = {
  easy: '麻将小落 · 休闲',
  standard: '麻将小落 · 标准',
  hard: '麻将小落 · 挑战',
};

export function createFengxinMahjongBot(difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  return {
    id: randomUUID(),
    token: null,
    name: botNames[level],
    bot: true,
    botGame: 'fengxin-mahjong',
    botDifficulty: level,
    botDifficultyName: difficultyName(level),
    socketId: null,
    disconnectedAt: null,
    voice: false,
  };
}

function tileKeepScore(kind, counts, jing) {
  if (isJingKind(kind, jing)) return 1000;
  let score = 0;
  const c = counts[kind];
  if (c >= 3) score += 28;
  else if (c === 2) score += 16;

  if (kind < 27) {
    const r = kind % 9;
    const base = Math.floor(kind / 9) * 9;
    // 中张更有价值
    score += 4 - Math.abs(r - 4);
    if (r > 0 && counts[base + r - 1] > 0) score += 10;
    if (r < 8 && counts[base + r + 1] > 0) score += 10;
    if (r > 1 && counts[base + r - 2] > 0) score += 4;
    if (r < 7 && counts[base + r + 2] > 0) score += 4;
  } else if (kind < 31) {
    // 奉新麻将风牌可成顺
    let otherWinds = 0;
    for (let w = 27; w < 31; w += 1) {
      if (w !== kind && counts[w] > 0) otherWinds += 1;
    }
    score += otherWinds >= 2 ? 18 : otherWinds === 1 ? 6 : 0;
  } else {
    // 箭牌中发白可成顺
    let otherDragons = 0;
    for (let d = 31; d < 34; d += 1) {
      if (d !== kind && counts[d] > 0) otherDragons += 1;
    }
    score += otherDragons >= 2 ? 20 : otherDragons === 1 ? 7 : 0;
  }
  return score;
}

export function chooseFengxinMahjongBotAction({ seat, difficulty = 'standard', view }) {
  const level = supportedDifficulty(difficulty);
  const version = view.version;

  // 1. 响应吃碰杠胡或抢杠胡
  if (view.myClaim) {
    const opt = view.myClaim.options;
    if (opt.hu) return { type: 'claim', choice: 'hu', version };
    if (view.myClaim.phase === 'robKong') return { type: 'claim', choice: 'pass', version };

    const targetKind = tileKind(view.myClaim.tile);
    if (opt.mingKong && (targetKind === view.jing.sub || level !== 'easy' || targetKind !== view.jing.main)) {
      if (targetKind !== view.jing.main) {
        return { type: 'claim', choice: 'mingKong', version };
      }
    }
    if (opt.peng && !isJingKind(targetKind, view.jing)) {
      if (level === 'hard' || level === 'standard' || Math.random() < 0.65) {
        return { type: 'claim', choice: 'peng', version };
      }
    }
    if (opt.chi?.length && !isJingKind(targetKind, view.jing)) {
      const safeIdx = opt.chi.findIndex(item => item.tiles.every(id => !isJingKind(tileKind(id), view.jing)));
      if (safeIdx >= 0 && (level === 'hard' || (level === 'standard' && Math.random() < 0.55))) {
        return { type: 'claim', choice: 'chi', optionIndex: safeIdx, version };
      }
    }
    return { type: 'claim', choice: 'pass', version };
  }

  // 2. 自己出牌阶段
  if (view.phase !== 'play' || view.turn !== seat) return null;
  const self = view.selfActions;
  if (self?.canHu) return { type: 'hu', version };

  // 暗杠/补杠：副精杠必杠，普通杠不拆正精
  if (self?.anKongs?.length) {
    const subJingKong = self.anKongs.find(k => k.isSubJing);
    if (subJingKong) return { type: 'anKong', kind: subJingKong.kind, version };
    const normal = self.anKongs.find(k => k.kind !== view.jing.main);
    if (normal && level !== 'easy') return { type: 'anKong', kind: normal.kind, version };
  }
  if (self?.buKongs?.length) {
    const subJingKong = self.buKongs.find(k => k.isSubJing);
    if (subJingKong) return { type: 'buKong', kind: subJingKong.kind, version };
    const normal = self.buKongs.find(k => k.kind !== view.jing.main);
    if (normal && level !== 'easy') return { type: 'buKong', kind: normal.kind, version };
  }

  const hand = view.hands[seat] ?? [];
  const melds = view.melds[seat] ?? [];
  const nonJing = hand.filter(id => !isJingKind(tileKind(id), view.jing));
  const candidates = nonJing.length ? nonJing : hand;

  // 标准/挑战档优先找能听牌且听口最多的出牌
  if (level !== 'easy') {
    const seen = new Set();
    let bestTile = null;
    let bestWaitCount = 0;
    for (const tileId of candidates) {
      const k = tileKind(tileId);
      if (seen.has(k)) continue;
      seen.add(k);
      const rest = hand.filter(id => id !== tileId);
      const waits = findWaitingKinds(rest, melds, view.jing);
      if (waits.length > bestWaitCount) {
        bestWaitCount = waits.length;
        bestTile = tileId;
      }
    }
    if (bestTile) return { type: 'discard', tile: bestTile, version };
  }

  // 按关联度打分，打出最孤立的牌
  const counts = new Array(34).fill(0);
  for (const id of hand) counts[tileKind(id)] += 1;

  let chosen = candidates[0];
  let lowest = Infinity;
  for (const tileId of candidates) {
    const score = tileKeepScore(tileKind(tileId), counts, view.jing) + (level === 'easy' ? Math.random() * 14 : Math.random() * 2);
    if (score < lowest) {
      lowest = score;
      chosen = tileId;
    }
  }
  return { type: 'discard', tile: chosen, version };
}
