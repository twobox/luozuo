import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, CircleAlert, ChevronDown, LoaderCircle, LogOut } from 'lucide-react';
import { gameById } from '../shared/games.js';
import { Dialog, Guide, Header } from './components/Common.jsx';
import { ComingSoon, Entry } from './components/Entry.jsx';
import { Lobby } from './components/Lobby.jsx';
import { RoomList } from './components/RoomList.jsx';
import { Room } from './components/Room.jsx';
import { enableGameAudioOnInteraction } from './gameAudio.js';
import { request, socket } from './socket.js';
import { recentRoom, roomCodeFromPath, saveRecentRoom } from './roomHistory.js';
import { Preferences, ProfileAvatar } from './components/Preferences.jsx';
import { activePlayedGame, favoriteGames, readLobbyTheme, roomPreferences, recentGames, recordRecentGame, saveLobbyTheme, saveNickname, saveProfile, savedAvatar, savedNickname, toggleFavorite } from './lobbyPreferences.js';
import './lobbyPreferences.css';

function gameFromPath() {
  const game = gameById.get(window.location.pathname.match(/^\/game\/([\w-]+)\/?$/)?.[1]);
  return game?.available ? game : null;
}

const session = new Map();
const scoreTokenKey = 'luozuo:score-room:tokens';
function scoreTokens() {
  try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(scoreTokenKey) || '{}')).filter(([,v])=>v && typeof v.token==='string' && Date.now()-v.at<7*24*60*60_000)); }
  catch { return {}; }
}
function rememberScoreToken(code, token) {
  try {
    const tokens=scoreTokens();
    if (token) tokens[code]={token,at:Date.now()}; else delete tokens[code];
    const bounded=Object.fromEntries(Object.entries(tokens).sort((a,b)=>b[1].at-a[1].at).slice(0,12));
    localStorage.setItem(scoreTokenKey,JSON.stringify(bounded));
  } catch { /* room history and sessionStorage still work */ }
}
function tokenFor(code) {
  const recent = recentRoom();
  if (recent?.code === code && recent.token) return recent.token;
  try { return sessionStorage.getItem('luozuo.room.' + code) || session.get(code) || scoreTokens()[code]?.token; }
  catch { return session.get(code) || scoreTokens()[code]?.token; }
}

function saveToken(code, token) {
  const key = 'luozuo.room.' + code;
  if (token) session.set(code, token);
  else { session.delete(code); rememberScoreToken(code, null); }
  try {
    if (token) sessionStorage.setItem(key, token);
    else sessionStorage.removeItem(key);
  } catch {
    // The current tab can still use the in-memory token.
  }
}

