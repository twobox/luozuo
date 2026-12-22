import { useLayoutEffect, useRef, useState } from 'react';
import { freshTableAction } from './presentation.js';

const center = node => {
  if (!node) return null;
  const r = node.getBoundingClientRect();
  return r.width && r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

export function useTableMotion({ root, state, result, connected, ownSeat }) {
  const previous = useRef(null);
  const selectedOrigins = useRef(null);
  const [heldResult, setHeldResult] = useState(null);
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const liveWin = !reduce && Boolean(result && previous.current?.result === false &&
    freshTableAction(previous.current, state, connected)?.type === 'play');
  // Show the real winning move for a short moment before its result panel.
  // The match is already ended on the server, and no action becomes enabled.
  const finalMove = liveWin || Boolean(result && heldResult === state?.id);

  function rememberHand(cards) {
    const coords = {};
    for (const node of root.current?.querySelectorAll('.pdk-hand [data-card]') ?? []) {
      if (cards.includes(Number(node.dataset.card))) coords[node.dataset.card] = center(node.querySelector(".pdk-hand-face") ?? node);
    }
    selectedOrigins.current = { id: state?.id, version: state?.version, coords };
  }

  useLayoutEffect(() => {
    const prior = previous.current;
    const action = freshTableAction(prior, state, connected);
    previous.current = state ? { id: state.id, version: state.version, connected, result: Boolean(result), hand: state.hand ?? [] } : null;
    const panel = root.current;
    const animations = [];
    const animate = (element, frames, options) => {
      if (!element?.animate) return;
      animations.push(element.animate(frames, options));
    };
    let holdTimer;
    if (liveWin) {
      setHeldResult(state.id);
      holdTimer = setTimeout(() => setHeldResult(null), 560);
    } else setHeldResult(null);

    if (action && panel && !reduce && document.visibilityState !== 'hidden') {
      const isSelf = action.seat === ownSeat?.id;
      const source = isSelf ? panel.querySelector('.pdk-self-head') :
        Array.from(panel.querySelectorAll('.pdk-seat')).find(node => node.dataset.seat === action.seat);
      const sourceHead = isSelf ? panel.querySelector('.pdk-hand') : source?.querySelector('.pdk-seat-head');
      if (action.type === 'play' && state.trick?.seat === action.seat) {
        const ownOrigins = selectedOrigins.current;
        const origin = center(sourceHead) ?? center(source);
        const cards = panel.querySelectorAll('.pdk-trick-cards [data-played-card]');
        for (const [index, node] of Array.from(cards).entries()) {
          const end = center(node);
          const cardOrigin = isSelf && ownOrigins?.id === state.id && ownOrigins.version === prior.version
            ? ownOrigins.coords[node.dataset.playedCard] : null;
          const start = cardOrigin ?? origin;
          if (!end || !start) continue;
          const dx = start.x - end.x, dy = start.y - end.y;
          animate(node, [
            { transform: `translate(${dx}px,${dy}px) scale(.70)`, opacity: .92, zIndex: 4 },
            { transform: `translate(${dx*.08}px,${dy*.08}px) scale(1.035)`, opacity: 1, offset: .86, zIndex: 4 },
            { transform: 'translate(0,0) scale(1)', opacity: 1, zIndex: 4 },
          ], { duration: 420, delay: Math.min(index*8,32), easing: 'cubic-bezier(.23,.75,.24,1)', fill: 'backwards' });
        }
        selectedOrigins.current = null;
      }
      const ownAction = source?.querySelector('.pdk-last-action');
      animate(ownAction, [{opacity:.5,transform:'scale(.88)'},{opacity:1,transform:'scale(1)'}], {duration:220,easing:'ease-out'});
      // A green pulse belongs to a genuine play only. Passing updates the
      // subdued seat record but never identifies that seat as the target owner.
      if (action.type === 'play') animate(isSelf ? source?.querySelector('.pdk-avatar') : source?.querySelector('.pdk-seat-head .avatar'),
        [{filter:'drop-shadow(0 0 9px #a8e4d2)',transform:'scale(1.13)'},{filter:'none',transform:'scale(1)'}], {duration:520,easing:'ease-out'});
      if (action.type === 'draw') {
        const face = panel.querySelector(`.pdk-draw-slot[data-draw-index="${action.index}"] .pdk-card`);
        animate(face, [{transform:'rotateY(85deg)',opacity:.7},{transform:'rotateY(0)',opacity:1}], {duration:280,easing:'ease-out'});
      }
      if (action.type === 'banker') {
        for (const [index, face] of Array.from(panel.querySelectorAll('.pdk-hand-face')).entries()) {
          animate(face, [{opacity:.45},{opacity:1}], {duration:240,delay:Math.min(index*16,65),easing:'ease-out'});
        }
      }
      if (action.drewSeat) {
        const stock = center(panel.querySelector('.pdk-stock'));
        const selfDraw = action.drewSeat === ownSeat?.id;
        const recipient = Array.from(panel.querySelectorAll('.pdk-seat')).find(node => node.dataset.seat === action.drewSeat);
        const newCard = selfDraw ? Array.from(panel.querySelectorAll('.pdk-hand [data-card]'))
          .find(node => !prior.hand.includes(Number(node.dataset.card)))?.querySelector('.pdk-hand-face')
          : recipient?.querySelector('.pdk-draw-indicator');
        const destination = center(newCard);
        if (stock && destination) {
          animate(newCard, [
            {transform:`translate(${stock.x-destination.x}px,${stock.y-destination.y}px) scale(.55)`,opacity:.85},
            {transform:'translate(0,0) scale(1)',opacity:1,offset:.8},
            {transform:'translate(0,0) scale(1)',opacity:selfDraw ? 1 : 0},
          ], {duration:460,easing:'ease-out',fill:'backwards'});
        }
      }
    }
    return () => {
      clearTimeout(holdTimer);
      for (const animation of animations) animation.cancel();
    };
    // Clock, chat and selection updates must never replay a confirmed action.
  }, [state?.id, state?.version, connected, Boolean(result)]);
  return { finalMove, rememberHand };
}
