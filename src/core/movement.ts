import { DIRS, ORIGIN_X, ORIGIN_Y, TILE, MAZE_W } from './constants';
import type { Maze } from '../maze/maze';

const CX0 = ORIGIN_X + TILE / 2;
const CY0 = ORIGIN_Y + TILE / 2;
/** In tiles: wide enough to absorb float drift, far narrower than one step. */
const CENTRE_EPS = 1e-7;

export interface Walker {
  x: number;
  y: number;
  /** Index into DIRS. */
  dir: number;
  moving: boolean;
}

/** Position along the axis of travel, in tiles; whole numbers are tile centres. */
function axisPosition(w: Walker): number {
  return DIRS[w.dir].dx !== 0 ? (w.x - CX0) / TILE : (w.y - CY0) / TILE;
}

function onCentreLine(w: Walker): boolean {
  const u = axisPosition(w);
  return Math.abs(u - Math.round(u)) < CENTRE_EPS;
}

/** Distance to the next tile centre ahead, in (0, TILE]. */
function distToNextCentre(w: Walker): number {
  const u = axisPosition(w);
  const forward = DIRS[w.dir].dx !== 0 ? DIRS[w.dir].dx : DIRS[w.dir].dy;
  return forward > 0 ? (Math.floor(u) + 1 - u) * TILE : (u - (Math.ceil(u) - 1)) * TILE;
}

/**
 * Movement is continuous through the wrap tunnel: position is carried across the
 * border rather than snapped, so the crossing step covers the same distance as any
 * other step (specs/maze.md).
 */
function translate(w: Walker, amount: number): void {
  const d = DIRS[w.dir];
  w.x += d.dx * amount;
  w.y += d.dy * amount;
  if (w.x < ORIGIN_X) w.x += MAZE_W;
  else if (w.x > ORIGIN_X + MAZE_W) w.x -= MAZE_W;
}

export function snapToCentre(w: Walker): void {
  w.x = CX0 + Math.round((w.x - CX0) / TILE) * TILE;
  w.y = CY0 + Math.round((w.y - CY0) / TILE) * TILE;
}

/**
 * Slide a tile-locked walker forward. Tile centres are the only points where a
 * walker may change direction: every centre it stands on is resolved exactly once —
 * `onCentre` picks the new direction there, and if the way ahead is then rock the
 * walker stops on that centre rather than entering it (specs/movement.md).
 *
 * Resolving the centre the walker is *already* standing on, before moving, is what
 * makes a reversal safe: turning around on a centre whose far side is rock leaves it
 * stopped there instead of sliding into the wall.
 */
export function advance(
  maze: Maze,
  w: Walker,
  distance: number,
  canEnter: (c: number, r: number) => boolean,
  onCentre: (c: number, r: number) => void,
): void {
  let remaining = distance;
  let guard = 0;
  while (w.moving && guard++ < 64) {
    if (onCentreLine(w)) {
      snapToCentre(w);
      const tile = maze.tileAtPoint(w.x, w.y);
      onCentre(tile.c, tile.r);
      const d = DIRS[w.dir];
      if (!canEnter(maze.wrapCol(tile.c + d.dx), tile.r + d.dy)) {
        w.moving = false;
        return;
      }
    }
    if (remaining <= 1e-9) return;
    const stepDistance = Math.min(remaining, distToNextCentre(w));
    translate(w, stepDistance);
    remaining -= stepDistance;
  }
}
