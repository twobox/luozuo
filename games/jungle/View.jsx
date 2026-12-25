import { useRef, useState } from 'react';
import { ArrowDownUp, BookOpen, Bot, Flag, Minimize2, Play, RotateCcw, Swords, Trophy } from 'lucide-react';
import { Dialog } from '../../src/components/Common.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import { MatchPlayers } from './MatchPlayers.jsx';
import { animalNames, cols, legalTargets, openingBoard, rankOf, rows, sideOf, terrain } from './rules.js';
import './jungle.css';

const initialBoard=openingBoard();
const names={red:'红方',black:'蓝方'};
const reasons={den:'攻占对方兽穴', 'no-move':'对方无合法棋步', repetition:'同一局面三次出现','no-capture':'连续 80 步无吃子'};

function JungleBoard({board,flipped,selected,targets,last,enabled,side,onChoose}){
 const order=Array.from({length:rows*cols},(_,i)=>flipped?rows*cols-i-1:i);
 return <div className="jungle-board" role="group" aria-label="斗兽棋棋盘">
   {order.map(i=>{
    const piece=board[i],color=sideOf(piece),rank=rankOf(piece),land=terrain[i];
    const isTarget=targets.includes(i),isLast=last?.from===i||last?.to===i;
    const region=land==='water'?'河流':land.startsWith('trap')?names[land.slice(5)]+'陷阱':land.startsWith('den')?names[land.slice(4)]+'兽穴':'草地';
    return <button key={i} type="button" data-square={i} aria-label={'第'+(Math.floor(i/cols)+1)+'行第'+(i%cols+1)+'列 '+region+(piece?' '+names[color]+animalNames[rank]:'')+(isTarget?' 可走':'')}
      aria-pressed={color===side?selected===i:undefined} aria-disabled={!enabled||(!isTarget&&color!==side)}
      className={'jungle-cell terrain-'+land+(isLast?' is-last':'')+(selected===i?' is-selected':'')+(isTarget?' is-target':'')}
      onClick={()=>onChoose(i)}>
      <span className="jungle-terrain-label" aria-hidden="true">{region.includes('陷阱')?'陷':region.includes('兽穴')?'穴':''}</span>
      {piece&&<span className={'jungle-piece '+color} aria-hidden="true"><small>{rank}</small><b>{animalNames[rank]}</b></span>}
      {isTarget&&!piece&&<i className="jungle-target" aria-hidden="true"/>}
    </button>;
   })}
 </div>;
}

