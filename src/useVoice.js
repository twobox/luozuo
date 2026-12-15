import { useCallback, useEffect, useRef, useState } from 'react';
import { request, socket } from './socket.js';

export function useVoice({ selfId, members, iceServers, connected, notify }) {
  const microphone = useRef(null);
  const peers = useRef(new Map());
  const mounted = useRef(false);
  const operation = useRef(0);
  const [enabled, setEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);

  const removePeer = useCallback(id => {
    const peer = peers.current.get(id);
    if (!peer) return;
    peers.current.delete(id);
    peer.connection.ontrack = null;
    peer.connection.onicecandidate = null;
    peer.connection.onconnectionstatechange = null;
    peer.connection.close();
    peer.audio.remove();
  }, []);

  const stop = useCallback(() => {
    operation.current++;
    microphone.current?.getTracks().forEach(track => track.stop());
    microphone.current = null;
    for (const id of peers.current.keys()) removePeer(id);
  }, [removePeer]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
    };
  }, [stop]);

  useEffect(() => {
    if (connected) return;
    stop();
    setEnabled(false);
    setMuted(false);
    setBusy(false);
  }, [connected, stop]);

  const send = useCallback((to, signal) => {
    return request('voice:signal', { to, ...signal }).catch(() => {});
  }, []);

  const peerFor = useCallback(id => {
    if (peers.current.has(id)) return peers.current.get(id);
    const connection = new RTCPeerConnection({ iceServers });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.playsInline = true;
    audio.hidden = true;
    document.body.append(audio);
    const peer = { connection, audio, candidates: [], signals: Promise.resolve() };
    peers.current.set(id, peer);
    for (const track of microphone.current.getTracks()) connection.addTrack(track, microphone.current);
    connection.ontrack = event => { audio.srcObject = event.streams[0]; };
    connection.onicecandidate = ({ candidate }) => {
      if (candidate) void send(id, { candidate: candidate.toJSON() });
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') notify('有成员的语音连接失败，可以退出语音再试');
    };
    return peer;
  }, [iceServers, notify, send]);

  useEffect(() => {
    function handleSignal({ from, description, candidate }) {
      if (!microphone.current) return;
      const peer = peerFor(from);
      const connection = peer.connection;
      peer.signals = peer.signals.then(async () => {
        if (connection.signalingState === 'closed') return;
        if (description) {
          await connection.setRemoteDescription(description);
          for (const queued of peer.candidates.splice(0)) await connection.addIceCandidate(queued);
          if (description.type === 'offer') {
            await connection.setLocalDescription(await connection.createAnswer());
            await send(from, { description: connection.localDescription.toJSON() });
          }
        } else if (candidate) {
          if (connection.remoteDescription) await connection.addIceCandidate(candidate);
          else peer.candidates.push(candidate);
        }
      }).catch(() => {
        if (connection.signalingState !== 'closed') notify('语音连接遇到问题，可以退出语音再试');
      });
    }
    socket.on('voice:signal', handleSignal);
    return () => { socket.off('voice:signal', handleSignal); };
  }, [notify, peerFor, send]);

  const voiceMembers = members.filter(member => member.voice && member.online);
  const peerIds = voiceMembers.filter(member => member.id !== selfId).map(member => member.id).sort().join(',');
  useEffect(() => {
    if (!enabled || !microphone.current) return;
    const ids = new Set(peerIds ? peerIds.split(',') : []);
    for (const id of peers.current.keys()) if (!ids.has(id)) removePeer(id);
    for (const id of ids) {
      if (selfId > id || peers.current.has(id)) continue;
      const { connection } = peerFor(id);
      void (async () => {
        try {
          await connection.setLocalDescription(await connection.createOffer());
          await send(id, { description: connection.localDescription.toJSON() });
        } catch {
          if (connection.signalingState !== 'closed') notify('语音连接遇到问题，可以退出语音再试');
        }
      })();
    }
  }, [enabled, notify, peerFor, peerIds, removePeer, selfId, send]);

  async function toggle() {
    if (busy) return;
    if (enabled) {
      stop();
      setEnabled(false);
      setMuted(false);
      await request('voice:leave').catch(error => notify(error.message));
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      notify('语音需要通过 HTTPS 或本机地址打开');
      return;
    }
    const epoch = ++operation.current;
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || operation.current !== epoch) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      microphone.current = stream;
      await request('voice:join');
      if (operation.current === epoch) setEnabled(true);
    } catch (error) {
      if (operation.current !== epoch) return;
      stop();
      if (error.name === 'NotAllowedError') notify('请允许浏览器访问麦克风');
      else if (error.name === 'NotFoundError') notify('没有找到可用的麦克风');
      else notify(error.message || '无法加入语音');
    } finally {
      if (mounted.current && (operation.current === epoch || !microphone.current)) setBusy(false);
    }
  }

  function toggleMute() {
    if (!microphone.current) return;
    for (const track of microphone.current.getAudioTracks()) track.enabled = muted;
    setMuted(!muted);
  }

  return { enabled, muted, busy, voiceMembers, toggle, toggleMute };
}
