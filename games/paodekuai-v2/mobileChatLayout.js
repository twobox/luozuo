// Geometry for the V2 phone chat layer. Coordinates are relative to the
// immersive room, not the document; nothing here changes the table's grid.
export const PHONE_CHAT_QUERY = '(max-width: 900px) and (orientation: portrait), (orientation: landscape) and (max-height: 550px)';
const GAP = 4;
const COMPOSER_TALL = 88;
const COMPOSER_COMPACT = 44;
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

// Only the two fixed lower corners are candidates for passive chat UI.
// Keep a safe anchor from the preceding turn; once a corner becomes unsafe,
// use the toolbar/preview strip until the viewport or match phase changes.
function fits(box, bounds, obstacles) {
  return box && box.x >= bounds.x && box.right <= bounds.right &&
    box.y >= bounds.y && box.bottom <= bounds.bottom &&
    !obstacles.some(o => overlaps(box, o));
}

export function phoneChatLayout({ width, height, top, footerTop, toolbarTop = 0, toolbarBottom = top,
  previewTop = top, previewHeight = 18, obstacles = [], visibleBottom = height, visibleTop = 0,
  insetLeft = 0, insetRight = 0, seatCount = 0, previous = null }) {
  const left = Math.ceil(insetLeft) + 6, right = Math.floor(width - insetRight) - 6;
  const end = Math.floor(Math.min(footerTop, visibleBottom));
  const start = Math.ceil(Math.max(top, visibleTop)) + 2;
  const bounds = rect(left, start, Math.max(0, right - left), Math.max(0, end - start - 2));
  const landscape = width >= height;
  const dense = (landscape && seatCount >= 4) || (!landscape && width <= 360 && seatCount >= 5);
  const corner = rect(bounds.right - 44, bounds.bottom - 44, 44, 44);
  const candidate = previous ? previous.entry : corner;
  const entry = !dense && fits(candidate, bounds, obstacles) ? candidate : null;
  const avoid = entry ? [...obstacles, entry] : obstacles;
  const messageWidth = Math.min(Math.round(width * (width < 600 ? .72 : .43)), 270, bounds.width);
  let messages = null;
  if (previous) {
    if (!previous.messages.fallback && fits(previous.messages, bounds, avoid)) messages = previous.messages;
  } else {
    for (const h of [60, 40, 20]) {
      for (const w of [messageWidth, Math.min(messageWidth, 180)]) {
        const box = rect(bounds.x, bounds.bottom - h, w, h);
        if (w > 0 && fits(box, bounds, avoid)) { messages = { ...box, lines: h / 20, fallback: false }; break; }
      }
      if (messages) break;
    }
  }
  if (!messages) {
    // Reuse the existing preview track; never add a row or move the board.
    messages = { ...rect(left, previewTop, Math.max(0, right - left), previewHeight), lines: 1, fallback: true };
  }
  const composeWidth = Math.min(Math.max(0, right - left), 440);
  const keyboard = height - visibleBottom > 90 || visibleTop > 40;
  // Prefer a two-row composer with a full-width text field and directly
  // accessible tools. Dense/short tables use the same controls in one row.
  // A keyboard uses the visual viewport, not the layout viewport.
  let composer;
  if (keyboard) {
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);
    const composerHeight = !landscape && visibleHeight >= COMPOSER_TALL + 28
      ? COMPOSER_TALL : Math.min(COMPOSER_COMPACT, Math.max(0, visibleHeight - GAP));
    composer = rect(right - composeWidth, Math.max(visibleTop, visibleBottom - composerHeight - GAP),
      composeWidth, composerHeight);
  } else {
    const old = previous?.composer;
    if (old && fits(old, bounds, obstacles)) composer = old;
    else composer = findSpace(bounds, obstacles, [composeWidth, Math.min(composeWidth, 300)],
      landscape ? [COMPOSER_COMPACT] : [COMPOSER_TALL, COMPOSER_COMPACT], 'right');
    if (!composer) composer = rect(right - composeWidth, Math.max(0, Math.round(toolbarTop)),
      composeWidth, Math.max(32, Math.min(COMPOSER_COMPACT, Math.round(toolbarBottom - toolbarTop))));
  }
  const compact = composer.height < COMPOSER_TALL;
  const above = composer.y - Math.max(0, visibleTop, toolbarBottom) - GAP;
  const below = Math.min(footerTop, visibleBottom) - composer.bottom - GAP;
  const expand = above >= below ? 'up' : 'down';
  return { entry, messages, composer, compact, expand,
    popupHeight: Math.max(0, Math.min(240, Math.floor(Math.max(above, below)))), keyboard };
}
