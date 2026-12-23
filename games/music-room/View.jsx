import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpToLine, AudioLines, Check, ChevronDown, ChevronRight, Disc3, Ellipsis, GripVertical, Headphones, ListMusic, Music2, Pause, Play, Plus, Repeat, Repeat1, Search, Shuffle, SkipBack, SkipForward, Trash2, UserRound, Volume2, VolumeX } from 'lucide-react';
import { request } from '../../src/socket.js';
import { mediaUrl } from './useMusic.js';
import { Lyrics } from './Lyrics.jsx';

const formatTime = seconds => {
  const value = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
};
export function canControl(room, permission) { return room.selfId === room.hostId || room.music.permissions[permission]; }
const modes = [['off', '顺序播放', ListMusic], ['random', '随机续播', Shuffle], ['repeat-all', '队列循环', Repeat], ['repeat-one', '单曲循环', Repeat1]];
export function Cover({ room, track, big = false }) {
  const url = mediaUrl(room, 'cover', track?.cover);
  const [failed, setFailed] = useState('');
  return <div className={'music-cover' + (big ? ' music-cover-large' : '')}>{url && failed !== url
    ? <img src={url} alt={track?.album || '专辑封面'} onError={() => setFailed(url)} loading={big ? 'eager' : 'lazy'}/>
    : <Disc3 size={big ? 80 : 24} strokeWidth={1.2} aria-hidden="true"/>}</div>;
}
export function Player({ room, connected, player, action, containerRef }) {
  const { music } = room;
  const track = music.current;
  const [drag, setDrag] = useState(null);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  useEffect(() => setDrag(null), [music.version]);
  const can = key => connected && canControl(room, key);
  const position = drag ?? player.progress;
  function seek() { if (drag !== null) { void action('seek', { position: drag, version: music.version }); setDrag(null); } }
  const [, modeLabel, ModeIcon] = modes.find(([id]) => id === music.mode) ?? modes[0];
  const percent = value => Math.min(100, Math.max(0, value / (track?.duration || 1) * 100)) + '%';
  return <section ref={containerRef} className="music-player" aria-label="音乐播放器">
    <audio ref={player.audioRef} preload="auto" playsInline {...player.mediaEvents}/><audio ref={player.preloadRef} preload="auto" playsInline {...player.mediaEvents}/>
    <div className="music-now"><Cover room={room} track={track} big/><div className="music-now-info">
      <span className="music-kicker"><span className={'music-indicator' + (!music.paused && track ? ' playing' : '')}/>{music.filling ? '正在挑选下一首…' : track ? music.paused ? '已暂停' : '正在播放' : '等待点歌'}</span>
      <h2>{track?.title ?? '一起听点音乐'}</h2><p>{track ? track.artist + (track.album ? ' · ' + track.album : '') : '搜索你的曲库，添加第一首歌。'}</p>
      {track && <span className="music-requested">{track.requestedBy === '随机续播' ? '随机续播' : track.requestedBy + ' 点播'}</span>}
    </div></div>
    <div className="music-progress">
      <div className="music-progress-control">
        <div className="music-progress-rail" aria-hidden="true">
          {player.buffered.map(([start,end],i)=><span key={i} className="music-progress-buffer" style={{left:percent(start),width:percent(end-start)}}/>)}
          <span className="music-progress-played" style={{width:percent(position)}}/>
        </div>
        <input aria-label="播放进度" type="range" min={0} max={track?.duration || 1} step=".1" value={Math.min(position, track?.duration || 0)} disabled={!track || !can('seek')}
          onChange={e => setDrag(Number(e.target.value))} onPointerUp={seek} onBlur={seek} onKeyUp={e => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)) seek(); }}/>
      </div>
      <div><span>{formatTime(position)}</span><span>{formatTime(track?.duration)}</span></div>
    </div>
    <div className="music-transport">
      <label className={'music-mode'+(!can('mode')?' disabled':'')} title={'播放模式 · '+modeLabel}>
        <ModeIcon size={21}/><span>{modeLabel}</span><ChevronDown size={13} className="music-mode-chevron"/>
        <select aria-label="播放模式" disabled={!can('mode')} value={music.mode ?? 'off'} onChange={e => action('mode', { mode:e.target.value })}>{modes.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select>
      </label>
      <button type="button" className="music-control" aria-label="上一首" title="上一首" disabled={!can('skip') || !music.canPrevious} onClick={() => action('previous', { version: music.version })}><SkipBack size={23}/></button>
      <button type="button" className="music-play" aria-label={music.paused ? '播放歌曲' : '暂停歌曲'} disabled={!track || !can('play')} onClick={() => action(music.paused ? 'play' : 'pause', { version: music.version })}>{music.paused ? <Play size={27} fill="currentColor"/> : <Pause size={27} fill="currentColor"/>}</button>
      <button type="button" className="music-control" aria-label="下一首" title="下一首" disabled={!track || !can('skip')} onClick={() => action('next', { version: music.version })}><SkipForward size={23}/></button>
      <button type="button" className={'music-lyrics-toggle'+(lyricsOpen?' active':'')} aria-expanded={lyricsOpen} aria-label="歌词" onClick={()=>setLyricsOpen(open=>!open)} disabled={!track&&!lyricsOpen}><AudioLines size={21}/><span>歌词</span></button>
    </div>
    {lyricsOpen && <Lyrics {...{room,connected}} position={player.progress}/>}
    <div className="music-listen">
      <button className={'button ' + (player.listening ? 'button-outline' : 'button-primary')} type="button" disabled={!connected} onClick={player.toggle}><Headphones size={17}/>{player.localPaused ? '继续收听' : player.listening ? '停止收听' : '加入收听'}</button>
      <div className="music-volume"><button className="icon-button" aria-label={player.muted ? '取消音乐静音' : '音乐静音'} onClick={() => player.setMuted(!player.muted)}>{player.muted ? <VolumeX size={20}/> : <Volume2 size={20}/>}</button><input type="range" aria-label="音乐音量" min="0" max="1" step=".01" value={player.muted ? 0 : player.volume} onChange={e => { player.setMuted(false); player.setVolume(e.target.value); }}/></div>
    </div>
    {player.ducked && player.listening && <p className="music-duck-status"><Volume2 size={14}/> 正在为语音聊天降低音乐音量</p>}
    {music.notice && <div className="music-status" role="status">{music.notice}{can('mode') && <button type="button" className="text-button" onClick={() => action('mode',{mode:'random'})}>重试</button>}</div>}
    {player.status && <div className="music-status" role="status">{player.status}{player.status.includes('失败') || player.status.includes('不可用') ? <button type="button" className="text-button" onClick={player.retry}>重试</button> : null}</div>}
  </section>;
}
export function MiniPlayer({ room, connected, player, action, onExpand }) {
  const { music } = room, track = music.current;
  return <div className="music-mini" role="region" aria-label="迷你播放器">
    <div className="music-mini-progress" style={{width:Math.min(100, player.progress / (track?.duration || 1) * 100) + '%'}}/>
    <button type="button" className="music-mini-song" onClick={onExpand} aria-label="展开音乐播放器"><Cover room={room} track={track}/><span><strong>{track?.title || '等待点歌'}</strong><small>{player.listening ? player.localPaused ? '本机已暂停' : music.paused ? '已暂停' : track?.artist || '正在收听' : '尚未加入收听'}</small></span></button>
    {(!player.listening || player.localPaused) ? <button className="button button-small" disabled={!connected} onClick={player.toggle}><Headphones size={17}/> {player.localPaused?'继续':'收听'}</button> : <button className="icon-button music-mini-play" aria-label={music.paused ? '迷你播放器继续播放' : '迷你播放器暂停'} disabled={!connected || !track || !canControl(room,'play')} onClick={() => action(music.paused?'play':'pause',{version:music.version})}>{music.paused?<Play size={23} fill="currentColor"/>:<Pause size={23} fill="currentColor"/>}</button>}
    <button className="icon-button" aria-label="迷你播放器下一首" disabled={!connected || !track || !canControl(room,'skip')} onClick={() => action('next',{version:music.version})}><SkipForward size={23}/></button>
  </div>;
}
function TrackRow({ room, track, children, ...props }) {
  return <div className="music-track" {...props}><Cover room={room} track={track}/><div className="music-track-info"><strong title={track.title}>{track.title}</strong><span>{track.artist}{track.requestedBy ? ' · ' + track.requestedBy : track.album ? ' · ' + track.album : ''}</span></div>{children}</div>;
}
function MoreMenu({ title, children, visible }) {
  const ref = useRef(null), menuRef = useRef(null);
  const [position,setPosition] = useState(null);
  const open=visible&&!!position;
  useEffect(()=>{if(!visible)setPosition(null);},[visible]);
  function locate() {
    const box=ref.current?.getBoundingClientRect();
    if(!box||box.bottom<=0||box.top>=window.innerHeight)return null;
    const height=menuRef.current?.offsetHeight??190;
    return {right:Math.max(8,window.innerWidth-box.right),...(window.innerHeight-box.bottom<height+8&&box.top>height+8?{bottom:window.innerHeight-box.top+5}:{top:Math.max(8,Math.min(box.bottom+5,window.innerHeight-height-8))})};
  }
  useEffect(()=>{
    if(!open)return;
    const close=e=>{if(!ref.current?.contains(e.target)&&!menuRef.current?.contains(e.target))setPosition(null);};
    const escape=e=>{if(e.key==='Escape'){setPosition(null);ref.current?.focus();}};
    const reposition=()=>setPosition(locate());
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);
    window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
    reposition();
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);};
  },[open]);
  const root = ref.current?.closest('.room-scope-music-room');
  return <><button ref={ref} className="icon-button music-more" type="button" aria-label={title} title={title} aria-expanded={open} onClick={()=>setPosition(open?null:locate())}><Ellipsis size={22}/></button>{open&&root&&createPortal(<div ref={menuRef} className="music-more-menu" style={position} onClick={e=>{if(e.target.closest('button'))setPosition(null);}}>{children}</div>,root)}</>;
}
export function Queue({ room, connected, action, setTab, visible }) {
  const queue = room.music.queue, canReorder = connected && canControl(room,'reorder'), canRemove = connected && canControl(room,'remove');
  const [drag, setDrag] = useState(null);
  const moving = useRef(null), listRef = useRef(null);
  function startDrag(e, itemId) {
    if (!canReorder || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    moving.current = {itemId, targetId:null, to:null};
    setDrag({...moving.current});
  }
  function moveDrag(e) {
    if (!moving.current) return;
    const list = listRef.current;
    const bounds = list.getBoundingClientRect();
    if (e.clientY < bounds.top + 32) list.scrollTop -= 10;
    else if (e.clientY > bounds.bottom - 32) list.scrollTop += 10;
    const row = document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-queue-item]');
    if (!row || !list.contains(row) || row.dataset.queueItem === moving.current.itemId) {
      moving.current = {...moving.current,targetId:null,to:null};setDrag({...moving.current});return;
    }
    const box = row.getBoundingClientRect();
    moving.current = {...moving.current,targetId:row.dataset.queueItem,to:e.clientY < box.top+box.height/2?'before':'after'};
    setDrag({...moving.current});
  }
  function endDrag(commit) {
    const value = moving.current; moving.current = null; setDrag(null);
    if (commit && value?.targetId && canReorder) void action('reorder',value);
  }
  return <section className="music-panel" aria-label="播放队列"><div className="music-panel-header"><h2><ListMusic size={20}/> 播放队列 <span>{queue.length} 首</span></h2><button type="button" className="button button-small" disabled={!canControl(room,'add')} onClick={() => setTab('search')}><Plus size={17}/> 点歌</button></div>
    {!queue.length ? <div className="music-empty"><ListMusic size={30}/><strong>队列还是空的</strong><span>点几首喜欢的歌，轮流播放。</span></div> : <div ref={listRef} className="music-track-list music-queue-list">
      {queue.map((track, i) => <TrackRow key={track.itemId} {...{ room, track }} data-queue-item={track.itemId} className={'music-track music-queue-track'+(drag?.itemId===track.itemId?' dragging':'')+(drag?.targetId===track.itemId?' drop-'+drag.to:'')}><div className="music-queue-actions">
        {canReorder && <button className="music-drag icon-button" title="拖动调整顺序，更多菜单也可排序" aria-label={'拖动排序 '+track.title} onPointerDown={e=>startDrag(e,track.itemId)} onPointerMove={moveDrag} onPointerUp={()=>endDrag(true)} onPointerCancel={()=>endDrag(false)} onLostPointerCapture={()=>endDrag(false)}><GripVertical size={20}/></button>}
        {(canReorder || canRemove) && <MoreMenu title={'更多操作 '+track.title} visible={visible}>
          {canReorder && <><button disabled={i===0} onClick={() => action('reorder',{itemId:track.itemId,to:'top'})}><ArrowUpToLine size={16}/> 移到最前</button><button disabled={i===0} onClick={() => action('reorder',{itemId:track.itemId,to:'up'})}><ArrowUp size={16}/> 上移</button><button disabled={i===queue.length-1} onClick={() => action('reorder',{itemId:track.itemId,to:'down'})}><ArrowDown size={16}/> 下移</button></>}
          {canRemove && <button className="music-remove" onClick={()=>action('remove',{itemId:track.itemId})}><Trash2 size={16}/> 移除</button>}
        </MoreMenu>}
      </div></TrackRow>)}
    </div>}
  </section>;
}
const discoveries = [['random','随机推荐',Shuffle],['playlists','歌单',ListMusic],['artists','歌手',UserRound],['albums','专辑',Disc3]];
const trackKinds = new Set(['random','search','playlist','album']);
export function SearchPanel({ room, connected, action }) {
  const [query,setQuery] = useState('');
  const [route,setRoute] = useState(null);
  const [items,setItems] = useState([]);
  const [nextOffset,setNextOffset] = useState(null);
  const [busy,setBusy] = useState(false);
  const [adding,setAdding] = useState(false);
  const [selecting,setSelecting] = useState(false);
  const [selected,setSelected] = useState([]);
  const [error,setError] = useState('');
  const [feedback,setFeedback] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; },[]);
  const permitted = connected && canControl(room,'add'), canNext = permitted && canControl(room,'reorder');
  const isTracks = trackKinds.has(route?.kind);
  const queued = new Map(room.music.queue.map((track,index) => [track.id,{ track,index }]));
  const unavailable = id => id === room.music.current?.id || queued.has(id);
  const selectable = items.filter(item => !unavailable(item.id));
  const selectedIds = selected.filter(id => !unavailable(id));
  async function browse(dest, append = false) {
    if (busy || !permitted) return;
    setBusy(true); setError('');setFeedback('');
    try {
      const result = await request('music:browse', { kind:dest.kind, id:dest.id, query:dest.query, offset:append?nextOffset:0 });
      if (!mounted.current) return;
      const data=result.tracks??result.playlists??result.artists??result.albums??[];
      setItems(prev=>append?[...prev,...data]:data);setNextOffset(result.hasMore?result.nextOffset:null);
      if(!append){setRoute(dest);setSelecting(false);setSelected([]);}
    } catch(e) { if (mounted.current) setError(e.message); }
    finally { if (mounted.current) setBusy(false); }
  }
  async function add(name, payload, amount=1, message='') {
    if (adding || !permitted) return;
    setAdding(true);setFeedback('');
    try {
      if (await action(name,payload)) {setFeedback(message || (amount===1?'点播成功': '已加入未点播歌曲'));setSelecting(false);setSelected([]);}
    } finally {if(mounted.current)setAdding(false);}
  }
  function openItem(item) {
    const kind=route.kind==='playlists'?'playlist':route.kind==='artists'?'artist':'album';
    void browse({kind,id:item.id,label:item.name,parent:route});
  }
  return <section className="music-panel" aria-label="搜索点歌">
    <div className="music-panel-header"><h2><Search size={20}/> 点歌</h2></div>
    <form className="music-search" onSubmit={e => { e.preventDefault(); if(query.trim())void browse({kind:'search',query:query.trim(),label:'搜索结果'}); }}>
      <input aria-label="搜索歌曲、歌手或专辑" placeholder="歌曲、歌手或专辑" value={query} onChange={e => setQuery(e.target.value)} maxLength={120}/>
      <button className="button button-primary" disabled={!permitted || busy || !query.trim()}><Search size={17}/> 搜索</button>
    </form>
    <div className="music-discovery">{discoveries.map(([kind,label,Icon])=><button key={kind} className={'button button-small'+(route?.kind===kind?' active':'')} disabled={!permitted||busy} onClick={()=>browse({kind,label})}><Icon size={16}/>{label}</button>)}</div>
    {!canControl(room,'add') && <p className="music-status">房主暂未开放点歌。</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {feedback && <p className="music-feedback" role="status"><Check size={16}/>{feedback}</p>}
    {route && <div className="music-result-bar"><div className="music-result-label">{route.parent && <button className="icon-button" aria-label="返回上一级" disabled={busy} onClick={()=>browse(route.parent)}><ArrowLeft size={18}/></button>}<h3>{route.label}</h3></div>
      {isTracks && items.length>0 && <div className="music-batch-actions">
        {['playlist','album'].includes(route.kind) && !selecting && <button className="button button-small" disabled={!permitted||adding||busy||(!selectable.length&&nextOffset===null)} onClick={()=>add('addBatch',{[route.kind+'Id']:route.id},2)}><Plus size={15}/> 全部加入</button>}
        <button className="button button-small" disabled={!permitted||adding||busy} onClick={()=>{setSelecting(!selecting);setSelected([]);}}>{selecting?'取消':'多选'}</button>
      </div>}
    </div>}
    {selecting && <div className="music-selection"><label><input type="checkbox" disabled={!selectable.length||!permitted||adding} checked={selectable.length>0&&selectable.every(t=>selectedIds.includes(t.id))} onChange={e=>setSelected(e.target.checked?[...new Set([...selectedIds,...selectable.map(t=>t.id)])].slice(0,100):selectedIds.filter(id=>!selectable.some(t=>t.id===id)))}/> 选中 {selectedIds.length} 首</label><button className="button button-small" disabled={!selectedIds.length||adding||!permitted} onClick={()=>add('addBatch',{ids:selectedIds},selectedIds.length)}>加入队列</button>{canNext&&<button className="button button-small" disabled={!selectedIds.length||adding} onClick={()=>add('addBatch',{ids:selectedIds,position:'next'},selectedIds.length,'已优先加入未点播歌曲')}>优先加入</button>}</div>}
    {busy && !items.length && <div className="music-empty">正在加载…</div>}
    {!!items.length && <div className="music-track-list">
      {isTracks ? items.map((track,i)=>{
        const current = room.music.current?.id === track.id;
        const entry = queued.get(track.id);
        const used = current || !!entry;
        return <TrackRow key={track.id+':'+i} {...{room,track}}>{selecting?
          <input className="music-select-track" type="checkbox" aria-label={'选择 '+track.title} checked={selectedIds.includes(track.id)} disabled={used||!permitted||adding||selectedIds.length>=100&&!selectedIds.includes(track.id)} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,track.id])]:prev.filter(id=>id!==track.id))}/>:
          <><span className="music-duration">{formatTime(track.duration)}</span><div className="music-pick-actions">
            <button className={'music-pick-action music-pick'+(used?' picked':'')} type="button" aria-label={(current?'正在播放 ':entry?'已点播 ':'点播 ')+track.title} disabled={used||!permitted||adding||busy} onClick={()=>add('add',{id:track.id})}>{used?<Check size={15}/>:<Plus size={15}/>}<span>{current?'播放中':entry?'已点':'点播'}</span></button>
            {canNext&&<button className={'music-pick-action music-priority'+(entry?.index===0?' is-next':'')} type="button" aria-label={(current?'当前歌曲 ':entry?.index===0?'下一首 ':entry?'置顶 ':'优先点播 ')+track.title} title={entry?'移到队列最前':'点播并排在下一首，不打断当前播放'} disabled={current||entry?.index===0||adding||busy} onClick={()=>add(entry?'reorder':'add',entry?{itemId:entry.track.itemId,to:'top'}:{id:track.id,position:'next'},1,entry?'已置顶':'已优先点播')}><ArrowUpToLine size={15}/><span>{entry?.index===0?'下一首':entry?'置顶':'优先'}</span></button>}
          </div></>
        }</TrackRow>;
      }) : items.map((item,i)=><button key={item.id+':'+i} className="music-playlist" disabled={!permitted||busy} onClick={()=>openItem(item)}>{route.kind==='playlists'?<ListMusic size={23}/>:route.kind==='artists'?<UserRound size={23}/>:<Cover room={room} track={item}/>}<div><strong>{item.name}</strong>{item.artist&&<small>{item.artist}</small>}</div><span>{item.count} {route.kind==='artists'?'张专辑':'首'}</span><ChevronRight size={16}/></button>)}
    </div>}
    {nextOffset!==null && <button className="button button-small music-load-more" disabled={!permitted||busy} onClick={()=>browse(route,true)}>{busy?'加载中…':'加载更多'}</button>}
    {!busy && !items.length && <div className="music-empty"><Music2 size={30}/><strong>{route?'没有找到内容':'从你的音乐库点歌'}</strong><span>{route?'试试其他关键词或歌单。':'也可以随机挑选歌曲。'}</span></div>}
  </section>;
}
