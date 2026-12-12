/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/match.js
 * ZH: 对局状态机：规则、合法着法、终局、悔棋、认输、会话。
 * EN: Match state machine: rules, legal moves, terminal states, undo, resign, session.
 * Inputs / 输入: chess.js, promotion.
 * Outputs / 输出: pure gameplay API and result object.
 * Reuse / 复用: Highest: portable rules/state layer.
 */

import { Chess } from 'chess.js';
import { chooseAiPromotion } from './promotion.js';

/** 对局阶段。 */
export const PHASE = Object.freeze({
  PLAYER: 'player',
  AI: 'ai',
  OVER: 'over',
});

/**
 * 一局棋的纯状态机：不碰 DOM、Canvas、计时器或存储。
 * UI 与 AI 只通过这里的方法读写局面。
 * EN: State machine for rules, turns, terminal states, undo, resign, and sessions.
 */
export class Match {
  constructor(fen) {
    this.reset(fen);
  }

  // EN: Reset the match to a FEN position.
  reset(fen) {
    this.chess = fen ? new Chess(fen) : new Chess();
    this.started = Boolean(fen);
    this.selected = null;
    this.legal = [];
    this.lastMove = null;
    this.result = null;
    this.phase = PHASE.PLAYER;
    this._syncPhase();
    return this;
  }

  /** 从存档恢复。data = { fen, moves?, lastMove? } */
  static fromSession(data) {
    if (!data || typeof data.fen !== 'string') return null;
    try {
      // 优先用着法历史重放：这样悔棋、三次重复、五十回合都能恢复。
      if (Array.isArray(data.moves) && data.moves.length > 0) {
        const match = new Match();
        for (const san of data.moves) match.chess.move(san);
        match.started = true;
        match._syncPhase();
        match._syncLastMove();
        if (data.result?.kind === 'resign') {
          match.phase = PHASE.OVER;
          match.result = data.result;
        }
        return match;
      }
      const match = new Match(data.fen);
      match.started = true;
      if (data.lastMove && typeof data.lastMove.from === 'string') {
        match.lastMove = { from: data.lastMove.from, to: data.lastMove.to };
      }
      match._syncPhase();
      if (data.result?.kind === 'resign') {
        match.phase = PHASE.OVER;
        match.result = data.result;
      }
      return match;
    } catch {
      return null;
    }
  }

  get hasPosition() {
    return this.started || this.plyCount > 0;
  }

  // EN: Serialize the match for persistence.
  toSession() {
    if (!this.hasPosition) return null;
    return {
      fen: this.chess.fen(),
      moves: this.chess.history(),
      lastMove: this.lastMove,
      result: this.result?.kind === 'resign' ? this.result : undefined,
    };
  }

  get fen() {
    return this.chess.fen();
  }

  get turn() {
    return this.chess.turn();
  }

  get board() {
    return this.chess.board();
  }

  get history() {
    return this.chess.history({ verbose: true });
  }

  get plyCount() {
    return this.chess.history().length;
  }

  get isOver() {
    return this.phase === PHASE.OVER;
  }

  get isPlayerTurn() {
    return this.phase === PHASE.PLAYER;
  }

  get isAiTurn() {
    return this.phase === PHASE.AI;
  }

  get canUndo() {
    return this.phase === PHASE.PLAYER && this.plyCount >= 2;
  }

  pieceAt(square) {
    try {
      return this.chess.get(square) || null;
    } catch {
      return null;
    }
  }

  get inCheck() {
    return this.chess.isCheck();
  }

  /** 被将军一方的王所在格；未被将军时为 null。 */
  get checkSquare() {
    if (!this.chess.isCheck()) return null;
    const squares = this.chess.findPiece({ type: 'k', color: this.chess.turn() });
    return squares.length > 0 ? squares[0] : null;
  }

  /** 规则层终局描述，供胶囊使用。 */
  // EN: Return the terminal result, or null.
  getResult() {
    if (!this.chess.isGameOver()) return null;
    if (this.chess.isCheckmate()) {
      const winner = this.chess.turn() === 'w' ? 'b' : 'w';
      return {
        kind: 'checkmate',
        title: '将死',
        subtitle: winner === 'w' ? '你获胜了' : '你输了',
      };
    }
    if (this.chess.isStalemate()) {
      return { kind: 'stalemate', title: '和棋', subtitle: '逼和' };
    }
    if (this.chess.isThreefoldRepetition()) {
      return { kind: 'repetition', title: '和棋', subtitle: '三次重复' };
    }
    if (this.chess.isInsufficientMaterial()) {
      return { kind: 'material', title: '和棋', subtitle: '子力不足' };
    }
    if (this.chess.isDrawByFiftyMoves?.()) {
      return { kind: 'fifty', title: '和棋', subtitle: '五十回合' };
    }
    if (this.chess.isDraw()) {
      return { kind: 'draw', title: '和棋', subtitle: '无胜负' };
    }
    return { kind: 'draw', title: '和棋', subtitle: '无胜负' };
  }

  _syncPhase() {
    if (this.chess.isGameOver()) {
      this.phase = PHASE.OVER;
      this.result = this.getResult();
      return;
    }
    this.phase = this.chess.turn() === 'w' ? PHASE.PLAYER : PHASE.AI;
    this.result = null;
  }

