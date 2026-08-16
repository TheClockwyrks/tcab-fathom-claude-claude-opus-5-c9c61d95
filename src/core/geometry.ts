import { COLS, TILE, ORIGIN_X, ORIGIN_Y } from './constants';
import type { Maze } from '../maze/maze';

const MAZE_SPAN = COLS * TILE;

/**
 * Shortest horizontal delta from `x0` to `x1`, taking the wrap tunnel into account,
 * so distances and lines are measured the short way around the maze.
 */
export function wrapDeltaX(x0: number, x1: number): number {
  let dx = x1 - x0;
  if (dx > MAZE_SPAN / 2) dx -= MAZE_SPAN;
  else if (dx < -MAZE_SPAN / 2) dx += MAZE_SPAN;
  return dx;
}

export function wrapDistance(ax: number, ay: number, bx: number, by: number): number {
  const dx = wrapDeltaX(ax, bx);
  const dy = by - ay;
  return Math.hypot(dx, dy);
}

/**
 * Light travels straight: true when a wall tile sits strictly between the two
 * points. Runs a grid traversal in unwrapped x, looking tiles up through the maze's
 * wrapping column index, so a sight line down the tunnel behaves like any other.
 * The tiles containing each endpoint are not themselves blockers — light lands on
 * the rock it reaches and stops there (specs/gameplay.md).
 */
export function lineBlocked(
  maze: Maze,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  let c = Math.floor((x0 - ORIGIN_X) / TILE);
  let r = Math.floor((y0 - ORIGIN_Y) / TILE);
  const cEnd = Math.floor((x1 - ORIGIN_X) / TILE);
  const rEnd = Math.floor((y1 - ORIGIN_Y) / TILE);
  if (c === cEnd && r === rEnd) return false;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;

  let tMaxX = Infinity;
  let tDeltaX = Infinity;
  if (stepX !== 0) {
    const boundary = ORIGIN_X + (stepX > 0 ? c + 1 : c) * TILE;
    tMaxX = (boundary - x0) / dx;
    tDeltaX = TILE / Math.abs(dx);
  }
  let tMaxY = Infinity;
  let tDeltaY = Infinity;
  if (stepY !== 0) {
    const boundary = ORIGIN_Y + (stepY > 0 ? r + 1 : r) * TILE;
    tMaxY = (boundary - y0) / dy;
    tDeltaY = TILE / Math.abs(dy);
  }

  for (let guard = 0; guard < 256; guard++) {
    if (tMaxX < tMaxY) {
      if (tMaxX > 1) return false;
      tMaxX += tDeltaX;
      c += stepX;
    } else {
      if (tMaxY > 1) return false;
      tMaxY += tDeltaY;
      r += stepY;
    }
    if (c === cEnd && r === rEnd) return false;
    if (maze.isWall(c, r)) return true;
  }
  return false;
}
