import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BOT_GAMES, BOT_NAME, botDifficultyLabel, botDifficultyOptions, botSupported, normalizeBotDifficulty,
} from './bots.js';

test('机器人统一使用小落，游戏与难度作为独立选项提供', () => {
  assert.equal(BOT_NAME, '小落');
  assert.equal(botSupported('paodekuai'), true);
  assert.equal(botSupported('fengxin-mahjong'), true);
  assert.equal(botSupported('texas-holdem'), true);
  assert.equal(botSupported('xiangqi'), true);
  assert.equal(botSupported('go'), true);
  assert.ok(BOT_GAMES.includes('guess-number'));
  for (const game of ['reversi', 'connect-four', 'jungle', 'ludo', 'twenty-four', 'draw-guess']) assert.equal(botSupported(game), true);
  assert.equal(normalizeBotDifficulty('unknown'), 'standard');
  assert.equal(botDifficultyLabel('hard'), '挑战');
  assert.deepEqual(botDifficultyOptions('paodekuai').map(({ id, label }) => [id, label]), [
    ['easy', '休闲'], ['standard', '标准'], ['hard', '挑战'],
  ]);
  for (const game of BOT_GAMES) {
    assert.ok(botDifficultyOptions(game).every(option => option.description));
  }
});
