import { randomUUID } from 'node:crypto';
import { botAction, difficultyName, supportedDifficulty } from '../bots/gomoku-local.js';
import { chooseBotAction as chooseNumberBotAction, createBot as createNumberBot } from '../bots/number-games-local.js';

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
  return createNumberBot(game, difficulty);
}
