import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../src/socket.js';

const volumeKey = 'luozuo.music-volume';
const duckKey = 'luozuo.music-auto-duck';
function initialDuck() { try { return localStorage.getItem(duckKey) !== 'false'; } catch { return true; } }
function initialVolume() {
  try { const value = localStorage.getItem(volumeKey); return value === null ? .65 : Math.max(0, Math.min(1, Number(value) || 0)); }
  catch { return .65; }
}
export function mediaUrl(room, kind, id) {
  if (!id || !room.musicAccess) return '';
  return '/api/music/' + room.code + '/' + kind + '?' + new URLSearchParams({ id, key: room.musicAccess });
}
export function musicPosition(music, serverNow) {
  return Math.max(0, Math.min(music.current?.duration ?? 0, music.position + (music.paused ? 0 : Math.max(0, serverNow - music.at) / 1000)));
}

export function musicGain(volume, ducked) {
  return Math.max(0, Math.min(1, volume)) * (ducked ? .32 : 1);
}
export function interpolateVolume(initial, target, elapsed, duration) {
  const ratio = Math.max(0, Math.min(1, elapsed / duration));
  return Math.max(0, Math.min(1, initial + (target - initial) * ratio));
}
export function useMusic(room, connected, voice) {
  const audioRef = useRef(null);
  const offset = useRef(room.music.serverNow - Date.now());
  const bestClock = useRef(Infinity);
  const snapshot = useRef(room);
  snapshot.current = room;
  const activeRef = useRef(false);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState('');
  const [volume, setVolume] = useState(initialVolume);
  const [muted, setMuted] = useState(false);
  const [autoDuck, setAutoDuckState] = useState(initialDuck);
  const [ducked, setDucked] = useState(false);
  const speaking = !!voice?.enabled && !!voice?.speaking;
  function setAutoDuck(value) {
    setAutoDuckState(value);
    try { localStorage.setItem(duckKey,String(value)); } catch { /* local storage unavailable */ }
  }
  useEffect(() => {
    if (!autoDuck || !voice?.enabled) { setDucked(false); return; }
    if (speaking) { setDucked(true); return; }
    const timer = setTimeout(() => setDucked(false), 450);
    return () => clearTimeout(timer);
  }, [autoDuck, voice?.enabled, speaking]);
  const [time, setTime] = useState(Date.now());
  const lastVersion = useRef(-1);
  const lastSeek = useRef(0);
  const playPending = useRef(false);
  const source = useRef('');
  const target = () => musicPosition(snapshot.current.music, Date.now() + offset.current);

  function setLocalVolume(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    setVolume(v);
    try { localStorage.setItem(volumeKey, String(v)); } catch { /* storage unavailable */ }
  }
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = muted;
    const target = musicGain(volume, ducked), initial = audio.volume;
    if (document.hidden) { audio.volume = target; return; }
    const duration = ducked ? 160 : 280;
    const start = performance.now();
    let frame;
    function ramp(now) {
      audio.volume = interpolateVolume(initial, target, now - start, duration);
      if (now - start < duration) frame = requestAnimationFrame(ramp);
    }
    // The absolute music volume stays local; never modify room playback or the user's saved setting.
    audio.volume = initial;
    frame = requestAnimationFrame(ramp);
    return () => cancelAnimationFrame(frame);
  }, [volume, muted, ducked]);

  const synchronize = useCallback((force = false) => {
    const audio = audioRef.current;
    const current = snapshot.current;
    const music = current.music;
    if (!audio || !activeRef.current) return;
    if (!music.current) {
      audio.pause();
      if (source.current) { audio.removeAttribute('src'); audio.load(); source.current = ''; }
      setStatus(''); return;
    }
    const url = mediaUrl(current, 'stream', music.current.id);
    if (source.current !== url) {
      source.current = url; audio.src = url; lastVersion.current = -1; lastSeek.current = 0;
      setStatus('正在加载音乐…');
    }
    const desired = musicPosition(music, Date.now() + offset.current);
    const changed = lastVersion.current !== music.version;
    // Wait for metadata; browsers need a seekable range before changing currentTime.
    if (audio.readyState >= 1 && (force || changed || Math.abs(audio.currentTime - desired) > 1.2) && !audio.seeking && Date.now() - lastSeek.current > 350) {
      try {
        audio.currentTime = desired;
        lastSeek.current = Date.now();
        lastVersion.current = music.version;
      } catch { setStatus('正在等待音频缓冲…'); }
    }
    if (music.paused) { audio.pause(); setStatus(''); return; }
    if (audio.paused && !playPending.current) {
      playPending.current = true;
      const promise = audio.play();
      Promise.resolve(promise).catch(error => {
        if (!activeRef.current || source.current !== url || snapshot.current.music.paused) return;
        if (error.name === 'NotAllowedError') {
          activeRef.current = false; setListening(false);
          setStatus('浏览器需要点击加入收听后才能播放。');
        } else if (error.name !== 'AbortError') setStatus('音频暂不可用，请重试收听。');
      }).finally(() => { playPending.current = false; });
    }
    if (audio.readyState >= 2 && !audio.paused && !audio.seeking) {
      const drift = Math.abs(audio.currentTime - desired);
      setStatus(drift > 3 ? '正在同步播放进度…' : '');
    }
  }, []);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (activeRef.current) {
      activeRef.current = false; setListening(false); audio.pause();
      audio.removeAttribute('src'); audio.load(); source.current = ''; setStatus('');
      return;
    }
    activeRef.current = true; setListening(true); setStatus('');
    // Direct user gesture is retained for mobile autoplay policies.
    synchronize(true);
  }
  function retry() {
    const audio = audioRef.current;
    if (!audio) return;
    source.current = ''; audio.removeAttribute('src'); audio.load();
    activeRef.current = true; setListening(true); synchronize(true);
  }
  useEffect(() => {
    if (!connected) {
      audioRef.current?.pause();
      setStatus('网络重连中，恢复后自动同步');
      return;
    }
    let disposed = false;
    bestClock.current = Infinity;
    async function sample() {
      const start = Date.now();
      try {
        const result = await request('music:clock');
        const elapsed = Date.now() - start;
        if (!disposed && elapsed < bestClock.current + 40) {
          bestClock.current = Math.min(bestClock.current, elapsed);
          offset.current = result.serverNow - (start + elapsed / 2);
        }
      } catch { /* retain last known offset */ }
    }
    void sample();
    const timer = setInterval(() => { setTime(Date.now()); synchronize(); }, 500);
    const clock = setInterval(sample, 15000);
    const resume = () => { if (!document.hidden) { void sample(); synchronize(true); } };
    document.addEventListener('visibilitychange', resume);
    return () => { disposed = true; clearInterval(timer); clearInterval(clock); document.removeEventListener('visibilitychange', resume); };
  }, [connected, synchronize]);
  useEffect(() => { if (connected) synchronize(true); }, [room.music.version, room.musicAccess, connected, synchronize]);
  useEffect(() => () => { activeRef.current = false; audioRef.current?.pause(); }, []);
  return {
    audioRef, listening, toggle, retry, status, volume, setVolume: setLocalVolume, muted, setMuted, autoDuck, setAutoDuck, ducked,
    progress: musicPosition(room.music, time + offset.current),
    mediaEvents: {
      onLoadedMetadata: () => synchronize(true),
      onCanPlay: () => synchronize(true),
      onWaiting: () => { if (activeRef.current) setStatus('正在缓冲…'); },
      onError: () => { if (activeRef.current) setStatus('歌曲加载失败，请重试收听。'); },
    },
  };
}
