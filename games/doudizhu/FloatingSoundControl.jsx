import { useEffect, useRef, useState } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { gameVolumeLabel, gameVolumeLevelFromPercent, gameVolumePercent } from '../../src/gameAudio.js';
import { soundMuteTransition } from './roomPresentation.js';

function SoundLevel({ icon: Icon, label, level, onChange }) {
  return (
    <label className="template-sound-level">
      <span><Icon size={15} aria-hidden="true" />{label}<small>{gameVolumeLabel(level)}</small></span>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={gameVolumePercent(level)}
        aria-label={label}
        aria-valuetext={gameVolumeLabel(level)}
        onChange={event => onChange(gameVolumeLevelFromPercent(event.target.value))}
      />
    </label>
  );
}

export function FloatingSoundControl({ bgmLevel, soundLevel, onBgmChange, onSoundChange }) {
  const [open, setOpen] = useState(false);
  const controlRef = useRef(null);
  const muted = bgmLevel <= 0 && soundLevel <= 0;
  const restore = useRef({ bgm: 2, sound: 4 });

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = event => {
      if (!controlRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function toggleMute() {
    const next = soundMuteTransition({ bgm: bgmLevel, sound: soundLevel }, restore.current);
    restore.current = next.restore;
    onBgmChange(next.levels.bgm);
    onSoundChange(next.levels.sound);
  }

  return (
    <div ref={controlRef} className="template-sound-control">
      <button
        type="button"
        className="icon-button template-sound-trigger"
        aria-label={muted ? '打开声音设置' : '声音设置'}
        aria-expanded={open}
        title="声音设置"
        onClick={() => setOpen(current => !current)}
      >
        {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      </button>
      {open && (
        <div className="template-sound-popover" role="dialog" aria-label="声音设置">
          <SoundLevel icon={Music} label="背景音乐" level={bgmLevel} onChange={onBgmChange} />
          <SoundLevel icon={Volume2} label="操作音效" level={soundLevel} onChange={onSoundChange} />
          <button type="button" className="template-sound-mute" onClick={toggleMute}>
            {muted ? '打开声音' : '全部静音'}
          </button>
        </div>
      )}
    </div>
  );
}
