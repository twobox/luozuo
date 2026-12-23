import { normalizeBotDifficulty } from '../shared/bots.js';
import { campFor, campNames, inGoal, jumpTargets, legalTargets, positions } from '../games/checkers/rules.js';

// Cube-coordinate distance is independent of how the player's board is rotated.
const distances = positions.map(a => positions.map(b => Math.max(...a.coordinate.map((value, axis) =>
  Math.abs(value - b.coordinate[axis])))));
const center = positions.findIndex(p => p.coordinate.every(value => value === 0));
const infoBySeat = Object.fromEntries(campNames.map((seat, camp) => {
  const goals = positions.flatMap((_, index) => inGoal(index, seat) ? [index] : []);
  const tip = goals.reduce((best, index) => distances[center][index] > distances[center][best] ? index : best);
  const nearest = positions.map((_, index) => Math.min(...goals.map(goal => distances[index][goal])));
  return [seat, { camp, goals, goalSet: new Set(goals), tip, nearest }];
}));

export const CHECKERS_MAX_HOPS = Object.freeze({ easy: 2, standard: 8, hard: 12 });
const piecesFor = (board, seat) => board.flatMap((piece, index) => piece === seat ? [index] : []);

// Only the moving piece changes position within a chain. Keeping every other
// piece fixed makes this a finite breadth-first search over actual legal jumps.
// Each reachable endpoint has one shortest route, and a hole already visited
// in this turn can never be used again by the bot (humans remain unrestricted).
export function jumpRoutes(board, from, limit, previous = []) {
  if (!board[from] || limit < 1) return [];
  const moving = board.slice();
  const piece = moving[from];
  moving[from] = null;
  const seen = new Set([...previous, from]);
  const queue = [[from]];
  const routes = [];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const path = queue[cursor];
    if (path.length > limit) continue;
    const current = path.at(-1);
    moving[current] = piece;
    const targets = jumpTargets(moving, current);
    moving[current] = null;
    for (const to of targets) {
      if (seen.has(to)) continue;
      seen.add(to);
      const next = [...path, to];
      routes.push(next);
      queue.push(next);
    }
  }
  return routes;
}

function candidates(board, seat, limit, jumpingFrom = null, previous = []) {
  const result = [];
  const froms = jumpingFrom == null ? piecesFor(board, seat) : [jumpingFrom];
  for (const from of froms) {
    if (board[from] !== seat) continue;
    if (jumpingFrom == null) {
      const jumps = new Set(jumpTargets(board, from));
      for (const to of legalTargets(board, from)) {
        if (!jumps.has(to)) result.push({ path: [from, to], jump: false });
      }
    }
    for (const path of jumpRoutes(board, from, limit, previous)) result.push({ path, jump: true });
  }
  return result;
}

// Exact minimum-cost assignment of own pieces to *different* goal holes.
// Hungarian matching is O(n^3), with n at most ten. This prevents a late-game
// bot from treating all ten pieces as if they could occupy the same tip hole.
export function goalAssignmentCost(pieces, goals) {
  if (!pieces.length) return 0;
  const n = pieces.length, m = goals.length;
  if (n > m) return Infinity;
  const u = Array(n + 1).fill(0), v = Array(m + 1).fill(0);
  const match = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    match[0] = i;
    const minimum = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false);
    let column = 0;
    do {
      used[column] = true;
      const row = match[column];
      let delta = Infinity, next = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cost = distances[pieces[row - 1]][goals[j - 1]] - u[row] - v[j];
        if (cost < minimum[j]) { minimum[j] = cost; way[j] = column; }
        if (minimum[j] < delta) { delta = minimum[j]; next = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[match[j]] += delta; v[j] -= delta; }
        else minimum[j] -= delta;
      }
      column = next;
    } while (match[column]);
    do {
      const previous = way[column];
      match[column] = match[previous];
      column = previous;
    } while (column);
  }
  return -v[0] || 0;
}

function scorePosition(board, seat, level) {
  const info = infoBySeat[seat];
  const pieces = piecesFor(board, seat);
  let arrived = 0, depth = 0, home = 0, tipDistance = 0, lagging = 0, squared = 0;
  for (const index of pieces) {
    const distance = info.nearest[index];
    tipDistance += distances[index][info.tip];
    lagging = Math.max(lagging, distance);
    squared += distance * distance;
    if (campFor(index) === info.camp) home++;
    if (info.goalSet.has(index)) {
      arrived++;
      depth += distances[center][index] - 4;
    }
  }
  if (arrived === info.goals.length) return 10_000;
  // In the endgame a foreign piece can be trapped inside our destination by
  // our own pieces. Leaving it a route out is necessary to actually finish;
  // otherwise both camps may forever shuffle already-arrived pieces. Value
  // an open route even if it temporarily costs one occupied destination hole.
  let escapeAccess = 0;
  if (arrived >= 6) for (const index of info.goals) {
    if (board[index] == null || board[index] === seat) continue;
    const targets = [...legalTargets(board, index), ...jumpRoutes(board, index, 4).map(route => route.at(-1))];
    if (!targets.length) continue;
    const progress = Math.max(0, ...targets.map(to => distances[center][index] - distances[center][to]));
    escapeAccess += 13 + Math.min(4, progress) * 3 + (targets.some(to => !info.goalSet.has(to)) ? 9 : 0);
  }
  // All levels value entering the camp and advancing toward its far tip.
  // The deeper holes are more valuable, so the entrance stays open.
  if (level === 'easy') return arrived * 8 + depth * 0.6 - tipDistance * 1.5 - home * 0.4 + escapeAccess;
  if (level === 'standard') return arrived * 9 + depth * 0.85 - tipDistance * 1.8 - home * 1.25 - squared * 0.055 - lagging * 0.6 + escapeAccess;
  return arrived * 9 + depth * 0.75 - goalAssignmentCost(pieces, info.goals) * 2.55 - tipDistance * 0.35
    - home * 1.3 - squared * 0.065 - lagging * 0.85 + escapeAccess;
}

