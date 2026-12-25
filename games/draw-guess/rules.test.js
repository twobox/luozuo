import test from 'node:test';
import assert from 'node:assert/strict';
import { words, penColors } from './words.js';
import { createSeats, normalizeSettings, createState, view, play, onTimeout, validateStroke, forfeit, maxStrokes } from './rules.js';
const action=(state,type,extras={})=>({id:state.id,version:state.version,type,...extras});
const draw={color:penColors[0],width:11,points:[[20,20],[100,100]]};
test('every original illustration is a valid bounded set of strokes',()=>{
 for(const w of words)assert.doesNotThrow(()=>w.strokes.forEach(validateStroke));
 assert.throws(()=>validateStroke({color:'url(bad)',width:11,points:[[1,1]]}));
 assert.throws(()=>validateStroke({...draw,points:[[1001,1]]}));
 assert.throws(()=>validateStroke({...draw,points:Array.from({length:121},()=>[0,0])}));
});
test('private current word never appears in spectator/guess view or result, and strokes preserve clock',()=>{
 let state=createState({seatIds:['a','b','c'],wordIndex:0});
 assert.equal(view(state,'a').word,words[0].word);
 for(const seat of ['b','c',undefined]){const v=view(state,seat);assert.equal(v.word,null);assert.ok(!JSON.stringify(v).includes(words[0].word));assert.equal('secretIndex' in v,false);assert.equal('usedWords' in v,false);}
 assert.throws(()=>play(state,'b',action(state,'stroke',{stroke:draw})),/暂未/);
 let result=play(state,'a',action(state,'stroke',{stroke:draw}));assert.equal(result.keepClock,true);state=result.state;
 assert.equal(view(state,'b').strokes.length,1);
 assert.throws(()=>play(state,'a',{...action(state,'undo'),version:-1}));
 assert.equal(play(state,'a',action(state,'undo')).state.strokes.length,0);
 state=play(state,'a',action(state,'finish')).state;
 assert.equal(state.turn,'b');assert.equal(state.phase,'guess');assert.equal(view(state,'c').word,null);
 state=play(state,'b',action(state,'guess',{value:'错误答案'})).state;
 assert.equal(state.turn,'c');assert.equal(state.guesses[0].text,'错误答案');
 const done=play(state,'c',action(state,'guess',{value:words[0].word}));
 assert.equal(done.state.round,2);assert.equal(done.state.drawer,'b');
 assert.equal(done.state.scores.a,1);assert.equal(done.state.scores.c,2);
 assert.equal(done.state.history[0].word,words[0].word);
 assert.notEqual(done.state.secretIndex,0);
 assert.equal(view(done.state,'c').word,null);
 assert.equal(view(done.state,'b',{reason:'forfeit'}).word,null);
});
test('timeout, pass, draw/guess transitions, settings and complete game',()=>{
 assert.equal(normalizeSettings({players:2}).players,3);assert.equal(normalizeSettings({players:9}).players,8);assert.equal(createSeats(8).length,8);
 let s=createState({wordIndex:0});
 assert.throws(()=>play(s,s.turn,action(s,'finish')));
 assert.throws(()=>play(s,s.turn,action(s,'finish',{strokes:Array(maxStrokes+1).fill(draw)})));
 s=play(s,s.turn,action(s,'finish',{strokes:[draw]})).state;
 s=onTimeout(s).state;
 assert.equal(s.turn,'seat3');
 s=play(s,s.turn,action(s,'pass')).state;
 assert.equal(s.round,2);
 s=onTimeout(s).state;assert.equal(s.round,3);
 const last=play(s,s.turn,action(s,'pass'));assert.equal(last.state.done,true);assert.equal(last.result.reason,'draw');
 assert.equal(last.state.history.length,3);assert.equal(view(last.state,'seat1',last.result).word,null);
 assert.equal('secretIndex' in view(last.state,'seat1',last.result),false);
 assert.equal(forfeit(s,'seat1').reason,'forfeit');
});
