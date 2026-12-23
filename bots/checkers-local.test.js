import assert from 'node:assert/strict';
import test from 'node:test';
import { campNames, connections, createState, hasLegalMove, inGoal, jumpTargets, legalTargets, play, positions, setup } from '../games/checkers/rules.js';
import { CHECKERS_MAX_HOPS, chooseCheckersBotAction, goalAssignmentCost, jumpRoutes } from './checkers-local.js';
import { botSupported, botDifficultyOptions } from '../shared/bots.js';
import { chooseBotAction } from '../server/bots.js';

const index = (...coordinate) => positions.findIndex(position => position.coordinate.every((value, axis) => value === coordinate[axis]));
const opening = players => setup(createState(), players ?? ['red', 'blue']);
const select = (view, difficulty = 'hard', random = () => 0) => chooseCheckersBotAction({ view, difficulty, seat: view.turn, random });

function chainFixture() {
  const state = opening();
  const from = index(0, 0, 0);
  const path = [from, index(-2, 0, 2), index(-2, -2, 4), index(-4, -2, 6)];
  const blockers = [index(-1, 0, 1), index(-2, -1, 3), index(-3, -2, 5)];
  assert.ok([...path, ...blockers].every(i => i >= 0));
  state.board.fill(null);
  state.board[from] = 'red';
  for (const i of blockers) state.board[i] = 'blue';
  return { state, path };
}

test('checkers registers the existing three difficulties and dispatches actual moves', () => {
  assert.equal(botSupported('checkers'), true);
  assert.deepEqual(botDifficultyOptions('checkers').map(option => option.id), ['easy', 'standard', 'hard']);
  for (const difficulty of ['easy', 'standard', 'hard']) {
    const s = opening();
    const action = chooseBotAction({ game: 'checkers', seat: s.turn, difficulty, view: s });
    assert.equal(action.id, s.id);
    assert.equal(action.version, s.version);
    assert.equal(action.type, 'move');
    assert.doesNotThrow(() => play(s, s.turn, action));
  }
});

test('search finds the shortest three-hop route without mutating the board or revisiting holes', () => {
  const { state, path } = chainFixture();
  const untouched = state.board.slice();
  const routes = jumpRoutes(state.board, path[0], 12);
  assert.deepEqual(routes.find(route => route.at(-1) === path.at(-1)), path);
  assert.equal(new Set(routes.map(route => route.at(-1))).size, routes.length);
  for (const route of routes) {
    assert.equal(new Set(route).size, route.length);
    let s = state;
    for (let hop = 1; hop < route.length; hop++) {
      assert.ok(jumpTargets(s.board, route[hop - 1]).includes(route[hop]));
      s = play(s, 'red', { type: 'move', from: route[hop - 1], to: route[hop], continueJump: hop < route.length - 1, id: s.id, version: s.version }).state;
    }
  }
  assert.deepEqual(state.board, untouched);
  assert.ok(!jumpRoutes(state.board, path[0], 2).some(route => route.at(-1) === path.at(-1)));
});

test('standard and hard find all three forward hops; easy never exceeds its two-hop budget', () => {
  for (const difficulty of ['easy', 'standard', 'hard']) {
    const { state, path } = chainFixture();
    let s = state, actions = 0, maxHops = 0;
    while (s.turn === 'red' && actions++ < 15) {
      const action = select(s, difficulty);
      s = play(s, 'red', action).state;
      maxHops = Math.max(maxHops, s.jumpCount);
      assert.equal(new Set(s.lastPath).size, s.lastPath.length);
    }
    assert.equal(s.turn, 'blue');
    assert.ok(maxHops <= CHECKERS_MAX_HOPS[difficulty]);
    if (difficulty !== 'easy') {
      assert.deepEqual(s.lastPath, path);
      assert.equal(s.board[path.at(-1)], 'red');
      assert.equal(s.jumpCount, 3);
    }
  }
});

