import { Mic, MicOff, Users, Volume2, Crown } from 'lucide-react';
import { Avatar } from './RoomUI.jsx';

export function VoiceRoomView({ room, connected, voice }) {
  const members = room.members.filter(member => !member.bot);
  const online = members.filter(member => member.online).length;
  const activeSpeakers = new Set(voice.activeSpeakerIds ?? []);
  const voiceIds = new Set(voice.voiceMembers.map(member => member.id));

  return (
    <section className="play-panel voice-room-view" aria-label="语音房">
      <div className="voice-room-heading">
        <span className="voice-room-heading-icon"><Volume2 size={24} /></span>
        <div>
          <h2>和朋友聊几句</h2>
          <p>打开麦克风后，房间里的朋友都能听见你的声音。</p>
        </div>
      </div>
      <div className="voice-room-toolbar">
        <span><Users size={16} /> {online} 人在线 · {voice.voiceMembers.length} 人已加入语音</span>
        <div>
          {voice.enabled && <button className="button button-small" type="button" onClick={voice.toggleMute}>
            {voice.muted ? <Mic size={16} /> : <MicOff size={16} />}
            {voice.muted ? '开启麦克风' : '静音'}
          </button>}
          <button className="button button-primary" type="button" disabled={!connected || voice.busy} onClick={voice.toggle}>
            {voice.busy ? '连接中…' : voice.enabled ? '退出语音' : '加入语音'}
          </button>
        </div>
      </div>
      <div className="voice-room-members" aria-label="房间成员">
        {members.map(member => {
          const inVoice = voiceIds.has(member.id);
          const speaking = inVoice && activeSpeakers.has(member.id);
          const mutedSelf = member.id === room.selfId && inVoice && voice.muted;
          return <div className={'voice-room-member' + (speaking ? ' speaking' : '')} key={member.id}>
            <Avatar member={member} speaking={speaking} />
            <div><strong>{member.name}{member.id === room.selfId ? ' · 你' : ''} {room.hostId === member.id && <Crown size={13} aria-label="房主"/>}</strong>
              <span>{!member.online ? '已离线' : mutedSelf ? '麦克风已静音' : speaking ? '正在说话' : inVoice ? '已加入语音' : '未加入语音'}</span></div>
            {inVoice && (mutedSelf ? <MicOff size={16} aria-label="麦克风已静音" /> : <Mic size={16} aria-label="已加入语音" />)}
          </div>;
        })}
      </div>
      <p className="voice-room-tip">首次使用麦克风时，需要浏览器授权。</p>
    </section>
  );
}
