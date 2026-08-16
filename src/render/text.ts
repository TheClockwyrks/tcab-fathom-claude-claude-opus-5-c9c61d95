import { MONO, PALETTE } from '../core/constants';

export interface TextOptions {
  size?: number;
  spacing?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  weight?: string;
  alpha?: number;
  glow?: number;
  glowColor?: string;
}

/**
 * Monospace text with explicit letter spacing, drawn character by character so it
 * looks the same in every browser and needs no downloaded web font
 * (specs/overview.md).
 */
export function drawText(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  options: TextOptions = {},
): number {
  const {
    size = 16,
    spacing = 0,
    color = PALETTE.text,
    align = 'left',
    weight = '400',
    alpha = 1,
    glow = 0,
    glowColor,
  } = options;

  ctx.save();
  ctx.font = `${weight} ${size}px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  if (glow > 0) {
    ctx.shadowColor = glowColor ?? color;
    ctx.shadowBlur = glow;
  }

  const chars = [...str];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + spacing;
  }
  ctx.restore();
  return total;
}

export function measureText(
  ctx: CanvasRenderingContext2D,
  str: string,
  size: number,
  spacing: number,
  weight = '400',
): number {
  ctx.save();
  ctx.font = `${weight} ${size}px ${MONO}`;
  const chars = [...str];
  const total =
    chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) +
    spacing * Math.max(0, chars.length - 1);
  ctx.restore();
  return total;
}
