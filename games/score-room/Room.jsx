import './room.css';
import './score.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChartNoAxesColumnIncreasing, Check, ChevronDown, ChevronRight, Download, History, Link2, LogOut, Maximize, Minimize, Monitor, Sun, WifiOff, MessageCircle, SquareCheck, RotateCcw } from 'lucide-react';
import { request } from '../../src/socket.js';
import { Dialog, RoomHeaderContent } from '../../src/components/Common.jsx';
import { Avatar, InviteDialog } from './RoomUI.jsx';
import { RoomChat, useUnreadChat } from './RoomChat.jsx';
import { Scoreboard, Ledger, formatScore, playersOf, playerName } from './View.jsx';

const presets=[1,2,5,10,20,50,100];
const pointsOk=value=>/^\d{1,6}$/.test(String(value))&&Number(value)>0&&Number(value)<=999999;
function requestId(){return globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);}
function useFullscreen() {
  const ref=useRef(null), [native,setNative]=useState(false), [pseudo,setPseudo]=useState(false);
  useEffect(()=>{const change=()=>setNative(document.fullscreenElement===ref.current);document.addEventListener('fullscreenchange',change);return()=>document.removeEventListener('fullscreenchange',change)},[]);
  useEffect(()=>{if(!pseudo)return;const key=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))setPseudo(false)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[pseudo]);
  const toggle=useCallback(async()=>{if(document.fullscreenElement===ref.current){await document.exitFullscreen().catch(()=>setNative(false));return}if(pseudo){setPseudo(false);return}try{if(ref.current?.requestFullscreen){await ref.current.requestFullscreen();return}}catch{}setPseudo(true)},[pseudo]);
  return {ref,active:native||pseudo,pseudo,toggle};
}
function useWake(enabled){
  const [status,setStatus]=useState('off');
  useEffect(()=>{
    if(!enabled){setStatus('off');return}
    if(!navigator.wakeLock){setStatus('unsupported');return}
    let disposed=false,lock=null,busy=false;
    async function acquire(){if(disposed||document.hidden||lock||busy)return;busy=true;try{const next=await navigator.wakeLock.request('screen');if(disposed){await next.release();return}lock=next;setStatus('on');next.addEventListener('release',()=>{if(lock===next){lock=null;if(!disposed)setStatus('released')}},{once:true})}catch{if(!disposed)setStatus('released')}finally{busy=false}}
    void acquire();document.addEventListener('visibilitychange',acquire);return()=>{disposed=true;document.removeEventListener('visibilitychange',acquire);if(lock)void lock.release().catch(()=>{})};
  },[enabled]);return status;
}
function readLast(){try{return localStorage.getItem('luozuo:score-room:last-points')||'10'}catch{return '10'}}
function Transfer({room,initial,connected,onClose,onSubmit}){
  const others=playersOf(room).filter(p=>p.id!==room.selfId), [selected,setSelected]=useState(initial?[initial]:[]),[same,setSame]=useState(true),[amount,setAmount]=useState(readLast),[amounts,setAmounts]=useState({}),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),[chooseRecipients,setChooseRecipients]=useState(!initial);
  const attempt=useRef(null), busyRef=useRef(false);
  const items=selected.map(to=>({to,points:Number(same||selected.length<2?amount:amounts[to]??amount)}));
  const valid=selected.length>0&&selected.every(id=>others.some(p=>p.id===id)&&pointsOk(same||selected.length<2?amount:amounts[id]??amount));
  const total=valid?items.reduce((s,x)=>s+x.points,0):0, mine=room.score.totals[room.selfId]??0;
  const locked=busy||uncertain;
  function toggle(id){if(locked)return;setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])}
  async function submit(e){e.preventDefault();if(busyRef.current||!valid||!connected||room.score.endedAt)return;busyRef.current=true;setBusy(true);setError('');
    const key=JSON.stringify(items);if(!attempt.current||attempt.current.key!==key)attempt.current={key,id:requestId()};
    try{await onSubmit(items,attempt.current.id);try{localStorage.setItem('luozuo:score-room:last-points',String(items[0].points))}catch{}onClose()}
    catch(err){setError(err.message);setUncertain(err.message.includes('超时'));}finally{busyRef.current=false;setBusy(false)}}
  const single=initial&&selected.length===1?others.find(p=>p.id===selected[0]):null;
  return <Dialog title={single?'付分给 '+single.name:'批量付分'} className="score-dialog score-transfer-dialog" onClose={()=>{if(!busy)onClose()}}>
    <form className="score-transfer-form" onSubmit={submit}>
      <div className="score-recipient-header"><p className="score-field-label">收分玩家 <span>{selected.length} 人已选</span></p>
        {initial&&<button className="score-action score-recipient-toggle" type="button" aria-expanded={chooseRecipients} aria-controls="score-recipient-list" disabled={locked||(chooseRecipients&&selected.length===0)} onClick={()=>setChooseRecipients(v=>!v)}>{chooseRecipients?'收起':'更换／添加'} <ChevronDown size={15}/></button>}
      </div>
      {!chooseRecipients&&selected.length>0&&<div className="score-recipient-summary">{selected.map(id=>{const m=others.find(p=>p.id===id);return m&&<span key={id}>{m.avatarId?<Avatar member={m}/>:<span className="avatar score-initial" aria-hidden="true">{[...m.name][0]}</span>}<strong>{m.name}</strong></span>})}</div>}
      <div id="score-recipient-list" className="score-recipients" hidden={!chooseRecipients}>{others.map(m=><button type="button" key={m.id} aria-label={m.name} aria-pressed={selected.includes(m.id)} disabled={locked} onClick={()=>toggle(m.id)}><span className="score-recipient-person">{m.avatarId?<Avatar member={m}/>:<span className="avatar score-initial" aria-hidden="true">{[...m.name][0]}</span>}<span>{m.name}</span></span><span className="score-recipient-mark" aria-hidden="true">{selected.includes(m.id)&&<Check size={15}/>}</span></button>)}</div>
      {selected.length>1&&<div className="score-sort score-amount-mode" aria-label="分数方式"><button type="button" disabled={locked} aria-pressed={same} onClick={()=>setSame(true)}>相同分数</button><button type="button" disabled={locked} aria-pressed={!same} onClick={()=>setSame(false)}>不同分数</button></div>}
      {(same||selected.length<2)?<><label className="score-amount"><span className="score-amount-caption">{selected.length>1?'每人付分':'付分分数'}</span><input aria-label="付分分数" inputMode="numeric" pattern="[0-9]*" maxLength={6} value={amount} disabled={locked} onChange={e=>setAmount(e.target.value.replace(/\D/g,''))}/><span>分</span></label><div className="score-presets">{presets.map(n=><button type="button" key={n} disabled={locked} aria-pressed={Number(amount)===n} onClick={()=>setAmount(String(n))}>{n}</button>)}</div></>:<div className="score-individual">{selected.map(id=><label key={id}><span>{playerName(room,id)}</span><input aria-label={'给'+playerName(room,id)+'的分数'} inputMode="numeric" maxLength={6} disabled={locked} value={amounts[id]??amount} onChange={e=>setAmounts(a=>({...a,[id]:e.target.value.replace(/\D/g,'')}))}/> 分</label>)}</div>}
      <div className="score-projection" aria-label="付分后积分预览"><span>我的积分</span><b>{formatScore(mine)} → {formatScore(mine-total)}</b>{valid&&items.map(item=><div key={item.to}><span>{playerName(room,item.to)}</span><b>{formatScore(room.score.totals[item.to]??0)} → {formatScore((room.score.totals[item.to]??0)+item.points)}</b></div>)}</div>
      {error&&<p className="form-error" role="alert">{error}{uncertain?'。请重试同一笔操作或关闭后检查流水。':''}</p>}
      <div className="score-submit-row"><button className="button button-primary score-submit" disabled={!valid||busy||!connected||Boolean(room.score.endedAt)}>{busy?'正在付分…':(uncertain?'重试付分':'确认付分')+(total?' · '+total+' 分':'')} <ArrowUpRight size={19}/></button></div>
    </form>
  </Dialog>
}
function exportSummary(room){
  const lines=['落座 · 计分房 '+room.code+' · 第 '+room.score.number+' 场',...playersOf(room).map(m=>m.name+'：'+formatScore(room.score.totals[m.id])+' 分'),'','积分流水',...room.score.entries.map(e=>new Date(e.at).toLocaleString()+' '+playerName(room,e.from)+' → '+e.items.map(x=>playerName(room,x.to)+' '+x.points+' 分').join('、')+(e.undo?'（撤销状态：'+({pending:'待确认',approved:'已撤销',cancelled:'已取消',rejected:'已拒绝'}[e.undo.status])+'）':''))];
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='luozuo-score-'+room.code+'-'+room.score.number+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function Room({room,connected,send,notify,leave,roomHeaderTarget,userPreferences}) {
  const [invitation,setInvitation]=useState(null),[inviting,setInviting]=useState(false),[pay,setPay]=useState(null),[rank,setRank]=useState(false),[tab,setTab]=useState('records'),[mineOnly,setMineOnly]=useState(false),[display,setDisplay]=useState(false),[wake,setWake]=useState(false),[confirm,setConfirm]=useState(null),[acting,setActing]=useState(false);
  const fullscreen=useFullscreen(), wakeStatus=useWake(wake), self=room.members.find(m=>m.id===room.selfId), viewer=self?.scoreRole==='viewer', big=viewer||display, host=room.hostId===room.selfId&&!viewer;
  const canPay=connected&&!viewer&&!room.score.endedAt, canAct=connected&&!viewer&&!acting;
  const sideRef=useRef(null), actionBusy=useRef(false), currentRound=useRef(room.score.round);
  const unread=useUnreadChat(room,tab==='chat'&&!big&&!fullscreen.active);
  useEffect(()=>{if(currentRound.current!==room.score.round){currentRound.current=room.score.round;setPay(null);setConfirm(null);setMineOnly(false);setRank(false)}},[room.score.round]);
  async function invite(){if(inviting)return;setInviting(true);try{const res=await request('room:invite');const url=new URL('/room/'+room.code,location.origin);url.hash='invite='+res.invite.token;setInvitation({url:url.href,expiresAt:res.invite.expiresAt})}catch(e){notify(e.message)}finally{setInviting(false)}}
  async function doAction(action,entryId){if(actionBusy.current||!canAct)return;actionBusy.current=true;setActing(true);try{await request('score:action',{action,entryId,round:room.score.round});setConfirm(null)}catch(e){notify(e.message)}finally{actionBusy.current=false;setActing(false)}}
  function onAction(action,id){if(action==='undo'||action==='approve'||action==='reject'){setConfirm({action,id,title:action==='undo'?'申请撤销这笔付分？':action==='approve'?'同意撤销这笔付分？':'拒绝撤销？',text:action==='undo'?'所有收分玩家同意后，积分才会恢复。':action==='approve'?'所有收分玩家同意后，原付分将完整退回。':'拒绝后原付分保持不变。'});}else void doAction(action,id)}
  function openTab(next){setTab(next);if(fullscreen.active)void fullscreen.toggle();setTimeout(()=>sideRef.current?.scrollIntoView({block:'nearest',behavior:'smooth'}),50)}
  const displayedRoom=mineOnly?{...room,score:{...room.score,entries:room.score.entries.filter(e=>e.from===room.selfId||e.items.some(x=>x.to===room.selfId))}}:room;
  const wakeLabel=wakeStatus==='on'?'常亮已开启':wakeStatus==='unsupported'?'浏览器不支持常亮':wakeStatus==='released'?'常亮暂不可用':'保持常亮';
  return <main ref={fullscreen.ref} className={'container room-scope-score-room score-room'+(fullscreen.active?' score-fullscreen':'')+(fullscreen.pseudo?' score-pseudo':'')+(big?' score-big':'')}>
    <RoomHeaderContent target={roomHeaderTarget}>
      <div className={'room-scope-score-room template-header score-header' + (!big ? ' score-header-player' : '')}>
        <div className="score-header-name"><ChartNoAxesColumnIncreasing size={22}/><div><strong>计分房</strong><small>房间 {room.code}</small></div></div>
        <div className="score-header-actions">
          <button type="button" aria-label="邀请好友" title="邀请好友" onClick={invite} disabled={!connected||inviting}><Link2 size={19}/><span>邀请</span></button>
          <button type="button" aria-label={big?'全屏模式':'全屏计分'} title={big?'全屏展示':'全屏计分'} onClick={fullscreen.toggle}><Maximize size={19}/><span>全屏</span></button>
          {!viewer && <button type="button" aria-label="房间聊天" title="房间聊天" onClick={()=>openTab('chat')}><MessageCircle size={19}/>{unread>0&&<i/>}</button>}
          <button type="button" className="score-header-exit" aria-label="退出房间" title="退出房间" onClick={leave}><LogOut size={19}/></button>
        </div>
      </div>
    </RoomHeaderContent>
    {fullscreen.active&&<div className="score-fullbar"><strong>落座 · 计分房 <small>{room.code}</small></strong><div>{big&&<button type="button" aria-label={wakeLabel} aria-pressed={wake} title={wakeLabel} onClick={()=>setWake(v=>!v)}><Sun size={18}/></button>}<button type="button" aria-label="邀请好友" title="邀请好友" onClick={invite} disabled={!connected||inviting}><Link2 size={19}/></button><button type="button" aria-label="退出全屏" onClick={fullscreen.toggle}><Minimize size={21}/> <span>退出全屏</span></button></div></div>}
    {!connected&&<div className="score-reconnect" role="status"><WifiOff size={17}/> 正在恢复连接，计分操作暂不可用</div>}
    <div className="score-layout"><div className="score-main">
      <Scoreboard {...{room,connected,display:big,canPay,rank,setRank}} onPay={id=>setPay({id})} onBatch={()=>setPay({})} onInvite={invite}/>
      {!big&&room.score.entries.some(e=>e.undo?.status==='pending'&&e.items.some(x=>x.to===room.selfId)&&!e.undo.approvals.includes(room.selfId))&&<button className="score-pending-alert" type="button" onClick={()=>{setMineOnly(true);openTab('records')}}><History size={17}/> 有待你确认的撤销申请 <ChevronRight size={17}/></button>}
    </div>
    {!viewer&&<aside ref={sideRef} className="score-side" hidden={big||fullscreen.active}><div className="score-side-tabs"><button type="button" aria-pressed={tab==='records'} onClick={()=>setTab('records')}><History size={18}/> 积分流水</button><button type="button" aria-pressed={tab==='chat'} onClick={()=>setTab('chat')}><MessageCircle size={18}/> 聊天 {unread>0&&<b>{unread}</b>}</button></div><div hidden={tab!=='records'}><div className="score-history-filter"><span>{displayedRoom.score.entries.length} 笔记录</span><label><input type="checkbox" checked={mineOnly} onChange={e=>setMineOnly(e.target.checked)}/> 仅与我有关</label></div><Ledger room={displayedRoom} {...{canAct,onAction}}/></div><div hidden={tab!=='chat'}><RoomChat {...{room,connected,send}} visible={tab==='chat'&&!big&&!fullscreen.active} shortcutVolume={big||fullscreen.active?0:(userPreferences?.shortcutVoiceLevel??4)}/></div></aside>}
    <div className="score-tools" hidden={big&&fullscreen.active}>
      <div className="score-toolbar"><div>{!viewer&&<button type="button" className="score-action" aria-pressed={display} onClick={()=>{setDisplay(v=>!v);if(!display)setWake(true)}}><Monitor size={18}/> {display?'返回计分':'大屏展示'}</button>}<button className="score-action" type="button" aria-pressed={wake} onClick={()=>setWake(v=>!v)} title={wakeLabel}><Sun size={18}/> {wakeLabel}</button></div></div>
      {!big&&<div className="score-session"><div className="score-session-copy"><strong>{room.score.endedAt?'本场已结束':'场次管理'}</strong><small>{room.score.endedAt?'可保存结果或开始下一场':'第 '+room.score.number+' 场 · 进行中'}</small></div><div><button type="button" className="score-action" onClick={()=>exportSummary(room)}><Download size={16}/> 保存结果</button>{host&&<button type="button" className={'score-action '+(room.score.endedAt?'score-new-round':'score-end-round')} disabled={!canAct} onClick={()=>setConfirm(room.score.endedAt?{action:'restart',title:'开始新的计分场次？',text:'保留玩家，所有积分归零。请先保存当前结果。'}:{action:'finish',title:'结束本场计分？',text:'结束后本场积分将锁定，可保存结果并开始新场次。'})}>{room.score.endedAt?<RotateCcw size={16}/>:<SquareCheck size={16}/>} {room.score.endedAt?'新场次':'结束计分'}</button>}</div></div>}
      {!big&&room.score.previous.length>0&&<details className="score-previous"><summary>最近 {room.score.previous.length} 场结果</summary>{room.score.previous.map(s=><div key={s.number}><strong>第 {s.number} 场 · {s.count} 笔</strong><p>{[...s.players].sort((a,b)=>b.score-a.score).map(p=>p.name+' '+formatScore(p.score)).join(' · ')}</p></div>)}</details>}
    </div>
    {big&&!fullscreen.active&&<aside className="score-display-info"><Monitor size={25}/><h2>公共展示</h2><p>此模式只显示大家的积分。扫码加入房间，即可用自己的设备参与。</p><button className="button button-primary" onClick={()=>{setWake(true);void fullscreen.toggle()}}><Maximize size={18}/> 全屏展示</button></aside>}
    </div>
    {fullscreen.active&&!big&&<div className="score-fs-recent"><button type="button" className="score-action" onClick={()=>openTab('records')}><History size={17}/> 积分流水 <ChevronRight size={16}/></button></div>}
    {pay&&!big&&<Transfer room={room} initial={pay.id} connected={connected} onClose={()=>setPay(null)} onSubmit={(items,id)=>request('score:action',{action:'transfer',round:room.score.round,items,requestId:id})}/>}
    {invitation&&<InviteDialog code={room.code} roomName="计分房" {...invitation} onClose={()=>setInvitation(null)} onRefresh={invite} refreshing={inviting} connected={connected}/>}
    {confirm&&<Dialog title={confirm.title} className="score-dialog score-confirm-dialog" onClose={()=>{if(!acting)setConfirm(null)}}><p className="dialog-description">{confirm.text}</p><div className="score-confirm-actions"><button type="button" className="score-action score-cancel" disabled={acting} onClick={()=>setConfirm(null)}>取消</button><button type="button" className="button button-primary" disabled={!canAct} onClick={()=>doAction(confirm.action,confirm.id)}>确认</button></div></Dialog>}
  </main>;
}
