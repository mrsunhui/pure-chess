import { THEME, FONT } from './theme.js';
import { drawPiece, drawPieceShadow } from './pieces.js';

const FILES = 'abcdefgh';
const BAR_CONTENT = 72;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const paletteFor = (color) => (color === 'w' ? THEME.player : THEME.ai);

export function computeLayout(width, height, safeTop = 0, safeBottom = 0) {
  const margin = Math.max(16, Math.round(width * 0.045));
  const barHeight = BAR_CONTENT + safeBottom;
  const barTop = height - barHeight;
  const available = Math.max(220, height - safeTop - barHeight - 24);
  const boardSize = Math.min(width - margin * 2, available * 0.92, 560);
  const boardX = (width - boardSize) / 2;
  const boardY = Math.max(safeTop + 56, (height - barHeight - boardSize) / 2);
  const square = boardSize / 8;
  const barWidth = Math.min(width, boardSize + margin * 2);
  const barX = (width - barWidth) / 2;
  const buttonWidth = barWidth / 2;
  const buttonY = barTop;
  const buttonHeight = BAR_CONTENT;

  return {
    width,
    height,
    safeTop,
    safeBottom,
    board: { x: boardX, y: boardY, size: boardSize, square },
    bar: { top: barTop, height: barHeight, contentHeight: BAR_CONTENT, contentX: barX, contentWidth: barWidth },
    newGame: { x: barX, y: buttonY, w: buttonWidth, h: buttonHeight },
    undo: { x: barX + buttonWidth, y: buttonY, w: buttonWidth, h: buttonHeight },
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
  const panelY = isWhite ? y - square - 10 : y + size + 10;
  return {
    x: panelX,
    y: panelY,
    w: width,
    h: square,
    cell: square,
    pointerX,
    side: isWhite ? 'top' : 'bottom',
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

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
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
}

function drawBoardBase(ctx, layout) {
  const { x, y, size } = layout.board;
  ctx.save();
  ctx.shadowColor = THEME.boardShadow;
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 9;
  ctx.fillStyle = THEME.boardLight;
  roundRect(ctx, x, y, size, size, 5);
  ctx.fill();
  ctx.restore();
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
  ctx.strokeStyle = THEME.boardEdge;
  ctx.lineWidth = 1;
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
  roundRect(ctx, rect.x + 2.5, rect.y + 2.5, rect.size - 5, rect.size - 5, 3);
  ctx.stroke();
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
  roundRect(ctx, rect.x + 2, rect.y + 2, rect.size - 4, rect.size - 4, 4);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.main;
  roundRect(ctx, rect.x + 2, rect.y + 2, rect.size - 4, rect.size - 4, 4);
  ctx.stroke();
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
  font(ctx, 500, 9, FONT.sans);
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
  roundRect(ctx, rect.x + 2.5, rect.y + 2.5, rect.size - 5, rect.size - 5, 3);
  ctx.stroke();
}

function drawPromotionPanel(ctx, layout, promotion) {
  const panel = promotionPanelLayout(layout, promotion);
  if (!panel) return;
  const palette = paletteFor(promotion.color);

  ctx.save();
  ctx.shadowColor = THEME.terminalShadow;
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = panel.side === 'top' ? 8 : -8;
  ctx.fillStyle = THEME.terminalCard;
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 9);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  roundRect(ctx, panel.x + 0.5, panel.y + 0.5, panel.w - 1, panel.h - 1, 9);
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
  ctx.fillStyle = THEME.terminalCard;
  roundRect(ctx, cx, cy, chip, chip, 8);
  ctx.fill();
  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  roundRect(ctx, cx + 0.5, cy + 0.5, chip - 1, chip - 1, 8);
  ctx.stroke();
  drawPiece(ctx, flash.type, flash.color, cx + (chip - size) / 2, cy + (chip - size) / 2, size, {
    alpha: 1,
  });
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

  ctx.save();
  ctx.shadowColor = 'rgba(40, 34, 27, 0.20)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = THEME.capsule;
  roundRect(ctx, x, y, width, height, 15);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = THEME.capsuleText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 16, y + height / 2 + 0.5);

  for (let i = 0; i < 3; i += 1) {
    const bounce = Math.sin(now / 230 + i * 1.5) * 1.6;
    ctx.beginPath();
    ctx.fillStyle = THEME.capsuleText;
    ctx.arc(x + textWidth + 30 + i * 5, y + height / 2 + bounce, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerminal(ctx, layout, terminal) {
  const cardWidth = Math.min(layout.board.size - 36, 312);
  const cardHeight = 146;
  const x = layout.board.x + (layout.board.size - cardWidth) / 2;
  const y = layout.board.y + (layout.board.size - cardHeight) / 2;
  const center = x + cardWidth / 2;
  const isError = terminal.kind === 'error';
  const win = terminal.kind === 'checkmate' && terminal.subtitle === '你获胜了';
  const loss = terminal.kind === 'checkmate' && terminal.subtitle === '你输了';
  const accent = isError ? THEME.inkFaint : win ? THEME.player.main : loss ? THEME.ai.main : THEME.drawAccent;
  const subtitle = terminal.subtitle || (terminal.kind === 'draw' ? '无胜负' : '');

  ctx.save();
  ctx.shadowColor = THEME.terminalShadow;
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  const fill = ctx.createLinearGradient(0, y, 0, y + cardHeight);
  fill.addColorStop(0, THEME.terminalCardTop);
  fill.addColorStop(1, THEME.terminalCardBottom);
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, cardWidth, cardHeight, 18);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = THEME.terminalBorder;
  ctx.lineWidth = 1;
  roundRect(ctx, x + 0.5, y + 0.5, cardWidth - 1, cardHeight - 1, 18);
  ctx.stroke();

  // 顶部一条 24px 的结果色细线，代替图标。
  ctx.fillStyle = accent;
  roundRect(ctx, center - 12, y + 18, 24, 2, 1);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = THEME.inkFaint;
  font(ctx, 500, 9.5, FONT.sans);
  ctx.fillText(isError ? '对局中断' : '对局结束', center, y + 34);

  ctx.fillStyle = THEME.ink;
  font(ctx, 600, isError ? 25 : 28, FONT.serif);
  ctx.fillText(terminal.title, center, y + 66);

  ctx.fillStyle = win ? THEME.player.main : loss ? THEME.ai.main : THEME.inkSoft;
  font(ctx, 500, 13, FONT.sans);
  ctx.fillText(subtitle, center, y + 94);

  ctx.strokeStyle = THEME.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(center - 28, y + 111);
  ctx.lineTo(center + 28, y + 111);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(center, y + 111, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = THEME.inkSoft;
  font(ctx, 400, 10.5, FONT.sans);
  ctx.fillText(isError ? '点击棋盘重开' : '点击棋盘再来一局', center, y + 131);
}

function drawBar(ctx, layout, view) {
  const { bar, newGame, undo } = layout;
  ctx.fillStyle = THEME.bgBottom;
  ctx.fillRect(0, bar.top, layout.width, bar.height);

  if (view.pressedControl === 'new' || view.pressedControl === 'undo') {
    const target = view.pressedControl === 'new' ? newGame : undo;
    ctx.fillStyle = 'rgba(42, 39, 35, 0.05)';
    roundRect(ctx, target.x + 10, bar.top + 8, target.w - 20, bar.contentHeight - 16, 10);
    ctx.fill();
  }

  ctx.strokeStyle = THEME.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, bar.top + 0.5);
  ctx.lineTo(layout.width, bar.top + 0.5);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, 500, 15, FONT.serif);

  const confirm = view.confirmUntil > view.now;
  const label = confirm ? '再点一次确认' : view.terminal ? '再来一局' : '新对局';
  ctx.fillStyle = confirm ? THEME.confirm : THEME.ink;
  ctx.fillText(label, newGame.x + newGame.w / 2, bar.top + bar.contentHeight / 2 + 0.5);

  const undoEnabled = view.match.canUndo;
  ctx.save();
  ctx.globalAlpha = undoEnabled ? 0.9 : 0.4;
  ctx.fillStyle = THEME.ink;
  ctx.fillText('悔棋', undo.x + undo.w / 2, bar.top + bar.contentHeight / 2 + 0.5);
  ctx.restore();

  ctx.strokeStyle = THEME.hairline;
  ctx.beginPath();
  ctx.moveTo(bar.contentX + bar.contentWidth / 2 + 0.5, bar.top + 17);
  ctx.lineTo(bar.contentX + bar.contentWidth / 2 + 0.5, bar.top + bar.contentHeight - 17);
  ctx.stroke();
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
  if (view.terminal) drawTerminal(ctx, layout, view.terminal);
  else if (view.thinking) drawThinking(ctx, layout, now);
  drawCaptureFlash(ctx, layout, view.captureFlash, now);
  if (view.promotion) drawPromotionPanel(ctx, layout, view.promotion);
}
