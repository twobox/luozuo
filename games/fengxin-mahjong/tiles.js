const numChinese = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const windNames = ['东', '南', '西', '北'];
const dragonNames = ['中', '发', '白'];

export const KIND_COUNT = 34;

export const KIND_CODES = [
  ...Array.from({ length: 9 }, (_, i) => `w${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `t${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `b${i + 1}`),
  'f1', 'f2', 'f3', 'f4',
  'z1', 'z2', 'z3',
];

const codeToKindMap = new Map(KIND_CODES.map((code, index) => [code, index]));

export function tileCode(tileId) {
  return String(tileId).split('#')[0];
}

export function tileKind(tileId) {
  const kind = codeToKindMap.get(tileCode(tileId));
  return kind === undefined ? -1 : kind;
}

export function kindCode(kind) {
  return KIND_CODES[kind] ?? '';
}

export function kindLabel(kind) {
  if (kind < 9) return `${numChinese[kind + 1]}万`;
  if (kind < 18) return `${numChinese[kind - 8]}条`;
  if (kind < 27) return `${numChinese[kind - 17]}饼`;
  if (kind < 31) return `${windNames[kind - 27]}风`;
  if (kind < 34) return dragonNames[kind - 31];
  return '';
}

export function kindShort(kind) {
  if (kind < 9) return { top: numChinese[kind + 1], bottom: '万', suit: 'wan' };
  if (kind < 18) return { top: numChinese[kind - 8], bottom: '条', suit: 'tiao' };
  if (kind < 27) return { top: numChinese[kind - 17], bottom: '饼', suit: 'bing' };
  if (kind < 31) return { top: windNames[kind - 27], bottom: '', suit: 'wind' };
  return { top: dragonNames[kind - 31], bottom: '', suit: kind === 31 ? 'zhong' : kind === 32 ? 'fa' : 'bai' };
}

export function tileLabel(tileId) {
  return kindLabel(tileKind(tileId));
}

export function nextKind(kind) {
  if (kind < 27) {
    const suitBase = Math.floor(kind / 9) * 9;
    return suitBase + ((kind % 9) + 1) % 9;
  }
  if (kind < 31) return 27 + ((kind - 27 + 1) % 4);
  return 31 + ((kind - 31 + 1) % 3);
}

export function createDeck() {
  const tiles = [];
  for (let kind = 0; kind < KIND_COUNT; kind += 1) {
    const code = KIND_CODES[kind];
    for (let copy = 0; copy < 4; copy += 1) {
      tiles.push(`${code}#${copy}`);
    }
  }
  return tiles;
}

export function isJingKind(kind, jing) {
  return Boolean(jing && (kind === jing.main || kind === jing.sub));
}

export function sortTiles(tiles, jing = null) {
  return [...tiles].sort((a, b) => {
    const ka = tileKind(a);
    const kb = tileKind(b);
    if (jing) {
      const ja = ka === jing.main ? 0 : ka === jing.sub ? 1 : 2;
      const jb = kb === jing.main ? 0 : kb === jing.sub ? 1 : 2;
      if (ja !== jb) return ja - jb;
    }
    if (ka !== kb) return ka - kb;
    return a.localeCompare(b);
  });
}

// 同一首歌（下精）计算：返回正下精与副下精列表
export function computeDownJing(flippedKind) {
  if (flippedKind < 27) {
    const r = flippedKind % 9;
    const nr = (r + 1) % 9;
    return {
      flipped: flippedKind,
      mains: [r, 9 + r, 18 + r],
      subs: [nr, 9 + nr, 18 + nr],
    };
  }
  if (flippedKind < 31) {
    const winds = [27, 28, 29, 30];
    return {
      flipped: flippedKind,
      mains: [flippedKind],
      subs: winds.filter(k => k !== flippedKind),
    };
  }
  const dragons = [31, 32, 33];
  return {
    flipped: flippedKind,
    mains: [flippedKind],
    subs: dragons.filter(k => k !== flippedKind),
  };
}

// 吃牌组合（支持万/条/饼顺子，以及风牌任意三不同、箭牌中发白成顺）
export function getChiOptions(hand, targetTileId) {
  const k = tileKind(targetTileId);
  if (k < 0) return [];
  const byKind = new Map();
  for (const id of hand) {
    const kind = tileKind(id);
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind).push(id);
  }
  const pairs = [];
  if (k < 27) {
    const r = k % 9;
    const base = Math.floor(k / 9) * 9;
    if (r >= 2) pairs.push([base + r - 2, base + r - 1]);
    if (r >= 1 && r <= 7) pairs.push([base + r - 1, base + r + 1]);
    if (r <= 6) pairs.push([base + r + 1, base + r + 2]);
  } else if (k < 31) {
    const others = [27, 28, 29, 30].filter(w => w !== k);
    pairs.push([others[0], others[1]], [others[0], others[2]], [others[1], others[2]]);
  } else {
    const others = [31, 32, 33].filter(d => d !== k);
    pairs.push([others[0], others[1]]);
  }
  const options = [];
  for (const [a, b] of pairs) {
    if (byKind.get(a)?.length && byKind.get(b)?.length) {
      const tileA = byKind.get(a)[0];
      const tileB = byKind.get(b)[0];
      const sortedKinds = [k, a, b].sort((x, y) => x - y);
      options.push({
        tiles: [tileA, tileB],
        kinds: sortedKinds,
        label: sortedKinds.map(kindLabel).join(''),
      });
    }
  }
  return options;
}

