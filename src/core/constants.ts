// Fathom — the fixed numbers the whole game is built on (specs/overview.md).

export const STAGE_W = 1280;
export const STAGE_H = 720;

export const TILE = 32;
export const COLS = 36;
export const ROWS = 18;
export const ORIGIN_X = 64;
export const ORIGIN_Y = 80;

export const MAZE_W = COLS * TILE;
export const MAZE_H = ROWS * TILE;

/** One simulation step: the core runs at a fixed 120 Hz (specs/movement.md). */
export const TICK = 1 / 120;
export const TICK_HZ = 120;

export const HUD_TOP_H = ORIGIN_Y;
export const HUD_BOTTOM_Y = ORIGIN_Y + MAZE_H;

export const PALETTE = {
  fog: '#03060c',
  floor: '#0a1422',
  wall: '#16293d',
  rim: '#24506b',
  forager: '#46f0e0',
  plankton: '#b8f5c8',
  sonar: '#5ef2ff',
  amber: '#ffd166',
  gloamfin: '#c46bff',
  flarefish: '#ff7a59',
  ink: '#0b0a1f',
  text: '#e6edf3',
  textDim: '#8a94a6',
} as const;

export const MONO =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace";

// --- Forager -----------------------------------------------------------------
export const FORAGER_SPEED = 128;
export const BRIGHT_PER_PLANKTON = 0.34;
export const BRIGHT_HOLD = 1.0;
export const BRIGHT_HALFLIFE = 0.9;
export const LIGHT_R_MIN = 96;
export const LIGHT_R_GAIN = 64;
export const WINDOW_R_MIN = 192;
export const WINDOW_R_GAIN = 128;

// --- Abilities ---------------------------------------------------------------
export const SONAR_COOLDOWN = 1.5;
export const SONAR_BASE_RANGE = 9;
export const SONAR_MIN_RANGE = 5;
/** How fast a sonar crest travels along the corridors, in tiles per second. */
export const PULSE_SPEED = 18;
/** Width of the bright crest behind the leading edge, in tiles. */
export const PULSE_CREST = 3;
export const PULSE_MARK_TIME = 1.5;

export const INK_COOLDOWN = 8;
export const INK_RADIUS = 80;
export const INK_LIFETIME = 3;

// --- Predators ---------------------------------------------------------------
export const PREDATOR_SPEED = 116;
export const DRIFT_SPEED = 64;
export const GLOAMFIN_CHASE_MAX = 134;
export const GLOAMFIN_CORNER_SPEED = 115;
export const GLOAMFIN_RAMP_TIME = 2;
export const GLOAMFIN_PING_PERIOD = 4;
export const GLOAMFIN_PING_FLOOR = 3;
export const GLOAMFIN_HEARING = 2 * TILE;
export const GLOAMFIN_SEARCH_PING_DELAY = 1.2;
export const GLOAMFIN_SEARCH_GIVEUP = 5;
export const GLOAMFIN_PING_RANGE = 9;

export const LIGHT_SENSE_BASE = 128;
export const LIGHT_SENSE_GAIN = 192;
export const LIGHT_LINGER = 2;

export const FLARE_PERIOD = 7;
export const FLARE_CHARGE = 0.5;
export const FLARE_BLOOM = 1.0;
export const FLARE_FADE = 0.4;
export const FLARE_RADIUS = 192;

export const ALERT_TIME = 0.5;
export const DEN_RELEASE_GAP = 5;

// --- Drifters ----------------------------------------------------------------
export const DRIFTER_SPAWN_PERIOD = 25;
export const DRIFTER_MAX = 2;

// --- Scoring -----------------------------------------------------------------
export const SCORE_PLANKTON = 10;
export const SCORE_DRIFTER = 200;
export const SCORE_CLEAR = 500;
export const START_LIVES = 3;

// --- Timing ------------------------------------------------------------------
export const COUNTDOWN_TIME = 3.0;
export const CLEARED_TIME = 2.2;

export const CONTACT_RADIUS = 15;

export type DirName = 'up' | 'right' | 'down' | 'left';

export const DIRS: ReadonlyArray<{ dx: number; dy: number; name: DirName }> = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 1, dy: 0, name: 'right' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
];

export const DIR_INDEX: Record<DirName, number> = { up: 0, right: 1, down: 2, left: 3 };

export const opposite = (dir: number): number => (dir + 2) & 3;

export const tileCenterX = (c: number): number => ORIGIN_X + c * TILE + TILE / 2;
export const tileCenterY = (r: number): number => ORIGIN_Y + r * TILE + TILE / 2;