  _syncLastMove() {
    const history = this.chess.history({ verbose: true });
    const last = history[history.length - 1];
    this.lastMove = last ? { from: last.from, to: last.to } : null;
  }

  /** 选中己方棋子；返回事件，供 UI 决定是否重绘。 */
  // EN: Select a square and compute its legal moves.
  select(square) {
    if (this.phase !== PHASE.PLAYER || typeof square !== 'string') {
      return { type: 'ignored' };
    }
    const piece = this.chess.get(square);
    if (!piece || piece.color !== this.chess.turn()) {
      if (this.selected) {
        this.selected = null;
        this.legal = [];
        return { type: 'deselect' };
      }
      return { type: 'ignored' };
    }
    this.selected = square;
    this.legal = this.chess.moves({ square, verbose: true });
    return { type: 'select', square, moves: this.legal };
  }

  /** 玩家认输：保留当前局面和历史，但强制进入终局。 */
  // EN: Resign the current game.
  resign() {
    if (this.isOver) return null;
    this.selected = null;
    this.legal = [];
    this.phase = PHASE.OVER;
    this.result = { kind: 'resign', title: '认输', subtitle: '你认输了' };
    return this.result;
  }

  clearSelection() {
    this.selected = null;
    this.legal = [];
  }

  /** 玩家走子。返回 { type:'move', move, phase, result } 或 null。 */
  // EN: Apply a player move.
  move(from, to, promotion = 'q') {
    if (this.phase !== PHASE.PLAYER) return null;
    let candidates = [];
    try {
      candidates = this.chess.moves({ square: from, verbose: true });
    } catch {
      return null;
    }
    const legal = candidates.find((m) => m.to === to);
    if (!legal) return null;

    let move;
    try {
      move = this.chess.move({
        from,
        to,
        promotion: legal.promotion ? promotion : undefined,
      });
    } catch {
      return null;
    }
    if (!move) return null;
    this.started = true;

    this.clearSelection();
    this.lastMove = { from: move.from, to: move.to };
    this.phase = this.chess.isGameOver() ? PHASE.OVER : PHASE.AI;
    this.result = this.phase === PHASE.OVER ? this.getResult() : null;
    return { type: 'move', move, phase: this.phase, result: this.result };
  }

  /** AI 走子；调用方保证 phase 为 AI。 */
  // EN: Apply a validated AI move.
  applyAiMove(move) {
    if (this.phase !== PHASE.AI || !move || typeof move.from !== 'string') return null;
    let candidates = [];
    try {
      candidates = this.chess.moves({ square: move.from, verbose: true });
    } catch {
      return null;
    }
    const legal = candidates.find((m) => m.to === move.to);
    if (!legal) return null;

    let promotion = String(move.promotion || 'q').toLowerCase();
    if (legal.promotion && !['r', 'b', 'n'].includes(promotion)) {
      promotion = chooseAiPromotion(this.chess.fen(), move.from, move.to);
    }

    let applied;
    try {
      applied = this.chess.move({
        from: move.from,
        to: move.to,
        promotion: legal.promotion ? promotion : undefined,
      });
    } catch {
      return null;
    }
    if (!applied) return null;
    this.started = true;

    this.clearSelection();
    this.lastMove = { from: applied.from, to: applied.to };
    this.phase = this.chess.isGameOver() ? PHASE.OVER : PHASE.PLAYER;
    this.result = this.phase === PHASE.OVER ? this.getResult() : null;
    return { type: 'move', move: applied, phase: this.phase, result: this.result };
  }

  /** 悔棋一次撤回双方各一步；不可用时返回 false。 */
  // EN: Undo one move.
  undo() {
    if (!this.canUndo) return false;
    this.chess.undo();
    this.chess.undo();
    this.clearSelection();
    this._syncLastMove();
    this.result = null;
    this.phase = PHASE.PLAYER;
    if (this.plyCount === 0) this.started = false;
    return true;
  }

  /** 所有合法着法，供测试与 AI 兜底。 */
  legalMoves() {
    return this.chess.moves({ verbose: true });
  }
}

/**
 * 把一个 Move 拆成 UI 动画所需的信息。
 * 处理易位时车的位置、吃过路兵时被吃兵的格子。
 */
export function describeMoveForAnimation(move) {
  const rank = move.color === 'w' ? '1' : '8';
  const info = {
    from: move.from,
    to: move.to,
    piece: move.piece,
    color: move.color,
    captured: move.captured || null,
    capturedSquare: null,
    castleRook: null,
    promotion: move.promotion || null,
    flags: move.flags,
  };

  if (move.flags.includes('e')) {
    info.capturedSquare = `${move.to[0]}${move.from[1]}`;
  } else if (move.captured) {
    info.capturedSquare = move.to;
  }

  if (move.flags.includes('k')) {
    info.castleRook = { from: `h${rank}`, to: `f${rank}` };
  } else if (move.flags.includes('q')) {
    info.castleRook = { from: `a${rank}`, to: `d${rank}` };
  }

  return info;
}
