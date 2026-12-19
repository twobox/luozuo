import { randomInt } from 'node:crypto';
import {
  computeDownJing,
  createDeck,
  evaluateHu,
  findWaitingKinds,
  getChiOptions,
  isJingKind,
  kindLabel,
  nextKind,
  settleRound,
  sortTiles,
  tileKind,
} from './tiles.js';

function shuffleDeck(tiles = createDeck()) {
  const copy = [...tiles];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const requireReady = true;

export const SEA_BOTTOM = 34; // 留 17 墩（34 张）做海底

export const seats = [
  { id: 'east', label: '东风', detail: '一号位' },
  { id: 'south', label: '南风', detail: '二号位' },
  { id: 'west', label: '西风', detail: '三号位' },
  { id: 'north', label: '北风', detail: '四号位' },
];

const SEAT_IDS = seats.map(s => s.id);

export function nextSeat(seatId) {
  return SEAT_IDS[(SEAT_IDS.indexOf(seatId) + 1) % 4];
}

export function seatDistance(from, to) {
  return (SEAT_IDS.indexOf(to) - SEAT_IDS.indexOf(from) + 4) % 4;
}

export function defaultSettings() {
  return { baseScore: 1, smallSevenMult: 4, sameSong: true };
}

export function normalizeSettings(input = {}, base = defaultSettings()) {
  const allowedBase = [1, 2, 5];
  const baseScore = allowedBase.includes(Number(input.baseScore)) ? Number(input.baseScore) : base.baseScore;
  const smallSevenMult = Number(input.smallSevenMult) === 2 ? 2 : 4;
  const sameSong = input.sameSong === undefined ? base.sameSong : Boolean(input.sameSong);
  return { baseScore, smallSevenMult, sameSong };
}

export function stateOptions(room) {
  const prevState = room.match?.state;
  const prevResult = room.match?.result;
  let banker = 'east';
  if (prevState && prevResult) {
    // 庄家胡牌或流局连庄，闲家胡牌轮到下家坐庄
    banker = (!prevResult.winner || prevResult.winner === prevState.banker)
      ? prevState.banker
      : nextSeat(prevState.banker);
  }
  return { settings: room.settings, banker };
}

function allOthersHaveNoJing(state, seatId) {
  for (const s of SEAT_IDS) {
    if (s === seatId) continue;
    const all = [...state.hands[s], ...state.melds[s].flatMap(m => m.tiles)];
    if (all.some(id => isJingKind(tileKind(id), state.jing))) return false;
  }
  return true;
}

function getSelfActions(state, seatId) {
  const hand = state.hands[seatId];
  const melds = state.melds[seatId];
  const canDrawMore = state.wall.length > SEA_BOTTOM;

  const hu = evaluateHu({
    hand,
    melds,
    jing: state.jing,
    lastTileId: state.lastDrawn,
    isZimo: Boolean(state.lastDrawn),
    allOthersNoJing: allOthersHaveNoJing(state, seatId),
  });

  const anKongs = [];
  const buKongs = [];
  if (canDrawMore) {
    const byKind = new Map();
    for (const id of hand) {
      const k = tileKind(id);
      if (!byKind.has(k)) byKind.set(k, []);
      byKind.get(k).push(id);
    }
    for (const [k, list] of byKind.entries()) {
      if (list.length === 4) {
        anKongs.push({ kind: k, label: kindLabel(k), isSubJing: k === state.jing.sub });
      }
    }
    for (const m of melds) {
      if (m.type === 'peng') {
        const k = tileKind(m.tiles[0]);
        if (byKind.get(k)?.length) {
          buKongs.push({ kind: k, label: kindLabel(k), isSubJing: k === state.jing.sub });
        }
      }
    }
  }

  return {
    canHu: Boolean(hu && state.lastDrawn),
    huInfo: state.lastDrawn ? hu : null,
    anKongs,
    buKongs,
  };
}

export function createState(options = {}) {
  const settings = normalizeSettings(options.settings);
  const banker = SEAT_IDS.includes(options.banker) ? options.banker : 'east';
  const wall = options.deck ? [...options.deck] : shuffleDeck();

  const hands = Object.fromEntries(SEAT_IDS.map(id => [id, []]));
  const melds = Object.fromEntries(SEAT_IDS.map(id => [id, []]));
  const discards = Object.fromEntries(SEAT_IDS.map(id => [id, []]));

  // 发牌：每人先 13 张，庄家多摸第 14 张
  for (let i = 0; i < 13; i += 1) {
    for (const s of SEAT_IDS) {
      hands[s].push(wall.shift());
    }
  }
  const bankerExtra = wall.shift();
  hands[banker].push(bankerExtra);

  // 翻上精（正精 + 副精）
  const jingTile = wall.pop();
  const mainJing = tileKind(jingTile);
  const jing = { tile: jingTile, main: mainJing, sub: nextKind(mainJing) };

  // 预留一张下精（同一首歌，对局结束才揭晓）
  const downJingTile = wall[0];

  for (const s of SEAT_IDS) {
    hands[s] = sortTiles(hands[s], jing);
  }

  return {
    version: 0,
    phase: 'play', // 'play' | 'claim' | 'robKong'
    turn: banker,
    banker,
    settings,
    jing,
    downJingTile,
    downJing: null,
    wall,
    hands,
    melds,
    discards,
    kongs: [],
    lastDrawn: bankerExtra,
    lastDiscard: null,
    lastAction: { type: 'deal', seat: banker, seq: 1 },
    actionSeq: 1,
    afterKong: false,
    discardCount: 0,
    firstTurn: true,
    pending: null,
    settlement: null,
  };
}

function finishMatch(state, { winner, loser = null, winType, huInfo = null }) {
  const downJing = winner && state.settings.sameSong
    ? computeDownJing(tileKind(state.downJingTile))
    : null;
  const settled = settleRound({
    seatIds: SEAT_IDS,
    hands: state.hands,
    melds: state.melds,
    kongs: state.kongs,
    jing: state.jing,
    downJing,
    winner,
    loser,
    banker: state.banker,
    huInfo,
    winType,
    settings: state.settings,
  });

  const next = {
    ...state,
    version: state.version + 1,
    phase: 'done',
    turn: null,
    pending: null,
    downJing: downJing ? { ...downJing, tile: state.downJingTile } : null,
    settlement: {
      winner,
      loser,
      winType,
      huInfo,
      huTags: settled.huTags,
      breakdown: settled.breakdown,
      scores: settled.scores,
    },
    actionSeq: state.actionSeq + 1,
    lastAction: {
      type: winner ? (winType === 'zimo' || winType === 'gangkai' || winType === 'tianhu' ? 'zimo' : 'hu') : 'liuju',
      seat: winner ?? state.turn,
      winType,
      seq: state.actionSeq + 1,
    },
  };

  return {
    state: next,
    result: {
      winner: winner ?? null,
      reason: winner ? winType : 'draw',
      scores: settled.scores,
      huTags: settled.huTags,
    },
  };
}

function drawNextTile(state, seatId, afterKong = false) {
  if (state.wall.length <= SEA_BOTTOM) {
    return finishMatch(state, { winner: null, winType: 'draw' });
  }
  const wall = state.wall.slice();
  const tile = afterKong ? wall.pop() : wall.shift();
  const hands = {
    ...state.hands,
    [seatId]: sortTiles([...state.hands[seatId], tile], state.jing),
  };
  return {
    state: {
      ...state,
      version: state.version + 1,
      phase: 'play',
      turn: seatId,
      wall,
      hands,
      lastDrawn: tile,
      afterKong,
      pending: null,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'draw', seat: seatId, seq: state.actionSeq + 1 },
    },
  };
}