const WIND_TRIPLETS = [
  [27, 28, 29],
  [27, 28, 30],
  [27, 29, 30],
  [28, 29, 30],
];

function encodeCounts(counts, wilds) {
  let key = `${wilds}:`;
  for (let i = 0; i < KIND_COUNT; i += 1) {
    if (counts[i]) key += `${i}=${counts[i]},`;
  }
  return key;
}

// 递归检查是否能把 counts + wilds 恰好组成 meldsNeeded 组面子（刻子 / 顺子 / 字牌顺子）
export function canFormMelds(counts, wilds, meldsNeeded, memo = new Map()) {
  if (meldsNeeded === 0) {
    if (wilds !== 0) return false;
    for (let i = 0; i < KIND_COUNT; i += 1) {
      if (counts[i] !== 0) return false;
    }
    return true;
  }
  let first = -1;
  for (let i = 0; i < KIND_COUNT; i += 1) {
    if (counts[i] > 0) {
      first = i;
      break;
    }
  }
  if (first === -1) {
    return wilds === meldsNeeded * 3;
  }
  const key = encodeCounts(counts, wilds);
  if (memo.has(key)) return memo.get(key);

  let ok = false;

  // 1. 刻子
  const have = Math.min(3, counts[first]);
  const needTrip = 3 - have;
  if (wilds >= needTrip) {
    counts[first] -= have;
    if (canFormMelds(counts, wilds - needTrip, meldsNeeded - 1, memo)) ok = true;
    counts[first] += have;
  }

  // 2. 顺子
  if (!ok) {
    let seqs = [];
    if (first < 27) {
      const suitBase = Math.floor(first / 9) * 9;
      const r = first % 9;
      // 含 first 的所有合法顺子窗口
      for (let start = Math.max(0, r - 2); start <= Math.min(6, r); start += 1) {
        seqs.push([suitBase + start, suitBase + start + 1, suitBase + start + 2]);
      }
    } else if (first < 31) {
      seqs = WIND_TRIPLETS.filter(t => t.includes(first));
    } else {
      seqs = [[31, 32, 33]];
    }

    for (const [a, b, c] of seqs) {
      const useA = counts[a] > 0 ? 1 : 0;
      const useB = counts[b] > 0 ? 1 : 0;
      const useC = counts[c] > 0 ? 1 : 0;
      const needSeq = 3 - useA - useB - useC;
      if (wilds >= needSeq) {
        counts[a] -= useA;
        counts[b] -= useB;
        counts[c] -= useC;
        if (canFormMelds(counts, wilds - needSeq, meldsNeeded - 1, memo)) {
          counts[a] += useA;
          counts[b] += useB;
          counts[c] += useC;
          ok = true;
          break;
        }
        counts[a] += useA;
        counts[b] += useB;
        counts[c] += useC;
      }
    }
  }

  memo.set(key, ok);
  return ok;
}

