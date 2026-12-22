import test from 'node:test';
import assert from 'node:assert/strict';
import { reactions } from '../../shared/games.js';
import { v2Reactions, reactionPayload, isChatReaction } from './chatReactions.js';

test('V2 adds 18 distinct reactions without changing the shared server protocol', () => {
  assert.equal(reactions.length, 6);
  assert.equal(v2Reactions.length, 24);
  assert.equal(new Set(v2Reactions.map(r => r.emoji)).size, 24);
  for (const { emoji, label } of v2Reactions) {
    assert.ok(label);
    const payload = reactionPayload(emoji);
    assert.deepEqual(payload, reactions.includes(emoji) ? { reaction: emoji } : { text: emoji });
    assert.ok(isChatReaction({ kind: reactions.includes(emoji) ? 'reaction' : 'chat', text: emoji }));
  }
  assert.throws(() => reactionPayload('not an emoji'));
  assert.equal(isChatReaction({ kind: 'chat', text: '👍 好牌' }), false);
  assert.equal(isChatReaction({ kind: 'voice', text: '😎' }), false);
});
