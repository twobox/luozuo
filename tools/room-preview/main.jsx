import '../../src/styles.css';
import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog, Guide, Header } from '../../src/components/Common.jsx';
import { Room } from '../../src/room-template/Room.jsx';
import { MatchPlayers } from '../../src/room-template/MatchPlayers.jsx';
import { FloatingSoundControl } from '../../src/room-template/FloatingSoundControl.jsx';
import { VolumeControl } from '../../src/room-template/VolumeControl.jsx';
import { BoardOfferActions } from '../../src/room-template/BoardOfferActions.jsx';
import { applyRoomAction, createMockRoom, FRIEND, historyMessages, incomingMessage, SELF, setMatchScene, setMemberVoice } from './mockRoom.js';
import './preview.css';

function OptionalExamples({ room, connected, activeSpeakerIds }) {
  const [bgmLevel, setBgmLevel] = useState(2);
  const [soundLevel, setSoundLevel] = useState(4);
  const [requesting, setRequesting] = useState(false);
  const [offerResult, setOfferResult] = useState('');
  return <details className="container preview-examples room-scope-template">
    <summary>可选模板组件</summary>
    <div className="preview-examples-body">
      <div className="preview-example-row">
        <strong>声音控件（仅状态，无音频）</strong>
        <FloatingSoundControl {...{ bgmLevel, soundLevel }} onBgmChange={setBgmLevel} onSoundChange={setSoundLevel} />
        <VolumeControl kind="bgm" level={bgmLevel} onChange={setBgmLevel} />
        <VolumeControl kind="sound" level={soundLevel} onChange={setSoundLevel} />
      </div>
      {room.seats.length > 0 && <MatchPlayers seats={room.seats} members={room.members} selfId={room.selfId}
        turn={room.match?.turn} managedSeats={room.match?.managedSeats} disconnectManagedSeats={room.match?.disconnectManagedSeats} {...{ activeSpeakerIds }} />}
      <div className="preview-example-row">
        <label><input type="checkbox" checked={requesting} onChange={event => { setRequesting(event.target.checked); setOfferResult(''); }} /> 我方发起申请</label>
        <BoardOfferActions label="和棋" requesting={requesting} disabled={!connected}
          act={action => setOfferResult({ accept: '已同意', decline: '已拒绝', cancel: '已撤回' }[action])} />
        {offerResult && <span role="status">{offerResult}（模拟）</span>}
      </div>
    </div>
  </details>;
}

