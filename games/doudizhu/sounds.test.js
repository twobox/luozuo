import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, forfeit, onTimeout, play, view } from './rules.js';
import { cardNotes, doudizhuActionNotes } from './sounds.js';

const notesFor = (state, before, result) => doudizhuActionNotes(view(state, undefined, result), before && view(before));

test('叫分和重新发牌各有音效，重复的牌桌状态保持安静', () => {
  const initial = createState('seat1');
  const dealNotes = notesFor(initial);
  assert.ok(dealNotes.length);
  assert.equal(notesFor(initial, initial), null);

  const declined = onTimeout(initial).state;
  const declineNotes = notesFor(declined, initial);
  assert.ok(declineNotes.length);
  const landed = play(declined, 'seat2', { type: 'bid', points: 3 }).state;
  const bidNotes = notesFor(landed, declined);
  assert.ok(bidNotes.length);
  assert.notEqual(bidNotes, declineNotes);
  assert.equal(notesFor(landed, landed), null);

  const secondDecline = onTimeout(declined).state;
  assert.equal(notesFor(onTimeout(secondDecline).state, secondDecline), dealNotes);
});

test('出牌、两次不出和最后一手炸弹可以从观战状态识别', () => {
  const initial = createState('seat1');
  const landed = play(initial, 'seat1', { type: 'bid', points: 3 }).state;
  const led = onTimeout(landed).state;
  assert.equal(notesFor(led, landed), cardNotes);
  assert.equal(notesFor(led, led), null);

  const firstPass = onTimeout(led).state;
  const secondPass = onTimeout(firstPass).state;
  const passNotes = notesFor(firstPass, led);
  assert.ok(passNotes.length);
  assert.equal(notesFor(secondPass, firstPass), passNotes);
  assert.equal(notesFor({ ...firstPass, notice: 'accept' }, { ...firstPass, passes: 0 }), null);
  assert.equal(notesFor(secondPass, secondPass, forfeit(secondPass, 'seat2')), null);

  const bomb = [0, 1, 2, 3];
  const beforeBomb = { ...secondPass, hands: { ...secondPass.hands, seat1: bomb } };
  const { state, result } = play(beforeBomb, 'seat1', { type: 'play', cards: bomb });
  const bombNotes = notesFor(state, beforeBomb, result);
  assert.equal(result.winningSide, 'landlord');
  assert.ok(bombNotes.length);
  assert.notEqual(bombNotes, cardNotes);
});