function canStandardHu(counts, wilds, meldsNeeded) {
  const memo = new Map();
  // 用已有牌做将
  for (let i = 0; i < KIND_COUNT; i += 1) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      const ok = canFormMelds(counts, wilds, meldsNeeded, memo);
      counts[i] += 2;
      if (ok) return true;
    } else if (counts[i] === 1 && wilds >= 1) {
      counts[i] -= 1;
      const ok = canFormMelds(counts, wilds - 1, meldsNeeded, memo);
      counts[i] += 1;
      if (ok) return true;
    }
  }
  // 用两张精牌做将
  if (wilds >= 2 && canFormMelds(counts, wilds - 2, meldsNeeded, memo)) {
    return true;
  }
  return false;
}

function canSmallSevenPairs(counts, wilds, meldsCount) {
  if (meldsCount > 0) return false;
  let odds = 0;
  let total = wilds;
  for (let i = 0; i < KIND_COUNT; i += 1) {
    total += counts[i];
    if (counts[i] % 2 === 1) odds += 1;
  }
  if (total !== 14) return false;
  return wilds >= odds && (wilds - odds) % 2 === 0;
}

function canBigSevenPairs(counts, wilds, melds) {
  if (melds.some(m => m.type === 'chi')) return false;
  const needTrips = 4 - melds.length;
  // 枚举将牌
  const checkTrips = (arr, remWilds) => {
    let used = 0;
    let groups = 0;
    for (let i = 0; i < KIND_COUNT; i += 1) {
      const c = arr[i];
      if (c === 0) continue;
      if (c <= 3) {
        used += 3 - c;
        groups += 1;
      } else {
        // 4 张：拆成 3 + 1（需要额外 2 精）
        used += 2;
        groups += 2;
      }
    }
    if (used > remWilds) return false;
    const left = remWilds - used;
    return left % 3 === 0 && groups + left / 3 === needTrips;
  };

  for (let i = 0; i < KIND_COUNT; i += 1) {
    if (counts[i] >= 2) {
      counts[i] -= 2;
      const ok = checkTrips(counts, wilds);
      counts[i] += 2;
      if (ok) return true;
    } else if (counts[i] === 1 && wilds >= 1) {
      counts[i] -= 1;
      const ok = checkTrips(counts, wilds - 1);
      counts[i] += 1;
      if (ok) return true;
    }
  }
  if (wilds >= 2 && checkTrips(counts, wilds - 2)) return true;
  return false;
}

const VALID_13_SUIT_SETS = [
  [0, 3, 6], [0, 3, 7], [0, 3, 8], [0, 4, 7], [0, 4, 8], [0, 5, 8],
  [1, 4, 7], [1, 4, 8], [1, 5, 8], [2, 5, 8],
];

function checkThirteenOrphans(counts, wilds, meldsCount) {
  if (meldsCount > 0) return { thirteen: false, sevenStars: false };
  let total = wilds;
  for (let i = 0; i < KIND_COUNT; i += 1) {
    if (counts[i] > 1) return { thirteen: false, sevenStars: false };
    total += counts[i];
  }
  if (total !== 14) return { thirteen: false, sevenStars: false };

  // 检查每门序数牌是否能放进某个合法的 >=3 间隔集合
  let suitCapacity = 0;
  for (let s = 0; s < 3; s += 1) {
    const present = [];
    for (let r = 0; r < 9; r += 1) {
      if (counts[s * 9 + r] === 1) present.push(r);
    }
    if (present.length > 3) return { thirteen: false, sevenStars: false };
    const fits = VALID_13_SUIT_SETS.some(set => present.every(r => set.includes(r)));
    if (!fits) return { thirteen: false, sevenStars: false };
    suitCapacity += 3 - present.length;
  }

  let presentHonors = 0;
  for (let h = 27; h < 34; h += 1) {
    if (counts[h] === 1) presentHonors += 1;
  }
  const missingHonors = 7 - presentHonors;
  const maxWilds = suitCapacity + missingHonors;
  if (wilds > maxWilds) return { thirteen: false, sevenStars: false };
  const sevenStars = wilds >= missingHonors && (wilds - missingHonors) <= suitCapacity;
  return { thirteen: true, sevenStars };
}

