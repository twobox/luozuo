import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CircleAlert, LoaderCircle, LogOut } from 'lucide-react';
import { defaultGame, normalizeCode } from '../shared/games.js';
import { Dialog, Guide, Header } from './components/Common.jsx';
import { ComingSoon, Entry } from './components/Entry.jsx';
import { Lobby } from './components/Lobby.jsx';
import { Room } from './components/Room.jsx';
import { enableGameAudioOnInteraction } from './gameAudio.js';
import { request, socket } from './socket.js';

function roomCode() {
  const code = window.location.pathname.match(/^\/room\/([^/]+)\/?$/)?.[1];
  return code ? normalizeCode(code) : null;
}

const session = new Map();
function tokenFor(code) {
  try { return sessionStorage.getItem('luozuo.room.' + code) || session.get(code); }
  catch { return session.get(code); }
}

function saveToken(code, token) {
  const key = 'luozuo.room.' + code;
  if (token) session.set(code, token);
  else session.delete(code);
  try {
    if (token) sessionStorage.setItem(key, token);
    else sessionStorage.removeItem(key);
  } catch {
    // The current tab can still use the in-memory token.
  }
}

function savedName() {
  try { return localStorage.getItem('luozuo.name') ?? ''; }
  catch { return ''; }
}

export default function App() {
  const [code, setCode] = useState(roomCode);
  const route = useRef(code);
  const [room, setRoom] = useState(null);
  const [iceServers, setIceServers] = useState([]);
  const joinedSocket = useRef(null);
  const [name, setName] = useState(savedName);
  const [connected, setConnected] = useState(socket.connected);
  const [restoring, setRestoring] = useState(() => Boolean(code && tokenFor(code)));
  const [error, setError] = useState('');
  const [entry, setEntry] = useState(null);
  const [pending, setPending] = useState(false);
  const [guide, setGuide] = useState(false);
  const [preview, setPreview] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [notice, setNotice] = useState('');
  const timer = useRef(null);

  useEffect(enableGameAudioOnInteraction, []);

  const notify = useCallback(message => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 3800);
  }, []);

  function navigate(next, replace = false) {
    const path = next ? '/room/' + next : '/';
    if (window.location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
    route.current = next;
    setCode(next);
    window.scrollTo(0, 0);
  }

  const accept = useCallback(response => {
    joinedSocket.current = { code: response.room.code, id: socket.id };
    saveToken(response.room.code, response.token);
    setRoom(response.room);
    setIceServers(response.iceServers);
  }, []);

  useEffect(() => {
    const connect = () => setConnected(true);
    const disconnect = () => setConnected(false);
    const connectError = () => setRestoring(false);
    const update = snapshot => {
      if (route.current === snapshot.code) {
        setRoom(previous => previous?.selfId === snapshot.selfId ? snapshot : previous);
      }
    };
    const replaced = () => {
      saveToken(route.current, null);
      setRoom(null);
      setRestoring(false);
      setError('你已在另一个标签页打开该房间');
    };
    const onBack = async () => {
      const old = route.current;
      const next = roomCode();
      if (old === next) return;
      route.current = next;
      setCode(next);
      setError('');
      setRoom(null);
      setEntry(null);
      setRestoring(false);
      setConfirmation(null);
      if (old && tokenFor(old)) {
        saveToken(old, null);
        try { await request('room:leave'); }
        catch { socket.disconnect().connect(); }
      }
    };
    socket.on('connect', connect);
    socket.on('disconnect', disconnect);
    socket.on('connect_error', connectError);
    socket.on('room:update', update);
    socket.on('room:replaced', replaced);
    window.addEventListener('popstate', onBack);
    socket.connect();
    return () => {
      socket.off('connect', connect);
      socket.off('disconnect', disconnect);
      socket.off('connect_error', connectError);
      socket.off('room:update', update);
      socket.off('room:replaced', replaced);
      window.removeEventListener('popstate', onBack);
      socket.disconnect();
      clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    const token = code && tokenFor(code);
    if (!connected || !token) return;
    if (joinedSocket.current?.code === code && joinedSocket.current.id === socket.id) return;
    let cancelled = false;
    setRestoring(true);
    void request('room:join', { code, token }).then(response => {
      if (!cancelled && route.current === code) {
        accept(response);
        setError('');
      }
    }).catch(error => {
      if (cancelled || route.current !== code) return;
      if (error.message !== '连接超时，请重试' && socket.connected) {
        saveToken(code, null);
        setRoom(null);
      }
      setError(error.message);
    }).finally(() => { if (!cancelled) setRestoring(false); });
    return () => { cancelled = true; };
  }, [accept, code, connected]);

  async function submit(payload) {
    const mode = entry?.mode ?? 'join';
    setPending(true);
    setError('');
    try {
      const response = await request(mode === 'create' ? 'room:create' : 'room:join', payload);
      setName(payload.name);
      try { localStorage.setItem('luozuo.name', payload.name); } catch { /* optional preference */ }
      accept(response);
      navigate(response.room.code);
      setEntry(null);
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  async function send(event, payload) {
    try {
      await request(event, payload);
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    }
  }

  async function exit() {
    if (room) {
      saveToken(room.code, null);
      try { await request('room:leave'); }
      catch { socket.disconnect().connect(); }
    }
    setRoom(null);
    setEntry(null);
    setError('');
    navigate(null, !room);
  }

  function leave() {
    if (!room) {
      if (!pending) void exit();
      return;
    }
    const playing = room.match && !room.match.result && room.seats.some(seat => seat.playerId === room.selfId);
    setConfirmation({
      title: '退出房间？', text: playing
        ? room.game === 'doudizhu' && !room.match.state.landlord ? '退出后，本局结束且不计分。' : '退出后，你所在的一方判负。'
        : '可以通过原邀请链接再次加入。', label: '退出房间',
      action: exit,
    });
  }

  function showEntry(mode, game) {
    setError('');
    setEntry({ mode, game });
  }

  const showInvite = code && !room && !restoring;
  return (
    <>
      <Header home={leave} showGuide={() => setGuide(true)} showJoin={() => showEntry('join')} inRoom={Boolean(code)} />
      {!code && <Lobby onCreate={game => showEntry('create', game ?? defaultGame)}
        onJoin={() => showEntry('join')} onGame={setPreview} onGuide={() => setGuide(true)} />}
      {code && room && <Room key={room.code} {...{ room, connected, iceServers, send, notify, leave }} confirm={setConfirmation} />}
      {code && !room && <main className="container entry-page">
        {restoring ? <p role="status"><LoaderCircle className="spinning" size={22} /> 正在恢复房间…</p>
          : <button className="text-button" onClick={leave}><ArrowLeft size={17} /> 返回大厅</button>}
      </main>}
      {(entry || showInvite) && !guide && <Entry key={showInvite ? code : entry.mode} mode={entry?.mode ?? 'join'}
        game={entry?.game} code={showInvite ? code : null} initialName={name} {...{ submit, pending, connected, error }}
        onClose={() => {
          if (pending) return;
          if (showInvite) leave();
          else { setEntry(null); setError(''); }
        }} />}
      {guide && <Guide onClose={() => setGuide(false)} />}
      {preview && <ComingSoon game={preview} onClose={() => setPreview(null)} />}
      {confirmation && <Dialog title={confirmation.title} icon={confirmation.label === '退出房间' ? LogOut : CircleAlert}
        onClose={() => setConfirmation(null)}>
        <p className="dialog-description">{confirmation.text}</p>
        <div className="confirm-actions">
          <button className="button button-outline" onClick={() => setConfirmation(null)}>取消</button>
          <button className="button button-primary" onClick={async () => {
            const action = confirmation.action;
            setConfirmation(null);
            await action();
          }}>{confirmation.label}</button>
        </div>
      </Dialog>}
      <div className="toast-area" role="status">{notice && <div className="toast">{notice}</div>}</div>
    </>
  );
}
