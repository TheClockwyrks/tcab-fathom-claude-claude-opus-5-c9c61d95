import { INK_COOLDOWN, PALETTE, SONAR_COOLDOWN } from '../core/constants';
import type { Game } from '../core/game';
import { drawText } from './text';
import { FACING_BASE, type Sheets } from './sprites';

const LIVES_Y = 686;
const GAUGE_Y = 682;

function gauge(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  fill: number,
  color: string,
): number {
  const labelWidth = drawText(ctx, label, x, GAUGE_Y, {
    size: 13,
    spacing: 3,
    color: PALETTE.textDim,
    align: 'left',
  });
  const barX = x + labelWidth + 14;
  const barW = 90;
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = color;
  ctx.fillRect(barX, GAUGE_Y - 4, barW, 8);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = fill >= 1 ? 10 : 0;
  ctx.fillRect(barX, GAUGE_Y - 4, barW * Math.max(0, Math.min(1, fill)), 8);
  ctx.restore();
  return barX + barW;
}

/** The strips above and below the maze; always fully lit and never fogged. */
export function drawHud(ctx: CanvasRenderingContext2D, game: Game, sheets: Sheets): void {
  const score = String(Math.max(0, Math.floor(game.score))).padStart(5, '0');
  drawText(ctx, score, 40, 43, {
    size: 46,
    spacing: 8,
    color: PALETTE.text,
    weight: '600',
    glow: 12,
    glowColor: 'rgba(230,237,243,0.35)',
  });

  drawText(ctx, 'KINDLE', 1240, 38, {
    size: 15,
    spacing: 6,
    color: PALETTE.textDim,
    align: 'right',
    alpha: 0.8,
  });

  const forager = sheets.glimmerfin?.[FACING_BASE[1]];
  for (let i = 0; i < game.lives; i++) {
    const x = 40 + i * 26;
    if (forager && forager.width) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(forager, x, LIVES_Y - 9, 19, 19);
      ctx.restore();
    } else {
      ctx.fillStyle = PALETTE.forager;
      ctx.fillRect(x, LIVES_Y - 6, 12, 12);
    }
  }

  const sonarFill = 1 - game.sonarCooldown / SONAR_COOLDOWN;
  const inkFill = 1 - game.inkCooldown / INK_COOLDOWN;
  const end = gauge(ctx, 'SONAR', 490, sonarFill, PALETTE.sonar);
  gauge(ctx, 'INK', end + 24, inkFill, PALETTE.gloamfin);

  drawText(ctx, `DEPTH ${game.depth}`, 1240, LIVES_Y - 2, {
    size: 19,
    spacing: 6,
    color: PALETTE.text,
    align: 'right',
    alpha: 0.9,
  });

}
