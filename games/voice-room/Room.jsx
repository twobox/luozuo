import './room.css';
import './room-experience.css';
import { useRef, useState } from 'react';
import { Link2, LogOut, MessageCircle, WifiOff } from 'lucide-react';
import { request } from '../../src/socket.js';
import { RoomHeaderContent } from '../../src/components/Common.jsx';
import { InviteDialog } from './RoomUI.jsx';
import { RoomChat } from './RoomChat.jsx';
import { FloatingVoiceControl } from './FloatingVoiceControl.jsx';
import { normalizeVolume } from './roomPresentation.js';
import { VoiceRoomView } from './View.jsx';

export function Room({ room, connected, send, notify, leave, voice, roomHeaderTarget, userPreferences }) {
  const [invitation, setInvitation] = useState(null);
  const [inviting, setInviting] = useState(false);
  const chatRef = useRef(null);
  const shortcutKey = 'luozuo:voice-room:shortcut-volume';
  const [shortcutVolume, setShortcutVolume] = useState(() => {
    try {
      const saved = localStorage.getItem(shortcutKey);
      return normalizeVolume(saved === null ? userPreferences?.shortcutVoiceLevel : Number(saved));
    } catch { return normalizeVolume(userPreferences?.shortcutVoiceLevel); }
  });
  function changeShortcutVolume(value) {
    const next = normalizeVolume(value);
    setShortcutVolume(next);
    try { localStorage.setItem(shortcutKey, String(next)); } catch { /* optional */ }
  }
  async function invite() {
    if (inviting) return;
    setInviting(true);
    try {
      const response = await request('room:invite');
      const url = new URL('/room/' + room.code, window.location.origin);
      url.hash = 'invite=' + response.invite.token;
      setInvitation({ url: url.href, expiresAt: response.invite.expiresAt });
    } catch (error) { notify(error.message); }
    finally { setInviting(false); }
  }
  return <main className="container room-page room-scope-voice-room">
    <RoomHeaderContent target={roomHeaderTarget}>
      <div className="room-scope-voice-room template-header">
        <div className="room-title-row">
          <div className="room-title"><h1>语音房</h1><div className="room-label">房间 <b>{room.code}</b></div></div>
          <div className="room-actions">
            <button className="button button-outline template-toolbar" aria-label="邀请好友" onClick={invite} disabled={!connected || inviting}><Link2 size={18}/><span>邀请好友</span></button>
            <FloatingVoiceControl {...{voice, connected, shortcutVolume}} onShortcutVolumeChange={changeShortcutVolume}/>
            <button className="icon-button" type="button" onClick={() => chatRef.current?.scrollIntoView({block:'nearest'})} aria-label="房间聊天"><MessageCircle size={20}/></button>
            <button className="icon-button" type="button" onClick={leave} aria-label="退出房间"><LogOut size={18}/></button>
          </div>
        </div>
      </div>
    </RoomHeaderContent>
    {!connected && <div className="reconnect" role="status"><WifiOff size={18}/> 连接中断，正在尝试重连。</div>}
    <div className="room-grid">
      <div className="room-main"><VoiceRoomView {...{room,connected,voice}}/></div>
      <aside ref={chatRef} className="room-side template-operation-desk"><RoomChat {...{room,connected,send,shortcutVolume}}/></aside>
    </div>
    {invitation && <InviteDialog code={room.code} {...invitation} roomName="语音房" onClose={() => setInvitation(null)} onRefresh={invite} refreshing={inviting} connected={connected}/>}
  </main>;
}
