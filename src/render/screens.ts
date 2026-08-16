import { PALETTE, STAGE_H, STAGE_W } from '../core/constants';
import type { Game } from '../core/game';
import { drawText, measureText } from './text';

function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 0.9,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#070d16';
  ctx.strokeStyle = 'rgba(36,80,107,0.55)';
  ctx.lineWidth = 1.5;
  const r = 14;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function menuItem(
  ctx: CanvasRenderingContext2D,
  label: string,
  y: number,
  selected: boolean,
  size = 28,
): void {
  drawText(ctx, label, STAGE_W / 2, y, {
    size,
    spacing: 8,
    align: 'center',
    color: selected ? PALETTE.text : PALETTE.textDim,
    glow: selected ? 14 : 0,
    glowColor: 'rgba(230,237,243,0.4)',
  });
  if (!selected) return;
  const half = measureText(ctx, label, size, 8) / 2 + 42;
  drawText(ctx, '▸', STAGE_W / 2 - half, y + 1, { size: 15, color: PALETTE.text });
  drawText(ctx, '◂', STAGE_W / 2 + half, y + 1, { size: 15, color: PALETTE.text });
}

function dimStage(ctx: CanvasRenderingContext2D, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = PALETTE.fog;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.restore();
}

export function drawScreens(ctx: CanvasRenderingContext2D, game: Game, beat: number): void {
  switch (game.screen) {
    case 'title':
      drawTitle(ctx, game, beat);
      break;
    case 'howto':
      drawHowTo(ctx);
      break;
    case 'countdown':
      drawCountdown(ctx, game);
      break;
    case 'paused':
      drawPaused(ctx, game);
      break;
    case 'cleared':
      drawCleared(ctx, game);
      break;
    case 'gameover':
      drawGameOver(ctx, game);
      break;
    default:
      break;
  }
}

function drawTitle(ctx: CanvasRenderingContext2D, game: Game, beat: number): void {
  const pulse = 0.86 + 0.14 * Math.sin(beat * 1.7);
  drawText(ctx, 'FATHOM', STAGE_W / 2, 208, {
    size: 96,
    spacing: 22,
    align: 'center',
    color: PALETTE.forager,
    weight: '700',
    glow: 34 * pulse,
    glowColor: PALETTE.forager,
  });
  drawText(ctx, 'HUNT IN THE DARK', STAGE_W / 2, 298, {
    size: 20,
    spacing: 12,
    align: 'center',
    color: PALETTE.textDim,
  });

  menuItem(ctx, 'DIVE', 410, game.menuIndex === 0, 30);
  menuItem(ctx, 'HOW TO PLAY', 470, game.menuIndex === 1, 26);

  drawText(ctx, '▴ ▾ MOVE     ENTER SELECT', STAGE_W / 2, 674, {
    size: 14,
    spacing: 5,
    align: 'center',
    color: PALETTE.textDim,
    alpha: 0.7,
  });
}

const HOW_TO_LINES: [string, string][] = [
  ['MOVE', 'ARROWS / WASD'],
  ['SONAR PULSE', 'SPACE'],
  ['INK CLOUD', 'SHIFT'],
  ['PAUSE / MUTE', 'ESC OR P / M'],
  ['DEBUG OVERLAY', 'BACKTICK'],
];

const PREDATOR_LINES: [string, string, string][] = [
  ['LANTERNJAW', 'HUNTS YOUR LIGHT', 'ITS AMBER BULB LOOKS JUST LIKE A DRIFTER'],
  ['GLOAMFIN', 'HUNTS YOUR SOUND', 'VIOLET PINGS SWEEP THE CORRIDORS FOR YOU'],
  ['FLAREFISH', 'HUNTS IN ITS FLARE', 'SILENT UNTIL ITS BLOOM CATCHES YOU'],
];

