/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/ai.js
 * ZH: 本地保底引擎：浅层搜索、位置评估、随机走子。
 * EN: Local fallback engine: shallow search, positional evaluation, random move.
 * Inputs / 输入: chess.js, FEN.
 * Outputs / 输出: chooseMove()/randomMove() 的合法着法。
 * Reuse / 复用: Medium: portable fallback, not a strong engine.
 */

import { Chess } from 'chess.js';

/**
 * 本地陪练引擎：
 *  - 2 层 alpha-beta（AI 一步 + 对手应一步）+ 有限吃子延伸
 *  - 材料 + 位置表 + 象对
 *  - 按 skill 在接近最优的着法中做温度采样，避免每局一模一样
 *
 * 这是 M1/M2 的可玩引擎，不是最终方案。接口保持异步，后续可替换为
 * Stockfish Worker（UCI）而不改 UI。
 */

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;
const FILES = 'abcdefgh';

// 以下位置表都以“己方底线为第 0 行”的视角书写，黑方镜像使用。
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 5, 5, 5, 5, 5, 5, 5,
    5, 5, 10, 15, 15, 10, 5, 5,
    10, 10, 15, 25, 25, 15, 10, 10,
    20, 20, 25, 35, 35, 25, 20, 20,
    30, 30, 35, 45, 45, 35, 30, 30,
    50, 50, 50, 50, 50, 50, 50, 50,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    20, 30, 10, 0, 0, 10, 30, 20,
    20, 20, 0, 0, 0, 0, 20, 20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
  ],
};

class SearchTimeout extends Error {}

function evaluate(chess) {
  if (chess.isCheckmate()) return -MATE;
  if (chess.isDraw()) return 0;

  let score = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  const board = chess.board();

  for (let row = 0; row < 8; row += 1) {
    for (let file = 0; file < 8; file += 1) {
      const piece = board[row][file];
      if (!piece) continue;
      const rank = 8 - row;
      const ownRow = piece.color === 'w' ? 8 - rank : rank - 1;
      const index = ownRow * 8 + file;
      const sign = piece.color === 'w' ? 1 : -1;
      score += sign * (VALUE[piece.type] + (PST[piece.type]?.[index] || 0));
      if (piece.type === 'b') {
        if (piece.color === 'w') whiteBishops += 1;
        else blackBishops += 1;
      }
    }
  }

  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;
  // 行棋方微弱主动
  score += chess.turn() === 'w' ? 6 : -6;
  return chess.turn() === 'w' ? score : -score;
}

function moveOrderScore(move) {
  let score = 0;
  if (move.captured) score += 10 * VALUE[move.captured] - VALUE[move.piece];
  if (move.promotion) score += VALUE[move.promotion];
  if (move.san.includes('#')) score += 100000;
  else if (move.san.includes('+')) score += 40;
  return score;
}

function orderedMoves(chess, capturesOnly = false) {
  let moves = chess.moves({ verbose: true });
  if (capturesOnly) moves = moves.filter((m) => m.captured || m.promotion);
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  return moves;
}

function make(chess, move) {
  return chess.move({ from: move.from, to: move.to, promotion: move.promotion });
}

function quiesce(chess, alpha, beta, ply, deadline, nodes, qdepth) {
  if ((nodes.n += 1) % 128 === 0 && Date.now() > deadline) throw new SearchTimeout();
  if (chess.isCheckmate()) return -MATE + ply;
  if (chess.isDraw()) return 0;

  const stand = evaluate(chess);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  if (qdepth >= 3) return alpha;

  for (const move of orderedMoves(chess, true)) {
    make(chess, move);
    const score = -quiesce(chess, -beta, -alpha, ply + 1, deadline, nodes, qdepth + 1);
    chess.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(chess, depth, alpha, beta, ply, deadline, nodes) {
  if ((nodes.n += 1) % 128 === 0 && Date.now() > deadline) throw new SearchTimeout();
  if (chess.isCheckmate()) return -MATE + ply;
  if (chess.isDraw()) return 0;
  if (depth <= 0) return quiesce(chess, alpha, beta, ply, deadline, nodes, 0);

  let best = -Infinity;
  for (const move of orderedMoves(chess)) {
    make(chess, move);
    const score = -negamax(chess, depth - 1, -beta, -alpha, ply + 1, deadline, nodes);
    chess.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function pickWeighted(candidates, temperature) {
  const best = candidates[0].score;
  const weights = candidates.map((c) => Math.exp((c.score - best) / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < candidates.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

export class LocalEngine {
  constructor({ skill = 0.45, timeMs = 600 } = {}) {
    this.name = 'local';
    this.skill = skill;
    this.timeMs = timeMs;
  }

  /**
   * @param {string} fen
   * @returns {Promise<{from:string,to:string,promotion?:string}|null>}
   */
  setLevel(level) {
    const l = Math.max(1, Math.min(10, Number(level) || 4));
    this.skill = 0.2 + (l - 1) * 0.07;
    this.timeMs = 400 + l * 30;
  }

  async chooseMove(fen) {
    // 让出一帧，避免在 AI 刚接手时同步阻塞渲染。
    await new Promise((resolve) => setTimeout(resolve, 0));
    const chess = new Chess(fen);
    if (chess.isGameOver()) return null;

    const rootMoves = orderedMoves(chess);
    if (rootMoves.length === 0) return null;

    const deadline = Date.now() + this.timeMs;
    const nodes = { n: 0 };
    const scored = [];
    let lastYield = Date.now();

    for (const move of rootMoves) {
      make(chess, move);
      let score;
      try {
        score = -negamax(chess, 1, -Infinity, Infinity, 1, deadline, nodes);
      } catch (error) {
        chess.undo();
        if (!(error instanceof SearchTimeout)) throw error;
        break;
      }
      chess.undo();
      scored.push({ move, score });

      // 每棵根着法之间让出一帧，避免一次 500ms 的同步阻塞。
      if (Date.now() - lastYield >= 14) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = Date.now();
        if (Date.now() > deadline + 120) break;
      }
    }

    if (scored.length === 0) {
      const fallback = rootMoves[Math.floor(Math.random() * rootMoves.length)];
      return { from: fallback.from, to: fallback.to, promotion: fallback.promotion || 'q' };
    }

    scored.sort((a, b) => b.score - a.score);
    const window = 24 + (1 - this.skill) * 90;
    const candidates = scored.filter((item) => item.score >= scored[0].score - window);
    const temperature = 18 + (1 - this.skill) * 52;
    const chosen = pickWeighted(candidates, temperature);

    return {
      from: chosen.move.from,
      to: chosen.move.to,
      promotion: chosen.move.promotion || 'q',
    };
  }
}

/** 永远合法的随机走子，用于引擎异常兜底。 */
export function randomMove(fen) {
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    if (moves.length === 0) return null;
    const move = moves[Math.floor(Math.random() * moves.length)];
    return { from: move.from, to: move.to, promotion: move.promotion || 'q' };
  } catch {
    return null;
  }
}
