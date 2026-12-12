/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/human-engine.js
 * ZH: 类人选着层：MultiPV 候选、温度采样、最大损失与开局书。
 * EN: Human-like move selection: MultiPV candidates, temperature sampling, loss cap, and opening book.
 * Inputs / 输入: engine.search(), level profile, openings.
 * Outputs / 输出: chooseMove()/analyzePosition()。
 * Reuse / 复用: High: core reusable AI policy.
 */

import { Chess } from 'chess.js';
import { FIRST_REPLY_BOOK, SECOND_REPLY_BOOK } from './openings.js';
import { profileForLevel } from './level.js';

/**
 * Stockfish 外面的一层「人类失误」：
 *  - 让引擎一次给 MultiPV 个候选；
 *  - 按与最优的 cp 损失做温度采样，限制最大损失；
 *  - 低档位偶发更大胆的坏着；
 *  - AI 第一手使用小开局库。
 *
 * 它不是 Maia，也不假装是。目标是把「引擎式限强」变成「像人一样偶尔下错」。
 * 所有参数在 level.js 里，方便以后用真人数据校准。
 * EN: Wrap an engine and sample MultiPV candidates with human-like error.
 */
export class HumanEngine {
  constructor(engine, { level = 4, rng = Math.random } = {}) {
    if (!engine || typeof engine.search !== 'function') {
      throw new Error('HumanEngine 需要一个带 search(fen) 的引擎');
    }
    this.engine = engine;
    this.name = engine.name || 'stockfish';
    this.rng = rng;
    this.level = level;
    this.depthCap = null;
    this.profile = profileForLevel(level);
    this.lastEval = null;
    this.engine.setOption?.('Skill Level', this.profile.skill);
    this.engine.setOption?.('MultiPV', this.profile.multipv);
  }

  // EN: Set the hidden level and refresh the engine profile.
  setLevel(level) {
    this.level = level;
    this.profile = profileForLevel(level);
    if (this.depthCap != null) this.profile.depth = Math.min(this.profile.depth, this.depthCap);
    this.engine.setOption?.('Skill Level', this.profile.skill);
  }

  /** 低端设备降低固定深度；CPL 分析与 AI 搜索同步使用。 */
  // EN: Cap search depth for low-end devices.
  setDepth(depth) {
    const value = Math.max(4, Math.min(12, Math.round(Number(depth) || 8)));
    this.depthCap = value;
    this.profile.depth = Math.min(this.profile.depth, value);
  }

  /** AI 第一手的小开局库；返回 null 表示交给引擎。 */
  _bookMove(fen, context) {
    let options = null;
    if (context?.ply === 1 && context.lastMove?.to) {
      options = FIRST_REPLY_BOOK[context.lastMove.to];
    } else if (context?.ply === 3) {
      const key = (context.history || []).join(' ');
      options = SECOND_REPLY_BOOK[key];
    }
    if (!options || options.length === 0) return null;

    const chess = new Chess(fen);
    const legal = options.slice();
    while (legal.length > 0) {
      const uci = legal.splice(Math.floor(this.rng() * legal.length), 1)[0];
      try {
        const move = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (move) return { from: move.from, to: move.to, promotion: move.promotion };
      } catch {
        /* 这个开局回复在当前位置不合法，试下一个 */
      }
    }
    return null;
  }

  _select(candidates, best) {
    const { temperature, maxLoss, blunderChance } = this.profile;
    const cap = maxLoss * (this.rng() < blunderChance ? 1.8 : 1);
    const pool = candidates.filter((candidate) => Math.max(0, best.score - candidate.score) <= cap);
    if (pool.length <= 1) return best;

    const weights = pool.map((candidate) => Math.exp(-Math.max(0, best.score - candidate.score) / temperature));
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.rng() * total;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  // EN: Choose a move from MultiPV candidates, or return an opening-book move.
  async chooseMove(fen, context = {}) {
    const book = this._bookMove(fen, context);
    if (book) {
      this.lastEval = null;
      return book;
    }

    const result = await this.engine.search(fen, {
      depth: this.profile.depth,
      movetime: this.profile.movetime,
      multipv: this.profile.multipv,
    });
    if (!result || !result.move) return null;

    const candidates = (result.candidates || [])
      .filter((candidate) => candidate && Number.isFinite(candidate.score))
      .sort((a, b) => a.multipv - b.multipv);

    if (candidates.length === 0) {
      this.lastEval = null;
      return result.move;
    }

    const best = candidates[0];
    this.lastEval = best.score;
    const chosen = this._select(candidates, best);
    return {
      from: chosen.from,
      to: chosen.to,
      promotion: chosen.promotion || undefined,
    };
  }

  /**
   * 用户回合的后台分析：返回用户视角（行棋方视角）的最优评分。
   * 和 AI 搜索共用同一个 Worker 队列；用户想得久就有结果，想得快就跳过。
   * EN: Analyze the user position for the post-game CPL review.
   */
  async analyzePosition(fen, { depth = this.profile.depth, movetime = this.profile.analyzeMs } = {}) {
    if (!this.engine?.search) return null;
    try {
      const result = await this.engine.search(fen, {
        depth,
        movetime,
        multipv: 1,
      });
      const best = result?.candidates?.[0];
      this.lastAnalysis = best || null;
      return best && Number.isFinite(best.score) ? best.score : null;
    } catch {
      return null;
    }
  }

  cancel() {
    this.engine.cancel?.();
  }

  dispose() {
    this.engine.dispose?.();
  }
}
