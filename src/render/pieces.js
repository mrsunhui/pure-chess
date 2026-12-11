import { PIECE_SHAPES } from './piece-paths.js';
import { parsePath, tracePath } from './svg-path.js';
import { PIECE_COLORS } from './theme.js';

const opsCache = new WeakMap();

function shapeOps(shape) {
  if (!shape.d) return null;
  let ops = opsCache.get(shape);
  if (!ops) {
    ops = parsePath(shape.d);
    opsCache.set(shape, ops);
  }
  return ops;
}

function colorFor(kind, palette) {
  if (kind === 'none') return null;
  if (kind === 'light') return palette.light;
  return palette.main;
}

function strokeFor(kind, palette) {
  if (kind === 'none') return null;
  if (kind === 'light') return palette.light;
  return palette.deep;
}

/**
 * 在 (x, y) 处画一枚 size × size 的棋子。
 * 图形原始坐标系是 45×45；只做等比缩放，不改变造型。
 */
export function drawPiece(ctx, type, color, x, y, size, options = {}) {
  const shapes = PIECE_SHAPES[color]?.[type];
  if (!shapes) return;
  const palette = PIECE_COLORS[color];
  const alpha = options.alpha ?? 1;
  const scale = (size / 45) * (options.scale ?? 1);
  const pad = size * 0.02;

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x + pad, y + pad);
  ctx.scale(scale, scale);

  if (palette.halo > 0) {
    ctx.strokeStyle = palette.haloColor || 'rgba(248, 243, 233, 0.9)';
    ctx.lineWidth = palette.halo / scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const shape of shapes) {
      if (!shape.d && !shape.c) continue;
      ctx.beginPath();
      if (shape.d) tracePath(ctx, shapeOps(shape));
      else ctx.arc(shape.c[0], shape.c[1], shape.c[2], 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  for (const shape of shapes) {
    const fill = colorFor(shape.f, palette);
    const stroke = strokeFor(shape.s, palette);
    if (!fill && !stroke) continue;

    ctx.beginPath();
    if (shape.d) {
      tracePath(ctx, shapeOps(shape));
    } else if (shape.c) {
      const [cx, cy, r] = shape.c;
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    } else {
      continue;
    }

    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = (shape.w || 1.5) * (palette.strokeScale || 1);
      ctx.lineCap = shape.cap || 'butt';
      ctx.lineJoin = shape.join || 'miter';
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 棋子底下的软阴影，让双色棋子在灰格上站得住。 */
export function drawPieceShadow(ctx, x, y, size, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = 'rgba(40, 34, 27, 0.16)';
  ctx.translate(x + size * 0.5, y + size * 0.88);
  ctx.scale(1, 0.28);
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
