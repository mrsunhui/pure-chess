/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/deferred-engine.js
 * ZH: 延迟升级引擎：先用本地引擎，Worker 就绪后切换。
 * EN: Deferred engine: use a local fallback first, then upgrade when the Worker is ready.
 * Inputs / 输入: fallback engine, upgrade factory.
 * Outputs / 输出: 可取消的 chooseMove()/analyzePosition()。
 * Reuse / 复用: High: generic progressive initialization pattern.
 */

/**
 * 延迟引擎：主包启动时先用本地陪练，Worker 分包下载完成后再切到 Stockfish。
 * 这样首屏不需要等 1.5 MB 引擎，第一手也不会被下载卡住。
 * EN: Use a local engine first and upgrade when the strong engine is ready.
 */
export class DeferredEngine {
  constructor(fallback) {
    this.fallback = fallback;
    this.active = fallback;
    this.level = 4;
    this.upgrading = false;
  }

  get name() {
    return this.active.name || 'local';
  }

  get lastEval() {
    return this.active.lastEval ?? null;
  }

  setLevel(level) {
    this.level = level;
    this.active.setLevel?.(level);
  }

  /** factory 返回真正的 Stockfish 引擎；失败则继续用兜底。 */
  async upgrade(factory) {
    if (this.upgrading) return false;
    this.upgrading = true;
    try {
      const engine = await factory();
      if (!engine) return false;
      engine.setLevel?.(this.level);
      this.active = engine;
      return true;
    } catch {
      return false;
    } finally {
      this.upgrading = false;
    }
  }

  chooseMove(fen, context) {
    return this.active.chooseMove(fen, context);
  }

  cancel() {
    this.active.cancel?.();
    this.fallback.cancel?.();
  }

  analyzePosition(fen, options) {
    if (typeof this.active.analyzePosition !== 'function') return Promise.resolve(null);
    return this.active.analyzePosition(fen, options);
  }

  dispose() {
    this.active.dispose?.();
    if (this.active !== this.fallback) this.fallback.dispose?.();
  }
}
