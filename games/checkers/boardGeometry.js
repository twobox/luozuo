import { campFor, campNames, inGoal, jumpTargets, legalTargets, positions } from './rules.js';

// The cube grid is projected with a uniform scale. Do not rotate or stretch the
// normalized left/top values independently: all six neighbor distances must match.
export const SPACING = 54;
export const BOARD_WIDTH = 720;
export const BOARD_HEIGHT = 820;
const CX = BOARD_WIDTH / 2;
const CY = BOARD_HEIGHT / 2;
const SQRT3 = Math.sqrt(3);
const CENTER_RADIUS = 4 * SPACING;
const TIP_RADIUS = 4 * SQRT3 * SPACING;
const rad = degrees => degrees * Math.PI / 180;
const round = value => Math.round(value * 1000) / 1000;

export const screenCamps = ['red', 'orange', 'yellow', 'blue', 'green', 'purple'];
export const screenSlots = ['north', 'northeast', 'southeast', 'south', 'southwest', 'northwest'];

export function viewRotation(seat) {
  const index = screenCamps.indexOf(seat);
  return index < 0 ? 0 : (3 - index + 6) % 6;
}

export function seatsForView(rotation) {
  return screenSlots.map((slot, index) => ({ slot, seat: screenCamps[(index - rotation + 6) % 6] }));
}

export function project(coordinate, rotation = 0) {
  const [a, , c] = coordinate;
  const x = SPACING * (a + c / 2);
  const y = SPACING * SQRT3 / 2 * c;
  const angle = rad(rotation * 60);
  return { x: round(CX + x * Math.cos(angle) - y * Math.sin(angle)),
    y: round(CY + x * Math.sin(angle) + y * Math.cos(angle)) };
}

export function boardPoints(rotation = 0) {
  return positions.map(position => project(position.coordinate, rotation));
}

function polar(degrees, radius, center = { x: CX, y: CY }) {
  return { x: round(center.x + radius * Math.cos(rad(degrees))), y: round(center.y + radius * Math.sin(rad(degrees))) };
}

export const polygonPoints = points => points.map(({ x, y }) => `${x},${y}`).join(' ');

export function starOutline(padding = 0) {
  return polygonPoints(Array.from({ length: 12 }, (_, index) =>
    polar(-90 + index * 30, index % 2 ? CENTER_RADIUS + padding * 0.58 : TIP_RADIUS + padding)));
}

export function campOutline(screenIndex, padding = 0) {
  const angle = -90 + screenIndex * 60;
  return polygonPoints([polar(angle, TIP_RADIUS + padding), polar(angle + 30, CENTER_RADIUS + padding * 0.58),
    polar(angle - 30, CENTER_RADIUS + padding * 0.58)]);
}

// These are the Voronoi cells of the triangular lattice. Adjacent hit regions
// meet at their shared edge instead of overlapping, including after rotation.
export function hitPolygon(point) {
  return polygonPoints(Array.from({ length: 6 }, (_, index) =>
    polar(30 + index * 60, SPACING / SQRT3, point)));
}

export function targetsFor(state, selected) {
  if (!state || selected == null || state.board[selected] !== state.turn) return { steps: [], jumps: [] };
  if (state.jumping && selected !== state.last) return { steps: [], jumps: [] };
  const jumps = jumpTargets(state.board, selected);
  const steps = state.jumping ? [] : legalTargets(state.board, selected).filter(index => !jumps.includes(index));
  return { steps, jumps };
}

export function previewBoard(seated) {
  return positions.map((_, index) => {
    const color = campNames[campFor(index)];
    return seated.includes(color) ? color : null;
  });
}

export function goalCount(board, seat) {
  return board.filter((piece, index) => piece === seat && inGoal(index, seat)).length;
}
