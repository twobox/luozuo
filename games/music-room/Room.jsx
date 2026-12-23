import './room.css';
import { useEffect, useRef, useState } from 'react';
import { ChevronsDown, ChevronsUp, Crown, Headphones, Link2, ListMusic, LogOut, MessageCircle, Mic, MicOff, Search, Send, Settings2, Smile, Users, Volume2, WifiOff } from 'lucide-react';
import { Dialog, RoomHeaderContent } from '../../src/components/Common.jsx';
import { request } from '../../src/socket.js';
import { reactions, chatVoices } from '../../shared/games.js';
import { InviteDialog, Avatar } from './RoomUI.jsx';
import { MiniPlayer, Player, Queue, SearchPanel } from './View.jsx';
import { useMusic } from './useMusic.js';
import { useMusicMediaSession } from './useMediaSession.js';
import { countNewChatMessages } from './layout.js';

const permissions = [['add','搜索与点歌'],['play','播放与暂停'],['skip','上一首 / 下一首'],['seek','调整播放进度'],['reorder','调整队列顺序 / 优先点播'],['remove','移除队列歌曲'],['mode','切换播放模式']];
const tabs = [['queue','队列',ListMusic],['search','点歌',Search],['chat','聊天',MessageCircle],['members','成员',Users]];
const desktopTabs = [tabs[1],tabs[0],tabs[2]];
const desktopQuery = '(min-width: 851px)';

function useDesktop() {
  const [desktop,setDesktop] = useState(()=>window.matchMedia(desktopQuery).matches);
  useEffect(()=>{
    const media=window.matchMedia(desktopQuery);
    const update=()=>setDesktop(media.matches);
    media.addEventListener('change',update);
    update();
    return ()=>media.removeEventListener('change',update);
  },[]);
  return desktop;
}

