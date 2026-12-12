/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/engine.js
 * ZH: 引擎失败回退包装：主引擎失败一次后永久走本地。
 * EN: Engine fallback wrapper: switch permanently to the fallback after one primary failure.
 * Inputs / 输入: primary engine, fallback engine.
 * Outputs / 输出: chooseMove()/analyzePosition()/cancel()。
 * Reuse / 复用: High: generic resilience wrapper.
 */

/**
 * 引擎兜底包装：主引擎（Stockfish/UCI）失败时自动退回本地陪练。
 * 只失败一次，之后直接走兜底，避免每一步都等一次超时。
 * EN: Fall back permanently after the primary engine fails once.
 */
export class FallbackEngine {
  constructor(primary, fallback) {
    this.primary = primary;
    this.fallback = fallback;
    this.primaryAlive = true;
    this.lastError = null;
  }

  get name() {
    return this.primaryAlive ? (this.primary.name || 'primary') : (this.fallback.name || 'fallback');
  }

  get lastEval() {
    return this.primaryAlive ? (this.primary.lastEval ?? null) : null;
  }

  setLevel(level) {
    this.primary.setLevel?.(level);
    this.fallback.setLevel?.(level);
  }

  cancel() {
    this.primary.cancel?.();
    this.fallback.cancel?.();
  }

  analyzePosition(fen, options) {
    if (!this.primaryAlive || typeof this.primary.analyzePosition !== 'function') {
      return Promise.resolve(null);
    }
    return this.primary.analyzePosition(fen, options);
  }

  async chooseMove(fen, context) {
    if (!this.primaryAlive) return this.fallback.chooseMove(fen, context);
    try {
      const move = await this.primary.chooseMove(fen, context);
      // 空着法可能是取消/无合法着法，不把主引擎永久判死。
      if (!move) return this.fallback.chooseMove(fen, context);
      return move;
    } catch (error) {
      this.primaryAlive = false;
      this.lastError = error;
      return this.fallback.chooseMove(fen, context);
    }
  }

  dispose() {
    this.primary.dispose?.();
    this.fallback.dispose?.();
  }
}