function afterRoute(board, seat, path) {
  const moved = board.slice();
  moved[path[0]] = null;
  moved[path.at(-1)] = seat;
  return moved;
}

// Penalize earlier reversals (and smaller repeated routes) across completed
// turns. No global mutable bot cache, and no penalty can make a legal move fail.
function repeatCost(view, seat, from, to) {
  const history = (view.recentTurns?.[seat] ?? []).slice(-6).reverse();
  return history.reduce((cost, move, age) => cost + (
    move.from === to && move.to === from ? 5 / (age + 1) :
      move.from === from && move.to === to ? 2 / (age + 1) : 0
  ), 0);
}

function rankCandidates(view, seat, level, options) {
  const board = view.board;
  const base = scorePosition(board, seat, level);
  return options.map(option => {
    const { path } = option;
    const from = view.jumping ? view.turnOrigin ?? view.lastPath?.[0] ?? path[0] : path[0];
    const to = path.at(-1);
    const next = path.length === 1 ? board : afterRoute(board, seat, path);
    const positionScore = scorePosition(next, seat, level);
    const value = positionScore - base - (positionScore >= 10_000 ? 0 : repeatCost(view, seat, from, to))
      - Math.max(0, path.length - 2) * 0.04;
    return { ...option, next, positionScore, value };
  });
}

const bestFirst = (a, b) => b.value - a.value || a.path.length - b.path.length || a.path[0] - b.path[0] || a.path.at(-1) - b.path.at(-1);

// A bounded, optimistic own-turn lookahead on just the strongest candidates.
// Other players will move in between; this is a mobility heuristic, not a
// prediction or expensive multiplayer minimax search.
function futureGain(candidate, seat) {
  if (candidate.positionScore >= 10_000) return 0;
  const options = candidates(candidate.next, seat, 5);
  let best = 0;
  for (const { path } of options) {
    const value = scorePosition(afterRoute(candidate.next, seat, path), seat, 'hard') - candidate.positionScore;
    best = Math.max(best, value);
  }
  return Math.min(16, best);
}

export function chooseCheckersBotAction({ seat, difficulty, view, random = Math.random }) {
  if (!view?.board || view.turn !== seat || !infoBySeat[seat]) return null;
  const level = normalizeBotDifficulty(difficulty);
  const base = { id: view.id, version: view.version };
  const from = view.jumping ? view.last : null;
  const remaining = CHECKERS_MAX_HOPS[level] - (view.jumping ? view.jumpCount ?? 1 : 0);
  if (view.jumping && (from == null || view.board[from] !== seat || remaining <= 0)) return { ...base, type: 'end-jump' };
  const options = candidates(view.board, seat, remaining, from, view.jumping ? view.lastPath ?? [] : []);
  if (view.jumping) options.push({ path: [from], jump: true }); // stopping is a real candidate
  if (!options.length) return { ...base, type: 'pass' };
  let ranked = rankCandidates(view, seat, level, options).sort(bestFirst);
  // A legal immediate win always outranks variety, lookahead and repetition costs.
  if (ranked[0].positionScore < 10_000 && level === 'hard') {
    const shortlist = ranked.slice(0, 4);
    if (view.jumping) {
      const stop = ranked.find(item => item.path.length === 1);
      if (!shortlist.includes(stop)) shortlist.push(stop);
    }
    ranked = shortlist.map(item => ({ ...item, value: item.value + futureGain(item, seat) * 0.22 })).sort(bestFirst);
  }
  let chosen = ranked[0];
  if (!view.jumping && chosen.positionScore < 10_000 && level !== 'hard') {
    const spread = level === 'easy' ? 5 : 1.25;
    const pool = ranked.filter(item => item.value >= chosen.value - spread).slice(0, level === 'easy' ? 5 : 2);
    chosen = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))];
  }
  const { path, jump } = chosen;
  if (path.length === 1) return { ...base, type: 'end-jump' };
  // Send just one versioned move. The existing room scheduler publishes every
  // hop normally, then replans from the authoritative state (never batch writes).
  return { ...base, type: 'move', from: path[0], to: path[1], continueJump: jump && path.length > 2 };
}