test('a bot ends a chain instead of making the available reverse hop or an ordinary step', () => {
  const s = opening();
  const from = index(0, 0, 0), middle = index(-1, 0, 1), to = index(-2, 0, 2);
  s.board.fill(null); s.board[from] = 'red'; s.board[middle] = 'blue';
  const jumped = play(s, 'red', { type: 'move', id: s.id, version: s.version, from, to, continueJump: true }).state;
  assert.deepEqual(jumpTargets(jumped.board, to), [from]);
  assert.ok(legalTargets(jumped.board, to).length > 1);
  for (const level of ['easy', 'standard', 'hard']) {
    const action = select(jumped, level);
    assert.equal(action.type, 'end-jump');
    const ended = play(jumped, 'red', action).state;
    assert.equal(ended.turn, 'blue');
    assert.deepEqual(ended.lastPath, [from, to]);
  }
});

test('hop budget is enforced even on a resumed chain with more available endpoints', () => {
  const { state, path } = chainFixture();
  const jumped = play(state, 'red', { type: 'move', id: state.id, version: state.version, from: path[0], to: path[1], continueJump: true }).state;
  assert.ok(jumpRoutes(jumped.board, path[1], 3, jumped.lastPath).length > 0);
  for (const [difficulty, limit] of Object.entries(CHECKERS_MAX_HOPS)) {
    assert.equal(select({ ...jumped, jumpCount: limit }, difficulty).type, 'end-jump');
  }
});

test('hard assignment uses distinct destination holes and recognizes the completed camp', () => {
  const goals = positions.flatMap((_, i) => inGoal(i, 'red') ? [i] : []);
  assert.equal(goalAssignmentCost(goals, goals), 0);
  const [a, b] = goals;
  const c = index(0, 0, 0);
  const distance = (x, y) => Math.max(...positions[x].coordinate.map((value, axis) => Math.abs(value - positions[y].coordinate[axis])));
  assert.equal(goalAssignmentCost([a, c], [a, b]), Math.min(distance(c, b), distance(a, b) + distance(c, a)));
});

test('all difficulties immediately occupy the last winning hole whenever possible', () => {
  const s = opening();
  const goals = positions.flatMap((_, i) => inGoal(i, 'red') ? [i] : []);
  const edge = connections.find(([a, b]) => goals.includes(a) !== goals.includes(b));
  const [target, from] = goals.includes(edge[0]) ? edge : edge.slice().reverse();
  s.board.fill(null);
  for (const i of goals) if (i !== target) s.board[i] = 'red';
  s.board[from] = 'red';
  const opponent = s.board.findIndex((piece, i) => !piece && !goals.includes(i) && !inGoal(i, 'blue'));
  s.board[opponent] = 'blue';
  assert.ok(legalTargets(s.board, from).includes(target));
  for (const difficulty of ['easy', 'standard', 'hard']) {
    const action = select(s, difficulty, () => 0.99);
    assert.equal(action.to, target);
    assert.equal(play(s, 'red', action).result?.winner, 'red');
  }
});

test('a late-game bot opens an escape route for an opponent trapped in its last goal hole', () => {
  const s = opening();
  s.board.fill(null);
  for (const [i] of positions.entries()) {
    if (inGoal(i, 'red') && i !== 119) s.board[i] = 'red';
    if (inGoal(i, 'blue') && i !== 5) s.board[i] = 'blue';
  }
  s.board[94] = 'red'; s.board[119] = 'blue';
  assert.deepEqual(legalTargets(s.board, 119), []);
  for (const difficulty of ['standard', 'hard']) {
    let next = s;
    for (let hop = 0; next.turn === 'red' && hop <= CHECKERS_MAX_HOPS[difficulty]; hop++) {
      next = play(next, 'red', select(next, difficulty)).state;
    }
    assert.equal(next.turn, 'blue');
    assert.ok(legalTargets(next.board, 119).length > 0, `${difficulty} must let the blocker leave`);
    assert.ok(jumpRoutes(next.board, 119, 4).some(route => !inGoal(route.at(-1), 'red')));
  }
});

