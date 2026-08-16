import { COLS, ROWS, TILE, ORIGIN_X, ORIGIN_Y } from '../core/constants';
import { MAZE_LAYOUTS, START_TILE, WRAP_ROW } from './layouts';

export const enum Cell {
  Wall = 0,
  Floor = 1,
  Gate = 2,
  Den = 3,
}

/** The maze grid, its wrap tunnel, and the derived data the renderer needs. */
export class Maze {
  readonly cols = COLS;
  readonly rows = ROWS;
  readonly cells: Uint8Array;
  /** Autotile frame index (the N/E/S/W wall bitmask) for every wall cell. */
  readonly wallFrame: Uint8Array;
  readonly start = START_TILE;
  readonly wrapRow = WRAP_ROW;
  gate = { c: 17, r: 6 };
  denTiles: { c: number; r: number }[] = [];

  constructor(layout: readonly string[]) {
    this.cells = new Uint8Array(COLS * ROWS);
    this.wallFrame = new Uint8Array(COLS * ROWS);
    for (let r = 0; r < ROWS; r++) {
      const row = layout[r];
      for (let c = 0; c < COLS; c++) {
        const ch = row[c];
        const cell =
          ch === '#' ? Cell.Wall : ch === '.' ? Cell.Floor : ch === 'g' ? Cell.Gate : Cell.Den;
        this.cells[r * COLS + c] = cell;
        if (cell === Cell.Gate) this.gate = { c, r };
        if (cell === Cell.Den) this.denTiles.push({ c, r });
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!this.isWall(c, r)) continue;
        let mask = 0;
        if (this.isWall(c, r - 1)) mask |= 1;
        if (this.isWall(c + 1, r)) mask |= 2;
        if (this.isWall(c, r + 1)) mask |= 4;
        if (this.isWall(c - 1, r)) mask |= 8;
        this.wallFrame[r * COLS + c] = mask;
      }
    }
  }

  /** Columns wrap (the tunnel joins the two edges); rows outside the grid are rock. */
  wrapCol(c: number): number {
    return ((c % COLS) + COLS) % COLS;
  }

  index(c: number, r: number): number {
    return r * COLS + this.wrapCol(c);
  }

  cellAt(c: number, r: number): Cell {
    if (r < 0 || r >= ROWS) return Cell.Wall;
    return this.cells[this.index(c, r)] as Cell;
  }

  isWall(c: number, r: number): boolean {
    return this.cellAt(c, r) === Cell.Wall;
  }

  /** Any non-rock cell: corridor, gate, or den interior. */
  isOpen(c: number, r: number): boolean {
    return this.cellAt(c, r) !== Cell.Wall;
  }

  /** Plain corridor floor — where the forager, plankton and loose predators live. */
  isCorridor(c: number, r: number): boolean {
    return this.cellAt(c, r) === Cell.Floor;
  }

  isDenSide(c: number, r: number): boolean {
    const cell = this.cellAt(c, r);
    return cell === Cell.Den || cell === Cell.Gate;
  }

  /** The two mouths of the wrap tunnel carry no plankton (specs/gameplay.md). */
  isTunnelMouth(c: number, r: number): boolean {
    const wc = this.wrapCol(c);
    return r === this.wrapRow && (wc === 0 || wc === COLS - 1);
  }

  tileAtPoint(x: number, y: number): { c: number; r: number } {
    const c = this.wrapCol(Math.floor((x - ORIGIN_X) / TILE));
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((y - ORIGIN_Y) / TILE)));
    return { c, r };
  }

  corridorTiles(): { c: number; r: number }[] {
    const out: { c: number; r: number }[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) if (this.isCorridor(c, r)) out.push({ c, r });
    return out;
  }

  /** The maze rows in the snapshot's character encoding (specs/instrumentation.md). */
  toStrings(): string[] {
    const chars = ['#', '.', 'g', 'd'];
    const out: string[] = [];
    for (let r = 0; r < ROWS; r++) {
      let line = '';
      for (let c = 0; c < COLS; c++) line += chars[this.cells[r * COLS + c]];
      out.push(line);
    }
    return out;
  }
}

export function mazeForDepth(depth: number): Maze {
  const index = (Math.max(1, Math.floor(depth)) - 1) % MAZE_LAYOUTS.length;
  return new Maze(MAZE_LAYOUTS[index]);
}
