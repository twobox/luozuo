import test from 'node:test';
import assert from 'node:assert/strict';
import { campFor, campNames, connections, createState, positions, setup, play } from './rules.js';
import { BOARD_WIDTH, BOARD_HEIGHT, SPACING, boardPoints, goalCount, hitPolygon, previewBoard, seatsForView, targetsFor, viewRotation } from './boardGeometry.js';

test('all rotations preserve the 121 holes, board bounds and equal neighbor distances', () => {
  for (let rotation = 0; rotation < 6; rotation++) {
    const points = boardPoints(rotation);
    assert.equal(new Set(points.map(p => `${p.x},${p.y}`)).size, 121);
    for (const p of points) assert.ok(p.x > 30 && p.x < BOARD_WIDTH - 30 && p.y > 30 && p.y < BOARD_HEIGHT - 30);
    for (const [a, b] of connections) assert.ok(Math.abs(Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y) - SPACING) < 0.002);
  }
});

test('each local camp sits at the bottom with its opposite at the top', () => {
  for (const color of campNames) {
    const rotation = viewRotation(color);
    assert.equal(seatsForView(rotation).find(seat => seat.slot === 'south').seat, color);
    assert.equal(seatsForView(rotation).find(seat => seat.slot === 'north').seat, campNames[(campNames.indexOf(color) + 3) % 6]);
    const points = boardPoints(rotation).filter((_, index) => campNames[campFor(index)] === color);
    assert.ok(points.every(p => p.y > BOARD_HEIGHT / 2));
    assert.ok(Math.abs(points.reduce((sum, p) => sum + p.x, 0) / points.length - BOARD_WIDTH / 2) < 0.001);
  }
});

test('neighbor hit hexagons share their edge without overlapping', () => {
  const point = { x: 0, y: 0 };
  const other = { x: SPACING, y: 0 };
  const xs = hitPolygon(point).split(' ').map(p => Number(p.split(',')[0]));
  const xsOther = hitPolygon(other).split(' ').map(p => Number(p.split(',')[0]));
  assert.equal(Math.max(...xs), SPACING / 2);
  assert.equal(Math.min(...xsOther), SPACING / 2);
});

test('preview and goal counts distinguish seats, starting camps and target camps', () => {
  const board = previewBoard(['red', 'blue']);
  assert.equal(board.filter(Boolean).length, 20);
  assert.equal(goalCount(board, 'red'), 0);
  const completed = previewBoard(['blue']).map(piece => piece === 'blue' ? 'red' : null);
  assert.equal(goalCount(completed, 'red'), 10);
});

test('presentation separates ordinary moves and jumps and never offers an ordinary step mid-chain', () => {
  const state = setup(createState(), ['red', 'blue']);
  const { jumps } = targetsFor(state, 4);
  assert.ok(jumps.includes(15));
  const jumped = play(state, 'red', { type: 'move', from: 4, to: 15, id: state.id, version: state.version }).state;
  assert.deepEqual(targetsFor(jumped, 15).steps, []);
  assert.ok(targetsFor(jumped, 15).jumps.includes(4));
  assert.deepEqual(targetsFor(jumped, 5), { steps: [], jumps: [] });
});
