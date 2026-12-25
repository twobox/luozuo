import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseJungleBotAction} from './jungle-local.js';
import {createState,view,play,dens} from '../games/jungle/rules.js';

test('斗兽棋机器人三档难度均可进行合法对局',()=>{
 for(const difficulty of ['easy','standard','hard']){
  let s=createState();
  for(let n=0;n<20;n++){
   const action=chooseJungleBotAction({seat:s.turn,difficulty,view:view(s)});
   assert.ok(action);const out=play(s,s.turn,action);if(out.result)break;s=out.state;
  }
 }
});
test('立即入巢优先',()=>{
 const s=createState();s.board=Array(63).fill(null);s.board[10]='r7';s.board[61]='b2';
 const a=chooseJungleBotAction({seat:'red',difficulty:'hard',view:view(s)});assert.equal(a.to,dens.black);
});