test('only completely blocked players may pass, and a blocked bot advances the turn', () => {
  const s = opening(campNames);
  const red = s.board.flatMap((piece, i) => piece === 'red' ? [i] : []);
  s.board.fill(null);
  for (const i of red) s.board[i] = 'red';
  let fill = 0;
  for (const [i, position] of positions.entries()) {
    if (!s.board[i] && red.some(r => Math.max(...positions[r].coordinate.map((v, axis) => Math.abs(v - position.coordinate[axis]))) <= 2)) {
      s.board[i] = campNames[1 + Math.floor(fill++ / 10)];
    }
  }
  assert.ok(fill < 50);
  assert.equal(hasLegalMove(s.board, 'red'), false);
  const pass = select(s);
  assert.equal(pass.type, 'pass');
  const next = play(s, 'red', pass).state;
  assert.equal(next.turn, 'yellow');
  assert.deepEqual(next.board, s.board);
  assert.equal(next.moves, s.moves);
  assert.equal(next.version, s.version + 1);
  const ordinary = opening();
  assert.throws(() => play(ordinary, 'red', { type: 'pass', id: ordinary.id, version: ordinary.version }), /不能跳过/);
  assert.throws(() => play({ ...s, jumping: true }, 'red', pass), /不能跳过/);
});

test('turn history stores complete chain endpoints once and remains bounded', () => {
  const { state, path } = chainFixture();
  let s = state;
  for (let i = 1; i < path.length; i++) {
    s = play(s, 'red', { type: 'move', id: s.id, version: s.version, from: path[i - 1], to: path[i], continueJump: true }).state;
    assert.equal(s.recentTurns.red, undefined);
  }
  s = play(s, 'red', { type: 'end-jump', id: s.id, version: s.version }).state;
  assert.deepEqual(s.recentTurns.red, [{ from: path[0], to: path.at(-1) }]);
  const red = opening();
  red.recentTurns.red = Array.from({ length: 6 }, () => ({ from: 4, to: 15 }));
  const next = play(red, 'red', { type: 'move', id: red.id, version: red.version, from: 4, to: 15, continueJump: false }).state;
  assert.equal(next.recentTurns.red.length, 6);
});

test('seeded two-player and six-player bot matches finish legally with bounded chains', { timeout: 15_000 }, () => {
  const scenarios = [
    { players: ['red', 'blue'], levels: ['hard', 'easy'], seed: 9 },
    { players: ['red', 'blue'], levels: ['hard', 'easy'], seed: 123 },
    { players: ['red', 'blue'], levels: ['standard', 'standard'], seed: 13 },
    { players: campNames, levels: ['easy', 'standard', 'hard', 'easy', 'standard', 'hard'], seed: 31 },
  ];
  for (const { players, levels, seed } of scenarios) {
    let n = seed;
    const random = () => ((n = Math.imul(n, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
    let s = opening(players), result, turnActions = 0, longest = 0;
    for (let i = 0; i < 1500 && !result; i++) {
      const seat = s.turn, difficulty = levels[players.indexOf(seat)];
      const original = s.board.slice();
      const action = select(s, difficulty, random);
      assert.deepEqual(s.board, original);
      const next = play(s, seat, action);
      assert.equal(next.state.version, s.version + 1);
      assert.equal(next.state.board.filter(Boolean).length, players.length * 10);
      if (action.type === 'move') {
        assert.equal(new Set(next.state.lastPath).size, next.state.lastPath.length);
        assert.ok(next.state.jumpCount <= CHECKERS_MAX_HOPS[difficulty]);
        longest = Math.max(longest, next.state.jumpCount);
      }
      turnActions++;
      assert.ok(turnActions <= CHECKERS_MAX_HOPS[difficulty] + 1);
      if (seat !== next.state.turn) turnActions = 0;
      s = next.state; result = next.result;
    }
    assert.ok(result?.winner, `bot match should complete: ${players.length} players / seed ${seed}`);
    assert.ok(longest >= 2);
    assert.equal(s.board.filter((piece, i) => piece === result.winner && inGoal(i, result.winner)).length, 10);
  }
});