function buildCounts(tiles, jing, useWilds = true) {
  const counts = new Array(KIND_COUNT).fill(0);
  let wilds = 0;
  for (const id of tiles) {
    const k = tileKind(id);
    if (k < 0) continue;
    if (useWilds && isJingKind(k, jing)) {
      wilds += 1;
    } else {
      counts[k] += 1;
    }
  }
  return { counts, wilds };
}

function checkJingDiao(tiles, melds, jing, lastTileId, isZimo) {
  if (!isZimo || !jing || !lastTileId) return false;
  const idx = tiles.indexOf(lastTileId);
  if (idx === -1) return false;
  const rest = tiles.slice();
  rest.splice(idx, 1);
  // 剩余手牌中必须至少有 1 张精牌用来单吊
  const { counts, wilds } = buildCounts(rest, jing, true);
  if (wilds < 1) return false;
  return canFormMelds(counts, wilds - 1, 4 - melds.length, new Map());
}

/**
 * 综合胡牌判定
 * @param {object} params
 * @param {string[]} params.hand 手牌（含最后摸到或点炮的牌，共 14 - melds.length * 3 张）
 * @param {Array} params.melds 已亮出的副露 [{ type, tiles }]
 * @param {{ main: number, sub: number }} params.jing 上精
 * @param {string} [params.lastTileId] 最后摸到/点炮的牌 ID
 * @param {boolean} [params.isZimo] 是否自摸
 * @param {boolean} [params.allOthersNoJing] 其他三家是否均无精（用于判定德中德）
 */
export function evaluateHu({ hand, melds = [], jing, lastTileId = null, isZimo = false, allOthersNoJing = false }) {
  const expected = 14 - melds.length * 3;
  if (hand.length !== expected) return null;

  const meldsNeeded = 4 - melds.length;
  const withWild = buildCounts(hand, jing, true);
  const noWild = buildCounts(hand, jing, false);

  const wildSmallSeven = canSmallSevenPairs(withWild.counts, withWild.wilds, melds.length);
  const wildBigSeven = canBigSevenPairs(withWild.counts, withWild.wilds, melds);
  const wildThirteen = checkThirteenOrphans(withWild.counts, withWild.wilds, melds.length);
  const wildStandard = canStandardHu(withWild.counts, withWild.wilds, meldsNeeded);

  if (!wildSmallSeven && !wildBigSeven && !wildThirteen.thirteen && !wildStandard) {
    return null;
  }

  // 检查是否满足「德国」（精牌不当百搭也能胡）
  const pureSmallSeven = canSmallSevenPairs(noWild.counts, 0, melds.length);
  const pureBigSeven = canBigSevenPairs(noWild.counts, 0, melds);
  const pureThirteen = checkThirteenOrphans(noWild.counts, 0, melds.length);
  const pureStandard = canStandardHu(noWild.counts, 0, meldsNeeded);
  const isDeguo = pureSmallSeven || pureBigSeven || pureThirteen.thirteen || pureStandard;
  const isDeZhongDe = isDeguo && allOthersNoJing;

  // 精吊：用精牌单吊且自摸（如果是德国，精牌按本牌使用不算精吊；若精吊同时有非精牌，优先按规则判定）
  const isJingDiao = checkJingDiao(hand, melds, jing, lastTileId, isZimo);

  const patterns = [];
  if (wildThirteen.sevenStars) patterns.push('七星十三烂');
  else if (wildThirteen.thirteen) patterns.push('十三烂');
  if (wildSmallSeven) patterns.push('小七对');
  if (wildBigSeven) patterns.push('大七对');
  if (isJingDiao) patterns.push('精吊');
  if (isDeZhongDe) patterns.push('德中德');
  else if (isDeguo) patterns.push('德国');
  if (patterns.length === 0) patterns.push('平胡');

  return {
    patterns,
    smallSeven: wildSmallSeven,
    bigSeven: wildBigSeven,
    thirteen: wildThirteen.thirteen,
    sevenStars: wildThirteen.sevenStars,
    jingDiao: isJingDiao,
    deguo: isDeguo,
    deZhongDe: isDeZhongDe,
  };
}

