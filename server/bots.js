import { randomUUID } from 'node:crypto';
import { botAction, difficultyName, supportedDifficulty } from '../bots/gomoku-local.js';
import { chooseBotAction as chooseNumberBotAction, createBot as createNumberBot } from '../bots/number-games-local.js';
import { chooseZhajinhuaBotAction, createZhajinhuaBot } from '../bots/zhajinhua-local.js';
import { chooseNiuniuBotAction, createNiuniuBot } from '../bots/niuniu-local.js';
import { chooseDoudizhuBotAction, createDoudizhuBot } from '../bots/doudizhu-local.js';
import { choosePaodekuaiBotAction, createPaodekuaiBot } from '../bots/paodekuai-local.js';
import { chooseFengxinMahjongBotAction, createFengxinMahjongBot } from '../bots/fengxin-mahjong-local.js';
import { chooseTexasHoldemBotAction, createTexasHoldemBot } from '../bots/texas-holdem-local.js';

const botNames = { easy: '小落 · 休闲', standard: '小落 · 标准', hard: '小落 · 挑战' };

export function createGomokuBot(difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  return {
    id: randomUUID(),
    token: null,
    name: botNames[level],
    bot: true,
    botGame: 'gomoku',
    botDifficulty: level,
    botDifficultyName: difficultyName(level),
    socketId: null,
    disconnectedAt: null,
    voice: false,
  };
}

export function chooseBotAction({ game, seat, difficulty, view }) {
  if (game === 'gomoku') return botAction(view, seat, difficulty);
  if (game === 'zhajinhua') return chooseZhajinhuaBotAction({ seat, difficulty, view });
  if (game === 'niuniu') return chooseNiuniuBotAction({ seat, difficulty, view });
  if (game === 'doudizhu') return chooseDoudizhuBotAction({ seat, difficulty, view });
  if (game === 'paodekuai') return choosePaodekuaiBotAction({ seat, difficulty, view });
  if (game === 'fengxin-mahjong') return chooseFengxinMahjongBotAction({ seat, difficulty, view });
  if (game === 'texas-holdem') return chooseTexasHoldemBotAction({ seat, difficulty, view });
  return chooseNumberBotAction({ game, seat, difficulty, view });
}

export function createBot(game, difficulty = 'standard') {
  if (game === 'gomoku') {
    const level = supportedDifficulty(difficulty);
    return {
      id: randomUUID(), token: null, name: botNames[level], bot: true, botGame: game,
      botDifficulty: level, botDifficultyName: difficultyName(level), socketId: null,
      disconnectedAt: null, voice: false,
    };
  }
  if (game === 'zhajinhua') return createZhajinhuaBot(difficulty);
  if (game === 'niuniu') return createNiuniuBot(difficulty);
  if (game === 'doudizhu') return createDoudizhuBot(difficulty);
  if (game === 'paodekuai') return createPaodekuaiBot(difficulty);
  if (game === 'fengxin-mahjong') return createFengxinMahjongBot(difficulty);
  if (game === 'texas-holdem') return createTexasHoldemBot(difficulty);
  return createNumberBot(game, difficulty);
}
