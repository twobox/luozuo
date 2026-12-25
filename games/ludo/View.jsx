import {useLayoutEffect,useRef,useState} from 'react';
import {BookOpen,Bot,Flag,Minimize2,Plane,Play,RotateCcw,Settings2,Trophy} from 'lucide-react';
import {Dialog} from '../../src/components/Common.jsx';
import {describeMatchResult} from '../../src/matchResult.js';
import {MatchPlayers} from './MatchPlayers.jsx';
import {airportCorners,colors,finishLine,flightLandings,flightOrigins,flightRoutes,hangars,homeLanes,homeStart,lastTrack,legalPlanes,planePosition,startTrack,track,trackColor} from './rules.js';
import {diceDuration,movementDuration,movementPath} from './motion.js';
import './ludo.css';

const labels={red:'红方',blue:'蓝方',yellow:'黄方',green:'绿方'};
const pos=([r,c])=>({gridRow:r+1,gridColumn:c+1});
const absolute=([r,c])=>({left:(c+.5)/15*100+'%',top:(r+.5)/15*100+'%'});
const dotMap={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const trackKey=([r,c])=>r+':'+c;
const bends=track.flatMap((cell,index)=>{
 const next=track[(index+1)%track.length];
 const [dr,dc]=[next[0]-cell[0],next[1]-cell[1]];
 return Math.abs(dr)+Math.abs(dc)>1?[{cell:[cell[0]+dr/2,cell[1]+dc/2],angle:Math.atan2(dr,dc)*180/Math.PI}]:[];
});
const flightLines=colors.map(color=>{
 const route=flightRoutes[color],from=track[route.from],to=track[route.to];
 const [dr,dc]=[to[0]-from[0],to[1]-from[1]];
 return {color,style:{...absolute(from),width:Math.hypot(dr,dc)/15*100+'%',transform:'rotate('+Math.atan2(dr,dc)*180/Math.PI+'deg)'}};
});
const bonusLabels={launch:'起飞',hop:'同色跳格',flight:'直飞','hop-flight':'跳格后直飞',bounce:'超点折返'};
const blank=()=>[-1,-1,-1,-1];
const moveLabel=m=>m?.to===finishLine?'抵达':bonusLabels[m?.bonus]??(m?'前进':'');
const moveText=last=>last?labels[last.seat]+' '+(last.index+1)+'号机 '+(last.to===finishLine?'抵达终点':bonusLabels[last.bonus]??'前进 '+last.dice+' 格')+(last.captured?.length?' · 击落 '+last.captured.length+' 架':''):'';
const reducedMotion=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function DiceFace({value,rolling}){
 return <span className={'ludo-dice'+(rolling?' rolling':'')} aria-label={value?'骰子 '+value+' 点':'未掷骰'}>{Array.from({length:9},(_,i)=><i key={i} className={dotMap[value]?.includes(i)?'on':''}/>)}</span>;
}
function Airplane(){return <span className="ludo-airplane" aria-hidden="true"><i/></span>;}
function useMatchMotion(state){
 const previous=useRef(null);
 const [motion,setMotion]=useState(null),[recentMove,setRecentMove]=useState(null);
 useLayoutEffect(()=>{
  const old=previous.current;previous.current=state??null;
  if(!state||old?.id!==state.id){setMotion(null);setRecentMove(null);return;}
  const last=state.last;
  if(!last||state.version<=old.version){return;}
  if(last.type==='move')setRecentMove(last);
  if(state.version!==old.version+1||reducedMotion()){setMotion(null);return;}
  const captured=last.type==='move'?(last.captured??[]).map(hit=>({...hit,from:old.planes[hit.seat]?.[hit.index]})):[];
  const duration=last.type==='roll'?diceDuration:movementDuration(last);
  setMotion({last,captured,duration,key:state.id+'-'+state.version});
  const timer=setTimeout(()=>setMotion(null),duration);
  return()=>clearTimeout(timer);
 },[state?.id,state?.version]);
 return {motion,recentMove:state?.last?.type==='move'?state.last:recentMove};
}
function MotionPlane({seat,path,duration,captured=false}){
 const ref=useRef(null);
 useLayoutEffect(()=>{
  if(!ref.current||path.length<2||typeof ref.current.animate!=='function')return;
  const animation=ref.current.animate(path.map((p,i)=>({
   ...absolute(p),opacity:captured&&i===path.length-1 ? .2 : 1,
   transform:'translate(-50%,-50%) scale('+(captured ? .85 : i===0||i===path.length-1 ? 1 : 1.18)+')'
  })),{duration,fill:'forwards',easing:'linear'});
  return()=>animation.cancel();
 },[path.map(p=>p.join(',')).join('|'),duration,captured]);
 return path.length>0?<span ref={ref} className={'ludo-motion-plane '+seat+(captured?' captured':'')} style={absolute(path[0])} aria-hidden="true"><Airplane/></span>:null;
}
function LudoBoard({players,occupied,planes,side,targets,onMove,enabled,last,version,motion}){
 const grouped={};
 for(const seat of players){
  if(!occupied.has(seat))continue;
  (planes[seat]??blank()).forEach((progress,index)=>{
   if(progress===finishLine)return;
   const cell=planePosition(seat,progress,index);
   if(!cell)return;
   const key=trackKey(cell);
   (grouped[key]??={cell,entries:[]}).entries.push({seat,index,progress});
  });
 }
 const moving=motion?.last.type==='move'?motion.last:null;
 const destinationMap=new Map();
 for(const t of targets){const cell=planePosition(side,t.to,t.index);if(cell)destinationMap.set(trackKey(cell),{cell,color:side});}
 return <div className="ludo-board" role="group" aria-label="传统飞行棋棋盘" data-layout="classic" data-version={version??0} data-animating={motion?.last.type??''}>
  {bends.map(({cell,angle})=><span key={trackKey(cell)} className="ludo-bend" style={{...absolute(cell),transform:'translate(-50%,-50%) rotate('+angle+'deg)'}} aria-hidden="true"/>)}
  {flightLines.map(({color,style})=><span key={color} className={'ludo-flight-line '+color} data-flight-line={color} style={style} aria-hidden="true"><i/></span>)}
  {colors.map(color=>{
   const [r,c]=airportCorners[color],present=players.includes(color),seated=occupied.has(color);
   return <div key={color} className={'ludo-base '+color+(!present?' is-inactive':!seated?' is-empty':'')} style={{gridArea:[r+1,c+1,r+5,c+5].join(' / ')}} aria-label={labels[color]+(!present?'未参赛':!seated?'待入座':'停机坪')}><i className="ludo-base-inset"/><span>{!present?'未参赛':!seated?'待入座':labels[color]}</span></div>;
  })}
  {colors.flatMap(color=>hangars[color].map((cell,i)=><span key={color+i} className={'ludo-parking '+color+(!players.includes(color)?' is-inactive':!occupied.has(color)?' is-empty':'')} style={absolute(cell)} aria-hidden="true"><i/>{(players.includes(color)&&occupied.has(color))?i+1:''}</span>))}
  {track.map((cell,i)=>{
   const color=trackColor(i),start=startTrack.has(i),flight=flightOrigins.has(i),landing=flightLandings.has(i);
   return <div key={i} data-track={i} data-color={color} className={'ludo-track '+color+(start?' start':'')+(flight?' flight':'')+(landing?' landing':'')} style={pos(cell)} aria-hidden="true">{start?<b>起</b>:flight?<b>✦</b>:landing?<b>✧</b>:<i/>}</div>;
  })}
  {colors.flatMap(color=>homeLanes[color].map((cell,i)=><div key={color+i} data-home={color+'-'+i} className={'ludo-runway '+color+(i===5?' finish':'')} style={pos(cell)} aria-hidden="true"><i/></div>))}
  <div className="ludo-center" aria-hidden="true" style={{gridArea:'7 / 7 / 10 / 10'}}>
   {colors.map(color=><i key={color} className={'ludo-goal-triangle '+color}/>)}
   <div className="ludo-goal-center"><Airplane/><b>终点</b></div>
  </div>
  {[...destinationMap.values()].map(({cell,color})=><span key={trackKey(cell)} className={'ludo-target '+color} style={absolute(cell)} aria-hidden="true"/>)}
  {Object.values(grouped).map(({cell,entries})=>{
   const own=entries.find(p=>p.seat===side&&targets.some(t=>t.index===p.index));
   const shown=own??entries[0],move=Boolean(enabled&&own);
   const aria=entries.map(p=>labels[p.seat]+' '+(p.index+1)+'号机').join('，');
   const lastMove=entries.some(p=>last?.type==='move'&&last.seat===p.seat&&last.index===p.index);
   const hide=entries.length===1&&((moving?.seat===shown.seat&&moving.index===shown.index)||(motion?.captured??[]).some(hit=>hit.seat===shown.seat&&hit.index===shown.index));
   const cls='ludo-token '+shown.seat+(shown.progress===-1?' parked':'')+(move?' can-move':'')+(lastMove?' last-move':'')+(hide?' in-motion':'');
   const body=<><Airplane/><small>{entries.length>1?'×'+entries.length:shown.index+1}</small></>;
   const props={className:cls,style:absolute(cell),'data-seat':shown.seat,'data-progress':shown.progress,'aria-label':aria+(move?' 可移动':'')};
   return move?<button key={trackKey(cell)} type="button" {...props} onClick={()=>onMove(own.index)}>{body}</button>
    :<span key={trackKey(cell)} {...props}>{body}</span>;
  })}
  {moving&&<MotionPlane key={motion.key} seat={moving.seat} path={movementPath(moving)} duration={motion.duration}/>}
  {(motion?.captured??[]).filter(hit=>Number.isInteger(hit.from)).map(hit=><MotionPlane key={motion.key+'-'+hit.seat+hit.index} seat={hit.seat} path={[planePosition(hit.seat,hit.from,hit.index),planePosition(hit.seat,-1,hit.index)]} duration={motion.duration} captured/>)}
 </div>;
}
function planeStatus(p){
 if(p===-1)return '待起飞';
 if(p===finishLine)return '已抵达';
 if(p>=homeStart)return '终点 '+(finishLine-p)+' 格';
 return '航程 '+(p+1)+'/'+(lastTrack+1);
}
export function LudoView({room,connected,send,confirm,fullscreen,onAddBot}){
 const match=room.match,state=match?.state;
 const own=room.seats.find(s=>s.playerId===room.selfId)?.id;
 const host=room.hostId===room.selfId,empties=room.seats.filter(s=>!s.playerId),empty=empties[0];
 const active=Boolean(match&&!match.result);
 const players=active?state.players:room.seats.map(s=>s.id);
 const occupied=new Set(room.seats.filter(s=>s.playerId).map(s=>s.id));
 const planes=Object.fromEntries(players.map(s=>[s,state?.planes?.[s]??blank()]));
 const shownSeat=own??state?.turn??players.find(s=>occupied.has(s))??players[0];
 const online=room.seats.filter(s=>room.members.some(m=>m.id===s.playerId&&m.online)).length;
 const ready=online===room.seats.length;
 const myTurn=active&&state.turn===own&&connected&&!match.paused;
 const [pending,setPending]=useState(false),[rules,setRules]=useState(false),[settingsHint,setSettingsHint]=useState('');
 const busy=useRef(false);
 const {motion,recentMove}=useMatchMotion(state);
 const enabled=myTurn&&!pending&&!motion;
 const targets=enabled&&state.phase==='move'?legalPlanes(state,own):[];
 const last=state?.last;
 const configured=room.settings?.players??room.seats.length;
 const dice=state?.dice??last?.dice??null;
 let title='等待玩家入座',detail=online+'/'+room.seats.length+' 人已入座，可以邀请好友或添加机器人。';
 if(match?.result){
  const r=describeMatchResult(match,room.selfId,()=> '四架飞机全部抵达终点');
  title=r.title;detail=r.detail;
 }else if(active){
  if(!connected||match.paused){title='等待玩家重连';detail='座位已保留，恢复连接后继续。';}
  else{
   title=myTurn?(state.phase==='roll'?'轮到你掷骰':'轮到你飞行'):'等待'+labels[state.turn];
   detail=last?.passed?labels[last.seat]+'掷出 '+last.dice+' 点，无法起飞或移动'
    :last?.extra?'掷出 6 点，继续行动':state.phase==='move'?'骰子 '+state.dice+' 点 · '+(myTurn?'选择可移动的飞机':'等待对方选择飞机'):'先让四架飞机到终点即获胜';
  }
 }else if(ready){title=host?'玩家已就绪':'等待房主开局';detail='红方先手，四架飞机抵达即获胜。';}
 async function run(action){
  if(busy.current)return false;
  setPending(true);busy.current=true;
  try{return await action();}finally{busy.current=false;setPending(false);}
 }
 const submit=(event,payload={})=>run(()=>send(event,payload));
 function act(type,extra={}){
  if(!enabled||busy.current)return;
  void submit('match:play',{id:state.id,version:state.version,type,...extra});
 }
 const choose=i=>{if(targets.some(t=>t.index===i))act('move',{index:i});};
 function resizePlayers(n){
  if(!host||active||n===configured||busy.current)return;
  setSettingsHint('');
  const extraMembers=room.seats.slice(n).filter(s=>s.playerId).map(s=>room.members.find(m=>m.id===s.playerId)).filter(Boolean);
  if(extraMembers.some(m=>!m.bot)){setSettingsHint('有真人占用将取消的座位，请先让好友离座观战。');return;}
  const resize=()=>run(async()=>{
   for(const m of extraMembers)if(!await send('room:bot',{action:'remove',botId:m.id}))return false;
   return send('room:settings',{players:n});
  });
  if(extraMembers.length)confirm({title:'调整对局人数？',text:'将移除 '+extraMembers.length+' 个超出人数的机器人，真人座位不受影响。',label:'确认调整',action:resize});
  else void resize();
 }
 function fillBots(){
  if(!host||active||!empties.length||busy.current)return;
  setSettingsHint('');
  void run(async()=>{for(const seat of empties){if(!await send('room:bot',{seatId:seat.id,difficulty:'standard'}))return false;}return true;});
 }
 const diceCaption=!active?'掷出 6 点起飞':motion?.last.type==='roll'?'掷骰中…':state.phase==='move'?(myTurn?'选择飞机':'等待'+labels[state.turn]):last?.type==='roll'?labels[last.seat]+'掷骰'+(last.passed?' · 跳过':''):last?.extra?'获得续掷机会':'轮到'+labels[state.turn];
 return <section className="play-panel ludo-panel" aria-label="飞行棋对局">
  <header className={'play-status'+(myTurn?' my-turn':'')}>
   <span className="play-status-icon">{match?.result?<Trophy size={20}/>:<Plane size={20}/>}</span>
   <div className="ludo-status" role="status"><strong>{title}</strong><span>{detail}</span></div>
   {!active&&host&&empty&&onAddBot?<button className="button button-outline start-button" disabled={!connected||pending} onClick={()=>onAddBot(empty.id)}><Bot size={16}/>添加机器人</button>
    :!active&&host?<button className="button button-primary start-button" disabled={!connected||!ready||pending} onClick={()=>submit('match:start')}>
     {match?.result?<RotateCcw size={16}/>:<Play size={16}/>} {match?.result?'再来一局':'开始游戏'}
    </button>:null}
   {active&&own&&<button className="button button-outline" disabled={!connected||pending} onClick={()=>confirm({title:'确定认输？',text:'本局结束，剩余玩家中领先者获胜。',label:'认输',action:()=>send('match:forfeit')})}><Flag size={15}/>认输</button>}
   {fullscreen?.isFullscreen&&<button className="icon-button fullscreen-exit" aria-label="退出全屏" onClick={()=>void fullscreen.toggleFullscreen()}><Minimize2 size={18}/></button>}
  </header>
  {!active&&<section className="ludo-settings" aria-label="房间设置">
   <div className="ludo-settings-main">
    <strong><Settings2 size={16}/>房间设置</strong>
    <div className="ludo-count" role="group" aria-label="参与人数">
     {host?[2,3,4].map(n=><button key={n} type="button" aria-label={n+' 人'} aria-pressed={configured===n} disabled={!connected||pending} onClick={()=>resizePlayers(n)}>{n} 人</button>):<span>{configured} 人 · 房主可调整</span>}
    </div>
   </div>
   {host&&empties.length>0&&<button className="button button-primary ludo-fill" disabled={!connected||pending} onClick={fillBots}><Bot size={16}/>{pending?'正在设置…':'一键补齐机器人'}<small>＋{empties.length}</small></button>}
   {settingsHint&&<p className="ludo-settings-hint" role="status">{settingsHint}</p>}
  </section>}
  <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active?state.turn:null}/>
  {active&&<div className={'ludo-turnbar'+(myTurn?' my-turn':'')}>
   <DiceFace key={state.id+'-'+state.rolls} value={dice} rolling={motion?.last.type==='roll'}/>
   <span className="ludo-roll-text"><strong>{dice?dice+' 点':'尚未掷骰'}</strong><small>{diceCaption}</small></span>
   {targets.length===1?<><button className="button button-primary ludo-roll" disabled hidden>掷骰子</button><button className="button button-primary ludo-quick-move" onClick={()=>choose(targets[0].index)}>{moveLabel(targets[0])} {targets[0].index+1}号</button></>:
    <button className="button button-primary ludo-roll" disabled={!enabled||state.phase!=='roll'} onClick={()=>act('roll')}>{state.phase==='move'?'选择飞机':'掷骰子'}</button>}
  </div>}
  <div className="ludo-stage">
   <LudoBoard {...{players,occupied,planes,motion}} side={own} targets={targets} onMove={choose} enabled={enabled} last={last} version={state?.version}/>
  </div>
  {active&&own&&<div className="ludo-control">
   <div className="ludo-planes" aria-label={labels[shownSeat]+'飞机'}>
    {(planes[shownSeat]??[]).map((progress,index)=>{
     const target=targets.find(t=>t.index===index);
     return <button type="button" className={'ludo-plane '+shownSeat+(target?' can-move':'')} key={index} data-plane={index} disabled={!enabled||!target}
      onClick={()=>choose(index)} aria-label={(index+1)+'号飞机 '+(target?moveLabel(target):planeStatus(progress))}>
      <span className="ludo-plane-heading"><Airplane/><b>{index+1}号</b></span>
      <small>{target?(target.to===finishLine?'抵达终点':moveLabel(target)+(target.bonus?'':' '+state.dice+' 格')):planeStatus(progress)}</small>
     </button>;
    })}
   </div>
  </div>}
  <div className="ludo-scoreboard" aria-label="各方抵达飞机数量">
   {[...players].sort((a,b)=>['red','yellow','green','blue'].indexOf(a)-['red','yellow','green','blue'].indexOf(b)).map(color=><span key={color} className={'ludo-score '+color+(active&&state.turn===color?' current':'')}>
    <i/><b>{labels[color]}</b>{planes[color].filter(p=>p===finishLine).length}/4
   </span>)}
  </div>
  <footer className="ludo-footer">
   <span className={'ludo-feedback '+(recentMove?.seat??'')} key={recentMove?state?.id+'-'+recentMove.seat+'-'+recentMove.index+'-'+recentMove.to:'empty'}>{recentMove?moveText(recentMove):!active?'掷出 6 点即可起飞':'掷骰后，点亮的飞机可以移动'}</span>
   <button className="icon-button" onClick={()=>setRules(true)}><BookOpen size={17}/>规则</button>
  </footer>
  {rules&&<Dialog title="飞行棋玩法" icon={BookOpen} onClose={()=>setRules(false)}>
   <p>2–4 人，四架飞机先全部抵达终点的一方获胜。</p>
   <ul className="ludo-rules-list">
    <li>红方先手，依次顺时针行动。2 人占对角位置；掷出 6 点可以从机场起飞，也可以移动已起飞的飞机，并获得一次续掷机会。连续 6 点不另设处罚。</li>
    <li>飞机按点数前进。落到同色普通航线格向前跳 4 格；落到或跳到实心星标（✦）直飞点，沿对应虚线飞 12 格，在空心星标（✧）处停下。</li>
    <li>停在公共航线敌机所在格（包括起飞点及跳飞的各次落点）时，撞回该格所有敌机。飞越虚线时，撞回交叉跑道上的敌机。同色可叠放、分别行动，普通经过其他棋子不撞机。</li>
    <li>绕行至同色跑道后进入中央终点，点数超过终点时按剩余步数折返，恰好抵达即完成；先送回四架飞机获胜。</li>
    <li>本模式不限时；断线暂时暂停。任何玩家认输，当前领先的其他玩家获胜；并列按固定颜色顺序处理。</li>
   </ul>
  </Dialog>}
 </section>;
}
