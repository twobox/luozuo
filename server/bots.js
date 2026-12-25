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
import { chooseReversiBotAction } from '../bots/reversi-local.js';
import { chooseConnectFourBotAction } from '../bots/connect-four-local.js';
import { chooseJungleBotAction } from '../bots/jungle-local.js';
import { chooseLudoBotAction } from '../bots/ludo-local.js';
import { chooseTwentyFourBotAction } from '../bots/twenty-four-local.js';
import { chooseDrawGuessBotAction } from '../bots/draw-guess-local.js';

export function chooseBotAction({ game, seat, difficulty, view }) {
  if (game === 'reversi') return chooseReversiBotAction({ seat, difficulty, view });
  if (game === 'connect-four') return chooseConnectFourBotAction({ seat, difficulty, view });
  if (game === 'jungle') return chooseJungleBotAction({ seat, difficulty, view });
  if (game === 'ludo') return chooseLudoBotAction({ seat, difficulty, view });
  if (game === 'twenty-four') return chooseTwentyFourBotAction({ seat, difficulty, view });
  if (game === 'draw-guess') return chooseDrawGuessBotAction({ seat, difficulty, view });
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