function buildDiscardClaims(state, fromSeat, tileId) {
  const k = tileKind(tileId);
  const canDrawMore = state.wall.length > SEA_BOTTOM;
  const options = {};
  const next = nextSeat(fromSeat);

  for (const s of SEAT_IDS) {
    if (s === fromSeat) continue;
    const hand = state.hands[s];
    const melds = state.melds[s];
    const sameCount = hand.filter(id => tileKind(id) === k).length;
    const hu = evaluateHu({
      hand: [...hand, tileId],
      melds,
      jing: state.jing,
      lastTileId: tileId,
      isZimo: false,
      allOthersNoJing: allOthersHaveNoJing(state, s),
    });
    const chiList = s === next ? getChiOptions(hand, tileId) : [];
    const opt = {
      hu: Boolean(hu),
      mingKong: sameCount >= 3 && canDrawMore,
      peng: sameCount >= 2,
      chi: chiList,
    };
    if (opt.hu || opt.mingKong || opt.peng || opt.chi.length > 0) {
      options[s] = opt;
    }
  }
  return options;
}

const CHOICE_PRIORITY = { hu: 3, mingKong: 2, peng: 2, chi: 1, pass: 0 };

function maxPossiblePriority(opt) {
  if (opt.hu) return 3;
  if (opt.mingKong || opt.peng) return 2;
  if (opt.chi?.length) return 1;
  return 0;
}

