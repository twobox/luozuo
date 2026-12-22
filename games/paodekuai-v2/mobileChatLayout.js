// Geometry for the V2 phone chat layer. Coordinates are relative to the
// immersive room, not the document; nothing here changes the table's grid.
export const PHONE_CHAT_QUERY = '(max-width: 900px) and (orientation: portrait), (orientation: landscape) and (max-height: 550px)';
const GAP = 4;
const rect = (x, y, width, height) => ({ x, y, width, height, right: x + width, bottom: y + height });
const overlaps = (a, b, gap = GAP) => a.x < b.right + gap && a.right > b.x - gap &&
  a.y < b.bottom + gap && a.bottom > b.y - gap;

function findSpace(bounds, obstacles, widths, heights, align = 'right', anchorOnly = false) {
  for (const height of heights) for (const width of widths) {
    if (width > bounds.width || height > bounds.height) continue;
    const firstX = align === 'right' ? bounds.right - width : bounds.x;
    const xs = anchorOnly ? [firstX] : [
      firstX, bounds.x, bounds.right - width, bounds.x + (bounds.width - width) / 2,
      ...obstacles.flatMap(o => [o.x - GAP - width, o.right + GAP]),
    ];
    const ys = [bounds.bottom - height, bounds.y, ...obstacles.flatMap(o => [o.y - GAP - height, o.bottom + GAP])];
    const choices = [];
    for (const x of xs) for (const y of ys) {
      const box = rect(Math.round(x), Math.round(y), width, height);
      if (box.x < bounds.x || box.right > bounds.right || box.y < bounds.y || box.bottom > bounds.bottom ||
          obstacles.some(o => overlaps(box, o))) continue;
      choices.push(box);
    }
    // Favor the bottom edge for thumb access, then the requested side.
    choices.sort((a, b) => b.y - a.y || (align === 'right' ? b.x - a.x : a.x - b.x));
    if (choices.length) return choices[0];
  }
  return null;
}

export function phoneChatLayout({ width, height, top, footerTop, toolbarTop = 0, toolbarBottom = top,
  previewTop = top, previewHeight = 18, obstacles = [], visibleBottom = height, visibleTop = 0, insetLeft = 0, insetRight = 0 }) {
  const left = Math.ceil(insetLeft) + 6, right = Math.floor(width - insetRight) - 6;
  const end = Math.floor(Math.min(footerTop, visibleBottom));
  const start = Math.ceil(Math.max(top, visibleTop)) + 2;
  const bounds = rect(left, start, Math.max(0, right - left), Math.max(0, end - start - 2));
  const entry = findSpace(bounds, obstacles, [44], [44], 'right', true);
  // If a table has no unoccupied right-edge region, keep the original
  // toolbar entry. Never put an interactive control on a player's cards.
  const avoid = entry ? [...obstacles, entry] : obstacles;
  const messageWidth = Math.min(Math.round(width * (width < 600 ? .72 : .43)), 270, bounds.width);
  let messages = findSpace(bounds, avoid, [messageWidth, Math.min(messageWidth, 180)], [60, 40, 20], 'left');
  if (messages) messages = { ...messages, lines: Math.floor(messages.height / 20) };
  else {
    // The old mobile preview track still occupies the exact same 18/22px.
    // Reuse it as a one-line fallback when the entire board is occupied.
    messages = { ...rect(left, previewTop, Math.max(0, right - left), previewHeight), lines: 1 };
  }
  const composeWidth = Math.min(Math.max(0, right - left), 440);
  const keyboard = height - visibleBottom > 90 || visibleTop > 40;
  // Input is explicitly opened. Prefer a collision-free strip; only on
  // very tight screens temporarily replace the toolbar rather than cards.
  let composer = keyboard ? rect(right - composeWidth, Math.max(visibleTop, visibleBottom - 48), composeWidth, 44)
    : findSpace(bounds, obstacles, [composeWidth, Math.min(composeWidth, 300)], [44], 'right');
  if (!composer) composer = rect(right - composeWidth, Math.max(0, Math.round(toolbarTop)),
    composeWidth, Math.max(36, Math.min(44, Math.round(toolbarBottom - toolbarTop))));
  // History/pickers open only on demand. Their scroll area never covers
  // the lower hand or controls (except the OS keyboard's own occlusion).
  const above = composer.y - Math.max(0, visibleTop) - 4;
  const below = Math.min(footerTop, visibleBottom) - composer.bottom - 4;
  const expand = above >= below ? 'up' : 'down';
  return { entry, messages, composer, expand, popupHeight: Math.max(0, Math.min(176, Math.floor(Math.max(above, below)))), keyboard };
}
