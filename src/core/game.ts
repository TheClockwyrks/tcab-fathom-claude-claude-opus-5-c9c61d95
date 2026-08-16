import {
  ALERT_TIME,
  BRIGHT_HALFLIFE,
  BRIGHT_HOLD,
  BRIGHT_PER_PLANKTON,
  CLEARED_TIME,
  COLS,
  CONTACT_RADIUS,
  COUNTDOWN_TIME,
  DEN_RELEASE_GAP,
  DIRS,
  DIR_INDEX,
  DRIFTER_MAX,
  DRIFTER_SPAWN_PERIOD,
  DRIFT_SPEED,
  FLARE_BLOOM,
  FLARE_CHARGE,
  FLARE_FADE,
  FLARE_RADIUS,
  FORAGER_SPEED,
  GLOAMFIN_CHASE_MAX,
  GLOAMFIN_CORNER_SPEED,
  GLOAMFIN_HEARING,
  GLOAMFIN_PING_FLOOR,
  GLOAMFIN_PING_PERIOD,
  GLOAMFIN_PING_RANGE,
  GLOAMFIN_RAMP_TIME,
  GLOAMFIN_SEARCH_GIVEUP,
  GLOAMFIN_SEARCH_PING_DELAY,
  INK_COOLDOWN,
  INK_LIFETIME,
  INK_RADIUS,
  LIGHT_LINGER,
  LIGHT_R_GAIN,
  LIGHT_R_MIN,
  LIGHT_SENSE_BASE,
  LIGHT_SENSE_GAIN,
  PREDATOR_SPEED,
  PULSE_CREST,
  PULSE_MARK_TIME,
  ROWS,
  SCORE_CLEAR,
  SCORE_DRIFTER,
  SCORE_PLANKTON,
  SONAR_BASE_RANGE,
  SONAR_COOLDOWN,
  SONAR_MIN_RANGE,
  START_LIVES,
  TICK,
  TILE,
  WINDOW_R_GAIN,
  WINDOW_R_MIN,
  opposite,
  tileCenterX,
  tileCenterY,
} from './constants';
import { Cell, Maze, mazeForDepth } from '../maze/maze';
import { Rng } from './rng';
import { advance, snapToCentre, type Walker } from './movement';
import { corridorDistances, stepTowards } from './pathing';
import { lineBlocked, wrapDeltaX, wrapDistance } from './geometry';
import { Pulse, type PulseTint } from './pulse';
import {
  Drifter,
  FLARE_IDLE,
  Forager,
  Predator,
  type PredatorKind,
  type PredatorState,
} from './entities';

export type Screen =
  | 'title'
  | 'howto'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'cleared'
  | 'gameover';

export interface InkCloud {
  x: number;
  y: number;
  radius: number;
  remaining: number;
}

export type SoundCue =
  | 'menu'
  | 'confirm'
  | 'eat'
  | 'bonus'
  | 'sonar'
  | 'ink'
  | 'predatorPing'
  | 'flare'
  | 'alert'
  | 'caught'
  | 'descend'
  | 'gameover';

const MOVE_KEYS: Record<string, number> = {
  ArrowUp: DIR_INDEX.up,
  ArrowRight: DIR_INDEX.right,
  ArrowDown: DIR_INDEX.down,
  ArrowLeft: DIR_INDEX.left,
  KeyW: DIR_INDEX.up,
  KeyD: DIR_INDEX.right,
  KeyS: DIR_INDEX.down,
  KeyA: DIR_INDEX.left,
};

const BASE_ROSTER: PredatorKind[] = ['lanternjaw', 'gloamfin', 'flarefish'];
const EXTRA_ROSTER: PredatorKind[] = ['gloamfin', 'lanternjaw', 'flarefish'];

export function rosterForDepth(depth: number): PredatorKind[] {
  const list = BASE_ROSTER.slice();
  const extras = Math.min(EXTRA_ROSTER.length, Math.max(0, Math.floor(depth) - 1));
  for (let i = 0; i < extras; i++) list.push(EXTRA_ROSTER[i]);
  return list;
}

export function sonarRangeForDepth(depth: number): number {
  return Math.max(SONAR_MIN_RANGE, SONAR_BASE_RANGE - (Math.floor(depth) - 1));
}

/**
 * The whole simulation. It advances only in whole fixed steps and never reads the
 * canvas or the wall clock, so a given seed plus a given sequence of calls always
 * reaches the same state (specs/movement.md, specs/instrumentation.md).
 */
export class Game {
  maze: Maze;
  rng = new Rng(1);
  seed = 1;

  screen: Screen = 'title';
  depth = 1;
  score = 0;
  lives = START_LIVES;
  simTime = 0;
  /** Time since live play began — what the den release schedule is timed from. */
  playTime = 0;

  forager = new Forager();
  predators: Predator[] = [];
  drifters: Drifter[] = [];
  pulses: Pulse[] = [];
  inkClouds: InkCloud[] = [];

  plankton!: Uint8Array;
  planktonLeft = 0;
  revealed!: Uint8Array;
  litMask!: Uint8Array;

  sonarCooldown = 0;
  inkCooldown = 0;
  drifterTimer = DRIFTER_SPAWN_PERIOD;

  countdownTimer = 0;
  clearedTimer = 0;

