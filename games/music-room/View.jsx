import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpToLine, Disc3, Headphones, ListMusic, Music2, Pause, Play, Plus, Search, Shuffle, SkipBack, SkipForward, Trash2, Volume2, VolumeX } from 'lucide-react';
import { request } from '../../src/socket.js';
import { mediaUrl } from './useMusic.js';

const formatTime = seconds => {
  const value = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
};
export function canControl(room, permission) { return room.selfId === room.hostId || room.music.permissions[permission]; }
export function Cover({ room, track, big = false }) {
  const url = mediaUrl(room, 'cover', track?.cover);
  const [failed, setFailed] = useState('');
  return <div className={'music-cover' + (big ? ' music-cover-large' : '')}>{url && failed !== url
    ? <img src={url} alt={track?.album || '专辑封面'} onError={() => setFailed(url)} loading={big ? 'eager' : 'lazy'}/>
    : <Disc3 size={big ? 80 : 24} strokeWidth={1.2} aria-hidden="true"/>}</div>;
}
export function Player({ room, connected, player, action }) {
  const { music } = room;
  const track = music.current;
  const [drag, setDrag] = useState(null);
  useEffect(() => setDrag(null), [music.version]);
  const can = key => connected && canControl(room, key);
  const position = drag ?? player.progress;
  function seek() { if (drag !== null) { void action('seek', { position: drag, version: music.version }); setDrag(null); } }
  return <section className="music-player" aria-label="音乐播放器">
    <audio ref={player.audioRef} preload="metadata" playsInline {...player.mediaEvents} />
    <div className="music-now"><Cover room={room} track={track} big/><div className="music-now-info">
      <span className="music-kicker"><span className={'music-indicator' + (!music.paused && track ? ' playing' : '')}/>{track ? music.paused ? '已暂停' : '正在播放' : '等待点歌'}</span>
      <h2>{track?.title ?? '一起听点音乐'}</h2><p>{track ? track.artist + (track.album ? ' · ' + track.album : '') : '搜索你的曲库，添加第一首歌。'}</p>
      {track && <span className="music-requested">{track.requestedBy} 点播</span>}
    </div></div>
    <div className="music-progress">
      <input aria-label="播放进度" type="range" min={0} max={track?.duration || 1} step=".1" value={Math.min(position, track?.duration || 0)} disabled={!track || !can('seek')}
        style={{ '--progress': ((position / (track?.duration || 1)) * 100) + '%' }}
        onChange={e => setDrag(Number(e.target.value))} onPointerUp={seek} onBlur={seek} onKeyUp={e => { if (['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) seek(); }}/>
      <div><span>{formatTime(position)}</span><span>{formatTime(track?.duration)}</span></div>
    </div>
    <div className="music-transport">
      <button type="button" className="music-control" aria-label="上一首" title="上一首" disabled={!can('skip') || !music.canPrevious} onClick={() => action('previous', { version: music.version })}><SkipBack size={24}/></button>
      <button type="button" className="music-play" aria-label={music.paused ? '播放歌曲' : '暂停歌曲'} disabled={!track || !can('play')} onClick={() => action(music.paused ? 'play' : 'pause', { version: music.version })}>{music.paused ? <Play size={28} fill="currentColor"/> : <Pause size={28} fill="currentColor"/>}</button>
      <button type="button" className="music-control" aria-label="下一首" title="下一首" disabled={!track || !can('skip')} onClick={() => action('next', { version: music.version })}><SkipForward size={24}/></button>
    </div>
    <div className="music-listen">
      <button className={'button ' + (player.listening ? 'button-outline' : 'button-primary')} type="button" disabled={!connected} onClick={player.toggle}><Headphones size={17}/>{player.listening ? '停止收听' : '加入收听'}</button>
      <div className="music-volume"><button className="icon-button" aria-label={player.muted ? '取消音乐静音' : '音乐静音'} onClick={() => player.setMuted(!player.muted)}>{player.muted ? <VolumeX size={20}/> : <Volume2 size={20}/>}</button><input type="range" aria-label="音乐音量" min="0" max="1" step=".01" value={player.muted ? 0 : player.volume} onChange={e => { player.setMuted(false); player.setVolume(e.target.value); }}/></div>
    </div>
    {player.status && <div className="music-status" role="status">{player.status}{player.status.includes('失败') || player.status.includes('不可用') ? <button type="button" className="text-button" onClick={player.retry}>重试</button> : null}</div>}
  </section>;
}
function TrackRow({ room, track, children }) {
  return <div className="music-track"><Cover room={room} track={track}/><div className="music-track-info"><strong title={track.title}>{track.title}</strong><span>{track.artist}{track.requestedBy ? ' · ' + track.requestedBy : track.album ? ' · ' + track.album : ''}</span></div>{children}</div>;
}
export function Queue({ room, connected, action, setTab }) {
  const queue = room.music.queue;
  return <section className="music-panel" aria-label="播放队列"><div className="music-panel-header"><h2><ListMusic size={20}/> 播放队列 <span>{queue.length}</span></h2><button type="button" className="button button-small" disabled={!canControl(room,'add')} onClick={() => setTab('search')}><Plus size={17}/> 点歌</button></div>
    {!queue.length ? <div className="music-empty"><ListMusic size={30}/><strong>队列还是空的</strong><span>点几首喜欢的歌，轮流播放。</span></div> : <div className="music-track-list">
      {queue.map((track, i) => <TrackRow key={track.itemId} {...{ room, track }}><div className="music-track-actions">
        <button className="icon-button" title="移到最前" aria-label={'置顶 ' + track.title} disabled={!connected || !canControl(room,'reorder') || i === 0} onClick={() => action('reorder',{ itemId:track.itemId,to:'top' })}><ArrowUpToLine size={17}/></button>
        <button className="icon-button" title="上移" aria-label={'上移 ' + track.title} disabled={!connected || !canControl(room,'reorder') || i === 0} onClick={() => action('reorder',{ itemId:track.itemId,to:'up' })}><ArrowUp size={17}/></button>
        <button className="icon-button" title="下移" aria-label={'下移 ' + track.title} disabled={!connected || !canControl(room,'reorder') || i === queue.length-1} onClick={() => action('reorder',{ itemId:track.itemId,to:'down' })}><ArrowDown size={17}/></button>
        <button className="icon-button" title="移除" aria-label={'移除 ' + track.title} disabled={!connected || !canControl(room,'remove')} onClick={() => action('remove',{ itemId:track.itemId })}><Trash2 size={17}/></button>
      </div></TrackRow>)}
    </div>}
  </section>;
}

export function SearchPanel({ room, connected, action }) {
  const [query,setQuery] = useState('');
  const [tracks,setTracks] = useState([]);
  const [playlists,setPlaylists] = useState(null);
  const [heading,setHeading] = useState('');
  const [busy,setBusy] = useState(false);
  const [adding,setAdding] = useState('');
  const [error,setError] = useState('');
  const [searched,setSearched] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; },[]);
  async function browse(kind, id, name) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await request('music:browse', { kind, id, query });
      if (!mounted.current) return;
      setTracks(result.tracks ?? []);setPlaylists(result.playlists ?? null);setSearched(true);
      setHeading(kind === 'random' ? '随机推荐' : kind === 'playlists' ? '曲库歌单' : kind === 'playlist' ? name : '搜索结果');
    } catch(e) { if (mounted.current) setError(e.message); }
    finally { if (mounted.current) setBusy(false); }
  }
  const permitted = connected && canControl(room, 'add');
  return <section className="music-panel" aria-label="搜索点歌">
    <div className="music-panel-header"><h2><Search size={20}/> 点歌</h2></div>
    <form className="music-search" onSubmit={e => { e.preventDefault(); void browse('search'); }}>
      <input aria-label="搜索歌曲、歌手或专辑" placeholder="歌曲、歌手或专辑" value={query} onChange={e => setQuery(e.target.value)} maxLength={120}/>
      <button className="button button-primary" disabled={!permitted || busy || !query.trim()}><Search size={17}/> 搜索</button>
    </form>
    <div className="music-discovery"><button className="button button-small" disabled={!permitted || busy} onClick={() => browse('random')}><Shuffle size={16}/> 随机推荐</button><button className="button button-small" disabled={!permitted || busy} onClick={() => browse('playlists')}><ListMusic size={16}/> 曲库歌单</button></div>
    {!canControl(room,'add') && <p className="music-status">房主暂未开放点歌。</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {busy && <div className="music-empty">正在加载…</div>}
    {!busy && heading && <h3 className="music-results-heading">{heading}</h3>}
    {!busy && playlists && <div className="music-track-list">{playlists.map(p => <button key={p.id} className="music-playlist" disabled={!permitted} onClick={() => browse('playlist',p.id,p.name)}><ListMusic size={23}/><strong>{p.name}</strong><span>{p.count} 首</span></button>)}</div>}
    {!busy && !playlists && tracks.length > 0 && <div className="music-track-list">{tracks.map(track => <TrackRow key={track.id} {...{room,track}}><span className="music-duration">{formatTime(track.duration)}</span><button className="button button-small" type="button" aria-label={'点播 ' + track.title} disabled={!permitted || !!adding} onClick={async () => {setAdding(track.id);await action('add',{id:track.id});setAdding('');}}><Plus size={17}/>{adding === track.id ? '添加中' : '点播'}</button></TrackRow>)}</div>}
    {!busy && (playlists ? !playlists.length : !tracks.length) && <div className="music-empty"><Music2 size={30}/><strong>{searched ? '没有找到歌曲' : '从你的音乐库点歌'}</strong><span>{searched ? '试试其他关键词或歌单。' : '也可以随机挑选歌曲。'}</span></div>}
  </section>;
}
