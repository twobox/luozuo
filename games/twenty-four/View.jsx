import { useEffect, useState } from 'react';
import { Bot, Calculator, Clock3, Flag, Play, RotateCcw, Trophy, Users, Minimize2, CircleHelp, CornerUpLeft, Trash2 } from 'lucide-react';
import { MatchPlayers } from './MatchPlayers.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import { roomPlayerLabel, roomSeatLabel } from '../../src/playerLabel.js';
import { Dialog } from '../../src/components/Common.jsx';
import './twenty-four.css';

const showExpression=value=>value.replaceAll('*','×').replaceAll('/','÷').replaceAll('-','−');
const actionNames={correct:'算出了 24',wrong:'答案不是 24',pass:'跳过',timeout:'超时'};
function MatchTimer({clock,paused}) {
  const [seconds,setSeconds]=useState(()=>Math.ceil((clock?.remaining??0)/1000));
  useEffect(()=>{
    if(!clock) return;
    const started=Date.now();
    const update=()=>setSeconds(Math.ceil(Math.max(0,clock.remaining-(paused?0:Date.now()-started))/1000));
    update(); const timer=setInterval(update,250);
    return ()=>clearInterval(timer);
  },[clock?.id,clock?.remaining,paused]);
  return clock?<span className={'tf-clock'+(seconds<=10?' soon':'')}><Clock3 size={15}/>{seconds}s</span>:null;
}
function Equation({cards,enabled,onAction}) {
  const [tokens,setTokens]=useState([]),[pending,setPending]=useState(false);
  const used=new Set(tokens.filter(t=>t.index!==undefined).map(t=>t.index));
  const expression=tokens.map(t=>t.text).join('');
  async function act(type){
    if(pending||!enabled) return;
    setPending(true);
    try{await onAction(type==='solve'?{type,expression}:{type});}finally{setPending(false);}
  }
  return <>
    <div className="tf-cards" aria-label="四个数字">
      {cards.map((value,index)=><button type="button" key={index} className={'tf-card'+(used.has(index)?' used':'')} data-card={value}
        aria-label={'选择数字 '+value+'，第'+(index+1)+'张'} disabled={!enabled||pending||used.has(index)||tokens.length>=25}
        onClick={()=>setTokens(list=>[...list,{text:String(value),index}])}><span className="tf-card-corner">{index+1}</span><strong>{value}</strong></button>)}
    </div>
    {enabled&&<div className="tf-composer">
      <div className="tf-equation" aria-label="当前算式" aria-live="polite"><span>{expression?showExpression(expression):'点数字和运算符拼成算式'}</span><b>= 24</b></div>
      <div className="tf-operators">{['+','-','*','/','(',')'].map(op=><button key={op} type="button" disabled={pending||tokens.length>=25} data-op={op} onClick={()=>setTokens(list=>[...list,{text:op}])}>{showExpression(op)}</button>)}</div>
      <div className="tf-controls">
        <button type="button" className="button button-outline" disabled={!tokens.length||pending} onClick={()=>setTokens(list=>list.slice(0,-1))}><CornerUpLeft size={15}/>撤销</button>
        <button type="button" className="button button-outline" disabled={!tokens.length||pending} onClick={()=>setTokens([])}><Trash2 size={15}/>清空</button>
        <button type="button" className="button button-outline" disabled={pending} onClick={()=>act('pass')}>跳过</button>
        <button type="button" className="button button-primary tf-submit" disabled={used.size!==4||pending} onClick={()=>act('solve')}>提交答案</button>
      </div>
    </div>}
  </>;
}
export function TwentyFourView({room,connected,send,confirm,fullscreen,onAddBot}) {
  const {match}=room,state=match?.state,result=match?.result;
  const seat=room.seats.find(s=>s.playerId===room.selfId),host=room.hostId===room.selfId;
  const active=Boolean(match&&!result),ownTurn=active&&seat?.id===state.turn,enabled=connected&&ownTurn&&!match.paused;
  const emptySeat=room.seats.find(s=>!s.playerId);
  const ready=room.seats.every(s=>room.members.some(m=>m.id===s.playerId&&m.online));
  const [help,setHelp]=useState(false),[starting,setStarting]=useState(false);
  const label=id=>roomSeatLabel(room,id,'玩家');
  const summary=result&&describeMatchResult(match,room.selfId,()=> '本局累计积分',(id,fallback)=>roomPlayerLabel(room,id,fallback));
  const title=summary?.title??(active?match.paused?'等待玩家重连':ownTurn?'轮到你算 24':label(state.turn)+' 正在思考':ready?'玩家已就绪':'等待玩家入座');
  const detail=active?(match.paused?'对局暂停，玩家回来后继续。':'四个数字各用一次，计算结果为 24。'):result?summary.detail:'每人每轮 45 秒，先算对得 1 分。';
  const Icon=result?Trophy:active?Calculator:Users;
  async function start(){if(starting)return;setStarting(true);try{await send('match:start');}finally{setStarting(false);}}
  return <section className="play-panel tf-panel" aria-label="24点对局">
    <div className={'play-status'+(ownTurn?' my-turn':'')}>
      <span className="play-status-icon"><Icon size={20}/></span>
      <div role="status"><strong>{title}</strong><span>{detail}</span></div>
      {active&&seat&&<button type="button" className="button button-outline" disabled={!connected} onClick={()=>confirm({title:'确定认输？',text:'本局提前结束。',label:'认输',action:()=>send('match:forfeit')})}><Flag size={16}/>认输</button>}
      {fullscreen?.isFullscreen&&<button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏" onClick={()=>void fullscreen.toggleFullscreen()}><Minimize2 size={19}/></button>}
    </div>
    <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active?state.turn:null}/>
    <div className="tf-content">
      <div className="tf-round"><strong>第 {state?.round??1} / {state?.totalRounds??(room.seats.length*Math.ceil(5/room.seats.length))} 轮</strong><span>目标 24</span>{active&&<MatchTimer clock={match.clock} paused={match.paused}/>}</div>
      {state&&<div className="tf-scoreboard" aria-label="本局积分">{state.players.map(id=><div key={id}><span>{label(id)}</span><strong>{state.scores[id]}</strong></div>)}</div>}
      <Equation key={state?state.id+':'+state.round+':'+state.turn:'waiting'} cards={state?.cards??[2,3,4,6]} enabled={Boolean(enabled)}
        onAction={action=>send('match:play',{...action,id:state.id,version:state.version,turnId:match.clock?.id})}/>
      {active&&!enabled&&<div className="tf-waiting" role="status">{match.paused?'等待重连后继续':'观看其他玩家计算'}</div>}
      {!active&&host&&emptySeat&&<button type="button" className="button button-outline tf-start" disabled={!connected} onClick={()=>onAddBot(emptySeat.id)}><Bot size={17}/>添加机器人</button>}
      {!active&&host&&<button className="button button-primary tf-start" disabled={!connected||!ready||starting} onClick={start}>{result?<RotateCcw size={18}/>:<Play size={18}/>}{result?'再来一局':'开始游戏'}</button>}
      {state?.last&&<p className="tf-feedback">{label(state.last.seat)} · {actionNames[state.last.type]}</p>}
      {state?.history.length>0&&<div className="tf-history" aria-label="回合记录"><h3>回合记录</h3>{state.history.slice(-3).reverse().map(round=><div key={round.round}><span>第 {round.round} 轮 · {round.winner?label(round.winner)+' 得分':'无人算出'}</span><b>{showExpression(round.expression)} = 24</b></div>)}</div>}
      <button type="button" className="button button-outline tf-help" onClick={()=>setHelp(true)}><CircleHelp size={17}/>规则</button>
    </div>
    {help&&<Dialog title="24点玩法" icon={CircleHelp} onClose={()=>setHelp(false)}><p className="dialog-description">每轮四张数字牌，使用加、减、乘、除和括号，让结果恰好为 24。每张牌只能用一次，不能拼接数字。玩家轮流作答，每次 45 秒；算对得 1 分并进入下一轮，答错、跳过或超时则换其他玩家尝试。无人答对则展示参考答案，每局 5–8 轮，所有玩家优先答题次数相同。累计积分最高者获胜，同分和局。</p></Dialog>}
  </section>;
}
