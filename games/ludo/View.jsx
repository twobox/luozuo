import { useRef,useState } from 'react';
import { BookOpen,Bot,Flag,Minimize2,Plane,Play,RotateCcw,Trophy } from 'lucide-react';
import { Dialog } from '../../src/components/Common.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import { MatchPlayers } from './MatchPlayers.jsx';
import { colors,finishLine,homeLanes,legalPlanes,planePosition,safeTrack,startOffsets,track } from './rules.js';
import './ludo.css';

const labels={red:'红方',blue:'蓝方',yellow:'黄方',green:'绿方'};
const zoneArea={red:'1 / 1 / 7 / 7',yellow:'1 / 10 / 7 / 16',blue:'10 / 10 / 16 / 16',green:'10 / 1 / 16 / 7'};
const pos=([r,c])=>({gridRow:r+1,gridColumn:c+1});
const dotMap={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const trackKey=([r,c])=>r+':'+c;
const flightEntries=new Set(colors.map(s=>(startOffsets[s]+20)%52));
function DiceFace({value}){
 return <span className="ludo-dice" aria-label={value?'骰子 '+value+' 点':'未掷骰'}>{Array.from({length:9},(_,i)=><i key={i} className={dotMap[value]?.includes(i)?'on':''}/>)}</span>;
}
function LudoBoard({players,planes,side,targets,onMove,enabled,last}){
 const grouped={};
 for(const seat of players){
  planes[seat].forEach((progress,index)=>{
   const cell=planePosition(seat,progress,index);
   if(!cell)return;
   const key=trackKey(cell);
   (grouped[key]??={cell,entries:[]}).entries.push({seat,index,progress});
  });
 }
 return <div className="ludo-board" role="group" aria-label="飞行棋棋盘">
  {colors.map(color=><div key={color} className={'ludo-base '+color+(players.includes(color)?'':' is-inactive')} style={{gridArea:zoneArea[color]}}><span>{labels[color]} · 机库</span></div>)}
  {track.map((cell,i)=>{
   const color=colors[(i+3)%4];
   const start=safeTrack.has(i),flight=flightEntries.has(i);
   return <div key={i} className={'ludo-track '+color+(start?' start':'')+(flight?' flight':'')} style={pos(cell)} aria-hidden="true">{start?'起':flight?'✦':''}</div>;
  })}
  {colors.flatMap(color=>homeLanes[color].map((cell,i)=><div key={color+i} className={'ludo-runway '+color+(i===5?' finish':'')} style={pos(cell)} aria-hidden="true">{i===5?'✓':''}</div>))}
  <div className="ludo-center" aria-hidden="true" style={pos([7,7])}><Plane size="70%"/></div>
  {Object.values(grouped).map(({cell,entries})=>{
   const own=entries.find(p=>p.seat===side&&targets.some(t=>t.index===p.index));
   const shown=own??entries[0],move=Boolean(enabled&&own);
   const aria=entries.map(p=>labels[p.seat]+' '+(p.index+1)+'号机'+(p.progress===finishLine?' 已到达':'')).join('，');
   const lastMove=entries.some(p=>last?.type==='move'&&last.seat===p.seat&&last.index===p.index);
   const cls='ludo-token '+shown.seat+(move?' can-move':'')+(lastMove?' last-move':'');
   const body=<><Plane size="65%" strokeWidth={2.7}/><small>{entries.length>1?'×'+entries.length:shown.index+1}</small></>;
   return move?<button key={trackKey(cell)} type="button" className={cls} style={pos(cell)} onClick={()=>onMove(own.index)} aria-label={aria+' 可移动'}>{body}</button>
    :<span key={trackKey(cell)} className={cls} style={pos(cell)} aria-label={aria}>{body}</span>;
  })}
 </div>;
}
function planeStatus(p){
 if(p===-1)return '机库待飞';
 if(p===finishLine)return '已抵达';
 if(p>=51)return '终点 '+(finishLine-p)+' 格';
 return '航程 '+p+'/56';
}
const moveLabel=m=>m?.to===finishLine?'抵达':m?.bonus==='launch'?'起飞':m?.bonus==='flight'?'飞行加速':m?.bonus==='hop'?'同色跳格':m?'前进':'';
export function LudoView({room,connected,send,confirm,fullscreen,onAddBot}){
 const match=room.match,state=match?.state;
 const own=room.seats.find(s=>s.playerId===room.selfId)?.id;
 const host=room.hostId===room.selfId,empty=room.seats.find(s=>!s.playerId);
 const active=Boolean(match&&!match.result);
 const players=state?.players??colors.filter(s=>room.seats.some(seat=>seat.id===s));
 const planes=state?.planes??Object.fromEntries(players.map(s=>[s,[-1,-1,-1,-1]]));
 const shownSeat=own??state?.turn??players[0];
 const online=room.seats.filter(s=>room.members.some(m=>m.id===s.playerId&&m.online)).length;
 const ready=online===room.seats.length;
 const myTurn=active&&state.turn===own&&connected&&!match.paused;
 const [pending,setPending]=useState(false),[rules,setRules]=useState(false);
 const busy=useRef(false);
 const enabled=myTurn&&!pending;
 const targets=enabled&&state.phase==='move'?legalPlanes(state,own):[];
 const last=state?.last;
 let title='等待玩家入座',detail=online+'/'+room.seats.length+' 人已就座，可以邀请好友或添加机器人。';
 if(match?.result){
  const r=describeMatchResult(match,room.selfId,()=> '四架飞机全部抵达终点');
  title=r.title;detail=r.detail;
 }else if(active){
  if(!connected||match.paused){title='等待玩家重连';detail='座位已保留，恢复连接后继续。';}
  else{
   title=myTurn?(state.phase==='roll'?'轮到你掷骰':'轮到你飞行'):'等待'+labels[state.turn];
   detail=state.phase==='move'?'骰子 '+state.dice+' 点 · 选择可移动的飞机'
    :last?.passed?labels[last.seat]+'掷出 '+last.dice+' 点，无可移动飞机':last?.extra?'掷出 6 点，继续行动':'先让四架飞机到终点即获胜';
  }
 }else if(ready){title=host?'玩家已就绪':'等待房主开局';detail='红方先手，服务端掷骰，四架飞机抵达即获胜。';}
 async function submit(event,payload={}){
  if(busy.current)return;
  setPending(true);busy.current=true;
  try{await send(event,payload);}finally{busy.current=false;setPending(false);}
 }
 function act(type,extra={}){
  if(!enabled||busy.current)return;
  void submit('match:play',{id:state.id,version:state.version,type,...extra});
 }
 const choose=i=>{if(targets.some(t=>t.index===i))act('move',{index:i});};
 const configured=room.settings?.players??room.seats.length;
 const dice=state?.dice??last?.dice??null;
 return <section className="play-panel ludo-panel" aria-label="飞行棋对局">
  <header className={'play-status'+(myTurn?' my-turn':'')}>
   <span className="play-status-icon">{match?.result?<Trophy size={20}/>:<Plane size={20}/>}</span>
   <div className="ludo-status" role="status"><strong>{title}</strong><span>{detail}</span></div>
   {!active&&host&&empty&&onAddBot?<button className="button button-primary start-button" disabled={!connected} onClick={()=>onAddBot(empty.id)}><Bot size={16}/>添加机器人</button>
    :!active&&host?<button className="button button-primary start-button" disabled={!connected||!ready||pending} onClick={()=>submit('match:start')}>
     {match?.result?<RotateCcw size={16}/>:<Play size={16}/>} {match?.result?'再来一局':'开始游戏'}
    </button>:null}
   {active&&own&&<button className="button button-outline" disabled={!connected||pending} onClick={()=>confirm({title:'确定认输？',text:'本局结束，剩余玩家中领先者获胜。',label:'认输',action:()=>send('match:forfeit')})}><Flag size={15}/>认输</button>}
   {fullscreen?.isFullscreen&&<button className="icon-button fullscreen-exit" aria-label="退出全屏" onClick={()=>void fullscreen.toggleFullscreen()}><Minimize2 size={18}/></button>}
  </header>
  <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active?state.turn:null}/>
  {!active&&host&&<div className="ludo-settings">
   <label htmlFor="ludo-player-count">参与人数</label>
   <select id="ludo-player-count" disabled={!connected||pending} value={configured} onChange={e=>void submit('room:settings',{players:Number(e.target.value)})}>
    {[2,3,4].map(n=><option key={n} value={n}>{n} 人</option>)}
   </select>
  </div>}
  <div className="ludo-stage">
   <LudoBoard {...{players,planes}} side={own} targets={targets} onMove={choose} enabled={enabled} last={last}/>
  </div>
  <div className="ludo-scoreboard" aria-label="各方抵达飞机数量">
   {players.map(color=><span key={color} className={'ludo-score '+color+(active&&state.turn===color?' current':'')}>
    <i/><b>{labels[color]}</b>{planes[color].filter(p=>p===finishLine).length}/4
   </span>)}
  </div>
  <div className="ludo-control">
   <div className="ludo-roll-area">
    <DiceFace key={(state?.rolls??0)+'-'+(last?.dice??0)} value={dice}/>
    <span className="ludo-roll-text"><strong>{dice?dice+' 点':'尚未掷骰'}</strong><small>{active?(state.phase==='move'?'选择飞机':'等待掷骰'):'掷出 6 点起飞'}</small></span>
    <button className="button button-primary ludo-roll" disabled={!enabled||state.phase!=='roll'} onClick={()=>act('roll')}>掷骰子</button>
   </div>
   <div className="ludo-planes" aria-label={labels[shownSeat]+'飞机'}>
    {(planes[shownSeat]??[]).map((progress,index)=>{
     const target=targets.find(t=>t.index===index);
     return <button type="button" className={'ludo-plane '+shownSeat+(target?' can-move':'')} key={index} data-plane={index} disabled={!enabled||!target}
      onClick={()=>choose(index)} aria-label={(index+1)+'号飞机 '+(target?moveLabel(target):planeStatus(progress))}>
      <span className="ludo-plane-heading"><Plane size={15}/><b>{index+1}号</b></span>
      <small>{target?moveLabel(target):planeStatus(progress)}</small>
     </button>;
    })}
   </div>
  </div>
  <footer className="ludo-footer">
   <span>{last?.type==='move'?labels[last.seat]+' '+(last.index+1)+'号机 '+(last.captured.length?'击落 '+last.captured.length+' 架':last.bonus==='flight'?'飞行加速':last.bonus==='hop'?'同色跳格':last.to===finishLine?'已抵达':'已移动'):'　'}</span>
   <button className="icon-button" onClick={()=>setRules(true)}><BookOpen size={17}/>规则</button>
  </footer>
  {rules&&<Dialog title="飞行棋玩法" icon={BookOpen} onClose={()=>setRules(false)}>
   <p>2–4 人，四架飞机先全部抵达终点的一方获胜。</p>
   <ul className="ludo-rules-list">
    <li>每回合由服务端掷骰，6 点可以起飞；成功移动后若掷出 6 点可再行动一次。没有合法飞机时自动跳过。</li>
    <li>停在自己颜色的公共航线格时，向前跳 4 格；直接落到标有星形飞行点时向前飞 12 格。每次移动只触发一次奖励。</li>
    <li>同色飞机允许叠放，抵达敌方飞机所在的公共格时将它击回机库；标有「起」的起点安全格不能击落。途中经过不击落。</li>
    <li>进入私人跑道后不再触发跳格，必须恰好掷到终点，不足时继续前进，超过时不能移动。</li>
    <li>本模式不限时；断线暂时暂停。任何玩家认输，当前领先的其他玩家获胜；并列按固定颜色顺序处理。</li>
   </ul>
  </Dialog>}
 </section>;
}
