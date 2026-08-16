import { COLS, ROWS, DIRS } from './constants';
import { Maze } from '../maze/maze';

const SIZE = COLS * ROWS;

/**
 * Breadth-first corridor distances from a tile. Predators pursue by following the
 * shortest corridor route to their fix rather than by walking down the straight
 * line to it (specs/predators.md), so they round walls properly.
 */
export function corridorDistances(
  maze: Maze,
  tx: number,
  ty: number,
  includeDen: boolean,
  out?: Int16Array,
): Int16Array {
  const dist = out ?? new Int16Array(SIZE);
  dist.fill(-1);
  const passable = (c: number, r: number) =>
    includeDen ? maze.isOpen(c, r) : maze.isCorridor(c, r);
  if (ty < 0 || ty >= ROWS) return dist;
  const start = maze.index(tx, ty);
  if (!passable(tx, ty)) return dist;
  dist[start] = 0;
  const queue = new Int32Array(SIZE);
  queue[0] = start;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const cur = queue[head++];
    const c = cur % COLS;
    const r = (cur - c) / COLS;
    const d = dist[cur];
    for (let i = 0; i < 4; i++) {
      const nc = maze.wrapCol(c + DIRS[i].dx);
      const nr = r + DIRS[i].dy;
      if (nr < 0 || nr >= ROWS) continue;
      const ni = nr * COLS + nc;
      if (dist[ni] !== -1 || !passable(nc, nr)) continue;
      dist[ni] = d + 1;
      queue[tail++] = ni;
    }
  }
  return dist;
}

/**
 * Pick the direction from (c, r) that steps closest to the BFS source, preferring
 * to keep going rather than reverse when two routes tie.
 */
export function stepTowards(
  maze: Maze,
  dist: Int16Array,
  c: number,
  r: number,
  currentDir: number,
  includeDen: boolean,
): number {
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < 4; i++) {
    const nc = maze.wrapCol(c + DIRS[i].dx);
    const nr = r + DIRS[i].dy;
    if (nr < 0 || nr >= ROWS) continue;
    if (!(includeDen ? maze.isOpen(nc, nr) : maze.isCorridor(nc, nr))) continue;
    const d = dist[nr * COLS + nc];
    if (d < 0) continue;
    const reversal = i === ((currentDir + 2) & 3) ? 0.5 : 0;
    const straight = i === currentDir ? -0.25 : 0;
    const score = d + reversal + straight;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
