import { randomInt } from 'node:crypto';
import { wordBank, drawingWidth, drawingHeight, penColors, penWidths } from './words.js';
export const maxStrokes=60;
export const maxPoints=120;
export const createSeats=(count=3)=>Array.from({length:count},(_,i)=>({id:'seat'+(i+1),label:(i+1)+'号位',detail:'轮流画猜'}));
export const seats=createSeats();
export function defaultSettings(){return {players:3};}
export function normalizeSettings(input={},current=defaultSettings()){
  const n=Number(input.players);
  return {players:Number.isInteger(n)?Math.max(3,Math.min(8,n)):current.players};
}
export function stateOptions(room){return {seatIds:room.seats.filter(seat=>seat.playerId).map(seat=>seat.id)};}
function pickWord(excluded=[]){
  const available=wordBank.map((_,i)=>i).filter(i=>!excluded.includes(i));
  return available[randomInt(available.length)];
}
export function createState({seatIds=seats.map(s=>s.id),wordIndex=pickWord()}={}){
  if(seatIds.length<3||seatIds.length>8||new Set(seatIds).size!==seatIds.length)throw new Error('需要 3 至 8 位玩家');
  if(!Number.isInteger(wordIndex)||!wordBank[wordIndex])throw new Error('无效词语');
  return {id:globalThis.crypto.randomUUID(),version:0,players:seatIds,round:1,totalRounds:seatIds.length,drawer:seatIds[0],turn:seatIds[0],
    phase:'draw',secretIndex:wordIndex,usedWords:[wordIndex],strokes:[],guesses:[],scores:Object.fromEntries(seatIds.map(id=>[id,0])),attempted:[],history:[],last:null,done:false};
}
// The private current word and word selection history are never serialized to non-drawers.
// Previous answers are intentionally revealed only after their round has ended.
export function view(state,seat,result){
  const {secretIndex,usedWords,...publicState}=state;
  const secret=wordBank[secretIndex];
  return {...publicState,category:secret?.category??'',wordLength:secret?[...secret.word].length:0,
    word:!result&&!state.done&&seat===state.drawer?secret.word:null};
}
export function turnLimit(state){return state.phase==='draw'?60_000:20_000;}
export function botDelay(state){return state.phase==='draw'?1800:1500;}
export function validateStroke(stroke){
  if(!stroke||typeof stroke!=='object'||!penColors.includes(stroke.color)||!penWidths.includes(stroke.width)||!Array.isArray(stroke.points)||!stroke.points.length||stroke.points.length>maxPoints)throw new Error('画笔参数无效');
  const points=stroke.points.map(point=>{
    if(!Array.isArray(point)||point.length!==2||!point.every(Number.isInteger)||point[0]<0||point[0]>drawingWidth||point[1]<0||point[1]>drawingHeight)throw new Error('绘画坐标无效');
    return [point[0],point[1]];
  });
  return {color:stroke.color,width:stroke.width,points};
}
function sanitizeGuess(value){
  if(typeof value!=='string')throw new Error('请输入词语');
  const clean=value.trim().normalize('NFKC');
  if(!clean||[...clean].length>24||/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(clean))throw new Error('请输入 1–24 个字符');
  return clean;
}
const compare=value=>value.normalize('NFKC').replace(/[\s、，。！？,.!?]/g,'').toLowerCase();
function isCorrect(state,value){
  const item=wordBank[state.secretIndex];
  return [item.word,...item.aliases].some(answer=>compare(answer)===compare(value));
}
function finalResult(state,candidates=state.players){
  const top=Math.max(...candidates.map(seat=>state.scores[seat]));
  const leaders=candidates.filter(seat=>state.scores[seat]===top);
  return {winner:leaders.length===1?leaders[0]:null,reason:leaders.length===1?'points':'draw',scores:state.scores};
}
function endRound(state,winner,reason){
  const scores={...state.scores};
  if(winner){scores[winner]+=2;scores[state.drawer]+=1;}
  const history=[...state.history,{round:state.round,word:wordBank[state.secretIndex].word,drawer:state.drawer,winner,reason}];
  const common={...state,scores,history,last:{type:'round',seat:winner??state.drawer},guesses:[],attempted:[]};
  if(state.round>=state.totalRounds){
    const final={...common,turn:null,phase:'finished',done:true,secretIndex:null};
    return {state:final,result:finalResult(final)};
  }
  const drawer=state.players[state.round],secretIndex=pickWord(state.usedWords);
  return {state:{...common,phase:'draw',drawer,turn:drawer,round:state.round+1,secretIndex,usedWords:[...state.usedWords,secretIndex],strokes:[]},result:null};
}
function beginGuess(state){
  if(!state.strokes.length)return endRound(state,null,'blank');
  const turn=state.players[(state.players.indexOf(state.drawer)+1)%state.players.length];
  return {state:{...state,phase:'guess',turn,attempted:[],guesses:[],last:{type:'drawing-complete',seat:state.drawer}},result:null};
}
function nextGuesser(state,seat,guess,type){
  const attempted=[...state.attempted,seat];
  const guesses=guess?[...state.guesses,{seat,text:guess}]:state.guesses;
  const next={...state,attempted,guesses,last:{type,seat}};
  if(attempted.length===state.players.length-1)return endRound(next,null,'no-correct');
  let turn=state.players[(state.players.indexOf(seat)+1)%state.players.length];
  while(turn===state.drawer||attempted.includes(turn))turn=state.players[(state.players.indexOf(turn)+1)%state.players.length];
  return {state:{...next,turn},result:null};
}
export function play(state,seat,action){
  if(action?.id!==state.id||action.version!==state.version)throw new Error('对局状态已更新，请重试');
  if(state.done||state.turn!==seat||!state.players.includes(seat))throw new Error('暂未轮到你');
  let outcome;
  if(state.phase==='draw'){
    if(action.type==='stroke'){
      if(state.strokes.length>=maxStrokes)throw new Error('本轮已达到画笔上限，可撤销或完成画作');
      outcome={state:{...state,strokes:[...state.strokes,validateStroke(action.stroke)]},result:null,keepClock:true};
    }else if(action.type==='undo'){
      if(!state.strokes.length)throw new Error('画板为空');
      outcome={state:{...state,strokes:state.strokes.slice(0,-1)},result:null,keepClock:true};
    }else if(action.type==='clear'){
      outcome={state:{...state,strokes:[]},result:null,keepClock:true};
    }else if(action.type==='finish'){
      let strokes=state.strokes;
      if(action.strokes!==undefined){
        if(!Array.isArray(action.strokes)||!action.strokes.length||strokes.length||action.strokes.length>maxStrokes)throw new Error('批量画笔无效');
        strokes=action.strokes.map(validateStroke);
      }
      if(!strokes.length)throw new Error('请先画出图案');
      outcome=beginGuess({...state,strokes});
    }else if(action.type==='pass')outcome=endRound(state,null,'drawer-pass');
    else throw new Error('当前是画画阶段');
  }else if(state.phase==='guess'){
    if(action.type==='guess'){
      const guess=sanitizeGuess(action.value);
      outcome=isCorrect(state,guess)?endRound(state,seat,'correct'):nextGuesser(state,seat,guess,'wrong');
    }else if(action.type==='pass')outcome=nextGuesser(state,seat,null,'pass');
    else throw new Error('当前是猜词阶段');
  }else throw new Error('本局已结束');
  return {...outcome,state:{...outcome.state,version:state.version+1}};
}
export function onTimeout(state){
  if(!state.turn||state.done)return {state,result:null};
  const outcome=state.phase==='draw'?beginGuess(state):nextGuesser(state,state.turn,null,'timeout');
  return {...outcome,state:{...outcome.state,version:state.version+1}};
}
export function forfeit(state,seat){return {...finalResult(state,state.players.filter(id=>id!==seat)),reason:'forfeit'};}
