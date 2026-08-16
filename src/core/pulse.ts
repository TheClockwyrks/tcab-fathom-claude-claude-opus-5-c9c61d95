import { COLS, ROWS, DIRS, PULSE_SPEED, PULSE_CREST } from './constants';
import type { Maze } from '../maze/maze';

export type PulseSource = 'forager' | 'gloamfin';
export type PulseTint = 'cyan' | 'violet' | 'orange';

/**
 * A sonar wavefront. Sound bends around corners: the front floods outward through
 * the open corridors only, so near tiles are reached before far ones and a passage
 * behind a bend is reached at all (specs/gameplay.md). The BFS below *is* the
 * pulse; the drawn crest is presentation over it.
 */
export class Pulse {
  readonly dist: Int16Array;
  /** Direction index the front travelled to reach each tile; -1 at the origin. */
  readonly heading: Int8Array;
  private readonly order: Int32Array;
  private orderLength = 0;
  private cursor = 0;

  front = 0;
  dead = false;
  /** The Gloamfin that cast this ping, so its own front can hand it a fix. */
  owner: unknown = null;

  constructor(
    maze: Maze,
    readonly originC: number,
    readonly originR: number,
    readonly range: number,
    readonly source: PulseSource,
    readonly tint: PulseTint,
    readonly reveals: boolean,
  ) {
    const size = COLS * ROWS;
    this.dist = new Int16Array(size).fill(-1);
    this.heading = new Int8Array(size).fill(-1);
    this.order = new Int32Array(size);

    const start = maze.index(originC, originR);
    if (!maze.isOpen(originC, originR)) return;
    this.dist[start] = 0;
    this.order[this.orderLength++] = start;
    let head = 0;
    while (head < this.orderLength) {
      const cur = this.order[head++];
      const c = cur % COLS;
      const r = (cur - c) / COLS;
      const d = this.dist[cur];
      if (d >= range) continue;
      for (let i = 0; i < 4; i++) {
        const nc = maze.wrapCol(c + DIRS[i].dx);
        const nr = r + DIRS[i].dy;
        if (nr < 0 || nr >= ROWS) continue;
        const ni = nr * COLS + nc;
        if (this.dist[ni] !== -1 || !maze.isOpen(nc, nr)) continue;
        this.dist[ni] = d + 1;
        this.heading[ni] = i;
        this.order[this.orderLength++] = ni;
      }
    }
  }

  /** Advance the front, reporting each tile at the moment the crest arrives. */
  step(dt: number, onArrive: (tileIndex: number, steps: number) => void): void {
    this.front += PULSE_SPEED * dt;
    while (this.cursor < this.orderLength && this.dist[this.order[this.cursor]] <= this.front) {
      const tileIndex = this.order[this.cursor++];
      onArrive(tileIndex, this.dist[tileIndex]);
    }
    if (this.front > this.range + PULSE_CREST + 1) this.dead = true;
  }

  /** Tiles the front has already passed, for drawing and for lighting. */
  forEachReached(fn: (tileIndex: number, steps: number) => void): void {
    for (let i = 0; i < this.orderLength; i++) {
      const tileIndex = this.order[i];
      const steps = this.dist[tileIndex];
      if (steps > this.front) break;
      fn(tileIndex, steps);
    }
  }
}
