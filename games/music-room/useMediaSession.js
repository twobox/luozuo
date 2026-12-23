import { useEffect, useRef } from 'react';
import { mediaUrl } from './useMusic.js';

function can(room, permission) {
  return room.hostId === room.selfId || room.music.permissions[permission];
}

// OS pause/play operate on local listening when the room is playing. Explicit
// track or seek commands remain shared operations and honor room permissions.
export function useMusicMediaSession(room, connected, player, voice, action) {
  const latest = useRef(null);
  latest.current = { room, connected, player, action };
  const listening = player.listening;
  const track = room.music.current;
  const cover = mediaUrl(room, 'cover', track?.cover);
  const allowedSkip = connected && can(room, 'skip');
  const allowedSeek = connected && can(room, 'seek');

  useEffect(() => {
    if (!listening || !navigator.audioSession) return;
    // Feature detection: only set a declared mode on supporting browsers.
    const audioSession = navigator.audioSession;
    const previous = audioSession.type;
    const type = voice?.enabled || voice?.busy ? 'play-and-record' : 'playback';
    try { audioSession.type = type; } catch { return; }
    return () => {
      try { if (audioSession.type === type) audioSession.type = previous; } catch { /* optional API */ }
    };
  }, [listening, voice?.enabled, voice?.busy]);

  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || !listening) return;
    function shared(name, extra = {}) {
      const { room, connected, action } = latest.current;
      if (!connected || !room.music.current) return;
      const permission = name === 'seek' ? 'seek' : name === 'play' ? 'play' : 'skip';
      if (can(room, permission)) void action(name, { ...extra, version: room.music.version });
    }
    function play() {
      const { room, player } = latest.current;
      player.resumeLocal();
      if (room.music.paused) shared('play');
    }
    const localPause = () => latest.current.player.pauseLocal();
    const localStop = () => latest.current.player.stopListening();
    const seek = details => shared('seek', { position: details.seekTime });
    const jump = direction => details => {
      const { player } = latest.current;
      shared('seek', { position: player.getPosition() + direction * (details.seekOffset ?? 10) });
    };
    const handlers = {
      play, pause: localPause, stop: localStop,
      previoustrack: allowedSkip && room.music.canPrevious ? () => shared('previous') : null,
      nexttrack: allowedSkip && track ? () => shared('next') : null,
      seekto: allowedSeek ? seek : null,
      seekbackward: allowedSeek ? jump(-1) : null,
      seekforward: allowedSeek ? jump(1) : null,
    };
    for (const [name, handler] of Object.entries(handlers)) {
      try { session.setActionHandler(name, handler); } catch { /* not supported on this browser */ }
    }
    return () => {
      for (const name of Object.keys(handlers)) {
        try { session.setActionHandler(name, null); } catch { /* optional action */ }
      }
    };
  }, [listening, allowedSkip, allowedSeek, room.music.canPrevious, !!track]);

  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || !listening || !track || typeof MediaMetadata === 'undefined') return;
    let disposed = false;
    let objectUrl;
    const metadata = { title: track.title, artist: track.artist, album: track.album || '落座音乐房' };
    try { session.metadata = new MediaMetadata(metadata); } catch { /* optional API */ }
    // Use local artwork bytes instead of putting the room's private media
    // access key into OS-level metadata. Artwork is optional on unsupported OSes.
    const controller = new AbortController();
    if (cover) void fetch(cover, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('cover unavailable');
      return response.blob();
    }).then(blob => {
      if (disposed || !blob.type.startsWith('image/')) return;
      objectUrl = URL.createObjectURL(blob);
      session.metadata = new MediaMetadata({ ...metadata, artwork: [{ src: objectUrl, type: blob.type }] });
    }).catch(() => {});
    return () => {
      disposed = true; controller.abort();
      try { session.metadata = null; } catch { /* optional API */ }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [listening, track?.id, track?.title, track?.artist, track?.album, cover]);

  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session) return;
    const playing = listening && !!track && player.mediaPlaying && !room.music.paused && !player.localPaused;
    try { session.playbackState = !listening || !track ? 'none' : playing ? 'playing' : 'paused'; }
    catch { /* optional API */ }
    try {
      if (listening && track?.duration > 0) {
        session.setPositionState({ duration: track.duration, position: Math.max(0, Math.min(track.duration, player.getPosition())), playbackRate: 1 });
      } else session.setPositionState();
    } catch { /* optional API */ }
  }, [listening, track?.id, track?.duration, player.mediaPlaying, player.localPaused, player.progress, room.music.paused]);
  useEffect(() => () => {
    try { if (navigator.mediaSession) { navigator.mediaSession.playbackState = 'none'; navigator.mediaSession.setPositionState(); } }
    catch { /* optional API */ }
  }, []);
}
