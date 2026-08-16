import { COLS, DIRS, GLOAMFIN_HEARING, ORIGIN_X, ORIGIN_Y, TILE } from './core/constants';
import type { Game } from './core/game';
import type { PredatorKind } from './core/entities';

export interface FathomApi {
  version: number;
  reset(options?: { seed?: number }): void;
  step(ticks: number): void;
  setAutoStep(enabled: boolean): void;
  snapshot(): Record<string, unknown>;
  startDive(): void;
  beginPlay(): void;
  setDepth(depth: number): void;
  setForager(state: { tx?: number; ty?: number; dir?: string }): void;
  setBrightness(g: number): void;
  setPredator(kind: PredatorKind, state: Record<string, unknown>): void;
  spawnDrifter(state?: { tx?: number; ty?: number }): void;
  setCreatureAI(enabled: boolean): void;
  poseLastPlankton(): void;
  clearCooldowns(): void;
  keyDown(code: string): void;
  keyUp(code: string): void;
  press(code: string): void;
}

const DIR_NAMES = DIRS.map((d) => d.name);

function snapshot(game: Game): Record<string, unknown> {
  const maze = game.maze;
  const f = game.forager;
  const foragerTile = maze.tileAtPoint(f.x, f.y);

  return {
    version: 1,
    screen: game.screen,
    depth: game.depth,
    score: game.score,
    lives: game.lives,
    muted: game.muted,
    planktonRemaining: game.planktonLeft,
    brightness: game.brightness,
    visionRadius: game.lightRadius,
    windowRadius: game.windowRadius,
    sonar: {
      ready: game.sonarCooldown <= 0,
      cooldown: game.sonarCooldown,
      range: game.sonarRange,
    },
    ink: { ready: game.inkCooldown <= 0, cooldown: game.inkCooldown },

    grid: {
      cols: COLS,
      rows: maze.rows,
      tile: TILE,
      originX: ORIGIN_X,
      originY: ORIGIN_Y,
    },
    tiles: maze.toStrings(),
    visibility: game.visibilityRows(),

    forager: {
      x: f.x,
      y: f.y,
      tx: foragerTile.c,
      ty: foragerTile.r,
      dir: DIR_NAMES[f.dir],
      moving: f.moving,
    },

    drifters: game.drifters.map((d) => {
      const t = maze.tileAtPoint(d.x, d.y);
      return { x: d.x, y: d.y, tx: t.c, ty: t.r };
    }),

    predators: game.predators.map((p) => {
      const t = maze.tileAtPoint(p.x, p.y);
      const sight = p.kind === 'lanternjaw' || p.kind === 'flarefish';
      return {
        kind: p.kind,
        x: p.x,
        y: p.y,
        tx: t.c,
        ty: t.r,
        dir: DIR_NAMES[p.dir],
        state: game.predatorStateOf(p),
        speed: p.speed,
        alert: p.alertTimer > 0,
        lit: p.lit,
        detectRange: sight ? game.lightSenseRange : null,
        hearingRange: p.kind === 'gloamfin' ? GLOAMFIN_HEARING : null,
        hearingLock: p.kind === 'gloamfin' ? p.hearingLock : null,
        flareCharging: p.kind === 'flarefish' ? p.flareCharging : null,
        flaring: p.kind === 'flarefish' ? p.flaring : null,
        flareRadius: p.kind === 'flarefish' ? game.flareRadiusOf(p) : null,
      };
    }),

    pulses: game.pulses.map((pulse) => ({
      source: pulse.source,
      tint: pulse.tint,
      ox: pulse.originC,
      oy: pulse.originR,
      front: pulse.front,
      range: pulse.range,
    })),

    inkClouds: game.inkClouds.map((cloud) => ({
      x: cloud.x,
      y: cloud.y,
      radius: cloud.radius,
      remaining: cloud.remaining,
    })),

    simTime: game.simTime,
  };
}

/**
 * The `window.__fathom` debugging and automation surface. Every control operation
 * routes through the same systems normal play uses: it only arranges a
 * precondition, and what a caller then observes comes from stepping the real
 * simulation (specs/instrumentation.md).
 */
export function installDebugApi(game: Game): FathomApi {
  const api: FathomApi = {
    version: 1,

    reset(options = {}) {
      game.reset(options);
      game.autoStep = false;
    },

    step(ticks) {
      game.autoStep = false;
      game.step(ticks);
    },

    setAutoStep(enabled) {
      game.autoStep = !!enabled;
    },

    snapshot() {
      return snapshot(game);
    },

    startDive() {
      game.startDive();
    },

    beginPlay() {
      game.beginPlay();
    },

    setDepth(depth) {
      game.setDepth(depth);
    },

    setForager(state) {
      game.setForager(state ?? {});
    },

    setBrightness(g) {
      game.setBrightness(g);
    },

    setPredator(kind, state) {
      game.setPredator(kind, (state ?? {}) as never);
    },

    spawnDrifter(state) {
      game.spawnDrifter(state);
    },

    setCreatureAI(enabled) {
      game.setCreatureAI(enabled);
    },

    poseLastPlankton() {
      game.poseLastPlankton();
    },

    clearCooldowns() {
      game.clearCooldowns();
    },

    keyDown(code) {
      game.keyDown(code);
    },

    keyUp(code) {
      game.keyUp(code);
    },

    press(code) {
      game.press(code);
    },
  };

  (window as unknown as { __fathom: FathomApi }).__fathom = api;
  return api;
}
