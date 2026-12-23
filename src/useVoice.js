import { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { request } from './socket.js';

const VOICE_VOLUME_KEY = 'luozuo.voice-volume';

function initialVolume() {
  try {
    const stored = localStorage.getItem(VOICE_VOLUME_KEY);
    if (stored === null) return 4;
    const value = Number(stored);
    return Number.isFinite(value) ? Math.max(0, Math.min(4, value)) : 4;
  } catch {
    return 4;
  }
}

function removeAttachedAudio(audioElements, attachedAudioByTrack) {
  for (const element of audioElements) element.remove();
  audioElements.clear();
  attachedAudioByTrack.clear();
}

function removeDetachedAudio(audioElements) {
  for (const element of audioElements) {
    if (element.isConnected && element.srcObject?.getAudioTracks().length) continue;
    element.remove();
    audioElements.delete(element);
  }
}

function audioTrackKey(track, participant) {
  return participant?.identity ?? track.sid ?? track.mediaStreamTrack?.id ?? track;
}

export function useVoice({ members, connected, notify, game }) {
  const roomRef = useRef(null);
  const audioElements = useRef(new Set());
  const attachedAudioByTrack = useRef(new Map());
  const mounted = useRef(false);
  const intentionalDisconnect = useRef(false);
  const operation = useRef(0);
  const [enabled, setEnabled] = useState(false);
  // Active speaker state is only consumed by music rooms. Other games keep their existing voice behavior.
  const [activeSpeakerIds, setActiveSpeakerIds] = useState([]);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [volume, setVolumeState] = useState(initialVolume);
  const volumeRef = useRef(volume);

  const setVolume = useCallback(value => {
    const next = Math.max(0, Math.min(4, Number(value) || 0));
    volumeRef.current = next;
    setVolumeState(next);
    for (const element of audioElements.current) element.volume = next / 4;
    try { localStorage.setItem(VOICE_VOLUME_KEY, String(next)); } catch { /* ignore storage failures */ }
  }, []);

  const disconnect = useCallback(() => {
    intentionalDisconnect.current = true;
    setActiveSpeakerIds(previous => previous.length ? [] : previous);
    roomRef.current?.disconnect();
    roomRef.current = null;
    removeAttachedAudio(audioElements.current, attachedAudioByTrack.current);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      disconnect();
    };
  }, [disconnect]);

  useEffect(() => {
    if (connected) return;
    operation.current++;
    disconnect();
    setEnabled(false);
    setMuted(false);
    setBusy(false);
  }, [connected, disconnect]);

  const attachTrack = useCallback((track, _publication, participant) => {
    if (track.kind !== Track.Kind.Audio) return;
    removeDetachedAudio(audioElements.current);
    const trackKey = audioTrackKey(track, participant);
    const previous = attachedAudioByTrack.current.get(trackKey);
    if (previous) {
      for (const element of previous) {
        audioElements.current.delete(element);
        element.remove();
      }
    }
    const attached = track.attach();
    const elements = Array.isArray(attached) ? attached : [attached];
    attachedAudioByTrack.current.set(trackKey, elements);
    for (const element of elements) {
      element.autoplay = true;
      element.playsInline = true;
      element.hidden = true;
      element.volume = volumeRef.current / 4;
      document.body.append(element);
      audioElements.current.add(element);
    }
  }, []);

  const createRoom = useCallback(() => {
    const room = new Room({ adaptiveStream: false, dynacast: false, webAudioMix: true });
    room.on(RoomEvent.TrackSubscribed, attachTrack);
    if (game === 'music-room') room.on(RoomEvent.ActiveSpeakersChanged, speakers => {
      const ids = speakers.map(speaker => speaker.identity);
      setActiveSpeakerIds(previous => previous.length === ids.length && ids.every(id => previous.includes(id)) ? previous : ids);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      const trackKey = audioTrackKey(track, participant);
      const detached = track.detach();
      const elements = Array.isArray(detached) ? detached : [detached];
      for (const element of elements) {
        audioElements.current.delete(element);
        element.remove();
      }
      attachedAudioByTrack.current.delete(trackKey);
    });
    room.on(RoomEvent.Disconnected, () => {
      if (intentionalDisconnect.current || !mounted.current) return;
      roomRef.current = null;
      setActiveSpeakerIds(previous => previous.length ? [] : previous);
      removeAttachedAudio(audioElements.current, attachedAudioByTrack.current);
      setEnabled(false);
      setMuted(false);
      notify('房间语音连接已断开，请重新加入');
      void request('voice:leave').catch(() => {});
    });
    return room;
  }, [attachTrack, notify, game]);

  const voiceMembers = members.filter(member => member.voice && member.online);

  async function toggle() {
    if (busy) return;
    if (enabled) {
      operation.current++;
      disconnect();
      setEnabled(false);
      setMuted(false);
      await request('voice:leave').catch(error => notify(error.message));
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      notify('语音需要通过 HTTPS 或本机地址打开');
      return;
    }
    const epoch = ++operation.current;
    intentionalDisconnect.current = false;
    setBusy(true);
    try {
      await request('voice:join');
      const token = await request('voice:token');
      const room = createRoom();
      roomRef.current = room;
      await room.connect(token.url, token.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      if (!mounted.current || operation.current !== epoch) {
        room.disconnect();
        return;
      }
      setEnabled(true);
      setMuted(false);
    } catch (error) {
      if (operation.current !== epoch) return;
      disconnect();
      await request('voice:leave').catch(() => {});
      notify(error.message || '无法加入语音');
    } finally {
      if (mounted.current && operation.current === epoch) setBusy(false);
    }
  }

  async function toggleMute() {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(muted);
      setMuted(!muted);
    } catch (error) {
      notify(error.message || '无法切换麦克风状态');
    }
  }

  return { enabled, muted, busy, volume, setVolume, voiceMembers, toggle, toggleMute, speaking: activeSpeakerIds.length > 0, activeSpeakerIds };
}
