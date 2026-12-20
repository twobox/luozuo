import { useEffect, useRef, useState } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';

const LEVEL_LABELS = ['静音', '1 档', '2 档', '3 档', '4 档'];

function SoundLevel({ icon: Icon, label, level, onChange }) {
  return (
    <label className="pdk-sound-level">
      <span><Icon size={15} aria-hidden="true" />{label}<small>{LEVEL_LABELS[level] ?? ''}</small></span>
      <input
        type="range"
        min="0"
        max="4"
        step="1"
        value={level}
        aria-label={label}
        onChange={event => onChange(Number(event.target.value))}
      />
    </label>
  );
}

export function FloatingSoundControl({ bgmLevel, soundLevel, onBgmChange, onSoundChange }) {
  const [open, setOpen] = useState(false);
  const controlRef = useRef(null);
  const muted = bgmLevel <= 0 && soundLevel <= 0;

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
    if (muted) {
      onBgmChange(2);
      onSoundChange(4);
      return;
    }
    onBgmChange(0);
    onSoundChange(0);
  }

  return (
    <div ref={controlRef} className="pdk-sound-control">
      <button
        type="button"
        className="icon-button pdk-sound-trigger"
        aria-label={muted ? '打开声音设置' : '声音设置'}
        aria-expanded={open}
        title="声音设置"
        onClick={() => setOpen(current => !current)}
      >
        {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      </button>
      {open && (
        <div className="pdk-sound-popover" role="dialog" aria-label="声音设置">
          <SoundLevel icon={Music} label="背景音乐" level={bgmLevel} onChange={onBgmChange} />
          <SoundLevel icon={Volume2} label="操作音效" level={soundLevel} onChange={onSoundChange} />
          <button type="button" className="pdk-sound-mute" onClick={toggleMute}>
            {muted ? '打开声音' : '全部静音'}
          </button>
        </div>
      )}
    </div>
  );
}
