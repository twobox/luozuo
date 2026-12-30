export const categories = [
  ['board', '棋类'], ['cards', '牌类'], ['mahjong', '麻将'],
  ['party', '聚会'], ['casual', '休闲'],
];

export const VOICE_ROOM_ID = 'voice-room';
export const MUSIC_ROOM_ID = 'music-room';
export const SCORE_ROOM_ID = 'score-room';
export const isSocialRoom = id => id === VOICE_ROOM_ID || id === MUSIC_ROOM_ID || id === SCORE_ROOM_ID;

const entries = [
  ['gomoku', '五子棋', 'board', '2 人', '黑白交锋，先连成五子就获胜。', 'gomoku', true],
  ['doudizhu', '斗地主', 'cards', '3 人', '一位地主，两位农民，谁能先出完手牌？', 'cards', true],
  ['xiangqi', '中国象棋', 'board', '2 人', '楚河汉界，排兵布阵见高下。', 'xiangqi', true],
  ['sichuan-mahjong', '四川麻将', 'mahjong', '4 人', '缺一门，血战到底。', 'mahjong'],
  ['draw-guess', '你画我猜', 'party', '3–8 人', '轮流画画、猜词，看看谁最有默契。', 'draw', true],
  ['ludo', '飞行棋', 'casual', '2–4 人', '掷骰起飞，把所有飞机送回终点。', 'ludo', true],
  ['reversi', '黑白棋', 'board', '2 人', '夹住对方棋子并翻面，最后以棋子数量取胜。', 'reversi', true],
  ['connect-four', '四子棋', 'board', '2 人', '从上方投入棋子，横竖斜先连成四子。', 'connect-four', true],
  ['jungle', '斗兽棋', 'board', '2 人', '大象与小鼠、河流与兽穴，抢占对方兽穴。', 'jungle', true],
  ['twenty-four', '24 点', 'casual', '2–8 人', '用四个数字和四则运算拼出 24。', 'arithmetic', true],
  ['go', '围棋', 'board', '2 人', '黑白落子，在方寸之间围出天地。', 'gomoku', true],
  ['checkers', '跳棋', 'board', '2–6 人', '借棋跳跃，把棋子送到对面。', 'ludo', true],
  ['paodekuai', '跑得快', 'cards', '2–6 人', '抽牌定庄、癞子百搭、紧邻压牌，先出完手牌获胜。', 'cards', true],
  ['paodekuai-v2', '跑得快 V2', 'cards', '2–6 人', '原版跑得快规则与计分，独立牌桌和机器人体验。', 'cards', true],
  ['guandan', '掼蛋', 'cards', '4 人', '两两组队，配合出牌与升级。', 'cards'],
  ['zhajinhua', '炸金花', 'cards', '2–6 人', '三张牌比大小，看牌、跟注、比牌拼胆识。', 'cards', true],
  ['texas-holdem', '德州扑克', 'cards', '2–6 人', '两张底牌配五张公共牌，翻牌下注与心理博弈。', 'cards', true],
  ['niuniu', '牛牛', 'cards', '2–6 人', '五张牌凑十比牛，节奏明快的经典牌局。', 'cards', true],
  ['guangdong-mahjong', '广东麻将', 'mahjong', '4 人', '碰杠胡，四人围桌比牌技。', 'mahjong'],
  ['fengxin-mahjong', '奉新麻将', 'mahjong', '4 人', '字可成顺、正副精百搭、冲关霸王精与同一首歌下精。', 'mahjong', true],
  [VOICE_ROOM_ID, '语音房', 'party', '最多 16 人', '不设棋局，进来和朋友聊天。', 'party', true],
  [SCORE_ROOM_ID, '计分房', 'party', '最多 16 人', '线下游戏共享计分，主动付分、实时同步。', 'score', true],
  [MUSIC_ROOM_ID, '音乐房', 'party', '最多 16 人', '一起听歌、点歌，边听边聊。', 'music', true],
  ['undercover', '谁是卧底', 'party', '4–10 人', '轮流描述词语，投票找出卧底。', 'party'],
  ['werewolf', '狼人杀', 'party', '6–12 人', '白天发言，夜晚行动，找出隐藏的狼人。', 'party'],
  ['minesweeper', '扫雷对战', 'casual', '2 人', '轮流揭开方格，安全区域和得分决定胜负。', 'ludo', true],
  ['guess-number', '猜数字', 'casual', '2–8 人', '多人抢答猜数字，猜中目标即可获胜。', 'draw', true],
];

export const games = entries.map(([id, name, category, players, description, art, available = false]) => ({
  id, name, category, categoryName: categories.find(([key]) => key === category)[1],
  players, description, art, available,
}));
export const gameById = new Map(games.map(game => [game.id, game]));
export const defaultGame = games[0];
export const reactions = ['👏', '👍', '😂', '🔥', '❤️', '🎉'];
export const chatVoices = [
  { id: 'ready-play', text: '准备准备，打牌喽', src: '/voices/chat/ready-play.mp3' },
  { id: 'hurry-up', text: '搞快点，搞快点', src: '/voices/chat/hurry-up.mp3' },
  { id: 'sorry', text: '哈哈哈抱歉喽', src: '/voices/chat/sorry.mp3' },
  { id: 'cant-hold', text: '这谁顶得住啊', src: '/voices/chat/cant-hold.mp3' },
  { id: 'good-good', text: '好好好好好好', src: '/voices/chat/good-good.mp3' },
  { id: 'just-this', text: '就这？', src: '/voices/chat/just-this.mp3' },
  { id: 'seventeen', text: '十七张牌你能秒我', src: '/voices/chat/seventeen.mp3' },
  { id: 'da-da', text: '打打打打打打打', src: '/voices/chat/da-da.mp3' },
];
export const chatVoiceById = new Map(chatVoices.map(item => [item.id, item]));
export const normalizeCode = value => String(value ?? '').trim().toUpperCase();
export const validCode = value => /^[23456789A-HJ-NP-Z]{6}$/.test(value);