// 计算当前 13 张（或 13 - melds*3 张）手牌所听的牌 kind 列表
export function findWaitingKinds(hand, melds, jing) {
  const waiting = [];
  for (let kind = 0; kind < KIND_COUNT; kind += 1) {
    const probe = `${KIND_CODES[kind]}#probe`;
    if (evaluateHu({ hand: [...hand, probe], melds, jing, lastTileId: probe, isZimo: true })) {
      waiting.push(kind);
    }
  }
  return waiting;
}

// 统计某位玩家所有持有牌（手牌 + 副露）的上精分
export function countUpJingScore(tiles, jing) {
  let mainCount = 0;
  let subCount = 0;
  for (const id of tiles) {
    const k = tileKind(id);
    if (k === jing.main) mainCount += 1;
    else if (k === jing.sub) subCount += 1;
  }
  const raw = mainCount * 2 + subCount;
  // 冲关：手中精 >= 5 分称为冲关，5分×2、6分×3... n分×(n-3)
  const chongguanMult = raw >= 5 ? raw - 3 : 1;
  return { mainCount, subCount, raw, chongguanMult, score: raw * chongguanMult };
}

// 统计同一首歌（下精）分数
export function countDownJingScore(tiles, downJing) {
  if (!downJing) return { mainCount: 0, subCount: 0, raw: 0, chongguanMult: 1, score: 0 };
  let mainCount = 0;
  let subCount = 0;
  for (const id of tiles) {
    const k = tileKind(id);
    if (downJing.mains.includes(k)) mainCount += 1;
    else if (downJing.subs.includes(k)) subCount += 1;
  }
  const raw = mainCount * 2 + subCount;
  const chongguanMult = raw >= 5 ? raw - 3 : 1;
  return { mainCount, subCount, raw, chongguanMult, score: raw * chongguanMult };
}

/**
 * 结算一整局分数（零和）：杠分 + 上精分（含霸王精、冲关） + 同一首歌下精分 + 胡分
 */