function drawHowTo(ctx: CanvasRenderingContext2D): void {
  dimStage(ctx, 0.55);
  panel(ctx, 130, 58, STAGE_W - 260, STAGE_H - 132, 0.94);

  drawText(ctx, 'HOW TO PLAY', STAGE_W / 2, 104, {
    size: 30,
    spacing: 10,
    align: 'center',
    color: PALETTE.forager,
    glow: 14,
    glowColor: PALETTE.forager,
  });

  let y = 158;
  drawText(ctx, 'CONTROLS', 180, y, { size: 14, spacing: 6, color: PALETTE.textDim });
  y += 30;
  for (const [label, keys] of HOW_TO_LINES) {
    drawText(ctx, label, 196, y, { size: 15, spacing: 2, color: PALETTE.text });
    drawText(ctx, keys, 380, y, { size: 15, spacing: 2, color: PALETTE.forager, alpha: 0.85 });
    y += 27;
  }

  y = 158;
  drawText(ctx, 'THE HUNTERS', 620, y, { size: 14, spacing: 6, color: PALETTE.textDim });
  y += 30;
  const colors = [PALETTE.amber, PALETTE.gloamfin, PALETTE.flarefish];
  PREDATOR_LINES.forEach(([name, sense, tell], i) => {
    drawText(ctx, name, 636, y, { size: 15, spacing: 2, color: colors[i] });
    drawText(ctx, sense, 810, y, { size: 15, spacing: 2, color: PALETTE.text, alpha: 0.9 });
    drawText(ctx, tell, 636, y + 19, {
      size: 12,
      spacing: 1,
      color: PALETTE.textDim,
      alpha: 0.85,
    });
    y += 46;
  });

  const body = [
    'THE MAZE IS PITCH DARK. YOUR OWN LIGHT TRAVELS STRAIGHT, SO IT NEVER REACHES',
    'AROUND A CORNER. SOUND BENDS: A SONAR PULSE FLOODS THE CORRIDORS, REVEALS THEM',
    'AND MARKS THE GLOAMFIN AND FLAREFISH BEYOND THE BEND — BUT IT IS HEARD.',
    '',
    'EATING PLANKTON BRIGHTENS YOU: A WIDER WINDOW AND A BIGGER LIT POCKET, BUT THE',
    'LANTERNJAW AND FLAREFISH SEE YOUR GLOW FROM FURTHER OFF. INK BLINDS THE TWO',
    'THAT HUNT BY SIGHT; THE GLOAMFIN YOU MUST LOSE BY CUTTING CORNERS.',
    '',
    'CLEAR EVERY PLANKTON TO DESCEND. DEEPER MAZES HOLD MORE HUNTERS AND LESS SONAR.',
  ];
  y = 396;
  for (const line of body) {
    drawText(ctx, line, STAGE_W / 2, y, {
      size: 13,
      spacing: 2,
      align: 'center',
      color: PALETTE.text,
      alpha: 0.82,
    });
    y += 22;
  }

  drawText(ctx, 'ESC / ENTER — BACK', STAGE_W / 2, STAGE_H - 96, {
    size: 14,
    spacing: 5,
    align: 'center',
    color: PALETTE.textDim,
  });
}

function drawCountdown(ctx: CanvasRenderingContext2D, game: Game): void {
  const remaining = Math.max(0, game.countdownTimer);
  const count = Math.ceil(remaining);
  const frac = 1 - (remaining - Math.floor(remaining));
  drawText(ctx, 'DIVE', STAGE_W / 2, 300, {
    size: 28,
    spacing: 16,
    align: 'center',
    color: PALETTE.forager,
    glow: 18,
    glowColor: PALETTE.forager,
    alpha: 0.9,
  });
  drawText(ctx, String(count), STAGE_W / 2, 372, {
    size: 64 + frac * 10,
    spacing: 0,
    align: 'center',
    color: PALETTE.text,
    weight: '600',
    glow: 20,
    glowColor: 'rgba(230,237,243,0.5)',
    alpha: 0.55 + 0.45 * (1 - frac),
  });
}

function drawPaused(ctx: CanvasRenderingContext2D, game: Game): void {
  dimStage(ctx, 0.6);
  panel(ctx, STAGE_W / 2 - 220, 200, 440, 300);
  drawText(ctx, 'PAUSED', STAGE_W / 2, 252, {
    size: 32,
    spacing: 12,
    align: 'center',
    color: PALETTE.forager,
    glow: 14,
    glowColor: PALETTE.forager,
  });
  menuItem(ctx, 'RESUME', 330, game.pauseIndex === 0, 24);
  menuItem(ctx, 'RESTART', 385, game.pauseIndex === 1, 24);
  menuItem(ctx, 'QUIT TO MENU', 440, game.pauseIndex === 2, 24);
}

function drawCleared(ctx: CanvasRenderingContext2D, game: Game): void {
  dimStage(ctx, 0.45);
  drawText(ctx, `DEPTH ${game.depth} CLEARED`, STAGE_W / 2, 330, {
    size: 40,
    spacing: 14,
    align: 'center',
    color: PALETTE.forager,
    glow: 22,
    glowColor: PALETTE.forager,
  });
  drawText(ctx, 'DESCENDING', STAGE_W / 2, 392, {
    size: 17,
    spacing: 10,
    align: 'center',
    color: PALETTE.textDim,
  });
}

function drawGameOver(ctx: CanvasRenderingContext2D, game: Game): void {
  dimStage(ctx, 0.55);
  panel(ctx, STAGE_W / 2 - 280, 168, 560, 380);
  drawText(ctx, 'LOST IN THE DARK', STAGE_W / 2, 223, {
    size: 16,
    spacing: 9,
    align: 'center',
    color: PALETTE.textDim,
  });
  drawText(ctx, 'GAME OVER', STAGE_W / 2, 268, {
    size: 44,
    spacing: 12,
    align: 'center',
    color: PALETTE.forager,
    weight: '700',
    glow: 20,
    glowColor: PALETTE.forager,
  });
  const score = String(Math.max(0, Math.floor(game.score))).padStart(5, '0');
  drawText(ctx, `SCORE ${score}`, STAGE_W / 2, 323, {
    size: 32,
    spacing: 9,
    align: 'center',
    color: PALETTE.text,
  });
  drawText(ctx, `REACHED DEPTH ${game.depth}`, STAGE_W / 2, 365, {
    size: 16,
    spacing: 8,
    align: 'center',
    color: PALETTE.textDim,
  });
  menuItem(ctx, 'PLAY AGAIN', 417, game.gameOverIndex === 0, 28);
  menuItem(ctx, 'MENU', 463, game.gameOverIndex === 1, 24);
}