function tryResolveClaims(state) {
  const pending = state.pending;
  const seatsToCheck = Object.keys(pending.options);

  let bestSeat = null;
  let bestPrio = 0;
  for (const s of seatsToCheck) {
    const resp = pending.responses[s];
    if (!resp || resp.choice === 'pass') continue;
    const prio = CHOICE_PRIORITY[resp.choice] ?? 0;
    if (prio > bestPrio || (prio === bestPrio && bestSeat && seatDistance(pending.from, s) < seatDistance(pending.from, bestSeat))) {
      bestPrio = prio;
      bestSeat = s;
    }
  }

  // 检查是否还有未表态的座位拥有更高优先级（或同优先级且顺位更靠前）的选项
  for (const s of seatsToCheck) {
    if (pending.responses[s]) continue;
    const maxP = maxPossiblePriority(pending.options[s]);
    if (maxP > bestPrio) return { state, keepClock: true };
    if (maxP === bestPrio && bestSeat && seatDistance(pending.from, s) < seatDistance(pending.from, bestSeat)) {
      return { state, keepClock: true };
    }
  }

  // 所有决定已确定
  if (!bestSeat) {
    return drawNextTile(state, nextSeat(pending.from), false);
  }

  const chosen = pending.responses[bestSeat];
  const tileId = pending.tile;

  // 从出牌者弃牌河末尾取走被吃/碰/杠/胡的牌
  const fromDiscards = state.discards[pending.from].slice(0, -1);
  const discards = { ...state.discards, [pending.from]: fromDiscards };

  if (chosen.choice === 'hu') {
    const hands = {
      ...state.hands,
      [bestSeat]: sortTiles([...state.hands[bestSeat], tileId], state.jing),
    };
    const nextState = { ...state, hands, discards };
    const isDihu = state.discardCount === 1 && pending.from === state.banker && state.melds[bestSeat].length === 0;
    const huInfo = evaluateHu({
      hand: hands[bestSeat],
      melds: state.melds[bestSeat],
      jing: state.jing,
      lastTileId: tileId,
      isZimo: false,
      allOthersNoJing: allOthersHaveNoJing(nextState, bestSeat),
    });
    return finishMatch(nextState, {
      winner: bestSeat,
      loser: pending.from,
      winType: isDihu ? 'dihu' : 'dianpao',
      huInfo,
    });
  }

  if (chosen.choice === 'mingKong') {
    const k = tileKind(tileId);
    const matches = state.hands[bestSeat].filter(id => tileKind(id) === k).slice(0, 3);
    const removeSet = new Set(matches);
    const hands = {
      ...state.hands,
      [bestSeat]: state.hands[bestSeat].filter(id => !removeSet.has(id)),
    };
    const melds = {
      ...state.melds,
      [bestSeat]: [...state.melds[bestSeat], { type: 'mingKong', tiles: [...matches, tileId], from: pending.from }],
    };
    const kongKind = k === state.jing.sub ? 'subJing' : 'ming';
    const kongs = [...state.kongs, { seat: bestSeat, kind: kongKind, tileKind: k }];
    const mid = {
      ...state,
      hands,
      melds,
      discards,
      kongs,
      firstTurn: false,
      lastDiscard: null,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'gang', seat: bestSeat, tile: tileId, seq: state.actionSeq + 1 },
    };
    return drawNextTile(mid, bestSeat, true);
  }

  if (chosen.choice === 'peng') {
    const k = tileKind(tileId);
    const matches = state.hands[bestSeat].filter(id => tileKind(id) === k).slice(0, 2);
    const removeSet = new Set(matches);
    const hands = {
      ...state.hands,
      [bestSeat]: state.hands[bestSeat].filter(id => !removeSet.has(id)),
    };
    const melds = {
      ...state.melds,
      [bestSeat]: [...state.melds[bestSeat], { type: 'peng', tiles: [...matches, tileId], from: pending.from }],
    };
    return {
      state: {
        ...state,
        version: state.version + 1,
        phase: 'play',
        turn: bestSeat,
        hands,
        melds,
        discards,
        lastDrawn: null,
        afterKong: false,
        firstTurn: false,
        pending: null,
        actionSeq: state.actionSeq + 1,
        lastAction: { type: 'peng', seat: bestSeat, tile: tileId, seq: state.actionSeq + 1 },
      },
    };
  }

  // chi
  const chiOpt = chosen.chiOpt;
  const removeSet = new Set(chiOpt.tiles);
  const hands = {
    ...state.hands,
    [bestSeat]: state.hands[bestSeat].filter(id => !removeSet.has(id)),
  };
  const meldTiles = sortTiles([...chiOpt.tiles, tileId]);
  const melds = {
    ...state.melds,
    [bestSeat]: [...state.melds[bestSeat], { type: 'chi', tiles: meldTiles, from: pending.from }],
  };
  return {
    state: {
      ...state,
      version: state.version + 1,
      phase: 'play',
      turn: bestSeat,
      hands,
      melds,
      discards,
      lastDrawn: null,
      afterKong: false,
      firstTurn: false,
      pending: null,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'chi', seat: bestSeat, tile: tileId, seq: state.actionSeq + 1 },
    },
  };
}

