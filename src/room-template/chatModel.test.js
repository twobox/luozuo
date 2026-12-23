import test from 'node:test';
import assert from 'node:assert/strict';
import { reactions } from '../../shared/games.js';
import {
  CHAT_LIMIT, chatLength, limitChatText, chatTextPayload, chatReactions, reactionPayload, isChatReaction,
  newOtherMessages, draftAfterSend, followsLatest, cooldownSeconds,
} from './chatModel.js';

test('24 emoji use the existing six native reactions and text fallback', () => {
  assert.equal(chatReactions.length, 24);
  assert.equal(new Set(chatReactions.map(item => item.emoji)).size, 24);
  for (const { emoji } of chatReactions) {
    assert.deepEqual(reactionPayload(emoji), reactions.includes(emoji) ? { reaction: emoji } : { text: emoji });
    assert.equal(isChatReaction({ kind: reactions.includes(emoji) ? 'reaction' : 'chat', text: emoji }), true);
  }
  assert.throws(() => reactionPayload('not a reaction'));
  assert.equal(isChatReaction({ kind: 'chat', text: '你好😀' }), false);
});
test('chat limit counts code points, matches server validation and keeps valid emoji', () => {
  const text = '😀'.repeat(CHAT_LIMIT);
  assert.equal(chatLength(text), 200);
  assert.deepEqual(chatTextPayload(text), { text });
  assert.equal(chatTextPayload(text + '好'), null);
  assert.equal(limitChatText(text + '好'), text);
  assert.equal(chatTextPayload('   '), null);
  assert.deepEqual(chatTextPayload('  你好  '), { text: '你好' });
});
test('successful send clears only the submitted draft', () => {
  assert.equal(draftAfterSend('旧消息', '旧消息'), '');
  assert.equal(draftAfterSend('新消息', '旧消息'), '新消息');
  assert.equal(draftAfterSend('旧消息 ', '旧消息'), '旧消息 ');
});
test('unread snapshot counts only fresh other-member messages, including batched snapshots', () => {
  const message = (id, from, kind = 'chat') => ({ id, from, kind });
  const previous = [message('1', 'other'), message('2', 'self')];
  const next = [previous[1], message('3', 'other'), message('4', 'self'), message('5', null, 'system'), message('6', 'other', 'voice')];
  assert.deepEqual(newOtherMessages(previous, next, 'self').map(item => item.id), ['3', '6']);
  assert.deepEqual(newOtherMessages(next, next, 'self'), []);
});
test('reading history does not follow latest; cooldown respects wall-clock duration', () => {
  assert.equal(followsLatest({ scrollHeight: 500, scrollTop: 185, clientHeight: 300 }), true);
  assert.equal(followsLatest({ scrollHeight: 500, scrollTop: 20, clientHeight: 300 }), false);
  assert.equal(cooldownSeconds(4000, 1000), 3);
  assert.equal(cooldownSeconds(4000, 3999), 1);
  assert.equal(cooldownSeconds(4000, 4001), 0);
});
