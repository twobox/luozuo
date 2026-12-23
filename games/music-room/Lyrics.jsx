import { useEffect, useRef, useState } from 'react';
import { AudioLines, LoaderCircle } from 'lucide-react';
import { request } from '../../src/socket.js';

import { currentLyricIndex } from './playback.js';

export function Lyrics({ room, connected, position }) {
  const id = room.music.current?.id;
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const scroll = useRef(null);
  const activeLine = useRef(null);
  const key = id ? room.musicAccess + ':' + id : '';
  useEffect(() => {
    if (!id || !connected) return;
    let stale = false;
    request('music:lyrics', { id }).then(response => {
      if (!stale) setResult({ key, lyrics: response.lyrics });
    }).catch(error => {
      if (!stale) setResult({ key, error: error.message || '歌词加载失败' });
    });
    return () => { stale = true; };
  }, [key, id, connected, retry]);
  const current = result?.key === key ? result : null;
  const lyrics = current?.lyrics;
  const index = lyrics?.synced ? currentLyricIndex(lyrics.lines, position) : -1;
  useEffect(() => {
    const container = scroll.current, line = activeLine.current;
    if (!container) return;
    if (!line) { container.scrollTop = 0; return; }
    // Scroll just the lyrics panel, never the surrounding room (especially on mobile).
    container.scrollTo({ top: line.offsetTop - container.clientHeight / 2 + line.offsetHeight / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [index, key]);
  return <section className="music-lyrics" aria-label="歌曲歌词">
    {lyrics ? <>
      <div className="music-lyrics-type"><AudioLines size={15}/>{lyrics.synced ? '同步歌词' : '歌词 · 暂无时间轴'}</div>
      <div className={'music-lyrics-scroll'+(lyrics.synced?' synced':'')} ref={scroll} tabIndex={0} aria-label="歌词内容">
        {lyrics.lines.map((line, i) => <p key={i} className={i === index ? 'current' : ''} ref={i === index ? activeLine : null} aria-current={i === index ? 'true' : undefined}>{line.text}</p>)}
      </div>
    </> : <div className="music-lyrics-empty" role="status">
      {!id ? '播放歌曲后显示歌词' : !connected ? '网络重连中…' : !current ? <><LoaderCircle size={18} className="music-lyrics-loading"/> 正在加载歌词…</> : current.error ? <><span>{current.error}</span><button type="button" className="text-button" onClick={() => { setResult(null); setRetry(n => n + 1); }}>重试</button></> : '这首歌暂时没有歌词'}
    </div>}
  </section>;
}
