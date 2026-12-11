import { THEME, FONT } from './theme.js';
import { drawPiece, drawPieceShadow } from './pieces.js';

const FILES = 'abcdefgh';
const BAR_CONTENT = 72;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const paletteFor = (color) => (color === 'w' ? THEME.player : THEME.ai);

export function computeLayout(width, height, safeTop = 0, safeBottom = 0) {
  const margin = width >= 600 ? 24 : 8;
  const actionHeight = 44;
  const actionGap = 22;
  const groupExtra = actionHeight + actionGap;
  const available = Math.max(220, height - safeTop - safeBottom - groupExtra - 24);
  const boardSize = Math.min(width - margin * 2, available * 0.92, 720);
  const boardX = (width - boardSize) / 2;
  const groupHeight = boardSize + groupExtra;
  const boardY = Math.max(safeTop + 56, (height - safeBottom - groupHeight) / 2);
  const square = boardSize / 8;
  const barWidth = Math.min(boardSize - 24, 320);
  const barX = (width - barWidth) / 2;
  const actionY = boardY + boardSize + actionGap;
  const half = barWidth / 2;

  return {
    width,
    height,
    safeTop,
    safeBottom,
    board: { x: boardX, y: boardY, size: boardSize, square },
    bar: {
      top: actionY,
      height: actionHeight,
      contentHeight: actionHeight,
      contentX: barX,
      contentWidth: barWidth,
    },
    newGame: { x: barX, y: actionY, w: half, h: actionHeight },
    undo: { x: barX + half, y: actionY, w: half, h: actionHeight },
  };
}

export function terminalCardRect(layout) {
  const width = Math.min(
    layout.board.size - 48,
    layout.board.size < 340 ? 240 : layout.board.size >= 420 ? 300 : 260,
  );
  const height = 108;
  return {
    x: layout.board.x + (layout.board.size - width) / 2,
    y: layout.board.y + (layout.board.size - height) / 2,
    w: width,
    h: height,
  };
}

export function squareRect(layout, square) {
  if (!square || square.length < 2) return null;
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  if (file < 0 || !(rank >= 1 && rank <= 8)) return null;
  const { x, y, square: size } = layout.board;
  return {
    x: x + file * size,
    y: y + (8 - rank) * size,
    size,
    file,
    rank,
  };
}

export function squareAt(layout, px, py) {
  const { x, y, size, square } = layout.board;
  if (px < x || py < y || px >= x + size || py >= y + size) return null;
  const file = Math.floor((px - x) / square);
  const row = Math.floor((py - y) / square);
  return `${FILES[file]}${8 - row}`;
}

