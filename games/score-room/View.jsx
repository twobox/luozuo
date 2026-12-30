import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Clock3, Crown, History, Monitor, Trophy, Users, WifiOff, Plus } from 'lucide-react';
import { Avatar } from './RoomUI.jsx';
export const formatScore = n => n > 0 ? '+' + n : String(n ?? 0);
export const playersOf = room => room.members.filter(m=>m.scoreRole==='player');
export const playerName = (room,id) => room.members.find(m=>m.id===id)?.name ?? '原玩家';
export const timeLabel = at => new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(at);
export function Scoreboard({room,connected,display,canPay,onPay,onBatch,rank,setRank}) {
  const players=playersOf(room), scores=room.score.totals;
  const ordered=rank?[...players].sort((a,b)=>(scores[b.id]??0)-(scores[a.id]??0)):display?players:[...players].sort((a,b)=>Number(b.id===room.selfId)-Number(a.id===room.selfId));
  const [changes,setChanges]=useState({});
  const previous=useRef(null), deltaTimer=useRef(null);
  useEffect(()=>()=>clearTimeout(deltaTimer.current),[]);
  useEffect(()=>{const last=previous.current;previous.current={scores,round:room.score.round,connected};if(!last||!connected||!last.connected||last.round!==room.score.round){clearTimeout(deltaTimer.current);setChanges({});return}const delta=Object.fromEntries(Object.entries(scores).map(([id,n])=>[id,n-(last.scores[id]??n)]).filter(([,n])=>n!==0));if(!Object.keys(delta).length)return;clearTimeout(deltaTimer.current);setChanges(delta);deltaTimer.current=setTimeout(()=>setChanges({}),2200)},[scores,room.score.round,connected]);
  const cols=players.length===3?3:players.length<=4?2:players.length<=9?3:4;
  const online = players.filter(player => player.online).length;
  const presence = `${online}/${players.length} 位玩家在线`;
  return <section className={'score-board'+(display?' score-board-display':' score-board-play')} aria-label="实时积分板">
    <div className="score-board-top"><div><div className="score-eyebrow"><span className={'score-dot'+(!connected?' offline':'')}/>{connected?'实时同步':'连接中断 · 显示上次积分'}<span>· 第 {room.score.number} 场</span></div><h1>{room.score.endedAt?'本场积分汇总':'实时计分'}</h1><p><Users size={15}/> {presence} <span>·</span> {room.score.entries.length} 笔付分</p></div>
      {!display&&<div className="score-sort" aria-label="排列方式"><button type="button" aria-pressed={!rank} onClick={()=>setRank(false)}><Users size={17}/> 固定</button><button type="button" aria-pressed={rank} onClick={()=>setRank(true)}><Trophy size={17}/> 排名</button></div>}
    </div>
    {!display && <div className="score-quick-action">
      <p className="score-list-status">第 {room.score.number} 场 · {presence}</p>
      <button type="button" className="button button-primary" disabled={!canPay || players.length < 2} onClick={onBatch}><Plus size={17}/> 批量付分</button>
      <span>点击任意好友卡片下方的付分按钮即可计分</span>
    </div>}
    <div className="score-cards" data-count={players.length} data-dense={players.length>9} style={{'--score-cols':cols,'--score-rows':Math.ceil(players.length/cols)}}>
      {ordered.map(m=>{const mine=room.selfId===m.id, points=scores[m.id]??0, label=formatScore(points);
        return <article key={m.id} className={'score-player'+(mine&&!display?' score-mine':'')+(!m.online?' score-offline':'')} data-player={m.id}>
          <div className="score-player-top">
            {m.avatarId ? <Avatar member={m}/> : <span className="avatar score-initial" aria-hidden="true">{[...m.name][0]}</span>}
            <div className="score-player-name">
              <div className="score-player-label"><strong dir="auto" title={m.name}>{m.name}</strong>{mine && !display && <span>· 你</span>}</div>
              {!m.online ? <small><WifiOff size={12}/> 离线</small> : m.id === room.hostId ? <small><Crown size={12}/> 房主</small> : <small className="score-player-online">在线</small>}
            </div>
            {rank && !display && <span className="score-rank">#{ordered.findIndex(p => (scores[p.id] ?? 0) === points) + 1}</span>}
          </div>
          <div className={'score-number '+(points>0?'score-positive':points<0?'score-negative':'')} data-score={points} data-long={label.length > 6}>{label}<span>分</span>{changes[m.id]!==undefined&&<small className={'score-delta '+(changes[m.id]>0?'score-positive':'score-negative')} aria-live="polite">{formatScore(changes[m.id])}</small>}</div>
          {!display&&<div className="score-card-footer">{mine?<span>我的积分</span>:<button type="button" className="score-pay" disabled={!canPay} onClick={()=>onPay(m.id)} aria-label={'付分给'+m.name}><ArrowUpRight size={17}/> 付分</button>}</div>}
        </article>})}
    </div>
    {players.length===1&&!display&&<div className="score-empty-hint">邀请朋友加入后，就可以向他们付分。</div>}
    {display&&<p className="score-display-foot"><Monitor size={16}/> 公共展示 · 玩家可使用自己的手机付分</p>}
  </section>;
}
const undoLabels={pending:'等待确认',approved:'已撤销',cancelled:'已取消撤销',rejected:'撤销被拒绝'};
export function Ledger({room,canAct,onAction}) {
  const entries=room.score.entries;
  return <div className="score-ledger" aria-label="积分流水">
    {entries.length===0&&<div className="score-ledger-empty"><History size={32}/><strong>还没有付分记录</strong><span>每笔积分变化都会记录在这里</span></div>}
    {[...entries].reverse().map(e=>{const mine=e.from===room.selfId, receive=e.items.some(x=>x.to===room.selfId), undo=e.undo, actionable=undo?.status==='pending'&&receive&&!undo.approvals.includes(room.selfId);
      return <article className={'score-ledger-item'+(undo?.status==='approved'?' score-reversed':'')} key={e.id} data-entry={e.id}>
        <div className="score-ledger-head"><span className={'score-ledger-icon '+(mine?'out':'in')}>{mine?<ArrowUpRight size={17}/>:<ArrowDownLeft size={17}/>}</span><div><strong>{playerName(room,e.from)} 付分</strong><small>{timeLabel(e.at)}</small></div><strong className="score-ledger-total">{e.items.reduce((s,x)=>s+x.points,0)} 分</strong></div>
        <div className="score-ledger-items">{e.items.map(x=><div key={x.to}><span>给 {playerName(room,x.to)}</span><b className="score-positive">+{x.points}</b></div>)}</div>
        {undo&&<div className="score-undo-status">{undo.status==='approved'?<Check size={14}/>:<Clock3 size={14}/>} {undoLabels[undo.status]}{undo.status==='pending'&&' · '+undo.approvals.length+'/'+e.items.length}</div>}
        {canAct&&!room.score.endedAt&&<div className="score-ledger-actions">{mine&&!undo&&<button type="button" onClick={()=>onAction('undo',e.id)}>申请撤销</button>}{mine&&undo?.status==='pending'&&<button type="button" onClick={()=>onAction('cancel-undo',e.id)}>取消申请</button>}{actionable&&<><button type="button" onClick={()=>onAction('reject',e.id)}>拒绝撤销</button><button type="button" className="score-approve" onClick={()=>onAction('approve',e.id)}>同意撤销</button></>}</div>}
      </article>})}
  </div>;
}
