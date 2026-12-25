export const seats=[
 {id:'red',label:'红方',detail:'左上',glyph:'红'},
 {id:'blue',label:'蓝方',detail:'右下',glyph:'蓝'},
 {id:'yellow',label:'黄方',detail:'右上',glyph:'黄'},
 {id:'green',label:'绿方',detail:'左下',glyph:'绿'},
];
export const colors=['red','yellow','blue','green'];
export const finishLine=56;
export const startOffsets={red:1,yellow:14,blue:27,green:40};
// 15x15 board; clockwise traffic around the cross.
export const track=[
 ...Array.from({length:6},(_,c)=>[6,c]),...Array.from({length:6},(_,i)=>[5-i,6]),
 [0,7],[0,8],...Array.from({length:5},(_,i)=>[i+1,8]),
 ...Array.from({length:6},(_,i)=>[6,9+i]),[7,14],[8,14],
 ...Array.from({length:5},(_,i)=>[8,13-i]),...Array.from({length:6},(_,i)=>[9+i,8]),
 [14,7],[14,6],...Array.from({length:5},(_,i)=>[13-i,6]),
 ...Array.from({length:6},(_,i)=>[8,5-i]),[7,0]
];
export const homeLanes={
 red:Array.from({length:6},(_,i)=>[7,i+1]),
 yellow:Array.from({length:6},(_,i)=>[i+1,7]),
 blue:Array.from({length:6},(_,i)=>[7,13-i]),
 green:Array.from({length:6},(_,i)=>[13-i,7])
};
export const hangars={
 red:[[1,1],[1,4],[4,1],[4,4]],
 yellow:[[1,10],[1,13],[4,10],[4,13]],
 blue:[[10,10],[10,13],[13,10],[13,13]],
 green:[[10,1],[10,4],[13,1],[13,4]]
};
export function defaultSettings(){return {players:2};}
export function normalizeSettings(settings={},previous=defaultSettings()){
 const requested=Number(settings.players??previous.players);
 return {players:Number.isInteger(requested)?Math.min(4,Math.max(2,requested)):2};
}
export function createSeats(players=2){return seats.slice(0,normalizeSettings({players}).players);}
export const safeTrack=new Set(Object.values(startOffsets));
export const trackIndex=(seat,progress)=>progress>=0&&progress<=50?(startOffsets[seat]+progress)%track.length:null;
export function planePosition(seat,progress,planeIndex){
 if(progress===-1)return hangars[seat][planeIndex];
 if(progress>=51)return homeLanes[seat][progress-51];
 return track[trackIndex(seat,progress)];
}
export function createState(){
 return {id:globalThis.crypto.randomUUID(),version:0,players:[],planes:{},turn:null,phase:'roll',dice:null,last:null,moves:0,rolls:0};
}
export function setup(state,players){
 const chosen=colors.filter(s=>players?.includes(s));
 if(chosen.length<2||chosen.length>4)throw new Error('飞行棋需要 2–4 名玩家');
 return {...state,players:chosen,planes:Object.fromEntries(chosen.map(id=>[id,[-1,-1,-1,-1]])),turn:chosen[0]};
}
export function view(state){return state;}
const nextSeat=(state,seat)=>state.players[(state.players.indexOf(seat)+1)%state.players.length];

// All dice originate here. Rejection sampling avoids modulo bias. No dice
// value from a match:play payload participates in the result.
export function rollDice(){
 const byte=new Uint8Array(1);
 do{globalThis.crypto.getRandomValues(byte);}while(byte[0]>=252);
 return byte[0]%6+1;
}
export function destination(progress,dice){
 if(!Number.isInteger(progress)||!Number.isInteger(dice)||dice<1||dice>6)return null;
 if(progress===-1)return dice===6?{to:0,bonus:'launch'}:null;
 if(progress<0||progress>=finishLine)return null;
 let to=progress+dice;
 if(to>finishLine)return null;
 let bonus=null;
 // The repeating color pattern puts one's own color on each fourth cell.
 // Landing directly on the marked flight square takes the 12-step shortcut.
 // One bonus per move; no bonus once entering the private home runway.
 if(to<=50&&to!==0&&to%4===0){
  const jump=to===20?12:4;
  if(to+jump<=50){to+=jump;bonus=jump===12?'flight':'hop';}
 }
 return {to,bonus};
}
export function legalPlanes(state,seat=state.turn,dice=state.dice){
 return (state.planes[seat]??[]).flatMap((progress,index)=>{
  const dest=destination(progress,dice);return dest?[{index,from:progress,...dest}]:[];
 });
}
export function resolveRoll(state,dice){
 if(state.phase!=='roll'||!Number.isInteger(dice)||dice<1||dice>6)throw new Error('当前不能掷骰');
 const options=legalPlanes(state,state.turn,dice);
 return {state:{...state,phase:options.length?'move':'roll',dice:options.length?dice:null,
   turn:options.length?state.turn:nextSeat(state,state.turn),
   last:{type:'roll',seat:state.turn,dice,passed:!options.length},rolls:state.rolls+1,version:state.version+1},result:null};
}
export function capturedPlanes(state,seat,to){
 const global=trackIndex(seat,to);
 if(global===null||safeTrack.has(global))return [];
 return state.players.filter(s=>s!==seat).flatMap(s=>state.planes[s].flatMap((p,i)=>trackIndex(s,p)===global?[{seat:s,index:i}]:[]));
}
function movePlane(state,seat,index){
 if(!Number.isInteger(index)||index<0||index>=4)throw new Error('请选择一架飞机');
 const choice=legalPlanes(state,seat).find(move=>move.index===index);
 if(!choice)throw new Error('这架飞机不能移动');
 const {from,to,bonus}=choice,dice=state.dice;
 const captured=capturedPlanes(state,seat,to);
 const planes=Object.fromEntries(state.players.map(s=>[s,state.planes[s].slice()]));
 for(const hit of captured)planes[hit.seat][hit.index]=-1;
 planes[seat][index]=to;
 const won=planes[seat].every(p=>p===finishLine);
 const extra=dice===6&&!won;
 return {state:{...state,planes,turn:won?null:extra?seat:nextSeat(state,seat),phase:'roll',dice:null,
   last:{type:'move',seat,index,from,to,bonus,dice,captured,extra},moves:state.moves+1,version:state.version+1},
  result:won?{winner:seat,reason:'win'}:null};
}
export function play(state,seat,action={}){
 if(!state.players.includes(seat))throw new Error('你没有入座');
 if(action.id!==state.id||action.version!==state.version)throw new Error('棋局已更新，请重试');
 if(state.turn!==seat)throw new Error('还没轮到你');
 if(action.type==='roll'&&state.phase==='roll'){
  if(Object.hasOwn(action,'dice')||Object.hasOwn(action,'value'))throw new Error('骰子由服务端生成');
  return resolveRoll(state,rollDice());
 }
 if(action.type==='move'&&state.phase==='move')return movePlane(state,seat,action.index);
 throw new Error('当前不能执行这个操作');
}
export function botDelay(state){return state.phase==='move'?650:500;}
export function forfeit(state,seat){
 // A resign/leave ends this game under the platform's room-wide convention.
 // The most advanced remaining player wins; ties use fixed color order.
 const score=p=>state.planes[p].reduce((sum,n)=>sum+Math.max(0,n)+(n===finishLine?100:0),0);
 const others=state.players.filter(s=>s!==seat).sort((a,b)=>score(b)-score(a));
 return {winner:others[0],reason:'forfeit'};
}