function completeBuKong(state, seatId, kind, tileId) {
  const hands = {
    ...state.hands,
    [seatId]: state.hands[seatId].filter(id => id !== tileId),
  };
  const melds = {
    ...state.melds,
    [seatId]: state.melds[seatId].map(m =>
      m.type === 'peng' && tileKind(m.tiles[0]) === kind
        ? { ...m, type: 'mingKong', tiles: [...m.tiles, tileId] }
        : m
    ),
  };
  const kongKind = kind === state.jing.sub ? 'subJing' : 'ming';
  const kongs = [...state.kongs, { seat: seatId, kind: kongKind, tileKind: kind }];
  const mid = {
    ...state,
    hands,
    melds,
    kongs,
    firstTurn: false,
    pending: null,
    actionSeq: state.actionSeq + 1,
    lastAction: { type: 'gang', seat: seatId, tile: tileId, seq: state.actionSeq + 1 },
  };
  return drawNextTile(mid, seatId, true);
}

function tryResolveRobKong(state) {
  const pending = state.pending;
  const seatsToCheck = Object.keys(pending.options);

  let bestSeat = null;
  for (const s of seatsToCheck) {
    const resp = pending.responses[s];
    if (resp?.choice === 'hu') {
      if (!bestSeat || seatDistance(pending.from, s) < seatDistance(pending.from, bestSeat)) {
        bestSeat = s;
      }
    }
  }
  for (const s of seatsToCheck) {
    if (pending.responses[s]) continue;
    if (!bestSeat || seatDistance(pending.from, s) < seatDistance(pending.from, bestSeat)) {
      return { state, keepClock: true };
    }
  }

  if (!bestSeat) {
    return completeBuKong(state, pending.from, pending.kind, pending.tile);
  }

  const hands = {
    ...state.hands,
    [pending.from]: state.hands[pending.from].filter(id => id !== pending.tile),
    [bestSeat]: sortTiles([...state.hands[bestSeat], pending.tile], state.jing),
  };
  const nextState = { ...state, hands };
  const huInfo = evaluateHu({
    hand: hands[bestSeat],
    melds: state.melds[bestSeat],
    jing: state.jing,
    lastTileId: pending.tile,
    isZimo: false,
    allOthersNoJing: allOthersHaveNoJing(nextState, bestSeat),
  });
  return finishMatch(nextState, {
    winner: bestSeat,
    loser: pending.from,
    winType: 'qianggang',
    huInfo,
  });
}

