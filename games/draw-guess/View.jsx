import { useEffect, useRef, useState } from 'react';
import { Bot, Clock3, Flag, Pencil, Play, RotateCcw, Trophy, Users, Minimize2, CircleHelp, CornerUpLeft, Trash2, Check, Send } from 'lucide-react';
import { MatchPlayers } from './MatchPlayers.jsx';
import { describeMatchResult } from '../../src/matchResult.js';
import { roomPlayerLabel, roomSeatLabel } from '../../src/playerLabel.js';
import { Dialog } from '../../src/components/Common.jsx';
import { drawingWidth, drawingHeight, penColors, penWidths } from './words.js';
import './draw-guess.css';

const colorLabels=['墨绿','朱红','金黄','湖蓝','草绿','紫色'];
const maxPoints=120;
function RoundTimer({clock,paused}){
  const [seconds,setSeconds]=useState(()=>Math.ceil((clock?.remaining??0)/1000));
  useEffect(()=>{
    if(!clock)return;
    const started=Date.now();
    const update=()=>setSeconds(Math.ceil(Math.max(0,clock.remaining-(paused?0:Date.now()-started))/1000));
    update();const timer=setInterval(update,250);return ()=>clearInterval(timer);
  },[clock?.id,clock?.remaining,paused]);
  return clock?<span className={'dg-clock'+(seconds<=10?' soon':'')}><Clock3 size={15}/>{seconds}s</span>:null;
}
function paint(context,stroke){
  if(!stroke?.points.length)return;
  context.strokeStyle=stroke.color;
  context.fillStyle=stroke.color;
  context.lineWidth=stroke.width;
  context.lineCap='round';
  context.lineJoin='round';
  context.beginPath();
  context.moveTo(...stroke.points[0]);
  if(stroke.points.length===1){context.arc(...stroke.points[0],stroke.width/2,0,Math.PI*2);context.fill();}
  else{for(const point of stroke.points.slice(1))context.lineTo(...point);context.stroke();}
}
function DrawingPad({strokes,enabled,pending,color,width,onStroke}){
  const canvas=useRef(null),current=useRef(null);
  const [draft,setDraft]=useState(null);
  useEffect(()=>{
    const context=canvas.current?.getContext('2d');
    if(!context)return;
    context.clearRect(0,0,drawingWidth,drawingHeight);
    for(const stroke of strokes)paint(context,stroke);
    if(draft)paint(context,draft);
  },[strokes,draft]);
  function point(event){
    const rect=canvas.current.getBoundingClientRect();
    return [Math.round(Math.max(0,Math.min(drawingWidth,(event.clientX-rect.left)*drawingWidth/rect.width))),Math.round(Math.max(0,Math.min(drawingHeight,(event.clientY-rect.top)*drawingHeight/rect.height)))];
  }
  function begin(event){
    if(!enabled||pending||current.current||strokes.length>=60||(event.pointerType==='mouse'&&event.button!==0))return;
    event.preventDefault();
    canvas.current.setPointerCapture(event.pointerId);
    const stroke={color,width,points:[point(event)]};
    current.current={pointer:event.pointerId,stroke};
    setDraft(stroke);
  }
  function move(event){
    const work=current.current;
    if(!work||work.pointer!==event.pointerId)return;
    event.preventDefault();
    const next=point(event),last=work.stroke.points.at(-1);
    if(work.stroke.points.length>=maxPoints){work.stroke.points[maxPoints-1]=next;setDraft({...work.stroke,points:[...work.stroke.points]});return;}
    if(Math.hypot(next[0]-last[0],next[1]-last[1])<4)return;
    work.stroke.points.push(next);
    setDraft({...work.stroke,points:[...work.stroke.points]});
  }
  async function end(event){
    const work=current.current;
    if(!work||work.pointer!==event.pointerId)return;
    move(event);
    const stroke=work.stroke;
    current.current=null;
    if(canvas.current.hasPointerCapture(event.pointerId))canvas.current.releasePointerCapture(event.pointerId);
    try{await onStroke(stroke);}finally{setDraft(null);}
  }
  function cancel(event){if(current.current?.pointer!==event.pointerId)return;current.current=null;setDraft(null);}
  return <div className="dg-board">
    <canvas className={'dg-canvas'+(enabled?' drawing':'')} width={drawingWidth} height={drawingHeight} ref={canvas}
      aria-label={enabled?'绘画画板，拖动鼠标或手指绘制':'共享画板'}
      onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel} />
    {!strokes.length&&!draft&&<div className="dg-empty"><Pencil size={28}/><span>{enabled?'在此开始画画':'等待画画玩家完成画作'}</span></div>}
  </div>;
}
function GuessForm({enabled,pending,onAction}){
  const [value,setValue]=useState('');
  async function submit(event){event.preventDefault();if(!enabled||pending||!value.trim())return;await onAction({type:'guess',value});setValue('');}
  return <form className="dg-guess" onSubmit={submit}>
    <label htmlFor="dg-answer">猜猜这是什么</label>
    <div><input type="text" id="dg-answer" aria-label="猜词答案" value={value} onChange={e=>setValue(e.target.value)} placeholder="输入你的答案" maxLength={24} autoComplete="off" disabled={!enabled||pending}/>
      <button className="button button-primary" disabled={!enabled||pending||!value.trim()}><Send size={17}/>提交答案</button></div>
    <button type="button" className="button button-outline" disabled={!enabled||pending} onClick={()=>onAction({type:'pass'})}>跳过</button>
  </form>;
}
export function DrawGuessView({room,connected,send,confirm,fullscreen,onAddBot}){
  const {match}=room,state=match?.state,result=match?.result,seat=room.seats.find(s=>s.playerId===room.selfId);
  const active=Boolean(match&&!result),host=room.hostId===room.selfId;
  const myTurn=Boolean(active&&seat?.id===state.turn),enabled=Boolean(connected&&myTurn&&!match.paused);
  const drawer=active&&state.phase==='draw';
  const mayDraw=enabled&&drawer,mayGuess=enabled&&state.phase==='guess';
  const ready=room.seats.every(s=>room.members.some(m=>m.id===s.playerId&&m.online)),emptySeat=room.seats.find(s=>!s.playerId);
  const [color,setColor]=useState(penColors[0]),[width,setWidth]=useState(penWidths[1]),[pending,setPending]=useState(false),[help,setHelp]=useState(false);
  const pendingRef=useRef(false);
  const label=id=>roomSeatLabel(room,id,'玩家');
  async function action(payload){
    if(!enabled||pendingRef.current)return false;
    pendingRef.current=true;setPending(true);
    try{return await send('match:play',{...payload,id:state.id,version:state.version,turnId:match.clock?.id});}
    finally{pendingRef.current=false;setPending(false);}
  }
  async function start(){
    if(pendingRef.current)return;
    pendingRef.current=true;setPending(true);
    try{await send('match:start');}finally{pendingRef.current=false;setPending(false);}
  }
  const summary=result&&describeMatchResult(match,room.selfId,()=> '积分最高者获胜，平分和局',(id,fallback)=>roomPlayerLabel(room,id,fallback));
  const title=summary?.title??(active?match.paused?'等待玩家重连':myTurn?drawer?'轮到你画画':'轮到你猜词':label(state.turn)+(drawer?' 正在画画':' 正在猜词'):ready?'玩家已就绪':'等待玩家入座');
  const detail=result?summary.detail:active?match.paused?'对局暂停，玩家回来后继续。':drawer?'画出词语，不要写文字或拼音。':'轮流提交答案，猜对后进入下一轮。':'每人画一次，画画 60 秒，猜词 20 秒。';
  const Icon=result?Trophy:active?Pencil:Users;
  return <section className="play-panel dg-panel" aria-label="你画我猜对局">
    <div className={'play-status'+(myTurn?' my-turn':'')}>
      <span className="play-status-icon"><Icon size={20}/></span>
      <div role="status"><strong>{title}</strong><span>{detail}</span></div>
      {active&&seat&&<button type="button" className="button button-outline" disabled={!connected} onClick={()=>confirm({title:'确定认输？',text:'本局提前结束。',label:'认输',action:()=>send('match:forfeit')})}><Flag size={16}/>认输</button>}
      {fullscreen?.isFullscreen&&<button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏" onClick={()=>void fullscreen.toggleFullscreen()}><Minimize2 size={19}/></button>}
    </div>
    <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId} turn={active?state.turn:null}/>
    <div className="dg-content">
      <div className="dg-round"><strong>第 {state?.round??1} / {state?.totalRounds??room.seats.length} 轮</strong>
        {active&&<><span>{drawer?'绘画阶段':'猜词阶段'}</span><RoundTimer clock={match.clock} paused={match.paused}/></>}</div>
      {state&&<div className="dg-scoreboard" aria-label="本局积分">{state.players.map(id=><div key={id}><span>{label(id)}</span><strong>{state.scores[id]}</strong></div>)}</div>}
      {active&&<div className={'dg-clue'+(state.word?' private':'')}><span>{state.word?'你的题目（仅你可见）':'词语提示'}</span><strong data-word={state.word?state.word:undefined}>{state.word??state.category+' · '+state.wordLength+' 个字'}</strong></div>}
      <DrawingPad key={state?state.id+':'+state.round:'waiting'} strokes={state?.strokes??[]} enabled={mayDraw} pending={pending} color={color} width={width} onStroke={stroke=>action({type:'stroke',stroke})}/>
      {mayDraw&&<>
        <div className="dg-tools"><div className="dg-colors" aria-label="画笔颜色">{penColors.map((value,i)=><button type="button" key={value} aria-label={colorLabels[i]} aria-pressed={color===value} onClick={()=>setColor(value)} style={{'--pen':value}}><i/></button>)}</div>
          <div className="dg-widths" aria-label="画笔粗细">{penWidths.map((value,i)=><button key={value} type="button" aria-label={['细笔','中笔','粗笔'][i]} aria-pressed={width===value} onClick={()=>setWidth(value)}><i style={{'--size':(3+i*4)+'px'}}/></button>)}</div></div>
        <div className="dg-draw-actions">
          <button type="button" className="button button-outline" disabled={pending||!state.strokes.length} onClick={()=>action({type:'undo'})}><CornerUpLeft size={16}/>撤销</button>
          <button type="button" className="button button-outline" disabled={pending||!state.strokes.length} onClick={()=>action({type:'clear'})}><Trash2 size={16}/>清空</button>
          <button type="button" className="button button-outline" disabled={pending} onClick={()=>action({type:'pass'})}>跳过</button>
          <button type="button" className="button button-primary" disabled={pending||!state.strokes.length} onClick={()=>action({type:'finish'})}><Check size={16}/>完成绘画</button>
        </div>
        <p className="dg-feedback">画笔 {state.strokes.length} / 60 · 每笔结束后同步给房间成员</p>
      </>}
      {active&&!drawer&&<><GuessForm key={state.id+':'+state.round+':'+state.turn} enabled={mayGuess} pending={pending} onAction={action}/>
        {!!state.guesses.length&&<div className="dg-guesses"><h3>其他答案</h3>{state.guesses.map((item,i)=><div key={i}><span>{label(item.seat)}</span><b>{item.text}</b><small>未猜中</small></div>)}</div>}</>}
      {active&&!myTurn&&<p className="dg-feedback">{match.paused?'等待玩家重连':drawer?'观看其他玩家画画':'等待当前玩家作答'}</p>}
      {!active&&host&&emptySeat&&<button type="button" className="button button-outline dg-start" disabled={!connected} onClick={()=>onAddBot(emptySeat.id)}><Bot size={17}/>添加机器人</button>}
      {!active&&host&&<button type="button" className="button button-primary dg-start" disabled={!connected||!ready||pending} onClick={start}>{result?<RotateCcw size={18}/>:<Play size={18}/>}{result?'再来一局':'开始游戏'}</button>}
      {state?.history.length>0&&<div className="dg-history" aria-label="回合记录"><h3>回合记录</h3>{state.history.slice(-3).reverse().map(item=><div key={item.round}><span>第 {item.round} 轮 · {label(item.drawer)} 画</span><strong>{item.word}</strong><small>{item.winner?label(item.winner)+' 猜对':'未猜中'}</small></div>)}</div>}
      <button type="button" className="button button-outline dg-help" onClick={()=>setHelp(true)}><CircleHelp size={17}/>规则</button>
    </div>
    {help&&<Dialog title="你画我猜玩法" icon={CircleHelp} onClose={()=>setHelp(false)}><p className="dialog-description">每人轮流当一次画家，60 秒内使用画板画出私密题目（不可直接书写答案）。画完后按完成绘画，其他玩家依次有 20 秒猜词。首位答对者得 2 分，画家得 1 分；无人猜对则公开答案。积分最高者获胜，同分和局。机器人会通过公开图案、类别和字数近似识别，不会读取画家的私密答案。</p></Dialog>}
  </section>;
}