export function pointInRect(rect, x, y) {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

export function hitTest(layout, x, y) {
  if (pointInRect(layout.newGame, x, y)) return { type: 'new' };
  if (pointInRect(layout.undo, x, y)) return { type: 'undo' };
  const square = squareAt(layout, x, y);
  return square ? { type: 'square', square } : { type: 'none' };
}

/**
 * 升变四子面板：放在升变线上方（白方）或下方（黑方）的留白里，
 * 不遮挡棋盘，也不遮住正在升变的兵。
 */
export function promotionPanelLayout(layout, promotion) {
  if (!promotion || !promotion.to) return null;
  const file = FILES.indexOf(promotion.to[0]);
  if (file < 0) return null;
  const { x, y, size, square } = layout.board;
  const width = square * 4;
  const isWhite = promotion.color === 'w';
  const pointerX = x + file * square + square / 2;
  const panelX = Math.max(x, Math.min(x + size - width, pointerX - width / 2));

  const minY = (layout.safeTop || 0) + 4;
  const limit = Number.isFinite(layout.bar?.top)
    ? layout.bar.top
    : Number.isFinite(layout.height)
      ? layout.height
      : y + size + square * 2 + 20;
  const maxY = limit - square - 4;
  const topY = y - square - 10;
  const bottomY = y + size + 10;
  const topFits = topY >= minY;
  const bottomFits = bottomY <= maxY;
  let side = isWhite ? 'top' : 'bottom';
  if (side === 'top' && !topFits && bottomFits) side = 'bottom';
  else if (side === 'bottom' && !bottomFits && topFits) side = 'top';
  else if (!topFits && !bottomFits) {
    side = y - minY >= maxY - (y + size) ? 'top' : 'bottom';
  }
  const panelY = Math.max(minY, Math.min(side === 'top' ? topY : bottomY, maxY));
  return {
    x: panelX,
    y: panelY,
    w: width,
    h: square,
    cell: square,
    pointerX,
    side,
    color: promotion.color,
    from: promotion.from,
    target: promotion.to,
    types: ['q', 'r', 'b', 'n'],
  };
}

export function promotionHit(layout, promotion, px, py) {
  const panel = promotionPanelLayout(layout, promotion);
  if (!panel) return null;
  if (px < panel.x || py < panel.y || px >= panel.x + panel.w || py >= panel.y + panel.h) {
    return null;
  }
  const index = Math.floor((px - panel.x) / panel.cell);
  return panel.types[index] || null;
}

function font(ctx, weight, size, family) {
  ctx.font = `${weight} ${size}px ${family}`;
}

function drawBackground(ctx, w, h) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, THEME.bgTop);
  gradient.addColorStop(1, THEME.bgBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  const light = ctx.createRadialGradient(w * 0.5, h * 0.28, 0, w * 0.5, h * 0.45, w * 0.95);
  light.addColorStop(0, 'rgba(255, 252, 245, 0.18)');
  light.addColorStop(1, 'rgba(255, 252, 245, 0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);

  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.25, w * 0.5, h * 0.5, w * 1.05);
  vignette.addColorStop(0, 'rgba(42, 39, 35, 0)');
  vignette.addColorStop(1, 'rgba(42, 39, 35, 0.025)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  for (const spot of [
    [w * 0.22, h * 0.28, 0.024],
    [w * 0.8, h * 0.62, 0.020],
    [w * 0.5, h * 0.82, 0.016],
  ]) {
    const mottle = ctx.createRadialGradient(spot[0], spot[1], 0, spot[0], spot[1], w * 0.34);
    mottle.addColorStop(0, `rgba(255, 252, 245, ${spot[2]})`);
    mottle.addColorStop(1, 'rgba(255, 252, 245, 0)');
    ctx.fillStyle = mottle;
    ctx.fillRect(0, 0, w, h);
  }

  let seed = ((Math.round(w) * 73856093) ^ (Math.round(h) * 19349663)) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.save();
  for (let i = 0; i < 1400; i += 1) {
    const x = rand() * w;
    const y = rand() * h;
    const long = i % 35 === 0;
    const len = long ? 4 + rand() * 4 : 0.5 + rand() * 2.8;
    const lightFiber = rand() < 0.5;
    const alpha = long
      ? 0.012 + rand() * 0.012
      : lightFiber
        ? 0.024 + rand() * 0.024
        : 0.016 + rand() * 0.020;
    ctx.strokeStyle = lightFiber
      ? `rgba(255, 252, 245, ${alpha.toFixed(3)})`
      : `rgba(42, 39, 35, ${alpha.toFixed(3)})`;
    ctx.lineWidth = long ? 0.6 : 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * 0.35, y + len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBoardBase(ctx, layout) {
  const { x, y, size } = layout.board;
  ctx.save();
  ctx.shadowColor = THEME.boardShadow;
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 9;
  ctx.fillStyle = THEME.boardLight;
  ctx.fillRect(x, y, size, size);
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(40, 34, 27, 0.10)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = THEME.boardLight;
  ctx.fillRect(x, y, size, size);
  ctx.restore();

  ctx.fillStyle = '#6D685E';
  ctx.fillRect(x + 2, y + size, size - 2, 2);
  ctx.fillRect(x + size, y + 2, 2, size - 2);
}

function drawSquares(ctx, layout) {
  const { x, y, size, square } = layout.board;
  for (let rank = 8; rank >= 1; rank -= 1) {
    for (let file = 0; file < 8; file += 1) {
      const sx = x + file * square;
      const sy = y + (8 - rank) * square;
      ctx.fillStyle = (file + rank) % 2 === 0 ? THEME.boardLight : THEME.boardDark;
      ctx.fillRect(sx, sy, square, square);
    }
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 252, 245, 0.50)';
  ctx.beginPath();
  ctx.moveTo(x + 1.5, y + 1.5);
  ctx.lineTo(x + size - 1.5, y + 1.5);
  ctx.moveTo(x + 1.5, y + 1.5);
  ctx.lineTo(x + 1.5, y + size - 1.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(42, 39, 35, 0.10)';
  ctx.beginPath();
  ctx.moveTo(x + size - 1.5, y + 1.5);
  ctx.lineTo(x + size - 1.5, y + size - 1.5);
  ctx.lineTo(x + 1.5, y + size - 1.5);
  ctx.stroke();
  ctx.strokeStyle = THEME.boardEdge;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

function drawLastMove(ctx, layout, lastMove) {
  if (!lastMove) return;
  for (const square of [lastMove.from, lastMove.to]) {
    const rect = squareRect(layout, square);
    if (!rect) continue;
    ctx.fillStyle = THEME.lastMove;
    ctx.fillRect(rect.x, rect.y, rect.size, rect.size);
  }
}

function drawSelection(ctx, layout, selected, color) {
  if (!selected) return;
  const rect = squareRect(layout, selected);
  if (!rect) return;
  const palette = paletteFor(color);
  ctx.fillStyle = palette.glow;
  ctx.fillRect(rect.x, rect.y, rect.size, rect.size);
  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(rect.x + 2.5, rect.y + 2.5, rect.size - 5, rect.size - 5);
}

function drawCheck(ctx, layout, checkSquare, turn) {
  if (!checkSquare) return;
  const rect = squareRect(layout, checkSquare);
  if (!rect) return;
  // 被将军的是当前行棋方。
  const palette = paletteFor(turn);
  ctx.fillStyle = palette.glow;
  ctx.fillRect(rect.x, rect.y, rect.size, rect.size);
  ctx.strokeStyle = palette.main;
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = 4.6;
  ctx.strokeStyle = 'rgba(248, 243, 233, 0.85)';
  ctx.strokeRect(rect.x + 2, rect.y + 2, rect.size - 4, rect.size - 4);
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.main;
  ctx.strokeRect(rect.x + 2, rect.y + 2, rect.size - 4, rect.size - 4);
  ctx.globalAlpha = 1;
}

function drawLegalMoves(ctx, layout, legal) {
  if (!legal || legal.length === 0) return;
  const seen = new Set();
  for (const move of legal) {
    if (seen.has(move.to)) continue;
    seen.add(move.to);
    const rect = squareRect(layout, move.to);
    if (!rect) continue;
    const cx = rect.x + rect.size / 2;
    const cy = rect.y + rect.size / 2;
    const capture = Boolean(move.captured) || move.flags.includes('e');
    ctx.beginPath();
    if (capture) {
      ctx.strokeStyle = THEME.captureRingOuter;
      ctx.lineWidth = 4.2;
      ctx.arc(cx, cy, rect.size * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = THEME.captureRingInner;
      ctx.lineWidth = 2;
      ctx.arc(cx, cy, rect.size * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = THEME.legalDotOuter;
      ctx.arc(cx, cy, rect.size * 0.115, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = THEME.legalDotInner;
      ctx.arc(cx, cy, rect.size * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCoordinates(ctx, layout) {
  const { x, y, square } = layout.board;
  font(ctx, 500, 10, FONT.sans);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  for (let file = 0; file < 8; file += 1) {
    const light = (file + 1) % 2 === 0;
    ctx.fillStyle = light ? 'rgba(42, 39, 35, 0.52)' : 'rgba(247, 242, 232, 0.66)';
    ctx.fillText(FILES[file], x + (file + 1) * square - 4, y + 8 * square - 3);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let row = 0; row < 8; row += 1) {
    const rank = 8 - row;
    const light = rank % 2 === 0;
    ctx.fillStyle = light ? 'rgba(42, 39, 35, 0.52)' : 'rgba(247, 242, 232, 0.66)';
    ctx.fillText(String(rank), x + 4, y + row * square + 3);
  }
}

function drawPieces(ctx, layout, match, anim, now, drag) {
  const board = match.board;
  const progress = anim ? clamp((now - anim.start) / anim.duration, 0, 1) : 1;

  // 影子统一先画，避免后画的棋子把影子盖到前一枚棋子上。
  for (let row = 0; row < 8; row += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = board[row][file];
      if (!piece) continue;
      const square = `${FILES[file]}${8 - row}`;
      if (drag && square === drag.from) continue;
      if (anim && progress < 1) {
        if (square === anim.info.to) continue;
        if (anim.info.castleRook && square === anim.info.castleRook.to) continue;
      }
      const rect = squareRect(layout, square);
      drawPieceShadow(ctx, rect.x, rect.y, rect.size, 0.9);
    }
  }

  for (let row = 0; row < 8; row += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = board[row][file];
      if (!piece) continue;
      const square = `${FILES[file]}${8 - row}`;
      if (drag && square === drag.from) continue;
      if (anim && progress < 1) {
        if (square === anim.info.to) continue;
        if (anim.info.castleRook && square === anim.info.castleRook.to) continue;
      }
      const rect = squareRect(layout, square);
      drawPiece(ctx, piece.type, piece.color, rect.x, rect.y, rect.size);
    }
  }

  if (drag) {
    const size = layout.board.square * 1.02;
    const dx = drag.x - size / 2;
    const dy = drag.y - size / 2;
    drawPieceShadow(ctx, dx, dy, size, 1.15);
    drawPiece(ctx, drag.type, drag.color, dx, dy, size);
  }

  if (!anim || progress >= 1) return;

  const t = easeOutCubic(progress);
  const from = squareRect(layout, anim.info.from);
  const to = squareRect(layout, anim.info.to);

  if (anim.info.captured && anim.info.capturedSquare) {
    const capturedRect = squareRect(layout, anim.info.capturedSquare);
    if (capturedRect) {
      drawPiece(
        ctx,
        anim.info.captured,
        anim.info.color === 'w' ? 'b' : 'w',
        capturedRect.x,
        capturedRect.y,
        capturedRect.size,
        { alpha: 0.8 * (1 - progress), scale: 1 - 0.1 * progress },
      );
    }
  }

  if (anim.info.castleRook) {
    const rookFrom = squareRect(layout, anim.info.castleRook.from);
    const rookTo = squareRect(layout, anim.info.castleRook.to);
    drawPiece(
      ctx,
      'r',
      anim.info.color,
      lerp(rookFrom.x, rookTo.x, t),
      lerp(rookFrom.y, rookTo.y, t),
      rookFrom.size,
    );
  }

  drawPiece(
    ctx,
    anim.info.promotion && progress > 0.72 ? anim.info.promotion : anim.info.piece,
    anim.info.color,
    lerp(from.x, to.x, t),
    lerp(from.y, to.y, t),
    from.size,
  );
}

function drawPromotionOrigin(ctx, layout, promotion) {
  const rect = squareRect(layout, promotion.from);
  if (!rect) return;
  const palette = paletteFor(promotion.color);
  ctx.fillStyle = palette.glow;
  ctx.fillRect(rect.x, rect.y, rect.size, rect.size);
  ctx.strokeStyle = palette.main;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(rect.x + 2.5, rect.y + 2.5, rect.size - 5, rect.size - 5);
}

function drawPromotionPanel(ctx, layout, promotion, now, appearedAt) {
  const panel = promotionPanelLayout(layout, promotion);
  if (!panel) return;
  const age = appearedAt ? clamp((now - appearedAt) / 160, 0, 1) : 1;
  ctx.save();
  ctx.globalAlpha = age;
  const palette = paletteFor(promotion.color);

  ctx.fillStyle = THEME.terminalCardTop;
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h);

  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(panel.x + 0.5, panel.y + 0.5, panel.w - 1, panel.h - 1);
  ctx.stroke();

  const edgeY = panel.side === 'top' ? panel.y + panel.h - 2 : panel.y + 2;
  ctx.fillStyle = palette.main;
  ctx.fillRect(panel.x + 8, edgeY, panel.w - 16, 2);

  // 指向升变格的小三角
  const tipY = panel.side === 'top' ? panel.y + panel.h + 6 : panel.y - 6;
  const baseY = panel.side === 'top' ? panel.y + panel.h - 1 : panel.y + 1;
  ctx.beginPath();
  ctx.moveTo(panel.pointerX - 6, baseY);
  ctx.lineTo(panel.pointerX + 6, baseY);
  ctx.lineTo(panel.pointerX, tipY);
  ctx.closePath();
  ctx.fillStyle = palette.main;
  ctx.fill();

  for (let i = 0; i < panel.types.length; i += 1) {
    const cellX = panel.x + i * panel.cell;
    if (i > 0) {
      ctx.strokeStyle = THEME.hairline;
      ctx.beginPath();
      ctx.moveTo(cellX + 0.5, panel.y + 6);
      ctx.lineTo(cellX + 0.5, panel.y + panel.h - 6);
      ctx.stroke();
    }
    const pieceSize = panel.cell * 0.74;
    drawPiece(
      ctx,
      panel.types[i],
      promotion.color,
      cellX + (panel.cell - pieceSize) / 2,
      panel.y + (panel.h - pieceSize) / 2,
      pieceSize,
    );
  }
  ctx.restore();
}

function drawCaptureFlash(ctx, layout, flash, now) {
  if (!flash || now >= flash.until) return;
  const { x, y } = layout.board;
  const age = now - flash.start;
  const remaining = flash.until - now;
  const alpha = clamp(Math.min(age / 120, remaining / 420), 0, 1);
  const size = 24;
  const chip = 34;
  // 放在棋盘上方的留白里，避免盖住格子里的落子提示。
  const cx = x;
  const cy = Math.max(layout.safeTop + 6, y - 42);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = THEME.paper;
  ctx.fillRect(cx, cy, chip, chip);
  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(cx + 0.5, cy + 0.5, chip - 1, chip - 1);
  drawPiece(ctx, flash.type, flash.color, cx + (chip - size) / 2, cy + (chip - size) / 2, size, {
    alpha: 1,
  });
  ctx.strokeStyle = THEME.inkSoft;
  ctx.lineWidth = 1.4;
  const mark = 4;
  const mx = cx + chip - 8;
  const my = cy + 4;
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(mx + mark, my + mark);
  ctx.moveTo(mx + mark, my);
  ctx.lineTo(mx, my + mark);
  ctx.stroke();
  ctx.restore();
}

function drawThinking(ctx, layout, now) {
  const text = '思考中';
  font(ctx, 500, 12, FONT.sans);
  const textWidth = ctx.measureText(text).width;
  const width = textWidth + 56;
  const height = 30;
  const x = (layout.width - width) / 2;
  const y = Math.max(layout.safeTop + 18, layout.board.y - 43);

  ctx.fillStyle = THEME.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 16, y + height / 2 + 0.5);

  for (let i = 0; i < 3; i += 1) {
    const bounce = Math.sin(now / 230 + i * 1.5) * 1.6;
    ctx.beginPath();
    ctx.fillStyle = THEME.inkSoft;
    ctx.arc(x + textWidth + 30 + i * 5, y + height / 2 + bounce, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerminal(ctx, layout, terminal, now, appearedAt) {
  const age = appearedAt ? clamp((now - appearedAt) / 160, 0, 1) : 1;
  ctx.save();
  ctx.globalAlpha = age;
  ctx.translate(0, (1 - age) * 4);
  const { x, y, w: cardWidth, h: cardHeight } = terminalCardRect(layout);
  const center = x + cardWidth / 2;
  const compact = cardWidth < 260;
  const isError = terminal.kind === 'error';
  const win = terminal.kind === 'checkmate' && terminal.subtitle === '你获胜了';
  const loss = terminal.kind === 'checkmate' && terminal.subtitle === '你输了';
  const subtitle = terminal.subtitle || (terminal.kind === 'draw' ? '无胜负' : '');

  ctx.fillStyle = THEME.paper;
  ctx.fillRect(x, y, cardWidth, cardHeight);

  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, cardWidth - 1, cardHeight - 1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = THEME.ink;
  font(ctx, 900, isError ? (compact ? 26 : 28) : (compact ? 31 : 34), FONT.display);
  ctx.fillText(terminal.title, center, y + 40);

  ctx.fillStyle = win ? THEME.player.main : loss ? THEME.ai.main : THEME.inkSoft;
  font(ctx, 500, 14, FONT.sans);
  ctx.fillText(subtitle, center, y + 76);
  ctx.restore();
}

function drawPlusIcon(ctx, cx, cy, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 5, cy);
  ctx.lineTo(cx + 5, cy);
  ctx.moveTo(cx, cy - 5);
  ctx.lineTo(cx, cy + 5);
  ctx.stroke();
}

function drawUndoIcon(ctx, cx, cy, color) {
  const r = 4.6;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy + 1.5, r, 0, Math.PI, true);
  ctx.stroke();
  const lx = cx - r;
  const ly = cy + 1.5;
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(lx + 4, ly - 3.2);
  ctx.moveTo(lx, ly);
  ctx.lineTo(lx + 4, ly + 3.2);
  ctx.stroke();
}

function drawBar(ctx, layout, view) {
  const { bar, newGame, undo } = layout;
  const x = bar.contentX;
  const y = bar.top;
  const w = bar.contentWidth;
  const h = bar.contentHeight;
  const confirm = view.confirmUntil > view.now;
  const label = confirm ? '再点一次确认' : view.terminal ? '再来一局' : '新对局';
  const undoEnabled = view.match.canUndo;

  ctx.save();
  ctx.shadowColor = 'rgba(40, 34, 27, 0.10)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = THEME.paper;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  ctx.fillStyle = '#E4DCCF';
  ctx.fillRect(x + 2, y + h, w - 2, 2);
  ctx.fillRect(x + w, y + 2, 2, h - 2);

  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  ctx.strokeStyle = 'rgba(255, 252, 245, 0.62)';
  ctx.beginPath();
  ctx.moveTo(x + 1.5, y + 1.5);
  ctx.lineTo(x + w - 1.5, y + 1.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(42, 39, 35, 0.08)';
  ctx.beginPath();
  ctx.moveTo(x + 1.5, y + h - 1.5);
  ctx.lineTo(x + w - 1.5, y + h - 1.5);
  ctx.stroke();

  if (view.pressedControl === 'new' || view.pressedControl === 'undo') {
    const target = view.pressedControl === 'new' ? newGame : undo;
    ctx.fillStyle = 'rgba(42, 39, 35, 0.05)';
    ctx.fillRect(target.x + 1, y + 1, target.w - 1, h - 2);
  }

  ctx.strokeStyle = 'rgba(42, 39, 35, 0.19)';
  ctx.beginPath();
  ctx.moveTo(x + w / 2 + 0.5, y + 8);
  ctx.lineTo(x + w / 2 + 0.5, y + h - 8);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 252, 245, 0.58)';
  ctx.beginPath();
  ctx.moveTo(x + w / 2 + 1.5, y + 8);
  ctx.lineTo(x + w / 2 + 1.5, y + h - 8);
  ctx.stroke();

  const parts = [
    { rect: newGame, icon: 'plus', label, disabled: false, confirm },
    { rect: undo, icon: 'undo', label: '悔棋', disabled: !undoEnabled, confirm: false },
  ];
  for (const part of parts) {
    font(ctx, 500, 15, FONT.action);
    const textWidth = ctx.measureText(part.label).width;
    const groupWidth = 16 + 8 + textWidth;
    const startX = part.rect.x + (part.rect.w - groupWidth) / 2;
    const cy = y + h / 2;
    const color = part.confirm ? THEME.confirm : THEME.ink;
    ctx.save();
    if (part.disabled) ctx.globalAlpha = 0.40;
    if (part.icon === 'plus') drawPlusIcon(ctx, startX + 8, cy, color);
    else drawUndoIcon(ctx, startX + 8, cy, color);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(part.label, startX + 24, cy + 0.5);
    ctx.restore();
  }
}


/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} view
 */
export function drawStatic(ctx, layout) {
  drawBackground(ctx, layout.width, layout.height);
  drawBoardBase(ctx, layout);
  drawSquares(ctx, layout);
}

export function render(ctx, view) {
  const { layout, match, now, staticLayer } = view;
  ctx.clearRect(0, 0, layout.width, layout.height);
  if (staticLayer && !staticLayer.failed) {
    try {
      if (!staticLayer.ready) {
        drawStatic(staticLayer.ctx, layout);
        staticLayer.ready = true;
      }
      ctx.drawImage(staticLayer.canvas, 0, 0, layout.width, layout.height);
    } catch {
      staticLayer.failed = true;
      drawStatic(ctx, layout);
    }
  } else {
    drawStatic(ctx, layout);
  }
  drawLastMove(ctx, layout, match.lastMove);
  drawCheck(ctx, layout, view.checkSquare, match.turn);
  drawSelection(ctx, layout, match.selected, match.turn);
  if (view.promotion) drawPromotionOrigin(ctx, layout, view.promotion);
  drawLegalMoves(ctx, layout, match.legal);
  drawCoordinates(ctx, layout);
  drawPieces(ctx, layout, match, view.anim, now, view.drag);
  drawBar(ctx, layout, view);
  if (view.terminal) drawTerminal(ctx, layout, view.terminal, now, view.terminalAt);
  else if (view.thinking) drawThinking(ctx, layout, now);
  drawCaptureFlash(ctx, layout, view.captureFlash, now);
  if (view.promotion) drawPromotionPanel(ctx, layout, view.promotion, now, view.promotionAt);
}
