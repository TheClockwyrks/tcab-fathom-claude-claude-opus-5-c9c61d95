import { PALETTE } from '../core/constants';
import type { Game } from '../core/game';
import { drawText } from './text';

/**
 * Read-only diagnostic layer, toggled with the backtick key. It draws the same
 * facts `snapshot()` reports and never changes gameplay (specs/instrumentation.md).
 * Deliberately plain, so it never reads as part of the game's presentation.
 */
export function drawDebugOverlay(ctx: CanvasRenderingContext2D, game: Game): void {
  const f = game.forager;
  const lines: string[] = [
    `screen ${game.screen}   depth ${game.depth}   sim ${game.simTime.toFixed(2)}s`,
    `score ${game.score}   lives ${game.lives}   plankton ${game.planktonLeft}   muted ${game.muted}`,
    `G ${game.brightness.toFixed(3)}   V ${game.lightRadius.toFixed(1)}   R ${game.windowRadius.toFixed(1)}`,
    `sonar cd ${game.sonarCooldown.toFixed(2)}s (E ${game.sonarRange})   ink cd ${game.inkCooldown.toFixed(2)}s`,
    `forager tile ${game.maze.tileAtPoint(f.x, f.y).c},${game.maze.tileAtPoint(f.x, f.y).r} facing ${
      ['up', 'right', 'down', 'left'][f.dir]
    } moving ${f.moving}`,
    `autoStep ${game.autoStep}   creatureAI ${game.creatureAI}   drifters ${game.drifters.length}`,
  ];
  for (const p of game.predators) {
    const t = game.maze.tileAtPoint(p.x, p.y);
    lines.push(
      `${p.kind.padEnd(10)} ${game.predatorStateOf(p).padEnd(6)} tile ${String(t.c).padStart(2)},${String(
        t.r,
      ).padStart(2)} speed ${p.speed.toFixed(0).padStart(3)} alert ${p.alertTimer > 0 ? 'YES' : 'no '} lit ${
        p.lit ? 'YES' : 'no'
      }`,
    );
  }

  const width = 560;
  const height = 22 + lines.length * 16;
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = '#000000';
  ctx.fillRect(8, 8, width, height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(94,242,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(8.5, 8.5, width - 1, height - 1);
  ctx.restore();

  drawText(ctx, 'DEBUG', 18, 20, { size: 11, spacing: 3, color: PALETTE.sonar });
  lines.forEach((line, i) => {
    drawText(ctx, line, 18, 36 + i * 16, { size: 12, spacing: 0, color: '#cfe6f0' });
  });
}
