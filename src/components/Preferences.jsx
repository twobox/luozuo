import { useState } from 'react';
import { Check, ChevronRight, Headphones, Monitor, Moon, Music2, Settings2, Sun, UserRound, Volume2 } from 'lucide-react';
import { avatarById, avatarPresets } from '../../shared/avatars.js';
import { gameAudioLevel, gameBgmLevel, gameVolumeLevelFromPercent, gameVolumePercent, setGameAudioLevel, setGameBgmLevel } from '../gameAudio.js';
import { normalizeNickname, readVoiceLevel, saveVoiceLevel, readShortcutVoiceLevel, saveShortcutVoiceLevel } from '../lobbyPreferences.js';
import { Dialog } from './Common.jsx';

export function ProfileAvatar({ avatar, className = '' }) {
  const preset = avatarById.get(avatar);
  return <span className={'profile-avatar ' + (preset ? 'profile-avatar-' + preset.color : 'profile-avatar-default') + ' ' + className} aria-hidden="true">
    {preset ? <span>{preset.glyph}</span> : <UserRound size="57%" strokeWidth={1.8} />}
  </span>;
}

function ProfileForm({ name, avatar, onSave }) {
  const [draftName, setDraftName] = useState(name);
  const [draftAvatar, setDraftAvatar] = useState(avatar);
  const [error, setError] = useState('');
  function submit(event) {
    event.preventDefault();
    const valid = normalizeNickname(draftName);
    if (valid === null) { setError('昵称最多 16 个字符，请勿使用控制字符'); return; }
    onSave(valid, draftAvatar);
  }
  return <form className="profile-form" onSubmit={submit}>
    <div className="profile-fields">
      <div className="profile-summary">
        <ProfileAvatar avatar={draftAvatar} />
        <div><strong dir="auto">{draftName.trim() || '我的资料'}</strong><span>仅保存在当前浏览器，无需注册</span></div>
      </div>
      <label className="field profile-name-field">昵称
        <input value={draftName} placeholder="输入昵称（下次入房时使用）" onChange={event => { setDraftName(event.target.value); setError(''); }} maxLength={32} autoComplete="nickname" />
      </label>
    </div>
    <div className="profile-avatar-panel">
      <div className="profile-avatar-heading"><strong>选择头像</strong>{draftAvatar && <button type="button" className="text-button" onClick={() => setDraftAvatar(null)}>恢复默认</button>}</div>
      <div className="profile-avatar-grid" aria-label="内置头像">
        {avatarPresets.map(item => <button type="button" key={item.id} className="profile-avatar-option" aria-label={item.label + '头像'} aria-pressed={item.id === draftAvatar} onClick={() => setDraftAvatar(item.id)}>
          <ProfileAvatar avatar={item.id} />
          <span>{item.label}</span>
          {item.id === draftAvatar && <span className="profile-avatar-selected"><Check size={12} strokeWidth={3} /></span>}
        </button>)}
      </div>
    </div>
    <div className="profile-submit">
      <p className="profile-note">昵称下次入房生效；采用公共头像的房间会显示所选头像。</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary profile-save" type="submit">保存资料 <ChevronRight size={18} /></button>
    </div>
  </form>;
}

function VolumeSetting({ label, icon: Icon, value, onChange, step = 1 }) {
  const percent = gameVolumePercent(value);
  return <label className="preference-volume">
    <span className="preference-volume-label"><Icon size={18} /><strong>{label}</strong><output>{percent === 0 ? '静音' : `${percent}%`}</output></span>
    <input aria-label={label} type="range" min="0" max="100" step={step} value={percent} onChange={event => onChange(gameVolumeLevelFromPercent(event.target.value))} />
  </label>;
}
function SettingsForm({ theme, onTheme }) {
  const [sound, setSound] = useState(gameAudioLevel);
  const [bgm, setBgm] = useState(gameBgmLevel);
  const [voice, setVoice] = useState(readVoiceLevel);
  const [shortcutVoice, setShortcutVoice] = useState(readShortcutVoiceLevel);
  return <div className="profile-settings">
    <section aria-label="声音设置" className="preference-section">
      <h3>声音</h3>
      <VolumeSetting label="游戏音效" icon={Volume2} value={sound} onChange={level => { setGameAudioLevel(level); setSound(level); }} />
      <VolumeSetting label="背景音乐" icon={Music2} value={bgm} onChange={level => { setGameBgmLevel(level); setBgm(level); }} />
      <VolumeSetting label="语音音量" icon={Headphones} value={voice} step={25} onChange={level => { saveVoiceLevel(level); setVoice(level); }} />
      <VolumeSetting label="快捷语音音量" icon={Volume2} value={shortcutVoice} onChange={level => { saveShortcutVoiceLevel(level); setShortcutVoice(level); }} />
      <p className="profile-note">声音设置为通用偏好；房间可以采用，也可以保留独立设置。</p>
    </section>
    <section aria-label="大厅外观" className="preference-section">
      <h3>大厅外观</h3>
      <div className="preference-theme">
        {[['system', '跟随系统', Monitor], ['light', '浅色', Sun], ['dark', '深色', Moon]].map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={theme === id} onClick={() => onTheme(id)}><Icon size={22} /><span>{label}</span></button>)}
      </div>
      <p className="profile-note">设置即时保存；游戏房间仍按原有外观规则显示。</p>
    </section>
  </div>;
}
export function Preferences({ name, avatar, theme, onSave, onTheme, onClose }) {
  const [tab, setTab] = useState('profile');
  return <Dialog title="个人资料与设置" onClose={onClose} className="preferences-dialog">
    <div className="preference-tabs" role="group" aria-label="个人设置分类">
      <button type="button" aria-pressed={tab === 'profile'} onClick={() => setTab('profile')}><UserRound size={17} /> 个人资料</button>
      <button type="button" aria-pressed={tab === 'settings'} onClick={() => setTab('settings')}><Settings2 size={17} /> 全局设置</button>
    </div>
    <div hidden={tab !== 'profile'}><ProfileForm {...{ name, avatar, onSave }} /></div>
    {tab === 'settings' && <SettingsForm {...{ theme, onTheme }} />}
  </Dialog>;
}
