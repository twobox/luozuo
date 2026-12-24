import { randomUUID } from 'node:crypto';
import { BOT_NAME, botDifficultyLabel, normalizeBotDifficulty } from '../shared/bots.js';
import { botAction } from '../bots/gomoku-local.js';
import { chooseBotAction as chooseNumberBotAction } from '../bots/number-games-local.js';
import { chooseZhajinhuaBotAction } from '../bots/zhajinhua-local.js';
import { chooseNiuniuBotAction } from '../bots/niuniu-local.js';
import { chooseDoudizhuBotAction } from '../bots/doudizhu-local.js';
import { choosePaodekuaiBotAction } from '../bots/paodekuai-local.js';
import { choosePaodekuaiV2BotAction } from '../bots/paodekuai-v2-local.js';
import { chooseFengxinMahjongBotAction } from '../bots/fengxin-mahjong-local.js';
import { chooseTexasHoldemBotAction } from '../bots/texas-holdem-local.js';
import { chooseXiangqiBotAction } from '../bots/xiangqi-local.js';
import { chooseGoBotAction } from '../bots/go-local.js';
import { chooseCheckersBotAction } from '../bots/checkers-local.js';

export function chooseBotAction({ game, seat, difficulty, view }) {
  if (game === 'gomoku') return botAction(view, seat, difficulty);
  if (game === 'xiangqi') return chooseXiangqiBotAction({ seat, difficulty, view });
  if (game === 'go') return chooseGoBotAction({ seat, difficulty, view });
  if (game === 'checkers') return chooseCheckersBotAction({ seat, difficulty, view });
  if (game === 'zhajinhua') return chooseZhajinhuaBotAction({ seat, difficulty, view });
  if (game === 'niuniu') return chooseNiuniuBotAction({ seat, difficulty, view });
  if (game === 'doudizhu') return chooseDoudizhuBotAction({ seat, difficulty, view });
  if (game === 'paodekuai') return choosePaodekuaiBotAction({ seat, difficulty, view });
  if (game === 'paodekuai-v2') return choosePaodekuaiV2BotAction({ seat, difficulty, view });
  if (game === 'fengxin-mahjong') return chooseFengxinMahjongBotAction({ seat, difficulty, view });
  if (game === 'texas-holdem') return chooseTexasHoldemBotAction({ seat, difficulty, view });
  return chooseNumberBotAction({ game, seat, difficulty, view });
}

export function createBot(game, difficulty = 'standard') {
  const level = normalizeBotDifficulty(difficulty);
  return {
    id: randomUUID(), token: null, name: BOT_NAME, bot: true, botGame: game,
    botDifficulty: level, botDifficultyName: botDifficultyLabel(level), socketId: null,
    disconnectedAt: null, voice: false,
  };
}
