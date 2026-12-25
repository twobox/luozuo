export const seats=[
 {id:'red',label:'红方',detail:'左下',glyph:'红'},
 {id:'green',label:'绿方',detail:'右上',glyph:'绿'},
 {id:'yellow',label:'黄方',detail:'左上',glyph:'黄'},
 {id:'blue',label:'蓝方',detail:'右下',glyph:'蓝'},
];
// Clockwise around the traditional aeroplane-chess ring, starting at the upper-left airport.
export const colors=['yellow','green','blue','red'];
const turnOrder=['red','yellow','green','blue'];
export const startOffsets={yellow:1,green:14,blue:27,red:40};
export const lastTrack=48;
export const homeStart=lastTrack+1;
export const finishLine=homeStart+5;
export const flightStart=16;
export const flightEnd=flightStart+12;
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
export const track=[
 ...range(4,i=>[4,i]),...range(4,i=>[3-i,4]),...range(6,i=>[0,5+i]),...range(3,i=>[1+i,10]),
 ...range(4,i=>[4,11+i]),...range(6,i=>[5+i,14]),...range(3,i=>[10,13-i]),...range(4,i=>[11+i,10]),
 ...range(6,i=>[14,9-i]),...range(3,i=>[13-i,4]),...range(4,i=>[10,3-i]),...range(5,i=>[9-i,0])
];
export const homeLanes={
 yellow:range(6,i=>[7,i+1]),
 green:range(6,i=>[i+1,7]),
 blue:range(6,i=>[7,13-i]),
 red:range(6,i=>[13-i,7])
};
export const airportCorners={yellow:[0,0],green:[0,11],blue:[11,11],red:[11,0]};
export const hangars=Object.fromEntries(colors.map(color=>{
 const [row,col]=airportCorners[color];
 return [color,[.55,2.45].flatMap(r=>[.55,2.45].map(c=>[row+r,col+c]))];
}));
export const startTrack=new Set(Object.values(startOffsets));
export const trackColor=index=>colors[(index+3)%4];
export const trackIndex=(seat,progress)=>Object.hasOwn(startOffsets,seat)&&Number.isInteger(progress)&&progress>=0&&progress<=lastTrack?(startOffsets[seat]+progress)%track.length:null;
export function planePosition(seat,progress,planeIndex){
 if(!Object.hasOwn(airportCorners,seat))return null;
 if(progress===-1)return hangars[seat][planeIndex]??null;
 if(progress>=homeStart&&progress<=finishLine)return homeLanes[seat][progress-homeStart];
 const index=trackIndex(seat,progress);
 return index===null?null:track[index];
}
// Both ends of each shortcut lie on the owner's colored squares; its midpoint
// intersects the third tile of another player's private approach lane.
export const flightRoutes=Object.fromEntries(colors.map(seat=>{
 const from=trackIndex(seat,flightStart),to=trackIndex(seat,flightEnd);
 const a=track[from],b=track[to],mid=a.map((p,i)=>(p+b[i])/2);
 const crossing=colors.flatMap(other=>homeLanes[other].map((cell,i)=>({seat:other,progress:homeStart+i,cell})))
  .find(item=>item.seat!==seat&&item.cell[0]===mid[0]&&item.cell[1]===mid[1]);
 return [seat,{from,to,crossing}];
}));
export const flightOrigins=new Set(Object.values(flightRoutes).map(route=>route.from));
export const flightLandings=new Set(Object.values(flightRoutes).map(route=>route.to));

export function defaultSettings(){return {players:4};}
export function normalizeSettings(settings={},previous=defaultSettings()){
 const requested=Number(settings.players??previous.players);
 return {players:Number.isInteger(requested)?Math.min(4,Math.max(2,requested)):4};
}
export function createSeats(players=4){return seats.slice(0,normalizeSettings({players}).players);}
// A room configuration change after a completed round starts a fresh lobby.
export function resetFinishedMatchOnSettings(previous,next){return previous.players!==next.players;}
export function createState(){
 return {id:globalThis.crypto.randomUUID(),version:0,players:[],planes:{},turn:null,phase:'roll',dice:null,last:null,moves:0,rolls:0};
}
export function setup(state,players){
 const chosen=turnOrder.filter(s=>players?.includes(s));
 if(chosen.length<2||chosen.length>4)throw new Error('飞行棋需要 2–4 名玩家');
 return {...state,players:chosen,planes:Object.fromEntries(chosen.map(id=>[id,[-1,-1,-1,-1]])),turn:chosen[0]};
}
export function view(state){return state;}
const nextSeat=(state,seat)=>state.players[(state.players.indexOf(seat)+1)%state.players.length];

