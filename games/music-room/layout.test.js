import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countNewChatMessages } from './layout.js';

test('music room unread badge ignores existing history, system events and own messages', () => {
  const history = [{id:'old',kind:'text',from:'guest'}];
  const messages = [...history,{id:'join',kind:'system'},{id:'self',kind:'text',from:'host'},
    {id:'new',kind:'text',from:'guest'},{id:'voice',kind:'voice',from:'guest'}];
  assert.equal(countNewChatMessages(history,messages,'host'),2);
  assert.equal(countNewChatMessages(messages,messages,'host'),0);
});

test('music room unread badge counts new items when bounded history drops old messages', () => {
  const history = [{id:'1',kind:'text',from:'guest'},{id:'2',kind:'text',from:'guest'}];
  assert.equal(countNewChatMessages(history,[history[1],{id:'3',kind:'text',from:'guest'}],'host'),1);
  assert.equal(countNewChatMessages(history,[],'host'),0);
});
