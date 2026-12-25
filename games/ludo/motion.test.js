import test from 'node:test';
import assert from 'node:assert/strict';
import {destination,planePosition,finishLine,botDelay} from './rules.js';
import {movementPath,movementDuration,diceDuration} from './motion.js';
const move=(from,dice)=>({type:'move',seat:'red',index:0,from,dice,...destination(from,dice)});
const points=progs=>progs.map(p=>planePosition('red',p,0));
test('飞行棋动画遵循实际航线、起飞、跳格、直飞及超点折返',()=>{
 assert.deepEqual(movementPath(move(-1,6)),points([-1,0]));
 assert.deepEqual(movementPath(move(1,3)),points([1,2,3,4,8]));
 assert.deepEqual(movementPath(move(11,1)),points([11,12,16,28]));
 assert.deepEqual(movementPath(move(15,1)),points([15,16,28]));
 assert.deepEqual(movementPath(move(finishLine-1,3)),points([finishLine-1,finishLine,finishLine-1,finishLine-2]));
});
test('飞机动效在机器人下一步之前完成',()=>{
 assert.ok(botDelay({phase:'move'})>diceDuration);
 for(let from=-1;from<finishLine;from++)for(let dice=1;dice<7;dice++){
   if(!destination(from,dice))continue;
   const last=move(from,dice);
   assert.ok(movementDuration(last)<botDelay({phase:'roll',last}));
 }
});