export function play(state, seatId, action) {
  if (!action || typeof action !== 'object') throw new Error('无效操作');
  if (action.version !== state.version) throw new Error('牌桌已更新，请重试');
  if (!SEAT_IDS.includes(seatId)) throw new Error('你不在牌桌座位上');

  if (state.phase === 'claim') {
    if (action.type !== 'claim') throw new Error('当前正在等待吃碰杠胡响应');
    const opt = state.pending?.options?.[seatId];
    if (!opt) throw new Error('当前无需你响应');
    if (state.pending.responses[seatId]) throw new Error('你已经选择过了');

    const choice = action.choice;
    if (choice === 'pass') {
      const next = {
        ...state,
        version: state.version + 1,
        pending: { ...state.pending, responses: { ...state.pending.responses, [seatId]: { choice: 'pass' } } },
      };
      return tryResolveClaims(next);
    }
    if (choice === 'hu') {
      if (!opt.hu) throw new Error('当前不能胡牌');
      const next = {
        ...state,
        version: state.version + 1,
        pending: { ...state.pending, responses: { ...state.pending.responses, [seatId]: { choice: 'hu' } } },
      };
      return tryResolveClaims(next);
    }
    if (choice === 'mingKong') {
      if (!opt.mingKong) throw new Error('当前不能明杠');
      const next = {
        ...state,
        version: state.version + 1,
        pending: { ...state.pending, responses: { ...state.pending.responses, [seatId]: { choice: 'mingKong' } } },
      };
      return tryResolveClaims(next);
    }
    if (choice === 'peng') {
      if (!opt.peng) throw new Error('当前不能碰牌');
      const next = {
        ...state,
        version: state.version + 1,
        pending: { ...state.pending, responses: { ...state.pending.responses, [seatId]: { choice: 'peng' } } },
      };
      return tryResolveClaims(next);
    }
    if (choice === 'chi') {
      if (!opt.chi?.length) throw new Error('当前不能吃牌');
      const index = Number.isInteger(action.optionIndex) ? action.optionIndex : 0;
      const chiOpt = opt.chi[index];
      if (!chiOpt) throw new Error('无效的吃牌组合');
      const next = {
        ...state,
        version: state.version + 1,
        pending: { ...state.pending, responses: { ...state.pending.responses, [seatId]: { choice: 'chi', chiOpt } } },
      };
      return tryResolveClaims(next);
    }
    throw new Error('未知响应类型');
  }

  if (state.phase === 'robKong') {
    if (action.type !== 'claim') throw new Error('当前正在等待抢杠胡响应');
    const opt = state.pending?.options?.[seatId];
    if (!opt) throw new Error('当前无需你响应');
    if (state.pending.responses[seatId]) throw new Error('你已经选择过了');
    if (action.choice !== 'hu' && action.choice !== 'pass') throw new Error('无效的抢杠选择');
    const next = {
      ...state,
      version: state.version + 1,
      pending: { ...state.pending, responses: { ...state.pending.responses, [seatId]: { choice: action.choice } } },
    };
    return tryResolveRobKong(next);
  }

  if (state.phase !== 'play' || state.turn !== seatId) {
    throw new Error('还没轮到你行动');
  }

  if (action.type === 'hu') {
    const self = getSelfActions(state, seatId);
    if (!self.canHu) throw new Error('当前手牌无法胡牌');
    const winType = (state.firstTurn && seatId === state.banker && state.discardCount === 0)
      ? 'tianhu'
      : state.afterKong
        ? 'gangkai'
        : 'zimo';
    return finishMatch(state, { winner: seatId, winType, huInfo: self.huInfo });
  }

  if (action.type === 'anKong') {
    const self = getSelfActions(state, seatId);
    const target = self.anKongs.find(item => item.kind === action.kind);
    if (!target) throw new Error('当前不能暗杠该牌');
    const tiles = state.hands[seatId].filter(id => tileKind(id) === action.kind).slice(0, 4);
    const removeSet = new Set(tiles);
    const hands = {
      ...state.hands,
      [seatId]: state.hands[seatId].filter(id => !removeSet.has(id)),
    };
    const melds = {
      ...state.melds,
      [seatId]: [...state.melds[seatId], { type: 'anKong', tiles }],
    };
    const kongKind = action.kind === state.jing.sub ? 'subJing' : 'an';
    const kongs = [...state.kongs, { seat: seatId, kind: kongKind, tileKind: action.kind }];
    const mid = {
      ...state,
      hands,
      melds,
      kongs,
      firstTurn: false,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'gang', seat: seatId, tile: tiles[0], seq: state.actionSeq + 1 },
    };
    return drawNextTile(mid, seatId, true);
  }

  if (action.type === 'buKong') {
    const self = getSelfActions(state, seatId);
    const target = self.buKongs.find(item => item.kind === action.kind);
    if (!target) throw new Error('当前不能补杠该牌');
    const tileId = state.hands[seatId].find(id => tileKind(id) === action.kind);

    // 检查其他三家是否能抢杠胡
    const robOptions = {};
    for (const s of SEAT_IDS) {
      if (s === seatId) continue;
      const hu = evaluateHu({
        hand: [...state.hands[s], tileId],
        melds: state.melds[s],
        jing: state.jing,
        lastTileId: tileId,
        isZimo: false,
        allOthersNoJing: allOthersHaveNoJing(state, s),
      });
      if (hu) robOptions[s] = { hu: true };
    }
    if (Object.keys(robOptions).length > 0) {
      return {
        state: {
          ...state,
          version: state.version + 1,
          phase: 'robKong',
          turn: null,
          pending: { kind: action.kind, tile: tileId, from: seatId, options: robOptions, responses: {} },
        },
      };
    }
    return completeBuKong(state, seatId, action.kind, tileId);
  }

  if (action.type === 'discard') {
    const tileId = action.tile;
    if (!state.hands[seatId].includes(tileId)) throw new Error('手里没有这张牌');
    const hands = {
      ...state.hands,
      [seatId]: state.hands[seatId].filter(id => id !== tileId),
    };
    const discards = {
      ...state.discards,
      [seatId]: [...state.discards[seatId], tileId],
    };
    const nextState = {
      ...state,
      version: state.version + 1,
      hands,
      discards,
      lastDrawn: null,
      lastDiscard: { seat: seatId, tile: tileId },
      afterKong: false,
      discardCount: state.discardCount + 1,
      firstTurn: false,
      actionSeq: state.actionSeq + 1,
      lastAction: { type: 'discard', seat: seatId, tile: tileId, seq: state.actionSeq + 1 },
    };

    const claimOptions = buildDiscardClaims(nextState, seatId, tileId);
    if (Object.keys(claimOptions).length > 0) {
      return {
        state: {
          ...nextState,
          phase: 'claim',
          turn: null,
          pending: { tile: tileId, from: seatId, options: claimOptions, responses: {} },
        },
      };
    }
    return drawNextTile(nextState, nextSeat(seatId), false);
  }

  throw new Error('不支持的操作');
}