function useUnreadChat(room, visible) {
  const previous = useRef(room.messages);
  const [unread,setUnread] = useState(0);
  useEffect(()=>{
    const count=countNewChatMessages(previous.current,room.messages,room.selfId);
    previous.current=room.messages;
    if(visible)setUnread(0);
    else if(count)setUnread(value=>value+count);
  },[room.messages,room.selfId,visible]);
  return unread;
}
function Settings({ room, connected, action, close }) {
  const [draft,setDraft] = useState(room.music.permissions);
  const [busy,setBusy] = useState(false);
  return <Dialog title="音乐房权限" icon={Settings2} onClose={close}>
    <p className="dialog-description">房主拥有全部操作权限；以下权限适用于其他成员。</p>
    <div className="music-settings">{permissions.map(([key,label]) => <label key={key} className="music-setting"><span>{label}</span><input type="checkbox" checked={!!draft[key]} onChange={e => setDraft(prev => ({ ...prev,[key]:e.target.checked }))}/></label>)}</div>
    <button className="button button-primary form-button" disabled={!connected || busy} onClick={async () => { setBusy(true); if (await action('permissions',{permissions:draft})) close(); setBusy(false); }}>保存权限</button>
  </Dialog>;
}
function Members({ room, voice, connected, player, desktop }) {
  const voiceIds = new Set(voice.voiceMembers.map(m => m.id));
  const speakerIds = new Set(voice.activeSpeakerIds);
  const title = desktop ? '观众席' : '房间成员';
  return <section className="music-panel music-members" aria-label={title}>
    <div className="music-panel-header"><h2><Users size={19}/> {title}</h2><span>{room.members.filter(m=>m.online).length} 人在线</span></div>
    <div className="music-voice">
      <div className="music-voice-heading"><div><strong>语音聊天</strong><span>{voice.voiceMembers.length} 人加入</span></div><div className="music-voice-buttons">{voice.enabled && <button className="icon-button" aria-label={voice.muted ? '开启麦克风' : '静音麦克风'} onClick={voice.toggleMute}>{voice.muted ? <MicOff size={20}/> : <Mic size={20}/>}</button>}<button className="button button-outline" disabled={!connected || voice.busy} onClick={voice.toggle}>{voice.busy ? '连接中…' : voice.enabled ? '退出语音' : '加入语音'}</button></div></div>
      {voice.enabled && <label className="music-voice-volume"><Volume2 size={17}/> 语音音量<input type="range" aria-label="语音音量" min="0" max="4" step=".1" value={voice.volume} onChange={e=>voice.setVolume(e.target.value)}/></label>}
      <label className="music-duck-setting"><input type="checkbox" checked={player.autoDuck} onChange={e=>player.setAutoDuck(e.target.checked)}/> 有人说话时降低音乐音量</label>
    </div>
    <div className="music-member-list">{room.members.map(member => {
      const inVoice = voiceIds.has(member.id);
      const speaking = desktop && voice.enabled && inVoice && speakerIds.has(member.id);
      return <div key={member.id} className={'music-member'+(speaking?' speaking':'')+(!member.online?' offline':'')}><Avatar name={member.name}/><div><strong title={member.name}>{desktop?<span className="music-member-name">{member.name}</span>:<>{member.name}{member.id===room.selfId && ' · 你'} </>}{member.id===room.hostId && <Crown size={14} aria-label="房主"/>}</strong><span>{!member.online ? '已离线' : speaking ? '正在说话' : inVoice ? '已加入语音' : '在线'}{desktop&&member.id===room.selfId&&' · 你'}</span></div><span className={'music-member-presence' + (member.online?' online':'')}/></div>;
    })}</div>
  </section>;
}
function Chat({ room, connected, send, visible }) {
  const [text,setText] = useState('');
  const [emoji,setEmoji] = useState(false);
  const [voices,setVoices] = useState(false);
  const [pending,setPending] = useState(false);
  const ref = useRef(null), audio = useRef(null), seen = useRef(null);
  const last = room.messages.at(-1)?.id;
  const lastScrolled = useRef(null);
  useEffect(()=>{
    if(visible && ref.current && lastScrolled.current!==last){
      ref.current.scrollTop=ref.current.scrollHeight;
      lastScrolled.current=last;
    }
  },[last,visible]);
  function play(src) { if(!src)return; audio.current?.pause(); const a=new Audio(src);audio.current=a;void a.play().catch(()=>{}); }
  useEffect(()=>{
    if(seen.current===null){seen.current=new Set(room.messages.filter(m=>m.kind==='voice').map(m=>m.id));return;}
    const fresh=room.messages.filter(m=>m.kind==='voice'&&!seen.current.has(m.id));
    fresh.forEach(m=>seen.current.add(m.id));if(fresh.length)play(fresh.at(-1).src);
  },[room.messages]);
  useEffect(()=>()=>audio.current?.pause(),[]);
  return <section className="music-panel music-chat" aria-label="房间聊天"><div className="music-panel-header"><h2><MessageCircle size={19}/> 聊天</h2></div>
    <div ref={ref} role="log" className="music-messages">{room.messages.map(m=>m.kind==='system'?<p className="music-system" key={m.id}>{m.text}</p>:<div className={'music-message'+(m.from===room.selfId?' own':'')} key={m.id}><Avatar name={m.name}/><div><span>{m.name}</span>{m.kind==='voice'?<button type="button" onClick={()=>play(m.src)}><Volume2 size={15}/>{m.text}</button>:<p>{m.text}</p>}</div></div>)}</div>
    {(emoji||voices)&&<div className="music-reactions">{emoji?reactions.map(r=><button type="button" key={r} onClick={()=>{setEmoji(false);void send('chat:send',{reaction:r});}}>{r}</button>):chatVoices.map(v=><button type="button" key={v.id} onClick={()=>{setVoices(false);void send('chat:send',{voice:v.id});}}>{v.text}</button>)}</div>}
    <form className="music-chat-form" onSubmit={async e=>{e.preventDefault();if(!text.trim()||pending)return;setPending(true);if(await send('chat:send',{text:text.trim()}))setText('');setPending(false);}}>
      <button className="icon-button" type="button" aria-label="表情" disabled={!connected} onClick={()=>{setEmoji(!emoji);setVoices(false);}}><Smile size={20}/></button><button className="icon-button" type="button" aria-label="快捷语音" disabled={!connected} onClick={()=>{setVoices(!voices);setEmoji(false);}}><Volume2 size={20}/></button>
      <input aria-label="聊天消息" placeholder="说点什么…" value={text} maxLength={200} onChange={e=>setText(e.target.value)}/><button className="icon-button" aria-label="发送消息" disabled={!connected||pending||!text.trim()}><Send size={20}/></button>
    </form>
  </section>;
}
export function Room({ room, connected, send, notify, leave, voice, roomHeaderTarget }) {
  const desktop = useDesktop();
  const [desktopTab,setDesktopTab] = useState('search');
  const [mobileTab,setMobileTab] = useState('queue');
  const tab = desktop ? desktopTab : mobileTab;
  const sectionRef = useRef(null);
  function scrollTo(node) {
    if (!node) return;
    node.scrollIntoView({block:'start', behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function setTab(next) {
    if (desktop) setDesktopTab(next);
    else {
      setMobileTab(next);
      // A tab is also a shortcut to the start of its content, even if it
      // was already selected and the user has scrolled deep into a list.
      requestAnimationFrame(()=>scrollTo(sectionRef.current));
    }
  }
  const unread = useUnreadChat(room,tab==='chat');
  const [settings,setSettings] = useState(false);
  const [invitation,setInvitation] = useState(null);
  const [inviting,setInviting] = useState(false);
  const player = useMusic(room,connected,voice);
  const action = (name,payload={})=>send('music:action',{action:name,...payload});
  useMusicMediaSession(room,connected,player,voice,action);
  const playerRef = useRef(null);
  const [mini,setMini] = useState(false);
  useEffect(()=>{
    const node=playerRef.current;
    if(!node || typeof IntersectionObserver === 'undefined')return;
    const observer=new IntersectionObserver(([entry])=>setMini(!entry.isIntersecting&&entry.boundingClientRect.bottom<=0));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  const host = room.hostId === room.selfId;
  async function invite() {
    setInviting(true);
    try { const result=await request('room:invite');const url=new URL('/room/'+room.code,location.origin);url.hash='invite='+result.invite.token;setInvitation({url:url.href,expiresAt:result.invite.expiresAt}); }
    catch(error){notify(error.message);}finally{setInviting(false);}
  }
  return <main className="container room-scope-music-room">
    <RoomHeaderContent target={roomHeaderTarget}>
      <div className="room-scope-music-room music-header">
        <div className="music-room-title">
          <div className="music-title-text"><span className="music-title-icon" aria-hidden="true"><Headphones size={21}/></span><div><h1>音乐房</h1><span className="music-title-meta">房间 {room.code}<b className="music-title-online"> · {room.members.filter(m=>m.online).length} 人在线</b></span></div></div>
          <div className="music-title-actions">
            {host && <button type="button" className="music-header-action music-header-settings" onClick={()=>setSettings(true)} aria-label="音乐房权限" title="音乐房权限"><Settings2 size={18}/><span>权限</span></button>}
            <button type="button" className="music-header-action" disabled={!connected||inviting} onClick={invite} aria-label="邀请好友" title="邀请好友"><Link2 size={18}/><span className="music-invite-full" aria-hidden="true">邀请好友</span><span className="music-invite-short" aria-hidden="true">邀请</span></button>
            <button type="button" className="music-header-action music-header-icon" onClick={leave} aria-label="退出房间" title="退出房间"><LogOut size={19}/></button>
          </div>
        </div>
      </div>
    </RoomHeaderContent>
    {!connected&&<p className="music-reconnect" role="status"><WifiOff size={18}/> 网络重连中，恢复后将同步房间。</p>}
    <div className="music-layout">
      <div className="music-stage">
        <Player {...{room,connected,player,action}} containerRef={playerRef}/>
        <div className="music-mobile-voice"><div><Mic size={17}/><span>语音 · {voice.voiceMembers.length} 人</span></div>{voice.enabled && <button className="icon-button" onClick={voice.toggleMute} aria-label={voice.muted ? '开启麦克风' : '静音麦克风'}>{voice.muted ? <MicOff size={19}/> : <Mic size={19}/>}</button>}<button className="button button-small" type="button" disabled={!connected||voice.busy} onClick={voice.toggle}>{voice.busy ? '连接中…' : voice.enabled ? '退出语音' : '加入语音'}</button></div>
      </div>
      <aside className="music-station" aria-label="音乐房操作台">
        <div className="music-station-anchor" ref={sectionRef} aria-hidden="true"/>
        <nav className="music-tabs" aria-label="音乐房功能">{(desktop?desktopTabs:tabs).map(([id,label,Icon])=><button key={id} type="button" className={tab===id?'active':''} aria-pressed={tab===id} onClick={()=>setTab(id)}><Icon size={19}/>{label}{id==='queue'&&(desktop||room.music.queue.length>0)&&<span className="music-tab-count">{room.music.queue.length}</span>}{id==='members'&&<span>{room.members.filter(m=>m.online).length}</span>}{id==='chat'&&unread>0&&tab!=='chat'&&<span className="music-chat-unread" aria-label={unread+' 条未读消息'}>{unread>99?'99+':unread}</span>}</button>)}</nav>
        <div className="music-station-pane" hidden={tab!=='search'}><SearchPanel {...{room,connected,action}}/></div>
        <div className="music-station-pane" hidden={tab!=='queue'}><Queue {...{room,connected,action,setTab}} visible={tab==='queue'}/></div>
        <div className="music-station-pane" hidden={tab!=='chat'}><Chat {...{room,connected,send}} visible={tab==='chat'}/></div>
      </aside>
      <div className="music-audience" hidden={!desktop&&tab!=='members'}><Members {...{room,voice,connected,player,desktop}}/></div>
    </div>
    {!desktop&&<button type="button" className={'music-region-jump'+(mini?' above-mini':'')} aria-label={mini?'返回主播放器':'前往音乐房操作区'} title={mini?'返回主播放器':'前往音乐房操作区'} onClick={()=>scrollTo(mini?playerRef.current:sectionRef.current)}>{mini?<ChevronsUp size={25}/>:<ChevronsDown size={25}/>}</button>}
    {mini&&<MiniPlayer {...{room,connected,player,action}} onExpand={()=>scrollTo(playerRef.current)}/>}
    {settings&&host&&<Settings {...{room,connected,action}} close={()=>setSettings(false)}/>}
    {invitation&&<InviteDialog code={room.code} {...invitation} onClose={()=>setInvitation(null)} onRefresh={invite} refreshing={inviting} connected={connected}/>}
  </main>;
}
