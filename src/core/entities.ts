import {
  DIR_INDEX,
  FLARE_PERIOD,
  FLARE_CHARGE,
  FLARE_BLOOM,
  FLARE_FADE,
  GLOAMFIN_PING_PERIOD,
  GLOAMFIN_RAMP_TIME,
} from './constants';
import type { Walker } from './movement';

export type PredatorKind = 'lanternjaw' | 'gloamfin' | 'flarefish';
export type PredatorState = 'den' | 'wander' | 'chase' | 'search';
export type FlarePhase = 'idle' | 'charge' | 'bloom' | 'fade';

export const FLARE_IDLE = FLARE_PERIOD - FLARE_CHARGE - FLARE_BLOOM - FLARE_FADE;

export class Forager implements Walker {
  x = 0;
  y = 0;
  dir = DIR_INDEX.left;
  moving = false;
  /** The buffered desired direction, taken at the next tile centre. */
  desired: number | null = null;
  /** Brightness G in [0, 1] (specs/gameplay.md). */
  brightness = 0;
  holdTimer = 0;
  animTime = 0;
}

export class Drifter implements Walker {
  x = 0;
  y = 0;
  dir = DIR_INDEX.up;
  moving = true;
  animTime = 0;
  constructor(x: number, y: number, dir: number) {
    this.x = x;
    this.y = y;
    this.dir = dir;
  }
}

export class Predator implements Walker {
  x = 0;
  y = 0;
  dir = DIR_INDEX.up;
  moving = true;
  state: PredatorState = 'den';
  /** Pinned in the den by the debug API: the release schedule is suspended. */
  held = false;
  /** Walking out through the gate; still reported as 'den'. */
  exiting = false;
  releaseAt = 0;

  hasFix = false;
  fixC = 0;
  fixR = 0;
  /** Seconds of pursuit left after losing sight (Lanternjaw / Flarefish). */
  linger = 0;
  blinded = false;

  alertTimer = 0;
  /** A sonar mark: the fading glimpse a pulse leaves behind. */
  markTimer = 0;
  markX = 0;
  markY = 0;
  markDir = 0;

  speed = 0;
  /** Body drawn this instant by any means: light, a sonar mark, a flare, the alert. */
  lit = false;
  /** Body drawn by live light (your pocket, a flare, or its own alert) rather than a mark. */
  liveLit = false;
  animTime = 0;

  // Gloamfin
  pingTimer = GLOAMFIN_PING_PERIOD;
  lastPingAt = -999;
  searchTimer = 0;
  searchPinged = false;
  rampTimer = GLOAMFIN_RAMP_TIME;
  hearingLock = false;

  // Flarefish
  flarePhase: FlarePhase = 'idle';
  flareTimer = FLARE_IDLE;

  constructor(readonly kind: PredatorKind) {}

  get flaring(): boolean {
    return this.flarePhase === 'bloom';
  }

  get flareCharging(): boolean {
    return this.flarePhase === 'charge';
  }
}