export function forfeit(state, seatId) {
  const settled = settleRound({
    seatIds: SEAT_IDS,
    hands: state.hands,
    melds: state.melds,
    kongs: state.kongs,
    jing: state.jing,
    downJing: null,
    winner: null,
    loser: seatId,
    banker: state.banker,
    huInfo: null,
    winType: 'draw',
    settings: state.settings,
  });
  state.phase = 'done';
  state.turn = null;
  state.pending = null;
  state.settlement = {
    winner: null,
    loser: seatId,
    winType: 'forfeit',
    huInfo: null,
    huTags: ['中途认输/离场'],
    breakdown: settled.breakdown,
    scores: settled.scores,
  };
  return {
    winner: SEAT_IDS.find(s => s !== seatId) ?? null,
    reason: 'forfeit',
    scores: settled.scores,
  };
}

export function turnLimit(state) {
  if (state.phase === 'claim' || state.phase === 'robKong') return 12_000;
  return 20_000;
}

export function onTimeout(state) {
  if (state.phase === 'claim') {
    const responses = { ...state.pending.responses };
    for (const s of Object.keys(state.pending.options)) {
      if (!responses[s]) responses[s] = { choice: 'pass' };
    }
    return tryResolveClaims({
      ...state,
      version: state.version + 1,
      pending: { ...state.pending, responses },
    });
  }
  if (state.phase === 'robKong') {
    const responses = { ...state.pending.responses };
    for (const s of Object.keys(state.pending.options)) {
      if (!responses[s]) responses[s] = { choice: 'pass' };
    }
    return tryResolveRobKong({
      ...state,
      version: state.version + 1,
      pending: { ...state.pending, responses },
    });
  }
  if (state.phase === 'play' && state.turn) {
    const hand = state.hands[state.turn];
    let tile = state.lastDrawn && hand.includes(state.lastDrawn) ? state.lastDrawn : hand[hand.length - 1];
    // 尽量不自动打出精牌
    if (isJingKind(tileKind(tile), state.jing)) {
      const nonJing = [...hand].reverse().find(id => !isJingKind(tileKind(id), state.jing));
      if (nonJing) tile = nonJing;
    }
    return play(state, state.turn, { type: 'discard', tile, version: state.version });
  }
  return { state };
}

