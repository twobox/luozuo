import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../src/socket.js';
import { bufferedAhead, bufferedRanges, driftCorrection, nextPreloadId } from './playback.js';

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
  const preloadRef = useRef(null);
  const activeAudio = useRef(null);
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const local = useRef({ volume, muted, ducked });
  local.current = { volume, muted, ducked };
  const [media, setMedia] = useState({ position: null, ranges: [], url: '' });
  const lastVersion = useRef(-1);
  const lastSeek = useRef(0);
  const largeSince = useRef(0);
  const waiting = useRef(false);
  const playPending = useRef(null);
  const source = useRef('');
  const preloadSource = useRef('');
  const preloadFailed = useRef('');
  const offlineSince = useRef(0);
  const retryCount = useRef(0);
  const retryUrl = useRef('');
  const [time, setTime] = useState(Date.now());
  const getAudio = () => activeAudio.current ?? audioRef.current;

  function setLocalVolume(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    setVolume(v);
    try { localStorage.setItem(volumeKey, String(v)); } catch { /* storage unavailable */ }
  }
  useEffect(() => {
    const audio = getAudio();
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

  function release(audio) {
    if (!audio) return;
    audio.pause();
    if (audio.hasAttribute('src')) { audio.removeAttribute('src'); audio.load(); }
    audio.playbackRate = 1;
  }
  function clearPreload() {
    const standby = getAudio() === audioRef.current ? preloadRef.current : audioRef.current;
    release(standby);
    preloadSource.current = '';
  }
  function configure(audio) {
    const prefs = local.current;
    audio.volume = musicGain(prefs.volume, prefs.ducked);
    audio.muted = prefs.muted;
    audio.playbackRate = 1;
    audio.preservesPitch = true;
  }
  function resetSync() {
    lastVersion.current = -1; lastSeek.current = 0; largeSince.current = 0;
    waiting.current = false; playPending.current = null;
  }
  function loadSource(url, allowPreload = true) {
    const old = getAudio();
    const standby = old === audioRef.current ? preloadRef.current : audioRef.current;
    let audio = old;
    if (allowPreload && standby && preloadSource.current === url && !standby.error && standby.readyState >= 1) {
      // Reuse the element that actually holds the buffered bytes; changing src
      // on the old element would throw those bytes away with no-store responses.
      audio = standby;
    }
    activeAudio.current = audio;
    source.current = url;
    resetSync();
    if (audio !== old) release(old);
    else {
      release(standby);
      audio.src = url;
    }
    preloadSource.current = ''; preloadFailed.current = '';
    configure(audio);
    setStatus('正在加载音乐…');
    return audio;
  }

  const synchronize = useCallback(() => {
    let audio = getAudio();
    const current = snapshot.current;
    const music = current.music;
    if (!audio || !activeRef.current) return;
    // Keep consuming already buffered audio on a brief signaling disconnect.
    // Do not issue new media requests or seek against a stale room snapshot.
    if (!connectedRef.current) {
      audio.playbackRate = 1;
      if (offlineSince.current && Date.now() - offlineSince.current >= 5000) audio.pause();
      return;
    }
    if (!music.current) {
      source.current = ''; release(audio); clearPreload(); resetSync(); setStatus(''); return;
    }
    const url = mediaUrl(current, 'stream', music.current.id);
    if (retryUrl.current !== url) { retryUrl.current = url; retryCount.current = 0; }
    if (source.current !== url) audio = loadSource(url);
    const desired = musicPosition(music, Date.now() + offset.current);
    const now = Date.now();
    const ranges = bufferedRanges(audio, music.current.duration);
    const drift = desired - audio.currentTime;
    const explicit = lastVersion.current !== music.version;

    // Only a new server playback command/source sets a pending immediate seek.
    // Metadata/canplay and timer events must never force a new seek by themselves.
    if (explicit && audio.readyState >= 1 && !audio.seeking) {
      try {
        if (Math.abs(drift) > .25 || audio.ended) { audio.currentTime = desired; lastSeek.current = now; }
        lastVersion.current = music.version; largeSince.current = 0;
      } catch { /* metadata may be available before a seek is possible */ }
    } else if (!explicit && !music.paused) {
      const solo = current.members?.filter(m => m.online && !m.bot).length <= 1;
      const ready = audio.readyState >= 3 && !audio.paused && !audio.seeking && !waiting.current;
      if (!ready || Math.abs(drift) < (solo ? 8 : 3)) largeSince.current = 0;
      else if (!largeSince.current) largeSince.current = now;
      const correction = driftCorrection({
        drift, solo, ready, targetBuffered: bufferedAhead(ranges, desired) >= Math.min(1, Math.max(.1, music.current.duration - desired)),
        largeFor: largeSince.current ? now - largeSince.current : 0, sinceSeek: now - lastSeek.current,
      });
      if (correction.seek) {
        try { audio.currentTime = desired; lastSeek.current = now; largeSince.current = 0; }
        catch { /* continue playback rather than retrying immediately */ largeSince.current = now; }
      }
      if (Math.abs(audio.playbackRate - correction.rate) > .005) audio.playbackRate = correction.rate;
    }
    if (music.paused) {
      audio.pause(); audio.playbackRate = 1; clearPreload(); setStatus(''); return;
    }
    if (audio.error) return;
    if (audio.paused && !audio.ended && !playPending.current) {
      const pending = { audio, url };
      playPending.current = pending;
      Promise.resolve(audio.play()).catch(error => {
        if (playPending.current !== pending || !activeRef.current || source.current !== url || snapshot.current.music.paused) return;
        if (error.name === 'NotAllowedError' && audio !== audioRef.current) {
          // Some mobile browsers allow autoplay only on the element activated
          // by the original click. Fall back to that element for this song.
          activeAudio.current = audioRef.current; release(audio);
          loadSource(url, false); synchronize(); return;
        }
        if (error.name === 'NotAllowedError') {
          activeRef.current = false; setListening(false); release(audio); clearPreload(); source.current = '';
          setStatus('浏览器需要点击加入收听后才能播放。');
        } else if (error.name !== 'AbortError') setStatus('音频暂不可用，请重试收听。');
      }).finally(() => { if (playPending.current === pending) playPending.current = null; });
    }
    if (!audio.seeking && audio.readyState >= 3 && !audio.paused && !waiting.current) setStatus('');
    const expectedNext = mediaUrl(current, 'stream', music.queue?.[0]?.id);
    const next = nextPreloadId(music, desired, bufferedAhead(ranges, audio.currentTime), !!navigator.connection?.saveData,
      !!expectedNext && expectedNext === preloadSource.current);
    const nextUrl = next ? mediaUrl(current, 'stream', next) : '';
    const standby = audio === audioRef.current ? preloadRef.current : audioRef.current;
    if (nextUrl !== preloadSource.current) {
      clearPreload();
      if (standby && nextUrl && preloadFailed.current !== nextUrl) {
        preloadSource.current = nextUrl;
        standby.preload = 'auto'; standby.src = nextUrl;
      }
    }
  }, []);

  function report() {
    const audio = getAudio();
    const room = snapshot.current;
    const url = mediaUrl(room, 'stream', room.music.current?.id);
    if (activeRef.current && audio && source.current === url && url && audio.readyState >= 1 && lastVersion.current === room.music.version) {
      setMedia({ position: audio.currentTime, ranges: bufferedRanges(audio, room.music.current.duration), url });
    } else setMedia({ position: null, ranges: [], url: '' });
  }
  function toggle() {
    const audio = getAudio();
    if (!audio) return;
    if (activeRef.current) {
      activeRef.current = false; setListening(false); source.current = ''; setStatus('');
      release(audio); clearPreload(); resetSync(); report(); return;
    }
    activeAudio.current = audioRef.current;
    activeRef.current = true; setListening(true); setStatus(''); retryCount.current = 0;
    synchronize();
  }
  function retry() {
    activeRef.current = true; setListening(true);
    retryCount.current = 0; source.current = ''; release(getAudio()); clearPreload(); resetSync();
    synchronize();
  }
  useEffect(() => {
    if (!connected) {
      offlineSince.current = Date.now();
      clearPreload();
      setStatus(activeRef.current ? (snapshot.current.music.paused ? '网络重连中，恢复后自动同步' : '网络重连中，缓冲的音乐将继续播放') : '');
      return;
    }
    // Recover a request interrupted by the disconnect, but retain a healthy
    // audio element and its buffer when the server kept the same media key.
    if (offlineSince.current) {
      offlineSince.current = 0;
      if (getAudio()?.error && activeRef.current) { source.current = ''; resetSync(); }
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
    const clock = setInterval(sample, 15000);
    const resume = () => { if (!document.hidden) { void sample(); synchronize(); } };
    document.addEventListener('visibilitychange', resume);
    return () => { disposed = true; clearInterval(clock); document.removeEventListener('visibilitychange', resume); };
  }, [connected, synchronize]);
  useEffect(() => {
    const timer = setInterval(() => { setTime(Date.now()); synchronize(); report(); }, 500);
    return () => clearInterval(timer);
  }, [synchronize]);
  useEffect(() => { synchronize(); report(); }, [room.music.version, room.musicAccess, connected, synchronize]);
  useEffect(() => {
    // React clears DOM refs before passive unmount cleanup. Capture both nodes
    // now so buffered detached audio cannot keep playing after leaving a room.
    const primary = audioRef.current, standby = preloadRef.current;
    return () => {
      activeRef.current = false; source.current = ''; release(primary); release(standby); resetSync();
    };
  }, []);
  const isActive = event => activeRef.current && event.currentTarget === getAudio() && !!source.current;
  const relevantMedia = media.url === mediaUrl(room, 'stream', room.music.current?.id);
  const progress = listening && relevantMedia && media.position !== null
    ? Math.min(room.music.current?.duration ?? 0, media.position)
    : musicPosition(room.music, time + offset.current);
  return {
    audioRef, preloadRef, listening, toggle, retry, status, volume, setVolume: setLocalVolume, muted, setMuted, autoDuck, setAutoDuck, ducked,
    progress, buffered: listening && relevantMedia ? media.ranges : [],
    mediaEvents: {
      onLoadedMetadata: e => { if (isActive(e)) { synchronize(); report(); } },
      onCanPlay: e => { if (isActive(e)) { waiting.current = false; synchronize(); report(); } },
      onPlaying: e => { if (isActive(e)) { waiting.current = false; setStatus(''); } },
      onWaiting: e => { if (isActive(e)) { waiting.current = true; largeSince.current = 0; e.currentTarget.playbackRate = 1; setStatus('正在缓冲…'); clearPreload(); } },
      onError: e => {
        if (!isActive(e)) { if (preloadSource.current) preloadFailed.current = preloadSource.current; return; }
        if (!connectedRef.current) return;
        if (e.currentTarget.error?.code === 2 && retryCount.current < 1) {
          retryCount.current++; source.current = ''; resetSync();
          synchronize(); return;
        }
        setStatus('歌曲加载失败，请重试收听。');
      },
    },
  };
}
