import { randomUUID } from 'node:crypto';

const difficultyNames = { easy: '休闲', standard: '标准', hard: '挑战' };
const difficultyValues = new Set(Object.keys(difficultyNames));

export function supportedDifficulty(value) {
  return difficultyValues.has(value) ? value : 'standard';
}

export function difficultyName(value) {
  return difficultyNames[supportedDifficulty(value)];
}

export function createBot(game, difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  const title = game === 'guess-number' ? '猜数小落' : '扫雷小落';
  return {
    id: randomUUID(), token: null, name: title + ' · ' + difficultyName(level), bot: true,
    botGame: game, botDifficulty: level, botDifficultyName: difficultyName(level),
    socketId: null, disconnectedAt: null, voice: false,
  };
}

function guessAction(view, difficulty) {
  const midpoint = Math.floor((view.min + view.max) / 2);
  if (difficulty === 'easy') {
    const spread = Math.max(0, Math.floor((view.max - view.min) / 4));
    const offset = Math.floor(Math.random() * (spread * 2 + 1)) - spread;
    return midpoint + offset;
  }
  if (difficulty === 'hard') return midpoint;
  return Math.random() < 0.75 ? midpoint : view.min + Math.floor(Math.random() * (view.max - view.min + 1));
}

function minesweeperAction(view, difficulty) {
  const available = view.board.flatMap((cell, index) => cell.revealed ? [] : [index]);
  if (difficulty === 'hard') {
    const adjacent = available.filter(index => [index - 1, index + 1, index - 8, index + 8]
      .some(neighbor => view.board[neighbor]?.revealed));
    if (adjacent.length) return adjacent[0];
  }
  return available[Math.floor(Math.random() * available.length)];
}

export function chooseBotAction({ game, view, difficulty }) {
  const level = supportedDifficulty(difficulty);
  if (game === 'guess-number') {
    return { type: 'guess', id: view.id, version: view.version, value: guessAction(view, level) };
  }
  return { type: 'reveal', id: view.id, version: view.version, index: minesweeperAction(view, level) };
}