export function botSeat(state, room) {
  if (state.phase === 'claim' || state.phase === 'robKong') {
    const options = state.pending?.options ?? {};
    for (const s of Object.keys(options)) {
      if (state.pending.responses[s]) continue;
      const seat = room.seats.find(item => item.id === s);
      if (seat && room.members.get(seat.playerId)?.bot) return seat;
    }
    return null;
  }
  if (state.turn) {
    const seat = room.seats.find(item => item.id === state.turn);
    return seat && room.members.get(seat.playerId)?.bot ? seat : null;
  }
  return null;
}

export function botDelay(state) {
  if (state.phase === 'claim' || state.phase === 'robKong') {
    return 650 + Math.floor(Math.random() * 400);
  }
  return 900 + Math.floor(Math.random() * 600);
}

export function view(state, seatId, result) {
  const revealAll = Boolean(result);
  const hands = {};
  const handCounts = {};
  for (const s of SEAT_IDS) {
    handCounts[s] = state.hands[s].length;
    hands[s] = (revealAll || s === seatId) ? state.hands[s] : null;
  }

  const selfActions = (!revealAll && state.phase === 'play' && state.turn === seatId)
    ? getSelfActions(state, seatId)
    : null;

  const myClaim = (!revealAll && (state.phase === 'claim' || state.phase === 'robKong') && seatId &&
    state.pending?.options?.[seatId] && !state.pending?.responses?.[seatId])
    ? {
      phase: state.phase,
      tile: state.pending.tile,
      from: state.pending.from,
      options: state.pending.options[seatId],
    }
    : null;

  // 仅在自己手牌 13 张（非出牌阶段）时提供听牌提示，性能极快
  let waiting = [];
  if (!revealAll && seatId && state.hands[seatId]?.length === 13 - state.melds[seatId].length * 3) {
    waiting = findWaitingKinds(state.hands[seatId], state.melds[seatId], state.jing);
  }

  return {
    version: state.version,
    phase: state.phase,
    turn: state.turn,
    banker: state.banker,
    settings: state.settings,
    jing: state.jing,
    downJing: revealAll ? state.downJing : null,
    remaining: Math.max(0, state.wall.length - SEA_BOTTOM),
    seaBottom: SEA_BOTTOM,
    hands,
    handCounts,
    melds: state.melds,
    discards: state.discards,
    kongs: state.kongs,
    lastDrawn: (revealAll || state.turn === seatId) ? state.lastDrawn : null,
    lastDiscard: state.lastDiscard,
    lastAction: state.lastAction,
    selfActions,
    myClaim,
    waiting,
    settlement: revealAll ? state.settlement : null,
  };
}
