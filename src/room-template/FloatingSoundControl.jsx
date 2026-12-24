import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const panelRef = useRef(null);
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

  // Keep the anchored dialog inside the visible viewport and its clipping game panel.
  // In short landscape layouts, scroll the dialog itself instead of losing the mute action.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const control = controlRef.current;
    const panel = panelRef.current;
    if (!control || !panel) return undefined;
    const viewport = window.visualViewport;
    const gamePanel = control.closest('.play-panel');
    const margin = 8;
    const gap = 8;
    let frame = 0;
    function position() {
      const anchor = control.getBoundingClientRect();
      const clip = gamePanel?.getBoundingClientRect();
      const left = Math.max(viewport?.offsetLeft ?? 0, clip?.left ?? -Infinity) + margin;
      const top = Math.max(viewport?.offsetTop ?? 0, clip?.top ?? -Infinity) + margin;
      const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth), clip?.right ?? Infinity) - margin;
      const bottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight), clip?.bottom ?? Infinity) - margin;
      const width = Math.max(0, Math.min(220, right - left));
      panel.style.width = width + 'px';
      const below = Math.max(0, bottom - anchor.bottom - gap);
      const above = Math.max(0, anchor.top - top - gap);
      const naturalHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight;
      const opensUp = naturalHeight > below && above > below;
      panel.style.top = opensUp ? 'auto' : 'calc(100% + 8px)';
      panel.style.bottom = opensUp ? 'calc(100% + 8px)' : 'auto';
      panel.style.right = 'auto';
      panel.style.left = (Math.max(left, Math.min(anchor.right - width, right - width)) - anchor.left) + 'px';
      panel.style.maxHeight = (opensUp ? above : below) + 'px';
    }
    function schedule(event) {
      if (panel.contains(event?.target instanceof Node ? event.target : null)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }
    position();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    observer?.observe(control);
    if (gamePanel) observer?.observe(gamePanel);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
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
        <div ref={panelRef} className="template-sound-popover" role="dialog" aria-label="声音设置">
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
