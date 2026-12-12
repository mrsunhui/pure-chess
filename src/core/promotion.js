/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/promotion.js
 * ZH: AI 升变选择：避免升变导致逼和/子力不足。
 * EN: AI promotion choice: avoid promotions that cause stalemate or insufficient material.
 * Inputs / 输入: chess.js.
 * Outputs / 输出: legal promotion piece.
 * Reuse / 复用: High: small portable rule helper.
 */

import { Chess } from 'chess.js';

const UNDER = ['r', 'b', 'n'];

/**
 * AI 升变策略：默认后；只在“升后会逼和/和棋，而升车/象/马不会”或
 * “升马直接将死、升后不会”时改选。不做随机炫技。
 * EN: Choose an AI promotion that avoids stalemate or insufficient material.
 */
export function chooseAiPromotion(fen, from, to) {
  let base;
  try {
    base = new Chess(fen);
  } catch {
    return 'q';
  }
  const legal = base.moves({ square: from, verbose: true }).filter((m) => m.to === to && m.promotion);
  if (legal.length === 0) return 'q';

  const outcomes = new Map();
  for (const promotion of ['q', 'r', 'b', 'n']) {
    try {
      const game = new Chess(fen);
      const move = game.move({ from, to, promotion });
      if (!move) continue;
      outcomes.set(promotion, {
        checkmate: game.isCheckmate(),
        draw: game.isDraw(),
      });
    } catch {
      /* 这个升变不合法，跳过 */
    }
  }

  const queen = outcomes.get('q');
  const knight = outcomes.get('n');
  if (knight?.checkmate && !queen?.checkmate) return 'n';

  if (queen?.draw) {
    for (const promotion of UNDER) {
      const outcome = outcomes.get(promotion);
      if (outcome && !outcome.draw) return promotion;
    }
  }
  return 'q';
}