export default function App({ accessRoom }) {
  const [code, setCode] = useState(roomCodeFromPath);
  const [game, setGame] = useState(gameFromPath);
  const route = useRef(code);
  const [room, setRoom] = useState(null);
  const [roomHeaderTarget, setRoomHeaderTarget] = useState(null);
  const joinedSocket = useRef(null);
  const replacedCode = useRef(null);
  const [name, setName] = useState(savedNickname);
  const [avatar, setAvatar] = useState(savedAvatar);
  const [favorites, setFavorites] = useState(favoriteGames);
  const [recentPlayed, setRecentPlayed] = useState(recentGames);
  const [theme, setTheme] = useState(readLobbyTheme);
  const [preferences, setPreferences] = useState(false);
  const [connected, setConnected] = useState(socket.connected);
  const [policies, setPolicies] = useState({});
  const [joinGame, setJoinGame] = useState(null);
  const [restoring, setRestoring] = useState(() => Boolean(code && tokenFor(code)));
  const [error, setError] = useState('');
  const [entry, setEntry] = useState(null);
  const [pending, setPending] = useState(false);
  const [guide, setGuide] = useState(false);
  const [preview, setPreview] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [recent, setRecent] = useState(recentRoom);
  const [verifiedRecent, setVerifiedRecent] = useState(null);
  const [notice, setNotice] = useState('');
  const timer = useRef(null);

  useEffect(enableGameAudioOnInteraction, []);
  // A room may choose to update the browser's avatar preference (e.g. V2).
  useEffect(() => { if (!code) setAvatar(savedAvatar()); }, [code]);
  useEffect(() => {
    setJoinGame(null);
    if (!code || room || !connected) return;
    let cancelled = false;
    void request('room:check', { code }).then(result => { if (!cancelled && result.exists) setJoinGame({ code, game: gameById.get(result.room.game) }); }).catch(() => {});
    return () => { cancelled = true; };
  }, [code, connected, Boolean(room)]);
  useEffect(() => {
    if (!connected || accessRoom || code) return;
    let cancelled = false;
    const refresh = () => request('room:policies').then(result => { if (!cancelled) setPolicies(result.policies); }).catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 10_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [connected, accessRoom, code]);

  // Manual theme applies outside game rooms; their original system styling remains intact.
  useLayoutEffect(() => {
    if (!code && theme !== 'system') document.documentElement.dataset.lobbyTheme = theme;
    else delete document.documentElement.dataset.lobbyTheme;
    return () => { delete document.documentElement.dataset.lobbyTheme; };
  }, [code, theme]);
  useEffect(() => {
    if (code) { setPreferences(false); return; }
    const refresh = () => {
      setName(savedNickname()); setAvatar(savedAvatar());
      setFavorites(favoriteGames()); setRecentPlayed(recentGames()); setTheme(readLobbyTheme());
    };
    refresh(); // includes avatar changes made inside the existing V2 room
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [code]);

  const played = activePlayedGame(room);
  useEffect(() => {
    if (played) setRecentPlayed(recordRecentGame(room.game));
  }, [played, room?.game]);

  const updateRecent = useCallback(record => {
    const next = record ? { ...record, updatedAt: Date.now() } : null;
    saveRecentRoom(next);
    setRecent(next);
    if (!next) setVerifiedRecent(null);
  }, []);

  const notify = useCallback(message => {
    setNotice(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 3800);
  }, []);

  function navigate(next, replace = false, gameId) {
    const path = next ? '/room/' + next : gameId ? '/game/' + gameId : '/';
    if (window.location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
    route.current = next;
    setCode(next);
    setGame(gameFromPath());
    window.scrollTo(0, 0);
  }

  const accept = useCallback(response => {
    joinedSocket.current = { code: response.room.code, id: socket.id };
    saveToken(response.room.code, response.token);
    if (response.room.game === 'score-room' && response.room.members.some(m=>m.id===response.room.selfId&&m.scoreRole==='player')) rememberScoreToken(response.room.code,response.token);
    updateRecent({ code: response.room.code, title: response.room.title, game: response.room.game, token: response.token });
    replacedCode.current = null;
    setRoom(response.room);
  }, [updateRecent]);

  useEffect(() => {
    const connect = () => setConnected(true);
    const disconnect = () => setConnected(false);
    const connectError = () => setRestoring(false);
    const update = snapshot => {
      if (route.current === snapshot.code) {
        setRoom(previous => previous?.selfId === snapshot.selfId ? snapshot : previous);
        const current = recentRoom();
        if (current?.code === snapshot.code && (current.game !== snapshot.game || current.title !== snapshot.title)) {
          updateRecent({ ...current, game: snapshot.game, title: snapshot.title });
        }
      }
    };
    const replaced = () => {
      replacedCode.current = route.current;
      saveToken(route.current, null);
      setRoom(null);
      setRestoring(false);
      setError('你已在另一个标签页打开该房间');
    };
    const onBack = () => {
      const old = route.current;
      const next = roomCodeFromPath();
      if (accessRoom && next !== accessRoom) {
        window.location.reload();
        return;
      }
      setGame(gameFromPath());
      setEntry(null);
      if (old === next) return;
      if (old) {
        setConnected(false);
        joinedSocket.current = null;
        socket.disconnect().connect();
      }
      route.current = next;
      setCode(next);
      setError('');
      setRoom(null);
      setRestoring(Boolean(next && tokenFor(next)));
      setConfirmation(null);
    };
    socket.on('connect', connect);
    socket.on('disconnect', disconnect);
    socket.on('connect_error', connectError);
    socket.on('room:update', update);
    socket.on('room:replaced', replaced);
    window.addEventListener('popstate', onBack);
    socket.io.opts.query = accessRoom ? { room: accessRoom } : undefined;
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
  }, [accessRoom, updateRecent]);

  useEffect(() => {
    if (code || !connected || !recent?.code) {
      if (!recent?.code) setVerifiedRecent(null);
      return;
    }
    let cancelled = false;
    let pendingCheck = false;
    async function verify() {
      if (pendingCheck || document.hidden) return;
      pendingCheck = true;
      try {
        const result = await request('room:check', { code: recent.code });
        if (cancelled) return;
        if (!result.exists) {
          updateRecent(null);
          return;
        }
        setVerifiedRecent(result.room);
        const current = recentRoom();
        if (current?.code === result.room.code && (current.title !== result.room.title || current.game !== result.room.game)) {
          updateRecent({ ...current, title: result.room.title, game: result.room.game });
        }
      } catch {
        // Keep current state on transient network failure.
      } finally {
        pendingCheck = false;
      }
    }
    void verify();
    const checkTimer = setInterval(verify, 15_000);
    document.addEventListener('visibilitychange', verify);
    return () => {
      cancelled = true;
      clearInterval(checkTimer);
      document.removeEventListener('visibilitychange', verify);
    };
  }, [code, connected, recent?.code, updateRecent]);

  useEffect(() => {
    const token = code && replacedCode.current !== code && tokenFor(code);
    if (!connected || !token) return;
    if (joinedSocket.current?.code === code && joinedSocket.current.id === socket.id) return;
    let cancelled = false;
    setRestoring(true);
    void request('room:join', { code, token, avatarId: savedAvatar() }).then(response => {
      if (!cancelled && route.current === code) {
        accept(response);
        setError('');
      }
    }).catch(error => {
      if (cancelled || route.current !== code) return;
      if (error.message !== '连接超时，请重试' && socket.connected) {
        saveToken(code, null);
        const recent = recentRoom();
        if (recent?.code === code && recent.token === token) {
          updateRecent(error.message === '房间不存在或已关闭' ? null : { ...recent, token: null });
        }
        setRoom(null);
      }
      setError(error.message);
    }).finally(() => { if (!cancelled) setRestoring(false); });
    return () => { cancelled = true; };
  }, [accept, code, connected, updateRecent]);

  async function submit(payload) {
    const mode = entry?.mode ?? 'join';
    setPending(true);
    setError('');
    try {
      const response = await request(mode === 'create' ? 'room:create' : 'room:join', { ...payload, avatarId: savedAvatar() });
      setName(payload.name);
      saveNickname(payload.name);
      accept(response);
      navigate(response.room.code);
      setEntry(null);
    } catch (error) {
      if (error.message === '房间不存在或已关闭' && recentRoom()?.code === payload.code) updateRecent(null);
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
      const otherHumans = room.members.filter(member => !member.bot && member.id !== room.selfId);
      const preserveScore = room.game === 'score-room' && room.members.find(m => m.id === room.selfId)?.scoreRole === 'player';
      const retained = preserveScore ? tokenFor(room.code) : null;
      saveToken(room.code, retained);
      if (retained) rememberScoreToken(room.code,retained);
      updateRecent({ code: room.code, title: room.title, game: room.game, token: retained });
      try {
        await request('room:leave');
        setVerifiedRecent({
          code: room.code, title: room.title, game: room.game,
          empty: otherHumans.length === 0, online: otherHumans.filter(member => member.online).length,
        });
      } catch {
        socket.disconnect().connect();
      }
    }
    setRoom(null);
    setEntry(null);
    setError('');
    if (accessRoom) window.location.replace('/');
    else navigate(null, Boolean(code), room?.game);
  }

  function leave() {
    if (!room) {
      if (!pending) void exit();
      return;
    }
    const playing = room.match && !room.match.result && room.seats.some(seat => seat.playerId === room.selfId);
    const lastHuman = room.members.filter(member => !member.bot && member.id !== room.selfId).length === 0;
    const host = room.hostId === room.selfId;
    let text;
    if (room.game === 'score-room') {
      text = '积分不会因退出而改变。计分玩家可用原浏览器身份返回，房间无人时保留 24 小时。';
    } else if (playing) {
      if (room.game === 'doudizhu' && !room.match.state.landlord) text = '退出后，本局结束且不计分。';
      else if (lastHuman) text = '退出后本局判负，房间和邀请链接会保留 15 分钟（不会显示在大厅）。';
      else text = '退出后，你所在的一方判负。';
    } else if (lastHuman) {
      text = '离开后，房间和邀请链接会保留 15 分钟（不会显示在大厅），期间仍可重新加入。';
    } else if (host) {
      text = '退出后房主将移交给其他成员，仍可通过原邀请链接再次加入。';
    } else {
      text = '可以通过原邀请链接再次加入。';
    }
    setConfirmation({
      title: '退出房间？', text, label: '退出房间',
      action: exit,
    });
  }

  function showEntry(mode, game) {
    setError('');
    setEntry({ mode, game });
  }

  function returnToRoom(code) {
    replacedCode.current = null;
    setError('');
    setRestoring(Boolean(tokenFor(code)));
    navigate(code);
  }

  function updateProfile(nextName, nextAvatar) {
    if (!saveProfile(nextName, nextAvatar)) return;
    setName(nextName); setAvatar(nextAvatar); setPreferences(false); notify('资料已保存');
  }
  function updateTheme(next) { saveLobbyTheme(next); setTheme(next); }

  const showInvite = code && !room && !restoring;
  return (
    <>
      <Header roomHeaderRef={setRoomHeaderTarget} home={leave} showGuide={() => setGuide(true)} showJoin={() => showEntry('join')} inRoom={Boolean(code)} profileAction={!code && <button type="button" className="profile-trigger" aria-label="个人资料与设置" title="个人资料与设置" onClick={() => setPreferences(true)}>
        <ProfileAvatar avatar={avatar} /><span className="profile-trigger-name" dir="auto">{name || '我的'}</span><ChevronDown size={14} className="profile-trigger-chevron" />
      </button>} />
      {!code && !game && <Lobby onJoin={() => showEntry('join')}
        onGame={game => game.available ? navigate(null, false, game.id) : setPreview(game)}
        policies={policies} recent={verifiedRecent} onRecent={returnToRoom} recentPlayed={recentPlayed} favorites={favorites} onFavorite={id => setFavorites(toggleFavorite(id))} onGuide={() => setGuide(true)} />}
      {!code && game && <RoomList key={game.id} policy={policies[game.id]} {...{ game, connected, canRestore: tokenFor }}
        recent={verifiedRecent?.game === game.id ? verifiedRecent : null} onRecent={returnToRoom}
        onBack={() => navigate(null)} onCreate={() => showEntry('create', game)} onJoinCode={() => showEntry('join')} notify={notify} onJoin={(fixedCode, observe) => {
          if (tokenFor(fixedCode)) {
            returnToRoom(fixedCode);
            return;
          }
          setError('');
          setEntry({ mode: 'join', fixedCode, observe, game });
        }} />}
      {code && room && <Room key={room.code} {...{ room, send, notify, leave, roomHeaderTarget }} userPreferences={roomPreferences()} connected={connected && (!['music-room','score-room'].includes(room.game) || joinedSocket.current?.id === socket.id)} confirm={setConfirmation} />}
      {code && !room && <main className="container entry-page">
        {restoring ? <p role="status"><LoaderCircle className="spinning" size={22} /> 正在恢复房间…</p>
          : <button className="text-button" onClick={leave}><ArrowLeft size={17} /> 返回大厅</button>}
      </main>}
      {(entry || showInvite) && !guide && <Entry key={showInvite ? code : entry.fixedCode ?? entry.mode} mode={entry?.mode ?? 'join'}
        game={entry?.game ?? (joinGame?.code === code ? joinGame.game : undefined)} policy={policies[entry?.game?.id]} code={showInvite ? code : entry?.fixedCode} initialObserve={entry?.observe}
        initialName={name} {...{ submit, pending, connected, error }}
        onClose={() => {
          if (pending) return;
          if (showInvite) leave();
          else { setEntry(null); setError(''); }
        }} />}
      {preferences && !code && <Preferences {...{ name, avatar, theme }} onSave={updateProfile} onTheme={updateTheme} onClose={() => setPreferences(false)} />}
      {guide && <Guide onClose={() => setGuide(false)} />}
      {preview && <ComingSoon game={preview} onClose={() => setPreview(null)} />}
      {confirmation && <Dialog title={confirmation.title} icon={confirmation.label === '退出房间' ? LogOut : CircleAlert}
        className={room?.game === 'score-room' ? 'room-scope-score-room score-leave-dialog' : ''} onClose={() => setConfirmation(null)}>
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