export function JungleView({room,connected,send,confirm,fullscreen,onAddBot}){
 const match=room.match,state=match?.state,board=state?.board??initialBoard;
 const side=room.seats.find(s=>s.playerId===room.selfId)?.id;
 const host=room.hostId===room.selfId,emptySeat=room.seats.find(s=>!s.playerId);
 const active=Boolean(match&&!match.result);
 const myTurn=active&&side===state.turn&&connected&&!match.paused;
 const canStart=room.seats.every(s=>room.members.some(m=>m.id===s.playerId&&m.online));
 const [selection,setSelection]=useState(null),[orientation,setOrientation]=useState(null),[help,setHelp]=useState(false),[pending,setPending]=useState(false);
 const busy=useRef(false);
 const enabled=myTurn&&!pending;
 const selected=enabled&&selection?.id===state.id&&selection.version===state.version?selection.index:null;
 const targets=selected===null?[]:legalTargets(board,selected);
 const flipped=orientation?.side===side?orientation?.flipped:side==='black';
 let title='等待玩家入座',detail='通过右上角邀请好友，或添加机器人。';
 if(match?.result){
  const result=describeMatchResult(match,room.selfId,r=>reasons[r]??'对局结束');
  title=result.title;detail=result.detail;
 }else if(active){
  if(match.paused||!connected){title='等待玩家重连';detail='座位已保留，恢复连接后继续。';}
  else{title=myTurn?'轮到你走棋':'等待'+names[state.turn]+'走棋';detail=myTurn?(selected===null?'选择一枚己方棋子':'选择高亮的合法落点'):'已行棋 '+state.moves+' 步';}
 }else if(canStart){title=host?'玩家已就绪':'等待房主开局';detail='红方先手，占领对方兽穴即胜利。';}
 async function submit(event,payload){
  if(busy.current)return;
  busy.current=true;setPending(true);
  try{if(await send(event,payload))setSelection(null);}
  finally{busy.current=false;setPending(false);}
 }
 function choose(i){
  if(!enabled||busy.current)return;
  if(targets.includes(i))void submit('match:play',{type:'move',from:selected,to:i,id:state.id,version:state.version});
  else if(sideOf(board[i])===side)setSelection(selected===i?null:{id:state.id,version:state.version,index:i});
  else setSelection(null);
 }
 return <section className="play-panel jungle-panel" aria-label="斗兽棋对局">
   <header className={'play-status'+(myTurn?' my-turn':'')}>
    <span className="play-status-icon">{match?.result?<Trophy size={20}/>:<Swords size={20}/>}</span>
    <div className="jungle-status" role="status"><strong>{title}</strong><span>{detail}</span></div>
    {!active&&host&&emptySeat&&onAddBot?<button className="button button-primary start-button" disabled={!connected} onClick={()=>onAddBot(emptySeat.id)}><Bot size={17}/>添加机器人</button>
    :!active&&host?<button className="button button-primary start-button" disabled={!connected||!canStart||pending} onClick={()=>submit('match:start')}>
      {match?.result?<RotateCcw size={17}/>:<Play size={17}/>} {match?.result?'再来一局':'开始游戏'}
     </button>:null}
    {active&&side&&<button className="button button-outline" disabled={!connected||pending} onClick={()=>confirm({title:'确定认输？',text:'认输后对方获胜。',label:'认输',action:()=>send('match:forfeit')})}><Flag size={16}/>认输</button>}
    {fullscreen?.isFullscreen&&<button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" onClick={()=>void fullscreen.toggleFullscreen()}><Minimize2 size={19}/></button>}
   </header>
   <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active?state.turn:null}/>
   <div className="jungle-stage">
    <JungleBoard {...{board,flipped,selected,targets,enabled,side}} last={state?.last} onChoose={choose}/>
   </div>
   <div className="jungle-legend" aria-label="兽力排行"><span>兽力</span>{animalNames.slice(1).reverse().map((name,k)=><span key={name}>{8-k} {name}</span>)}</div>
   <footer className="jungle-toolbar">
    <span className="jungle-moves">{state?.moves??0} 步 · {board.filter(p=>sideOf(p)==='red').length} 红 / {board.filter(p=>sideOf(p)==='black').length} 蓝</span>
    <button className="icon-button" onClick={()=>setOrientation({side,flipped:!flipped})}><ArrowDownUp size={17}/>翻转</button>
    <button className="icon-button" onClick={()=>setHelp(true)}><BookOpen size={17}/>规则</button>
   </footer>
   {help&&<Dialog title="斗兽棋规则" icon={BookOpen} onClose={()=>setHelp(false)}>
    <p>红方先手，每回合移动一枚棋子，攻占对方兽穴或使对方无法行棋即可获胜。</p>
    <ul className="jungle-rule-list">
     <li>象、狮、虎、豹、狼、狗、猫、鼠由强到弱，强兽可吃同级或弱兽；鼠可吃象，象不能吃鼠。</li>
     <li>棋子通常只能横向或纵向移动一格。鼠可下水，水中鼠不能与岸上兽互吃。</li>
     <li>虎和狮可横跳、纵跳河流，但河中的鼠会阻挡跳跃。</li>
     <li>不能进入自己的兽穴；进入对方陷阱时失去吃子能力，对方任意棋子可吃它。</li>
     <li>同一局面三次出现，或连续 80 步没有吃子，判定和棋。本模式不限时。</li>
    </ul>
   </Dialog>}
 </section>;
}
