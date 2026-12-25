import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseLudoBotAction} from './ludo-local.js';
import {createState,setup,play,resolveRoll,view,finishLine} from '../games/ludo/rules.js';
test('传统飞行棋机器人全难度合法开局与移动',()=>{
 for(const difficulty of ['easy','standard','hard']){
  let s=setup(createState(),['red','blue','yellow','green']);
  for(let i=0;i<200;i++){
   const action=chooseLudoBotAction({seat:s.turn,difficulty,view:view(s)});
   assert.ok(action);const next=play(s,s.turn,action);if(next.result)break;s=next.state;
  }
 }
});
test('传统飞行棋机器人挑战难度优先让飞机进终点',()=>{
 const s=setup(createState(),['red','green']);s.planes.red=[finishLine-2,5,-1,-1];
 const ready=resolveRoll(s,2).state;
 assert.equal(chooseLudoBotAction({seat:'red',difficulty:'hard',view:ready}).index,0);
});