export function settleRound({
  seatIds,
  hands,
  melds,
  kongs,
  jing,
  downJing,
  winner,
  loser,
  banker,
  huInfo,
  winType, // 'zimo' | 'dianpao' | 'qianggang' | 'gangkai' | 'tianhu' | 'dihu' | 'draw'
  settings = {},
}) {
  const baseScore = settings.baseScore ?? 1;
  const smallSevenMult = settings.smallSevenMult ?? 4;

  const breakdown = Object.fromEntries(seatIds.map(id => [id, {
    hu: 0, upJing: 0, downJing: 0, kong: 0, total: 0,
    upJingDetail: null, downJingDetail: null,
  }]));

  // 1. 杠分：明杠 +2，暗杠 +2，副精杠 +10（三家扣分）
  for (const kong of kongs) {
    const unit = kong.kind === 'subJing' ? 10 : 2;
    const perLoser = unit * baseScore;
    for (const s of seatIds) {
      if (s === kong.seat) {
        breakdown[s].kong += perLoser * 3;
      } else {
        breakdown[s].kong -= perLoser;
      }
    }
  }

  // 2. 上精分（含冲关 & 霸王精 ×2）
  const upDetails = {};
  const seatsWithUpJing = [];
  for (const s of seatIds) {
    const allTiles = [...hands[s], ...melds[s].flatMap(m => m.tiles)];
    const detail = countUpJingScore(allTiles, jing);
    upDetails[s] = detail;
    if (detail.raw > 0) seatsWithUpJing.push(s);
  }
  const upBawangSeat = seatsWithUpJing.length === 1 ? seatsWithUpJing[0] : null;
  for (const s of seatIds) {
    const d = upDetails[s];
    const bawang = s === upBawangSeat;
    const unitScore = d.score * (bawang ? 2 : 1) * baseScore;
    breakdown[s].upJingDetail = { ...d, bawang };
    if (unitScore > 0) {
      for (const other of seatIds) {
        if (other === s) breakdown[other].upJing += unitScore * 3;
        else breakdown[other].upJing -= unitScore;
      }
    }
  }

  // 3. 同一首歌（下精分，胡牌且开启时计算）
  if (winner && downJing) {
    const downDetails = {};
    const seatsWithDownJing = [];
    for (const s of seatIds) {
      const allTiles = [...hands[s], ...melds[s].flatMap(m => m.tiles)];
      const detail = countDownJingScore(allTiles, downJing);
      downDetails[s] = detail;
      if (detail.raw > 0) seatsWithDownJing.push(s);
    }
    const downBawangSeat = seatsWithDownJing.length === 1 ? seatsWithDownJing[0] : null;
    for (const s of seatIds) {
      const d = downDetails[s];
      const bawang = s === downBawangSeat;
      const unitScore = d.score * (bawang ? 2 : 1) * baseScore;
      breakdown[s].downJingDetail = { ...d, bawang };
      if (unitScore > 0) {
        for (const other of seatIds) {
          if (other === s) breakdown[other].downJing += unitScore * 3;
          else breakdown[other].downJing -= unitScore;
        }
      }
    }
  }

  // 4. 胡分
  const huTags = [];
  if (winner && huInfo) {
    let base = 1;
    let mult = 1;
    let bonus = 0;

    if (winType === 'tianhu') {
      base = 20;
      huTags.push('天胡(20)');
    } else if (winType === 'dihu') {
      base = 20;
      huTags.push('地胡(20)');
    }

    if (winType === 'zimo' || winType === 'gangkai' || winType === 'tianhu') {
      mult *= 2;
      huTags.push('自摸×2');
    }
    if (winType === 'gangkai') {
      mult *= 2;
      huTags.push('杠上开花×2');
    }
    if (winType === 'qianggang') {
      huTags.push('抢杠胡');
    }

    if (huInfo.sevenStars) {
      mult *= 4;
      huTags.push('七星十三烂×4');
    } else if (huInfo.thirteen) {
      mult *= 2;
      huTags.push('十三烂×2');
    }
    if (huInfo.smallSeven) {
      mult *= smallSevenMult;
      huTags.push(`小七对×${smallSevenMult}`);
    }
    if (huInfo.bigSeven) {
      mult *= 4;
      huTags.push('大七对×4');
    }
    if (huInfo.jingDiao) {
      mult *= 2;
      bonus += 5;
      huTags.push('精吊×2+5');
    }
    if (huInfo.deZhongDe) {
      mult *= 4;
      bonus += 5;
      huTags.push('德中德×4+5');
    } else if (huInfo.deguo) {
      mult *= 2;
      bonus += 5;
      huTags.push('德国×2+5');
    }
    if (winner === banker) {
      huTags.push('庄胡×2');
    }

    const basePay = (base * mult + bonus) * baseScore;
    for (const s of seatIds) {
      if (s === winner) continue;
      let seatMult = 1;
      // 庄家胡牌或庄家输牌都 ×2
      if (winner === banker || s === banker) seatMult *= 2;
      // 点炮者 / 被抢杠者 ×2
      if ((winType === 'dianpao' || winType === 'qianggang' || winType === 'dihu') && s === loser) {
        seatMult *= 2;
      }
      const pay = basePay * seatMult;
      breakdown[s].hu -= pay;
      breakdown[winner].hu += pay;
    }
  }

  const scores = {};
  for (const s of seatIds) {
    const b = breakdown[s];
    b.total = b.hu + b.upJing + b.downJing + b.kong;
    scores[s] = b.total;
  }

  return { scores, breakdown, huTags, upBawangSeat };
}
