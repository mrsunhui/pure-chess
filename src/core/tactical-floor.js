/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/tactical-floor.js
 * ZH: 战术底线：只处理一步杀和明显的自由吃子，防止随机采样掩盖后果。
 * EN: Tactical floor: only mate-in-one and clear free captures, so sampling cannot hide consequences.
 * Inputs / 输入: FEN.
 * Outputs / 输出: a legal punishing move, or null.
 * Reuse / 复用: High: pure and independent from level/UI.
 */

import { Chess } from 'chess.js';

/** 子力价值，只用于判断“明显白吃”。 / Material values used only for obvious free captures. */
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FREE_GAIN = 3;

/** 把 chess.js verbose move 变成 App 需要的结构。 / Normalize a chess.js move for the App. */
function normalize(move) {
  const out = { from: move.from, to: move.to };
  if (move.promotion) out.promotion = move.promotion;
  return out;
}

/**
 * 找一步“合格对手必须走”的着法：
 * 1. 一步将死；
 * 2. 净收益 >= 3 的自由吃子。
 * 找不到返回 null。
 * EN: Return a mate-in-one or a free capture worth at least a minor piece.
 */
export function findTacticalFloor(fen, { minGain = FREE_GAIN } = {}) {
  let game;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }
  if (game.isGameOver() || game.turn() === 'w') return null;

  let moves;
  try {
    moves = game.moves({ verbose: true });
  } catch {
    return null;
  }
  if (moves.length === 0) return null;

  // 1. Mate in one has priority over any material gain.
  // 一步将死优先于任何吃子。
  for (const move of moves) {
    try {
      const next = new Chess(fen);
      const applied = next.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion,
      });
      if (applied && next.isCheckmate()) return normalize(applied);
    } catch {
      /* illegal in this position: try the next move */
    }
  }

  // 2. Free capture: capture value minus our capturing piece if it can be recaptured.
  // 2. 自由吃子：吃到的价值，减去我们被回吃时的损失。
  const captures = [];
  for (const move of moves) {
    if (!move.captured) continue;
    try {
      const next = new Chess(fen);
      const applied = next.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion,
      });
      if (!applied) continue;

      const captured = VALUE[applied.captured] || 0;
      const replies = next.moves({ verbose: true });
      const canRecapture = replies.some(
        (reply) => reply.to === applied.to && reply.captured,
      );
      const loss = canRecapture ? (VALUE[applied.piece] || 0) : 0;
      const gain = captured - loss;
      if (gain >= minGain) captures.push({ move: applied, gain });
    } catch {
      /* illegal in this position: try the next capture */
    }
  }

  if (captures.length === 0) return null;
  captures.sort((a, b) => b.gain - a.gain);
  return normalize(captures[0].move);
}