// Dice originate only here; rejection sampling eliminates modulo bias.
export function rollDice(){
 const byte=new Uint8Array(1);
 do{globalThis.crypto.getRandomValues(byte);}while(byte[0]>=252);
 return byte[0]%6+1;
}
export function destination(progress,dice){
 if(!Number.isInteger(progress)||!Number.isInteger(dice)||dice<1||dice>6)return null;
 if(progress===-1)return dice===6?{to:0,bonus:'launch',landings:[0]}:null;
 if(progress<0||progress>=finishLine)return null;
 let to=progress+dice;
 // Extra steps are counted backward from the destination, rather than making
 // the move illegal. The bounce remains on the player's approach lane.
 if(to>finishLine){
  to=finishLine*2-to;
  return {to,bonus:'bounce',landings:[to]};
 }
 const landings=[to];
 let bonus=null;
 if(to<=lastTrack&&to!==0&&to%4===0){
  if(to===flightStart){
   to=flightEnd;landings.push(to);bonus='flight';
  }else if(to+4<=lastTrack){
   to+=4;landings.push(to);bonus='hop';
   // A hop to the entrance of the dashed route continues across it. Stop
   // at the other end; do not chain endless same-color jumps.
   if(to===flightStart){
    to=flightEnd;landings.push(to);bonus='hop-flight';
   }
  }
 }
 return {to,bonus,landings};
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
export function capturedPlanes(state,seat,move){
 // Capture at actual public landings, including the stop before/after a hop
 // or shortcut. Ordinary overflown squares are not captured. A shortcut also
 // knocks opposing planes on the intersected private-lane tile back to base.
 const squares=new Set(move.landings.map(progress=>trackIndex(seat,progress)).filter(i=>i!==null));
 const crossing=move.bonus==='flight'||move.bonus==='hop-flight'?flightRoutes[seat].crossing:null;
 return state.players.filter(s=>s!==seat).flatMap(s=>state.planes[s].flatMap((progress,index)=>{
  const hit=squares.has(trackIndex(s,progress))||(crossing?.seat===s&&crossing.progress===progress);
  return hit?[{seat:s,index}]:[];
 }));
}
function movePlane(state,seat,index){
 if(!Number.isInteger(index)||index<0||index>=4)throw new Error('请选择一架飞机');
 const choice=legalPlanes(state,seat).find(move=>move.index===index);
 if(!choice)throw new Error('这架飞机不能移动');
 const {from,to,bonus,landings}=choice,dice=state.dice;
 const captured=capturedPlanes(state,seat,choice);
 const planes=Object.fromEntries(state.players.map(s=>[s,state.planes[s].slice()]));
 for(const hit of captured)planes[hit.seat][hit.index]=-1;
 planes[seat][index]=to;
 const won=planes[seat].every(p=>p===finishLine);
 const extra=dice===6&&!won;
 return {state:{...state,planes,turn:won?null:extra?seat:nextSeat(state,seat),phase:'roll',dice:null,
   last:{type:'move',seat,index,from,to,bonus,landings,dice,captured,extra},moves:state.moves+1,version:state.version+1},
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
// Allow the short die/movement feedback to play, without making three bots slow.
export function botDelay(state){return state.phase==='move'?340:state.last?.type==='move'?580:330;}
export function forfeit(state,seat){
 const score=p=>state.planes[p].reduce((sum,n)=>sum+Math.max(0,n)+(n===finishLine?100:0),0);
 const others=state.players.filter(s=>s!==seat).sort((a,b)=>score(b)-score(a));
 return {winner:others[0],reason:'forfeit'};
}
