import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Users, Volume2 } from 'lucide-react';

import { gameVolumeLabel, gameVolumeLevelFromPercent, gameVolumePercent } from '../../src/gameAudio.js';

export function FloatingVoiceControl({ voice, connected }) {
  const [open, setOpen] = useState(false);
  const controlRef = useRef(null);
  const count = voice.voiceMembers.length;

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

  const label = voice.busy
    ? '连接语音'
    : voice.enabled
      ? (voice.muted ? '开启麦克风' : '静音麦克风')
      : '房间语音';

  return (
    <div ref={controlRef} className={'voice-control' + (voice.enabled ? ' voice-control-active' : '')}>
      <button
        type="button"
        className="icon-button voice-trigger"
        aria-label={label}
        aria-expanded={open}
        title={label}
        onClick={() => setOpen(current => !current)}
      >
        {voice.enabled ? (voice.muted ? <MicOff size={18} /> : <Mic size={18} />) : <Mic size={18} />}
      </button>
      {open && (
        <div className="voice-popover" role="dialog" aria-label="房间语音">
          <div className="voice-popover-heading">
            <div>
              <strong>房间语音</strong>
              <span><Users size={13} /> {count ? `${count} 人已加入` : '还没有人加入'}</span>
            </div>
            <span className={'voice-status' + (voice.enabled ? ' voice-status-on' : '')}>
              {voice.busy ? '连接中' : voice.enabled ? '已加入' : '未加入'}
            </span>
          </div>
          <label className="voice-volume-level">
            <span><Volume2 size={15} />接收音量<small>{gameVolumeLabel(voice.volume)}</small></span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={gameVolumePercent(voice.volume)}
              aria-label="语音接收音量"
              aria-valuetext={gameVolumeLabel(voice.volume)}
              onChange={event => voice.setVolume(gameVolumeLevelFromPercent(event.target.value))}
            />
          </label>
          {voice.enabled && (
            <button type="button" className="voice-popover-secondary" onClick={voice.toggleMute}>
              {voice.muted ? <Mic size={15} /> : <MicOff size={15} />}
              {voice.muted ? '开启麦克风' : '静音麦克风'}
            </button>
          )}
          <button
            type="button"
            className={'voice-popover-action' + (voice.enabled ? ' voice-popover-leave' : '')}
            disabled={!connected || voice.busy}
            onClick={() => void voice.toggle()}
          >
            {voice.enabled ? <MicOff size={15} /> : <Mic size={15} />}
            {voice.busy ? '连接中…' : voice.enabled ? '退出语音' : '加入语音'}
          </button>
        </div>
      )}
    </div>
  );
}
