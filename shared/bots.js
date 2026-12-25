export const BOT_NAME = '小落';

export const BOT_GAMES = [
  'gomoku', 'doudizhu', 'guess-number', 'minesweeper', 'zhajinhua', 'niuniu', 'paodekuai', 'paodekuai-v2',
  'fengxin-mahjong', 'texas-holdem', 'checkers', 'xiangqi', 'go',
  'reversi', 'connect-four', 'jungle', 'ludo', 'twenty-four', 'draw-guess',
];

export const BOT_DIFFICULTIES = [
  { id: 'easy', label: '休闲' },
  { id: 'standard', label: '标准' },
  { id: 'hard', label: '挑战' },
];

const difficultyLabels = Object.fromEntries(BOT_DIFFICULTIES.map(item => [item.id, item.label]));

const difficultyDescriptions = {
  doudizhu: {
    easy: '稳健叫分与基础出牌，适合轻松体验。',
    standard: '懂得农民配合与牌型压制。',
    hard: '积极抢分控场，关键时刻果断炸弹。',
  },
  paodekuai: {
    easy: '基础顺接出牌，适合熟悉紧邻压牌规则。',
    standard: '合理搭配癞子与顺子，避免手留单王。',
    hard: '积极控牌与果断出炸，节奏更快。',
  },
  'paodekuai-v2': {
    easy: '节奏轻松，优先出基础牌型。',
    standard: '会保留组合牌，关注对手剩余牌数。',
    hard: '根据对手牌数控牌，关键时刻主动压制。',
  },
  zhajinhua: {
    easy: '偏保守跟牌，适合熟悉规则。',
    standard: '看牌后按牌力跟注、加注与比牌。',
    hard: '更积极加注并结合适度诈唬。',
  },
  niuniu: {
    easy: '稳健抢庄与保守下注，适合熟悉玩法。',
    standard: '根据前四张牌评估抢庄与押注倍数。',
    hard: '高牌力更积极抢庄与加倍押注。',
  },
  'fengxin-mahjong': {
    easy: '稳健留精与基础碰杠，适合熟悉奉新麻将。',
    standard: '懂得听牌选张、合理吃碰与副精杠。',
    hard: '积极冲关听大口，吃碰杠胡节奏更紧凑。',
  },
  'texas-holdem': {
    easy: '偏稳健跟注与过牌，适合熟悉德州节奏。',
    standard: '结合起手牌力与底池赔率理性加注和弃牌。',
    hard: '积极施压并结合适度诈唬，对抗更刺激。',
  },
  gomoku: {
    easy: '优先落子和防守，适合熟悉玩法。',
    standard: '平衡进攻和防守。',
    hard: '更重视连续进攻和关键点。',
  },
  xiangqi: {
    easy: '基础合法走棋，兼顾吃子和护子。',
    standard: '搜索对手的应手，兼顾攻守。',
    hard: '在限时内进一步搜索攻防变化。',
  },
  go: {
    easy: '基础布局与提子，练习十九路围棋。',
    standard: '关注气、连接和局部攻防。',
    hard: '更重视提子、救棋与棋形，仍为本地启发式策略。',
  },
  checkers: {
    easy: '基础移动和短连跳，偶尔选择其他可行路线。',
    standard: '搜索多步连跳，优先推进并照顾落后的棋子。',
    hard: '评估目标营地的不同棋位与下一回合机会，寻找更高效的连跳。',
  },
  'guess-number': {
    easy: '在中间范围随机猜测，适合熟悉玩法。',
    standard: '多数时候取中间值，偶尔随机尝试。',
    hard: '始终取中间值，快速缩小范围。',
  },
  minesweeper: {
    easy: '随机揭开方格，适合熟悉玩法。',
    standard: '随机揭开方格，节奏轻松。',
    hard: '优先揭开已揭开区域附近的方格。',
  },
  reversi: {
    easy: '基础翻子策略，轻松熟悉夹击规则。',
    standard: '兼顾翻子、角落和可行动位置。',
    hard: '重视棋盘位置与后续攻防。',
  },
  'connect-four': {
    easy: '基础落子和连线练习。',
    standard: '寻找成线机会并阻挡对方。',
    hard: '观察进攻威胁与防守路线。',
  },
  jungle: {
    easy: '基础走棋与吃子，熟悉动物和地形规则。',
    standard: '兼顾进攻、防守和兽穴位置。',
    hard: '寻找更有效的推进与攻防路线。',
  },
  ludo: {
    easy: '轻松掷骰，选择合法飞机行动。',
    standard: '兼顾推进、起飞与吃子机会。',
    hard: '更重视终点进度和对手的威胁。',
  },
  'twenty-four': {
    easy: '休闲解题，给玩家更多练习机会。',
    standard: '尝试有效的四则运算组合。',
    hard: '更积极地寻找正确解法。',
  },
  'draw-guess': {
    easy: '画出简单图形，根据画面尝试猜词。',
    standard: '根据公开画面寻找相似图形。',
    hard: '更积极判断画面中的词语线索。',
  },
  default: {
    easy: '优先落子和防守，适合熟悉玩法。',
    standard: '平衡进攻和防守。',
    hard: '更重视连续进攻和关键点。',
  },
};

export function botSupported(game) {
  return BOT_GAMES.includes(game);
}

export function normalizeBotDifficulty(value) {
  return Object.hasOwn(difficultyLabels, value) ? value : 'standard';
}

export function botDifficultyLabel(value) {
  return difficultyLabels[normalizeBotDifficulty(value)];
}

export function botDifficultyOptions(game) {
  const descriptions = difficultyDescriptions[game] ?? difficultyDescriptions.default;
  return BOT_DIFFICULTIES.map(({ id, label }) => ({ id, label, description: descriptions[id] }));
}