function Preview() {
  const [room, setRoom] = useState(createMockRoom);
  const currentRoom = useRef(room);
  const [connected, setConnected] = useState(true);
  const [theme, setTheme] = useState('system');
  const [controlsOpen, setControlsOpen] = useState(() => window.matchMedia('(min-width: 741px)').matches);
  const [useHeader, setUseHeader] = useState(true);
  const [roomHeaderTarget, setRoomHeaderTarget] = useState(null);
  const [generation, setGeneration] = useState(0);
  const [failNext, setFailNext] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(3);
  const [exited, setExited] = useState(false);
  const [notice, setNotice] = useState('');
  const [guide, setGuide] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const scene = room.match?.result ? 'finished' : Object.keys(room.match?.managedSeats ?? {}).length ? 'managed' : room.match ? 'playing' : 'waiting';

  useLayoutEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.lobbyTheme;
    else document.documentElement.dataset.lobbyTheme = theme;
    return () => { delete document.documentElement.dataset.lobbyTheme; };
  }, [theme]);

  function update(next) {
    currentRoom.current = typeof next === 'function' ? next(currentRoom.current) : next;
    setRoom(currentRoom.current);
  }
  function reset() {
    update(createMockRoom());
    setGeneration(value => value + 1);
    setConnected(true); setFailNext(false); setSpeaking(false); setMuted(false); setVolume(3);
    setExited(false); setNotice(''); setConfirmation(null);
  }
  async function send(event, payload) {
    if (!connected) { setNotice('模拟连接已断开'); return false; }
    if (event === 'chat:send' && failNext) {
      setFailNext(false);
      setNotice('已模拟一次发送失败');
      return false;
    }
    try { update(previous => applyRoomAction(previous, event, payload)); setNotice(''); return true; }
    catch (error) { setNotice(error.message); return false; }
  }
  function leave() {
    if (exited) { reset(); return; }
    setConfirmation({ title: '退出房间', text: '离开此本地模拟房间？', label: '退出房间', action: () => setExited(true) });
  }
  const voiceMember = room.members.find(item => item.id === SELF);
  const activeSpeakerIds = speaking && connected && room.members.some(item => item.id === FRIEND && item.online && item.voice) ? [FRIEND] : [];
  const voice = {
    enabled: voiceMember.voice, muted, busy: false, volume, setVolume,
    voiceMembers: room.members.filter(item => item.voice && item.online), activeSpeakerIds,
    toggle() { if (connected) update(previous => setMemberVoice(previous, SELF, !voiceMember.voice)); },
    toggleMute() { setMuted(value => !value); },
  };

  return <>
    <details className="preview-controls" open={controlsOpen} onToggle={event => setControlsOpen(event.currentTarget.open)}>
      <summary>开发控制台 <span>本地模拟 · 不连接服务器</span></summary>
      <div className="preview-controls-body">
        <div className="preview-fields">
          <label>主题 <select value={theme} onChange={event => setTheme(event.target.value)}>
            <option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option>
          </select></label>
          <label>对局场景 <select aria-label="对局场景" value={scene} disabled={exited || !room.seats.length} onChange={event => update(previous => setMatchScene(previous, event.target.value))}>
            <option value="waiting">等待入座</option><option value="playing">进行中</option><option value="managed">掉线托管</option><option value="finished">已结束</option>
          </select></label>
          <label className="preview-check"><input type="checkbox" checked={useHeader} onChange={event => setUseHeader(event.target.checked)} /> 导航栏挂载</label>
        </div>
        <div className="preview-buttons">
          <button type="button" disabled={exited || !connected} onClick={() => update(previous => incomingMessage(previous))}>收到新消息</button>
          <button type="button" disabled={exited || !connected} onClick={() => update(previous => historyMessages(previous))}>追加 30 条消息</button>
          <button type="button" disabled={exited || !connected} aria-pressed={failNext} onClick={() => setFailNext(value => !value)}>{failNext ? '下次发送将失败' : '模拟下次发送失败'}</button>
          <button type="button" disabled={exited || !connected || scene === 'managed'} aria-pressed={speaking} onClick={() => setSpeaking(value => !value)}>{speaking ? '停止模拟说话' : '模拟好友说话'}</button>
          <button type="button" disabled={exited} aria-pressed={!connected} onClick={() => setConnected(value => !value)}>{connected ? '模拟断线' : '恢复连接'}</button>
          <button type="button" onClick={reset}>重置房间</button>
        </div>
        <p className="preview-hint">邀请链接仅为本地示例；语音、音效和 BGM 不播放。可收起控制台，使用浏览器设备模式检验实际视口。</p>
      </div>
    </details>
    <Header inRoom home={leave} showGuide={() => setGuide(true)} roomHeaderRef={setRoomHeaderTarget} />
    {exited ? <div className="container preview-exited"><p>已离开模拟房间。</p><button className="button button-primary" onClick={reset}>重新进入预览</button></div> : <>
      <Room key={`room-${generation}`} {...{ room, connected, send, voice, leave }} notify={setNotice} confirm={setConfirmation} roomHeaderTarget={useHeader ? roomHeaderTarget : null} />
      <OptionalExamples key={`examples-${generation}`} {...{ room, connected, activeSpeakerIds }} />
    </>}
    {notice && <div className="container preview-notice" role="status">{notice}<button className="text-button" onClick={() => setNotice('')}>关闭提示</button></div>}
    {guide && <Guide onClose={() => setGuide(false)} />}
    {confirmation && <Dialog title={confirmation.title} onClose={() => setConfirmation(null)}>
      <p className="dialog-description">{confirmation.text}</p><div className="preview-example-row">
        <button className="button button-outline" onClick={() => setConfirmation(null)}>取消</button>
        <button className="button button-primary" onClick={() => { confirmation.action(); setConfirmation(null); }}>{confirmation.label}</button>
      </div>
    </Dialog>}
  </>;
}

createRoot(document.getElementById('root')).render(<Preview />);
