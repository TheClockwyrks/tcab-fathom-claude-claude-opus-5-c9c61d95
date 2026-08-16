import {
  ALERT_TIME,
  COLS,
  FLARE_BLOOM,
  FLARE_CHARGE,
  FLARE_FADE,
  MAZE_H,
  MAZE_W,
  ORIGIN_X,
  ORIGIN_Y,
  PALETTE,
  PULSE_CREST,
  PULSE_MARK_TIME,
  ROWS,
  STAGE_H,
  STAGE_W,
  TILE,
  tileCenterX,
  tileCenterY,
} from '../core/constants';
import { Cell } from '../maze/maze';
import type { Game } from '../core/game';
import type { Predator } from '../core/entities';
import { FACING_BASE, type Sheets } from './sprites';
import { drawText } from './text';
import { drawHud } from './hud';
import { drawScreens } from './screens';
import { drawDebugOverlay } from './debug-overlay';

const TINTS: Record<string, string> = {
  cyan: PALETTE.sonar,
  violet: PALETTE.gloamfin,
  orange: '#ff9a45',
};

/** How dim a revealed-but-unlit tile is drawn: the maze you remember, not see. */
const REMEMBERED_ALPHA = 0.56;

const PRED_COLOR: Record<string, string> = {
  lanternjaw: PALETTE.amber,
  gloamfin: PALETTE.gloamfin,
  flarefish: PALETTE.flarefish,
};

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  /** Free-running clock for purely decorative motion; never feeds the simulation. */
  private beat = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly sheets: Sheets,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Fathom needs a 2D canvas context');
    this.ctx = ctx;
    this.resize();
  }

  /** Fit the whole 1280x720 stage into the window, centred and letterboxed. */
  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const availW = Math.max(1, window.innerWidth);
    const availH = Math.max(1, window.innerHeight);
    const fit = Math.min(availW / STAGE_W, availH / STAGE_H);
    const cssW = Math.max(1, Math.floor(STAGE_W * fit));
    const cssH = Math.max(1, Math.floor(STAGE_H * fit));
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.scale = this.canvas.width / STAGE_W;
  }

  draw(game: Game, frameDt: number): void {
    this.beat += frameDt;
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = PALETTE.fog;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const inMaze =
      game.screen === 'playing' ||
      game.screen === 'countdown' ||
      game.screen === 'paused' ||
      game.screen === 'cleared';

    if (inMaze) {
      this.drawMaze(game);
      drawHud(ctx, game, this.sheets);
    } else if (game.screen === 'title' || game.screen === 'howto') {
      this.drawMenuBackdrop(game);
    } else if (game.screen === 'gameover') {
      this.drawMenuBackdrop(game);
    }

    drawScreens(ctx, game, this.beat);
    if (game.debugOverlay) drawDebugOverlay(ctx, game);
  }

  // -------------------------------------------------------------------------

  /**
   * The tunnel joins the two edges, so a circle that reaches past one border also
   * covers the other. Add both copies so what is drawn matches the wrap-aware
   * distances the simulation measures.
   */
  private wrappedX(x: number, radius: number): number | null {
    if (x - radius < ORIGIN_X) return x + MAZE_W;
    if (x + radius > ORIGIN_X + MAZE_W) return x - MAZE_W;
    return null;
  }

  private addCircle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    const alt = this.wrappedX(x, radius);
    if (alt !== null) {
      ctx.moveTo(alt + radius, y);
      ctx.arc(alt, y, radius, 0, Math.PI * 2);
    }
  }

  /** Terrain inside a circular window, including its copy across the tunnel. */
  private drawDisc(
    game: Game,
    x: number,
    y: number,
    radius: number,
    forceLit: boolean,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    this.addCircle(ctx, x, y, radius);
    ctx.clip();
    this.drawTerrainDisc(game, x, y, radius, forceLit);
    const alt = this.wrappedX(x, radius);
    if (alt !== null) this.drawTerrainDisc(game, alt, y, radius, forceLit);
    ctx.restore();
  }

  private clipMaze(ctx: CanvasRenderingContext2D): void {
    ctx.beginPath();
    ctx.rect(ORIGIN_X, ORIGIN_Y, MAZE_W, MAZE_H);
    ctx.clip();
  }

  private drawMenuBackdrop(game: Game): void {
    const ctx = this.ctx;
    ctx.save();
    this.clipMaze(ctx);
    ctx.globalAlpha = 1;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        this.drawTile(game, c, r, 0.075);
      }
    }
    ctx.restore();
  }

  /** One maze tile at the given brightness, from the provided tileset. */
  private drawTile(game: Game, c: number, r: number, alpha: number): void {
    if (alpha <= 0.001) return;
    const ctx = this.ctx;
    const tiles = this.sheets['trench-walls'];
    if (!tiles || tiles.length < 19) return;
    const cell = game.maze.cellAt(c, r);
    let frame: HTMLImageElement;
    if (cell === Cell.Wall) frame = tiles[game.maze.wallFrame[r * COLS + game.maze.wrapCol(c)]];
    else if (cell === Cell.Gate) frame = tiles[18];
    else frame = tiles[16];
    ctx.globalAlpha = alpha;
    ctx.drawImage(frame, ORIGIN_X + c * TILE, ORIGIN_Y + r * TILE, TILE, TILE);
  }

  /**
   * Terrain and plankton inside a circular window. Nothing here reveals anything:
   * each tile is drawn at the brightness the fog of war already gave it, and tiles
   * the window does not cover simply are not drawn (specs/gameplay.md).
   */
  private drawTerrainDisc(
    game: Game,
    cx: number,
    cy: number,
    radius: number,
    forceLit: boolean,
  ): void {
    const ctx = this.ctx;
    const c0 = Math.floor((cx - radius - ORIGIN_X) / TILE) - 1;
    const c1 = Math.ceil((cx + radius - ORIGIN_X) / TILE) + 1;
    const r0 = Math.max(0, Math.floor((cy - radius - ORIGIN_Y) / TILE) - 1);
    const r1 = Math.min(ROWS - 1, Math.ceil((cy + radius - ORIGIN_Y) / TILE) + 1);

    ctx.imageSmoothingEnabled = false;
    for (let r = r0; r <= r1; r++) {
      for (let rawC = c0; rawC <= c1; rawC++) {
        if (rawC < 0 || rawC >= COLS) continue;
        const index = r * COLS + rawC;
        if (!game.revealed[index]) continue;
        const lit = forceLit || game.litMask[index] === 1;
        this.drawTile(game, rawC, r, lit ? 1 : REMEMBERED_ALPHA);
      }
    }

    ctx.globalAlpha = 1;
    for (let r = r0; r <= r1; r++) {
      for (let rawC = c0; rawC <= c1; rawC++) {
        if (rawC < 0 || rawC >= COLS) continue;
        const index = r * COLS + rawC;
        if (!game.plankton[index] || !game.revealed[index]) continue;
        const lit = forceLit || game.litMask[index] === 1;
        this.drawPlankton(tileCenterX(rawC), tileCenterY(r), lit);
      }
    }
  }

  private drawPlankton(x: number, y: number, lit: boolean): void {
    const ctx = this.ctx;
    ctx.save();
    if (lit) {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
      g.addColorStop(0, 'rgba(184,245,200,0.55)');
      g.addColorStop(1, 'rgba(184,245,200,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 9, y - 9, 18, 18);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = lit ? 1 : 0.4;
    ctx.fillStyle = PALETTE.plankton;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawMaze(game: Game): void {
    const ctx = this.ctx;
    const f = game.forager;
    const R = game.windowRadius;

    ctx.save();
    this.clipMaze(ctx);

    // 1. The window you carry: a true circle, cut at the pixel.
    this.drawDisc(game, f.x, f.y, R, false);

    // 2. A flare is a second, full-vision circle, drawn on top of that mask.
    for (const p of game.predators) {
      const radius = game.flareRadiusOf(p);
      if (radius <= 0) continue;
      this.drawDisc(game, p.x, p.y, radius, true);
    }

    // 3. Runtime light: the forager's glow filling its window.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
    glow.addColorStop(0, 'rgba(70,240,224,0.26)');
    glow.addColorStop(0.3, 'rgba(70,240,224,0.115)');
    glow.addColorStop(0.7, 'rgba(70,240,224,0.032)');
    glow.addColorStop(1, 'rgba(70,240,224,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(f.x - R, f.y - R, R * 2, R * 2);
    ctx.globalCompositeOperation = 'source-over';

    this.drawInk(game);
    this.drawAmberLights(game);
    this.drawBodies(game);
    this.drawFlares(game);
    this.drawPulses(game);
    this.drawAlerts(game);
    this.drawForager(game);

    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawInk(game: Game): void {
    const ctx = this.ctx;
    for (const cloud of game.inkClouds) {
      const fade = Math.min(1, cloud.remaining / 0.6);
      ctx.save();
      ctx.globalAlpha = 0.92 * fade;
      const g = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.radius);
      g.addColorStop(0, 'rgba(11,10,31,1)');
      g.addColorStop(0.65, 'rgba(11,10,31,0.93)');
      g.addColorStop(1, 'rgba(11,10,31,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cloud.x, cloud.y, cloud.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * The amber lights: a bonus drifter and a Lanternjaw's bulb, drawn identically so
   * neither can be told from the other at a glance. Clipped to the vision circle.
   */
  private drawAmberLights(game: Game): void {
    const ctx = this.ctx;
    const f = game.forager;
    const R = game.windowRadius;
    ctx.save();
    ctx.beginPath();
    this.addCircle(ctx, f.x, f.y, R);
    ctx.clip();
    for (const d of game.drifters) this.drawBulb(d.x, d.y);
    for (const p of game.predators) {
      if (p.kind !== 'lanternjaw') continue;
      if (p.state === 'den' && !p.exiting) continue;
      this.drawBulb(p.x, p.y);
    }
    ctx.restore();
  }

  private drawBulb(x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
    g.addColorStop(0, 'rgba(255,209,102,0.95)');
    g.addColorStop(0.28, 'rgba(255,209,102,0.45)');
    g.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 16, y - 16, 32, 32);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSprite(
    sheet: HTMLImageElement[] | undefined,
    frame: number,
    x: number,
    y: number,
    alpha = 1,
  ): void {
    if (!sheet || !sheet.length) return;
    const img = sheet[Math.max(0, Math.min(sheet.length - 1, frame))];
    if (!img || !img.width) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, Math.round(x - TILE / 2), Math.round(y - TILE / 2), TILE, TILE);
    ctx.restore();
  }

  private drawBodies(game: Game): void {
    for (const d of game.drifters) {
      if (!game.drifterLit(d)) continue;
      const frame = Math.floor(d.animTime * 8) % 8;
      this.drawSprite(this.sheets.drifter, frame, d.x, d.y);
    }

    for (const p of game.predators) {
      if (p.state === 'den' && !p.exiting) continue;
      if (p.liveLit) {
        this.drawPredatorBody(p, p.x, p.y, p.dir, 1);
      } else if (p.markTimer > 0 && p.kind !== 'lanternjaw') {
        // A sonar mark: a fading glimpse where the front found it.
        this.drawPredatorBody(p, p.markX, p.markY, p.markDir, (p.markTimer / PULSE_MARK_TIME) * 0.9);
        this.drawMarkRing(p);
      }
    }
  }

  private drawPredatorBody(
    p: Predator,
    x: number,
    y: number,
    dir: number,
    alpha: number,
  ): void {
    if (p.kind === 'lanternjaw') {
      if (p.state === 'chase') {
        const frame = FACING_BASE[dir] + (Math.floor(p.animTime * 7) % 2);
        this.drawSprite(this.sheets.lanternjaw, frame, x, y, alpha);
      } else {
        const frame = 8 + (Math.floor(p.animTime * 8) % 8);
        this.drawSprite(this.sheets.lanternjaw, frame, x, y, alpha);
      }
      return;
    }
    const sheet = p.kind === 'gloamfin' ? this.sheets.gloamfin : this.sheets.flarefish;
    const frame = FACING_BASE[dir] + (Math.floor(p.animTime * 7) % 2);
    this.drawSprite(sheet, frame, x, y, alpha);
  }

  private drawMarkRing(p: Predator): void {
    const ctx = this.ctx;
    const t = 1 - p.markTimer / PULSE_MARK_TIME;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (1 - t) * 0.75;
    ctx.strokeStyle = PALETTE.sonar;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.markX, p.markY, 13 + t * 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawFlares(game: Game): void {
    const ctx = this.ctx;
    const sheet = this.sheets['flare-bloom'];
    if (!sheet || !sheet.length) return;
    for (const p of game.predators) {
      if (p.kind !== 'flarefish') continue;
      if (p.state === 'den' && !p.exiting) continue;
      let frame = -1;
      let size = 0;
      if (p.flarePhase === 'charge') {
        const t = 1 - p.flareTimer / FLARE_CHARGE;
        frame = Math.min(2, Math.floor(t * 3));
        size = 150 + t * 120;
      } else if (p.flarePhase === 'bloom') {
        const t = 1 - p.flareTimer / FLARE_BLOOM;
        frame = 3 + Math.min(2, Math.floor(t * 3));
        size = 320 + t * 100;
      } else if (p.flarePhase === 'fade') {
        const t = 1 - p.flareTimer / FLARE_FADE;
        frame = 6 + Math.min(1, Math.floor(t * 2));
        size = 420 - t * 160;
      }
      if (frame < 0) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = p.flarePhase === 'fade' ? Math.max(0, p.flareTimer / FLARE_FADE) : 1;
      const img = sheet[Math.min(sheet.length - 1, frame)];
      ctx.drawImage(img, p.x - size / 2, p.y - size / 2, size, size);
      const alt = this.wrappedX(p.x, size / 2);
      if (alt !== null) ctx.drawImage(img, alt - size / 2, p.y - size / 2, size, size);
      ctx.restore();
    }
  }

  /**
   * The sonar crest: short arcs bulging the way the sound is travelling, brightest
   * at the leading edge, so a run of tiles reads as a marching train of ripples.
   * Drawn on top of the vision-circle mask — a pulse reaches past your window.
   */
  private drawPulses(game: Game): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const pulse of game.pulses) {
      const tint = TINTS[pulse.tint] ?? PALETTE.sonar;
      const tail = Math.max(0, Math.min(1, (pulse.range + PULSE_CREST + 1 - pulse.front) / 2));
      pulse.forEachReached((tileIndex, steps) => {
        const rel = pulse.front - steps;
        if (rel < 0 || rel > PULSE_CREST) return;
        const strength = Math.pow(1 - rel / PULSE_CREST, 1.4) * tail;
        if (strength <= 0.02) return;
        const c = tileIndex % COLS;
        const r = (tileIndex - c) / COLS;
        const x = tileCenterX(c);
        const y = tileCenterY(r);
        const heading = pulse.heading[tileIndex];
        ctx.globalAlpha = Math.min(1, strength);
        ctx.strokeStyle = tint;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        if (heading < 0) {
          ctx.arc(x, y, 12, 0, Math.PI * 2);
        } else {
          const angle = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][heading];
          ctx.arc(x, y, 13, angle - 0.95, angle + 0.95);
        }
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  private drawAlerts(game: Game): void {
    const ctx = this.ctx;
    for (const p of game.predators) {
      if (p.alertTimer <= 0) continue;
      const t = 1 - p.alertTimer / ALERT_TIME;
      const color = PRED_COLOR[p.kind];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.pow(1 - t, 1.5);
      const radius = 18 + t * 62;
      ctx.strokeStyle = color;
      ctx.lineWidth = 5 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = Math.pow(1 - t, 2) * 0.55;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawForager(game: Game): void {
    const f = game.forager;
    const ctx = this.ctx;
    const V = game.lightRadius;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, V * 0.95);
    g.addColorStop(0, `rgba(70,240,224,${0.16 + 0.18 * f.brightness})`);
    g.addColorStop(0.22, 'rgba(70,240,224,0.1)');
    g.addColorStop(0.55, 'rgba(70,240,224,0.04)');
    g.addColorStop(1, 'rgba(70,240,224,0)');
    ctx.fillStyle = g;
    ctx.fillRect(f.x - V, f.y - V, V * 2, V * 2);
    ctx.restore();

    const frame = FACING_BASE[f.dir] + (f.moving ? Math.floor(f.animTime * 9) % 2 : 0);
    this.drawSprite(this.sheets.glimmerfin, frame, f.x, f.y);
  }
}

export { drawText };