  muted = false;
  autoStep = true;
  creatureAI = true;
  debugOverlay = false;

  menuIndex = 0;
  pauseIndex = 0;
  gameOverIndex = 0;

  held = new Set<string>();
  events: SoundCue[] = [];

  private pathCache = new WeakMap<Predator, { key: number; dist: Int16Array }>();

  constructor(seed = 1) {
    this.maze = mazeForDepth(1);
    this.reset({ seed });
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  reset(options: { seed?: number } = {}): void {
    this.seed = options.seed ?? this.seed;
    this.rng.reseed(this.seed);
    this.screen = 'title';
    this.depth = 1;
    this.score = 0;
    this.lives = START_LIVES;
    this.simTime = 0;
    this.menuIndex = 0;
    this.pauseIndex = 0;
    this.gameOverIndex = 0;
    this.autoStep = false;
    this.creatureAI = true;
    this.held.clear();
    this.events.length = 0;
    this.buildLevel(1);
  }

  startDive(): void {
    this.depth = 1;
    this.score = 0;
    this.lives = START_LIVES;
    this.rng.reseed(this.seed);
    this.buildLevel(1);
    this.enterCountdown();
  }

  beginPlay(): void {
    if (this.screen !== 'countdown') return;
    this.countdownTimer = 0;
    this.screen = 'playing';
  }

  setDepth(depth: number): void {
    const d = Math.max(1, Math.floor(depth));
    this.depth = d;
    this.buildLevel(d);
    if (this.screen === 'playing' || this.screen === 'countdown') this.enterCountdown();
  }

  private buildLevel(depth: number): void {
    this.depth = depth;
    this.maze = mazeForDepth(depth);
    const size = COLS * ROWS;
    this.plankton = new Uint8Array(size);
    this.revealed = new Uint8Array(size);
    this.litMask = new Uint8Array(size);
    this.planktonLeft = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!this.maze.isCorridor(c, r) || this.maze.isTunnelMouth(c, r)) continue;
        this.plankton[r * COLS + c] = 1;
        this.planktonLeft++;
      }
    }
    this.pulses.length = 0;
    this.inkClouds.length = 0;
    this.drifters.length = 0;
    this.drifterTimer = DRIFTER_SPAWN_PERIOD;
    this.sonarCooldown = 0;
    this.inkCooldown = 0;
    this.buildRoster(depth);
    this.resetPositions();
    this.updateVisibility();
  }

  private buildRoster(depth: number): void {
    const kinds = rosterForDepth(depth);
    this.predators = kinds.map((kind, index) => {
      const p = new Predator(kind);
      p.releaseAt = index * DEN_RELEASE_GAP;
      return p;
    });
  }

  /** Put the forager on its start tile and every predator back in the den. */
  private resetPositions(): void {
    const f = this.forager;
    f.x = tileCenterX(this.maze.start.c);
    f.y = tileCenterY(this.maze.start.r);
    f.dir = DIR_INDEX.left;
    f.moving = false;
    f.desired = null;
    f.brightness = 0;
    f.holdTimer = 0;
    this.playTime = 0;
    this.pulses.length = 0;
    this.inkClouds.length = 0;
    this.predators.forEach((p, i) => this.returnToDen(p, i));
  }

  private returnToDen(p: Predator, slot: number): void {
    const den = this.maze.denTiles;
    const tile = den[slot % den.length];
    p.x = tileCenterX(tile.c);
    p.y = tileCenterY(tile.r);
    p.state = 'den';
    p.exiting = false;
    p.moving = false;
    p.dir = DIR_INDEX.up;
    p.hasFix = false;
    p.linger = 0;
    p.alertTimer = 0;
    p.markTimer = 0;
    p.blinded = false;
    p.hearingLock = false;
    p.pingTimer = GLOAMFIN_PING_PERIOD;
    p.lastPingAt = -999;
    p.searchTimer = 0;
    p.searchPinged = false;
    p.rampTimer = GLOAMFIN_RAMP_TIME;
    p.flarePhase = 'idle';
    p.flareTimer = FLARE_IDLE;
    p.speed = 0;
  }

  private enterCountdown(): void {
    this.screen = 'countdown';
    this.countdownTimer = COUNTDOWN_TIME;
    this.playTime = 0;
  }

  // -------------------------------------------------------------------------
  // Derived values
  // -------------------------------------------------------------------------

  get brightness(): number {
    return this.forager.brightness;
  }

  get lightRadius(): number {
    return LIGHT_R_MIN + LIGHT_R_GAIN * this.forager.brightness;
  }

  get windowRadius(): number {
    return WINDOW_R_MIN + WINDOW_R_GAIN * this.forager.brightness;
  }

  get sonarRange(): number {
    return sonarRangeForDepth(this.depth);
  }

  get lightSenseRange(): number {
    return LIGHT_SENSE_BASE + LIGHT_SENSE_GAIN * this.forager.brightness;
  }

  private emit(cue: SoundCue): void {
    this.events.push(cue);
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  keyDown(code: string): void {
    if (this.held.has(code)) return;
    this.held.add(code);
    this.handleKey(code);
  }

  keyUp(code: string): void {
    this.held.delete(code);
    if (code in MOVE_KEYS) {
      for (const other of this.held) {
        if (other in MOVE_KEYS) {
          this.forager.desired = MOVE_KEYS[other];
          return;
        }
      }
    }
  }

  press(code: string): void {
    this.keyDown(code);
    this.keyUp(code);
  }

  private handleKey(code: string): void {
    if (code === 'Backquote') {
      this.debugOverlay = !this.debugOverlay;
      return;
    }
    if (code === 'KeyM') {
      this.muted = !this.muted;
      return;
    }
    const confirm = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
    const up = code === 'ArrowUp' || code === 'KeyW';
    const down = code === 'ArrowDown' || code === 'KeyS';

    switch (this.screen) {
      case 'title':
        if (up || down) {
          this.menuIndex = (this.menuIndex + 1) % 2;
          this.emit('menu');
        } else if (confirm) {
          this.emit('confirm');
          if (this.menuIndex === 0) this.startDive();
          else this.screen = 'howto';
        }
        return;
      case 'howto':
        if (confirm || code === 'Escape' || code === 'KeyP') {
          this.emit('confirm');
          this.screen = 'title';
        }
        return;
      case 'countdown':
      case 'playing':
        if (code === 'Escape' || code === 'KeyP') {
          this.screen = 'paused';
          this.pauseIndex = 0;
          this.emit('menu');
          return;
        }
        if (this.screen !== 'playing') return;
        if (code in MOVE_KEYS) {
          this.forager.desired = MOVE_KEYS[code];
          if (!this.forager.moving) this.tryStartMoving();
          return;
        }
        if (code === 'Space') {
          this.firePulse();
          return;
        }
        if (code === 'ShiftLeft' || code === 'ShiftRight') {
          this.releaseInk();
          return;
        }
        return;
      case 'paused':
        if (up || down) {
          this.pauseIndex = (this.pauseIndex + (down ? 1 : 2)) % 3;
          this.emit('menu');
        } else if (confirm) {
          this.emit('confirm');
          if (this.pauseIndex === 0) this.screen = 'playing';
          else if (this.pauseIndex === 1) this.startDive();
          else this.screen = 'title';
        } else if (code === 'Escape' || code === 'KeyP') {
          this.screen = 'playing';
        }
        return;
      case 'cleared':
        return;
      case 'gameover':
        if (up || down) {
          this.gameOverIndex = (this.gameOverIndex + 1) % 2;
          this.emit('menu');
        } else if (confirm) {
          this.emit('confirm');
          if (this.gameOverIndex === 0) this.startDive();
          else this.screen = 'title';
        } else if (code === 'Escape') {
          this.screen = 'title';
        }
        return;
    }
  }

  private tryStartMoving(): void {
    const f = this.forager;
    if (f.desired === null) return;
    const tile = this.maze.tileAtPoint(f.x, f.y);
    const d = DIRS[f.desired];
    if (this.maze.isCorridor(tile.c + d.dx, tile.r + d.dy)) {
      f.dir = f.desired;
      f.moving = true;
    }
  }

  // -------------------------------------------------------------------------
  // Abilities
  // -------------------------------------------------------------------------

  firePulse(): void {
    if (this.sonarCooldown > 0 || this.screen !== 'playing') return;
    this.sonarCooldown = SONAR_COOLDOWN;
    const tile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
    this.pulses.push(
      new Pulse(this.maze, tile.c, tile.r, this.sonarRange, 'forager', 'cyan', true),
    );
    this.emit('sonar');
  }

  releaseInk(): void {
    if (this.inkCooldown > 0 || this.screen !== 'playing') return;
    this.inkCooldown = INK_COOLDOWN;
    this.inkClouds.push({
      x: this.forager.x,
      y: this.forager.y,
      radius: INK_RADIUS,
      remaining: INK_LIFETIME,
    });
    this.emit('ink');
  }

  clearCooldowns(): void {
    this.sonarCooldown = 0;
    this.inkCooldown = 0;
  }

  private castPing(p: Predator, tint: PulseTint): void {
    const tile = this.maze.tileAtPoint(p.x, p.y);
    const pulse = new Pulse(
      this.maze,
      tile.c,
      tile.r,
      GLOAMFIN_PING_RANGE,
      'gloamfin',
      tint,
      false,
    );
    pulse.owner = p;
    this.pulses.push(pulse);
    p.lastPingAt = this.simTime;
    p.pingTimer = GLOAMFIN_PING_PERIOD;
    this.emit('predatorPing');
  }

  // -------------------------------------------------------------------------
  // The fixed step
  // -------------------------------------------------------------------------

  step(ticks: number): void {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new Error(`__fathom.step: ticks must be a non-negative integer, got ${ticks}`);
    }
    for (let i = 0; i < ticks; i++) this.tick();
  }

  private tick(): void {
    if (this.screen === 'countdown') {
      this.simTime += TICK;
      this.countdownTimer -= TICK;
      this.updateVisibility();
      if (this.countdownTimer <= 0) {
        this.countdownTimer = 0;
        this.screen = 'playing';
      }
      return;
    }
    if (this.screen === 'cleared') {
      this.simTime += TICK;
      this.clearedTimer -= TICK;
      if (this.clearedTimer <= 0) {
        this.buildLevel(this.depth + 1);
        this.enterCountdown();
      }
      return;
    }
    if (this.screen !== 'playing') return;

    this.simTime += TICK;
    this.playTime += TICK;

    this.updateCooldowns();
    this.updateForager();
    this.updateEffects();
    this.updateDrifters();
    this.updatePredators();
    this.updateVisibility();
    this.checkContact();
    this.checkCleared();
  }

  private updateCooldowns(): void {
    if (this.sonarCooldown > 0) this.sonarCooldown = Math.max(0, this.sonarCooldown - TICK);
    if (this.inkCooldown > 0) this.inkCooldown = Math.max(0, this.inkCooldown - TICK);
  }

  // --- Forager ---------------------------------------------------------------

  private updateForager(): void {
    const f = this.forager;
    const maze = this.maze;

    if (!f.moving) this.tryStartMoving();
    // Reversing is allowed at any time, not only at tile centres — but turning
    // straight into rock is not, so a reversal into a wall simply does not take.
    if (f.moving && f.desired !== null && f.desired === opposite(f.dir)) {
      const tile = maze.tileAtPoint(f.x, f.y);
      const d = DIRS[f.desired];
      if (maze.isCorridor(tile.c + d.dx, tile.r + d.dy)) f.dir = f.desired;
    }

    if (f.moving) {
      advance(
        maze,
        f,
        FORAGER_SPEED * TICK,
        (c, r) => maze.isCorridor(c, r),
        (c, r) => {
          if (f.desired !== null) {
            const d = DIRS[f.desired];
            if (maze.isCorridor(c + d.dx, r + d.dy)) f.dir = f.desired;
          }
        },
      );
      f.animTime += TICK;
    }

    // Brightness: hold, then halve every 0.9 s (specs/gameplay.md).
    if (f.holdTimer > 0) f.holdTimer = Math.max(0, f.holdTimer - TICK);
    else if (f.brightness > 0)
      f.brightness = Math.max(0, f.brightness * Math.pow(0.5, TICK / BRIGHT_HALFLIFE));

    const tile = maze.tileAtPoint(f.x, f.y);
    const index = tile.r * COLS + tile.c;
    if (this.plankton[index]) {
      this.plankton[index] = 0;
      this.planktonLeft--;
      this.score += SCORE_PLANKTON;
      f.brightness = Math.min(1, f.brightness + BRIGHT_PER_PLANKTON);
      f.holdTimer = BRIGHT_HOLD;
      this.emit('eat');
    }

    for (let i = this.drifters.length - 1; i >= 0; i--) {
      const d = this.drifters[i];
      if (wrapDistance(f.x, f.y, d.x, d.y) < CONTACT_RADIUS) {
        this.drifters.splice(i, 1);
        this.score += SCORE_DRIFTER;
        this.emit('bonus');
      }
    }
  }

  // --- Effects ---------------------------------------------------------------

  private updateEffects(): void {
    for (let i = this.inkClouds.length - 1; i >= 0; i--) {
      const cloud = this.inkClouds[i];
      cloud.remaining -= TICK;
      if (cloud.remaining <= 0) this.inkClouds.splice(i, 1);
    }

    const foragerTile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
    const foragerIndex = foragerTile.r * COLS + foragerTile.c;

    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i];
      pulse.step(TICK, (tileIndex) => {
        const c = tileIndex % COLS;
        const r = (tileIndex - c) / COLS;
        if (pulse.reveals) {
          this.revealed[tileIndex] = 1;
          // A pinged passage reads as corridor and rock, so light the rock that
          // bounds it too (specs/gameplay.md).
          for (const d of DIRS) {
            const nc = this.maze.wrapCol(c + d.dx);
            const nr = r + d.dy;
            if (nr < 0 || nr >= ROWS) continue;
            if (this.maze.isWall(nc, nr)) this.revealed[nr * COLS + nc] = 1;
          }
          for (const p of this.predators) {
            if (p.kind === 'lanternjaw') continue; // an amber-light entity: never marked
            if (p.state === 'den' && !p.exiting) continue;
            const pt = this.maze.tileAtPoint(p.x, p.y);
            if (pt.r * COLS + pt.c !== tileIndex) continue;
            p.markTimer = PULSE_MARK_TIME;
            p.markX = p.x;
            p.markY = p.y;
            p.markDir = p.dir;
            if (p.kind === 'gloamfin') this.acquire(p, foragerTile.c, foragerTile.r, true);
          }
        } else if (pulse.source === 'gloamfin' && tileIndex === foragerIndex) {
          const owner = pulse.owner as Predator | null;
          if (owner && owner.state !== 'den') {
            this.acquire(owner, foragerTile.c, foragerTile.r, true);
          }
        }
      });
      if (pulse.dead) this.pulses.splice(i, 1);
    }
  }

  // --- Drifters --------------------------------------------------------------

  private updateDrifters(): void {
    if (this.planktonLeft > 0) {
      this.drifterTimer -= TICK;
      if (this.drifterTimer <= 0) {
        this.drifterTimer = DRIFTER_SPAWN_PERIOD;
        if (this.drifters.length < DRIFTER_MAX) this.spawnDrifter();
      }
    }
    if (!this.creatureAI) return;
    for (const d of this.drifters) {
      d.animTime += TICK;
      this.driftWalk(d, DRIFT_SPEED * TICK);
    }
  }

  spawnDrifter(tile?: { tx?: number; ty?: number }): Drifter {
    const gate = this.maze.gate;
    let c = gate.c;
    let r = gate.r - 1;
    if (tile && tile.tx !== undefined && tile.ty !== undefined) {
      c = this.maze.wrapCol(Math.floor(tile.tx));
      r = Math.floor(tile.ty);
    }
    const drifter = new Drifter(tileCenterX(c), tileCenterY(r), DIR_INDEX.up);
    this.pickWanderDir(drifter);
    this.drifters.push(drifter);
    return drifter;
  }

  /**
   * The drifter's wander, shared verbatim by a patrolling Lanternjaw so its bulb
   * does not merely look like a drifter but moves like one (specs/predators.md).
   */
  private driftWalk(w: Walker, distance: number): void {
    const maze = this.maze;
    w.moving = true;
    advance(
      maze,
      w,
      distance,
      (c, r) => maze.isCorridor(c, r),
      () => this.pickWanderDir(w),
    );
    if (!w.moving) {
      w.dir = opposite(w.dir);
      w.moving = true;
    }
  }

  private pickWanderDir(w: Walker): void {
    const maze = this.maze;
    const tile = maze.tileAtPoint(w.x, w.y);
    const back = opposite(w.dir);
    const options: number[] = [];
    for (let i = 0; i < 4; i++) {
      if (i === back) continue;
      const d = DIRS[i];
      if (maze.isCorridor(tile.c + d.dx, tile.r + d.dy)) options.push(i);
    }
    if (options.length === 0) w.dir = back;
    else if (options.length === 1) w.dir = options[0];
    else w.dir = this.rng.pick(options);
  }

  // --- Predators -------------------------------------------------------------

  private updatePredators(): void {
    for (const p of this.predators) {
      if (p.alertTimer > 0) p.alertTimer = Math.max(0, p.alertTimer - TICK);
      if (p.markTimer > 0) p.markTimer = Math.max(0, p.markTimer - TICK);
      p.animTime += TICK;

      if (p.state === 'den' && !p.exiting) {
        p.speed = 0;
        if (!p.held && this.creatureAI && this.playTime >= p.releaseAt) p.exiting = true;
        if (!p.exiting) continue;
      }
      if (!this.creatureAI) {
        p.speed = 0;
        continue;
      }
      if (p.exiting) {
        this.walkOutOfDen(p);
        continue;
      }

      // Ink blinds the two hunters that see: the fix is lost at once and cannot be
      // retaken while the cloud covers them (specs/gameplay.md).
      p.blinded = p.kind !== 'gloamfin' && this.isBlinded(p);
      if (p.blinded && p.state !== 'wander') {
        p.hasFix = false;
        p.state = 'wander';
        p.linger = 0;
        if (p.kind === 'flarefish') {
          p.flarePhase = 'idle';
          p.flareTimer = FLARE_IDLE;
        }
      }

      switch (p.kind) {
        case 'lanternjaw':
          this.updateLanternjaw(p);
          break;
        case 'gloamfin':
          this.updateGloamfin(p);
          break;
        case 'flarefish':
          this.updateFlarefish(p);
          break;
      }

      this.movePredator(p);
    }
  }

  private walkOutOfDen(p: Predator): void {
    const gate = this.maze.gate;
    const targetX = tileCenterX(gate.c);
    const exitY = tileCenterY(gate.r - 1);
    const speed = PREDATOR_SPEED * TICK;
    p.speed = PREDATOR_SPEED;
    if (Math.abs(p.x - targetX) > 0.5) {
      const dir = Math.sign(targetX - p.x);
      p.x += Math.min(Math.abs(targetX - p.x), speed) * dir;
      p.dir = dir > 0 ? DIR_INDEX.right : DIR_INDEX.left;
      return;
    }
    p.x = targetX;
    p.dir = DIR_INDEX.up;
    p.y -= Math.min(p.y - exitY, speed);
    if (p.y <= exitY + 0.5) {
      p.y = exitY;
      p.exiting = false;
      p.state = 'wander';
      p.moving = true;
      snapToCentre(p);
      if (p.kind === 'flarefish') {
        p.flarePhase = 'idle';
        p.flareTimer = FLARE_IDLE;
      }
    }
  }

  /** Ink blinds a sight-hunter inside the cloud, or one whose line to you crosses it. */
  private isBlinded(p: Predator): boolean {
    if (this.inkClouds.length === 0) return false;
    const f = this.forager;
    for (const cloud of this.inkClouds) {
      if (wrapDistance(p.x, p.y, cloud.x, cloud.y) <= cloud.radius) return true;
      const ax = p.x;
      const ay = p.y;
      const bx = p.x + wrapDeltaX(p.x, f.x);
      const by = f.y;
      const cx = p.x + wrapDeltaX(p.x, cloud.x);
      const cy = cloud.y;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const px = ax + dx * t;
      const py = ay + dy * t;
      if (Math.hypot(cx - px, cy - py) <= cloud.radius) return true;
    }
    return false;
  }

  /** Light-sense shared by the Lanternjaw and the Flarefish (specs/predators). */
  private sensesLight(p: Predator): boolean {
    if (p.blinded) return false;
    const f = this.forager;
    const dist = wrapDistance(p.x, p.y, f.x, f.y);
    if (dist > this.lightSenseRange) return false;
    const tx = p.x + wrapDeltaX(p.x, f.x);
    return !lineBlocked(this.maze, p.x, p.y, tx, f.y);
  }

  private acquire(p: Predator, c: number, r: number, alert: boolean): void {
    const fresh = !p.hasFix || p.state === 'wander' || p.state === 'search';
    p.hasFix = true;
    p.fixC = c;
    p.fixR = r;
    p.state = 'chase';
    p.searchTimer = 0;
    p.searchPinged = false;
    if (p.kind === 'gloamfin' && fresh) p.rampTimer = GLOAMFIN_RAMP_TIME;
    if (alert && fresh) {
      p.alertTimer = ALERT_TIME;
      this.emit('alert');
    }
    if (fresh) this.faceFix(p);
  }

  /** A predator may turn back the instant it finds you (specs/predators.md). */
  private faceFix(p: Predator): void {
    const dist = this.pathTo(p);
    const tile = this.maze.tileAtPoint(p.x, p.y);
    const next = stepTowards(this.maze, dist, tile.c, tile.r, p.dir, false);
    if (next === opposite(p.dir)) p.dir = next;
    p.moving = true;
  }

  private pathTo(p: Predator): Int16Array {
    const key = p.fixR * COLS + this.maze.wrapCol(p.fixC);
    const cached = this.pathCache.get(p);
    if (cached && cached.key === key) return cached.dist;
    const dist = corridorDistances(this.maze, p.fixC, p.fixR, false, cached?.dist);
    this.pathCache.set(p, { key, dist });
    return dist;
  }

  private updateLanternjaw(p: Predator): void {
    if (this.sensesLight(p)) {
      const tile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
      this.acquire(p, tile.c, tile.r, false);
      p.linger = LIGHT_LINGER;
    } else if (p.state === 'chase') {
      p.linger -= TICK;
      if (p.linger <= 0) {
        p.state = 'wander';
        p.hasFix = false;
      }
    }
    // Wandering it wears the drifter's pace exactly; hunting it lunges.
    p.speed = p.state === 'chase' ? PREDATOR_SPEED : DRIFT_SPEED;
  }

  private updateFlarefish(p: Predator): void {
    if (this.sensesLight(p)) {
      const tile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
      this.acquire(p, tile.c, tile.r, true);
      p.linger = LIGHT_LINGER;
    } else if (p.state === 'chase') {
      p.linger -= TICK;
      if (p.linger <= 0) {
        p.state = 'wander';
        p.hasFix = false;
        p.flarePhase = 'idle';
        p.flareTimer = FLARE_IDLE; // a full fresh timer before it can flare again
      }
    }
    p.speed = PREDATOR_SPEED;

    if (p.state === 'chase') {
      p.flarePhase = 'idle';
      p.flareTimer = FLARE_IDLE;
      return;
    }

    p.flareTimer -= TICK;
    if (p.flareTimer <= 0) {
      switch (p.flarePhase) {
        case 'idle':
          p.flarePhase = 'charge';
          p.flareTimer = FLARE_CHARGE;
          break;
        case 'charge':
          p.flarePhase = 'bloom';
          p.flareTimer = FLARE_BLOOM;
          this.emit('flare');
          break;
        case 'bloom':
          p.flarePhase = 'fade';
          p.flareTimer = FLARE_FADE;
          break;
        case 'fade':
          p.flarePhase = 'idle';
          p.flareTimer = FLARE_IDLE;
          break;
      }
    }

    // Flare lock: caught anywhere in the light, at any point in the bloom, straight
    // through rock — but ink still breaks it (specs/predators/flarefish.md).
    if (p.flarePhase === 'bloom' && !p.blinded) {
      if (wrapDistance(p.x, p.y, this.forager.x, this.forager.y) <= FLARE_RADIUS) {
        const tile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
        this.acquire(p, tile.c, tile.r, true);
        p.linger = LIGHT_LINGER;
        p.flarePhase = 'idle';
        p.flareTimer = FLARE_IDLE;
      }
    }
  }

  private updateGloamfin(p: Predator): void {
    const f = this.forager;
    const foragerTile = this.maze.tileAtPoint(f.x, f.y);
    p.hearingLock = wrapDistance(p.x, p.y, f.x, f.y) <= GLOAMFIN_HEARING;

    if (p.hearingLock) {
      this.acquire(p, foragerTile.c, foragerTile.r, true);
    } else {
      // Its own periodic ping — silent while it already holds you by ear.
      p.pingTimer -= TICK;
      if (p.pingTimer <= 0 && this.simTime - p.lastPingAt >= GLOAMFIN_PING_FLOOR) {
        this.castPing(p, 'violet');
      }
    }

    if (p.state === 'chase') {
      const tile = this.maze.tileAtPoint(p.x, p.y);
      const arrived = tile.c === this.maze.wrapCol(p.fixC) && tile.r === p.fixR;
      if (arrived && !p.hearingLock) {
        p.state = 'search';
        p.searchTimer = 0;
        p.searchPinged = false;
      }
    } else if (p.state === 'search') {
      p.searchTimer += TICK;
      if (
        !p.searchPinged &&
        p.searchTimer >= GLOAMFIN_SEARCH_PING_DELAY &&
        this.simTime - p.lastPingAt >= GLOAMFIN_PING_FLOOR
      ) {
        p.searchPinged = true;
        this.castPing(p, 'orange');
      }
      if (p.searchTimer >= GLOAMFIN_SEARCH_GIVEUP) {
        p.state = 'wander';
        p.hasFix = false;
      }
    }

    if (p.state === 'chase') {
      p.rampTimer = Math.min(GLOAMFIN_RAMP_TIME, p.rampTimer + TICK);
      const t = p.rampTimer / GLOAMFIN_RAMP_TIME;
      p.speed = GLOAMFIN_CORNER_SPEED + (GLOAMFIN_CHASE_MAX - GLOAMFIN_CORNER_SPEED) * t;
    } else {
      p.speed = PREDATOR_SPEED;
    }
  }

  private movePredator(p: Predator): void {
    const maze = this.maze;
    const distance = p.speed * TICK;
    if (distance <= 0) return;
    p.moving = true;

    if (p.state === 'chase' && p.hasFix) {
      const dist = this.pathTo(p);
      advance(
        maze,
        p,
        distance,
        (c, r) => maze.isCorridor(c, r),
        (c, r) => {
          const next = stepTowards(maze, dist, c, r, p.dir, false);
          if (next < 0) return;
          // Cornering costs the Gloamfin speed; that is the player's way out.
          if (p.kind === 'gloamfin' && next !== p.dir && next !== opposite(p.dir)) {
            p.rampTimer = 0;
          }
          p.dir = next;
        },
      );
      if (!p.moving) {
        p.dir = opposite(p.dir);
        p.moving = true;
      }
      return;
    }
    this.driftWalk(p, distance);
  }

  // --- Sensing ---------------------------------------------------------------

  private updateVisibility(): void {
    const maze = this.maze;
    this.litMask.fill(0);
    const f = this.forager;
    const V = this.lightRadius;

    const reach = Math.ceil(V / TILE) + 1;
    const base = maze.tileAtPoint(f.x, f.y);
    for (let dr = -reach; dr <= reach; dr++) {
      const r = base.r + dr;
      if (r < 0 || r >= ROWS) continue;
      for (let dc = -reach; dc <= reach; dc++) {
        const rawC = base.c + dc;
        const cx = tileCenterX(rawC);
        const cy = tileCenterY(r);
        if (Math.hypot(cx - f.x, cy - f.y) > V) continue;
        if (lineBlocked(maze, f.x, f.y, cx, cy)) continue;
        const index = maze.index(rawC, r);
        this.litMask[index] = 1;
        this.revealed[index] = 1;
      }
    }

    // The Flarefish's flare is full vision: it reveals its whole disc, rock and all,
    // straight through walls (specs/predators/flarefish.md).
    for (const p of this.predators) {
      const radius = this.flareRadiusOf(p);
      if (radius <= 0) continue;
      const span = Math.ceil(radius / TILE) + 1;
      const tile = maze.tileAtPoint(p.x, p.y);
      for (let dr = -span; dr <= span; dr++) {
        const r = tile.r + dr;
        if (r < 0 || r >= ROWS) continue;
        for (let dc = -span; dc <= span; dc++) {
          const rawC = tile.c + dc;
          const cx = tileCenterX(rawC);
          const cy = tileCenterY(r);
          if (Math.hypot(cx - p.x, cy - p.y) > radius) continue;
          const index = maze.index(rawC, r);
          this.litMask[index] = 1;
          this.revealed[index] = 1;
        }
      }
    }

    // The crest of your own pulse lights the corridor it is sweeping through.
    for (const pulse of this.pulses) {
      if (!pulse.reveals) continue;
      pulse.forEachReached((tileIndex, steps) => {
        if (pulse.front - steps <= PULSE_CREST) this.litMask[tileIndex] = 1;
      });
    }

    for (const p of this.predators) {
      p.liveLit = this.predatorInLight(p);
      p.lit = p.liveLit || p.markTimer > 0;
    }
  }

  flareRadiusOf(p: Predator): number {
    if (p.kind !== 'flarefish') return 0;
    if (p.flarePhase === 'bloom') return FLARE_RADIUS;
    if (p.flarePhase === 'fade') return FLARE_RADIUS * Math.max(0, p.flareTimer / FLARE_FADE);
    return 0;
  }

  private predatorInLight(p: Predator): boolean {
    if (p.state === 'den' && !p.exiting) return false;
    if (p.alertTimer > 0) return true;
    const tile = this.maze.tileAtPoint(p.x, p.y);
    if (this.litMask[tile.r * COLS + tile.c]) {
      // Only your own light (or a flare) paints a body — it is the light circle,
      // never the wider window, that shows a predator.
      const f = this.forager;
      if (wrapDistance(p.x, p.y, f.x, f.y) <= this.lightRadius + TILE / 2) return true;
      for (const other of this.predators) {
        const radius = this.flareRadiusOf(other);
        if (radius > 0 && wrapDistance(p.x, p.y, other.x, other.y) <= radius) return true;
      }
    }
    return false;
  }

  /** Whether a drifter's jellyfish body is drawn: only up close, in light or a flare. */
  drifterLit(d: Drifter): boolean {
    const f = this.forager;
    if (wrapDistance(d.x, d.y, f.x, f.y) <= this.lightRadius + TILE / 2) {
      const tile = this.maze.tileAtPoint(d.x, d.y);
      if (this.litMask[tile.r * COLS + tile.c]) return true;
    }
    for (const p of this.predators) {
      const radius = this.flareRadiusOf(p);
      if (radius > 0 && wrapDistance(d.x, d.y, p.x, p.y) <= radius) return true;
    }
    return false;
  }

  // --- Outcomes --------------------------------------------------------------

  private checkContact(): void {
    const f = this.forager;
    for (const p of this.predators) {
      if (p.state === 'den' && !p.exiting) continue;
      if (wrapDistance(p.x, p.y, f.x, f.y) < CONTACT_RADIUS) {
        this.loseLife();
        return;
      }
    }
  }

  private loseLife(): void {
    this.lives--;
    this.emit('caught');
    this.drifters.length = 0;
    if (this.lives <= 0) {
      this.lives = 0;
      this.screen = 'gameover';
      this.gameOverIndex = 0;
      this.emit('gameover');
      return;
    }
    this.resetPositions();
    this.enterCountdown();
  }

  private checkCleared(): void {
    if (this.screen !== 'playing' || this.planktonLeft > 0) return;
    this.score += SCORE_CLEAR;
    this.screen = 'cleared';
    this.clearedTimer = CLEARED_TIME;
    this.emit('descend');
  }

  // -------------------------------------------------------------------------
  // Debug/automation helpers (specs/instrumentation.md)
  // -------------------------------------------------------------------------

  setForager(state: { tx?: number; ty?: number; dir?: string }): void {
    const f = this.forager;
    if (state.tx !== undefined && state.ty !== undefined) {
      const c = this.maze.wrapCol(Math.floor(state.tx));
      const r = Math.floor(state.ty);
      if (!this.maze.isCorridor(c, r)) {
        throw new Error(`__fathom.setForager: tile ${state.tx},${state.ty} is not open corridor`);
      }
      f.x = tileCenterX(c);
      f.y = tileCenterY(r);
    }
    if (state.dir && state.dir in DIR_INDEX) {
      f.dir = DIR_INDEX[state.dir as keyof typeof DIR_INDEX];
    }
    f.moving = false;
    f.desired = null;
    this.updateVisibility();
  }

  setBrightness(g: number): void {
    this.forager.brightness = Math.max(0, Math.min(1, g));
    this.forager.holdTimer = BRIGHT_HOLD;
    this.updateVisibility();
  }

  setPredator(kind: PredatorKind, state: { tx?: number; ty?: number; dir?: string; mode?: string }): void {
    const p = this.predators.find((it) => it.kind === kind);
    if (!p) throw new Error(`__fathom.setPredator: no ${kind} in the current roster`);
    if (state.tx !== undefined && state.ty !== undefined) {
      const c = this.maze.wrapCol(Math.floor(state.tx));
      const r = Math.floor(state.ty);
      if (!this.maze.isCorridor(c, r)) {
        throw new Error(`__fathom.setPredator: tile ${state.tx},${state.ty} is not open corridor`);
      }
      p.x = tileCenterX(c);
      p.y = tileCenterY(r);
      p.exiting = false;
    }
    if (state.dir && state.dir in DIR_INDEX) {
      p.dir = DIR_INDEX[state.dir as keyof typeof DIR_INDEX];
    }
    if (state.mode === 'den') {
      const slot = this.predators.indexOf(p);
      this.returnToDen(p, slot);
      p.held = true;
      return;
    }
    p.held = false;
    if (state.mode === 'wander') {
      p.state = 'wander';
      p.hasFix = false;
      p.linger = 0;
      p.moving = true;
      p.exiting = false;
    } else if (state.mode === 'chase') {
      const tile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
      p.exiting = false;
      p.state = 'wander';
      this.acquire(p, tile.c, tile.r, false);
      p.linger = LIGHT_LINGER;
      p.moving = true;
    }
    this.updateVisibility();
  }

  setCreatureAI(enabled: boolean): void {
    this.creatureAI = !!enabled;
  }

  /** Leave exactly one plankton, next to the forager, so eating it clears the maze. */
  poseLastPlankton(): void {
    this.plankton.fill(0);
    this.planktonLeft = 0;
    const tile = this.maze.tileAtPoint(this.forager.x, this.forager.y);
    // Prefer the tile the forager is already facing, so simply holding that
    // direction walks it onto the last plankton.
    const order = [this.forager.dir, 0, 1, 2, 3];
    for (const i of order) {
      const c = this.maze.wrapCol(tile.c + DIRS[i].dx);
      const r = tile.r + DIRS[i].dy;
      if (r < 0 || r >= ROWS || !this.maze.isCorridor(c, r)) continue;
      if (this.maze.isTunnelMouth(c, r)) continue;
      this.plankton[r * COLS + c] = 1;
      this.planktonLeft = 1;
      return;
    }
  }

  visibilityRows(): string[] {
    const out: string[] = [];
    for (let r = 0; r < ROWS; r++) {
      let line = '';
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        line += this.litMask[i] ? 'l' : this.revealed[i] ? 'r' : 'u';
      }
      out.push(line);
    }
    return out;
  }

  predatorStateOf(p: Predator): PredatorState {
    return p.exiting ? 'den' : p.state;
  }

  cellIsDen(c: number, r: number): boolean {
    return this.maze.cellAt(c, r) === Cell.Den;
  }
}
