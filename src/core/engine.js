/**
 * 引擎兜底包装：主引擎（Stockfish/UCI）失败时自动退回本地陪练。
 * 只失败一次，之后直接走兜底，避免每一步都等一次超时。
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

  async chooseMove(fen) {
    if (!this.primaryAlive) return this.fallback.chooseMove(fen);
    try {
      const move = await this.primary.chooseMove(fen);
      if (!move) throw new Error('主引擎没有返回着法');
      return move;
    } catch (error) {
      this.primaryAlive = false;
      this.lastError = error;
      return this.fallback.chooseMove(fen);
    }
  }

  dispose() {
    this.primary.dispose?.();
    this.fallback.dispose?.();
  }
}
