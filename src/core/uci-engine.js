/**
 * 通用 UCI 引擎适配器（Stockfish 等）。
 *
 * 设计目标：
 *  - UI 只依赖 chooseMove(fen) 这个异步接口，与 LocalEngine 完全同形；
 *  - Worker 由调用方注入，方便 Web Worker、微信 wx.createWorker、测试假 Worker；
 *  - 一次只跑一个搜索，内部排队，避免 UCI 输出串线；
 *  - 支持 UCI_LimitStrength / UCI_Elo / Skill Level 等 setoption。
 *
 * 当前 M1 没有把 Stockfish 资产打进包；接入时：
 *   const worker = new Worker('/engine/stockfish.js');
 *   const engine = new UciEngine(worker, { movetime: 900 });
 *   await engine.init();
 *   const app = new App(platform, { engine });
 *
 * 微信小游戏里把 Worker 换成 wx.createWorker('workers/engine.js') 即可，
 * 但必须先在真机/开发者工具验证 WASM 在 Worker 内可用。
 */
export class UciEngine {
  constructor(worker, { movetime = 900, initTimeout = 10000, options = {} } = {}) {
    if (!worker || typeof worker.postMessage !== 'function') {
      throw new Error('UciEngine 需要一个 Worker 实例');
    }
    this.name = 'stockfish';
    this.worker = worker;
    this.movetime = movetime;
    this.initTimeout = initTimeout;
    this.options = options;
    this.initPromise = null;
    this.queue = Promise.resolve();
    this.pending = null;
    this.buffer = [];
    this.ready = false;
    this._onMessage = this._onMessage.bind(this);
    this._onError = this._onError.bind(this);
    if (typeof worker.addEventListener === 'function') {
      worker.addEventListener('message', this._onMessage);
      worker.addEventListener('error', this._onError);
    } else {
      worker.onMessage?.(this._onMessage);
      worker.onmessage = (event) => this._onMessage(event);
      worker.onerror = this._onError;
    }
  }

  send(command) {
    this.worker.postMessage(command);
  }

  init() {
    if (this.ready) return Promise.resolve(this);
    if (!this.initPromise) {
      this.initPromise = this._init().catch((error) => {
        this.initPromise = null;
        throw error;
      });
    }
    return this.initPromise;
  }

  async _init() {
    this.send('uci');
    await this._waitFor((line) => line === 'uciok', this.initTimeout);
    for (const [name, value] of Object.entries(this.options)) {
      this.send(`setoption name ${name} value ${value}`);
    }
    this.send('isready');
    await this._waitFor((line) => line === 'readyok', this.initTimeout);
    this.ready = true;
    return this;
  }

  /** 启动即握手，把首次思考的等待藏到玩家自己思考的时间里。 */
  warmup() {
    this.init().catch(() => {
      /* FallbackEngine 会在 chooseMove 时接管 */
    });
  }

  /**
   * @param {string} fen
   * @param {{movetime?:number}} [options]
   * @returns {Promise<{from:string,to:string,promotion?:string}|null>}
   */
  chooseMove(fen, options = {}) {
    const task = () => this._search(fen, options.movetime ?? this.movetime);
    this.queue = this.queue.then(task, task);
    return this.queue;
  }

  async _search(fen, movetime) {
    if (!this.ready) await this.init();
    if (this.pending) throw new Error('UCI 引擎已有搜索在进行');
    this.buffer = [];

    const result = new Promise((resolve, reject) => {
      this.pending = { resolve, reject, timer: null };
      this.pending.timer = setTimeout(() => {
        this.send('stop');
        this._settle(null, new Error('引擎搜索超时'));
      }, movetime + 5000);
    });

    this.send(`position fen ${fen}`);
    this.send(`go movetime ${Math.max(50, Math.round(movetime))}`);
    return result;
  }

  _onMessage(event) {
    const data = event?.data ?? event;
    if (typeof data !== 'string') return;
    for (const line of data.split('\n')) {
      const text = line.trim();
      if (!text) continue;
      if (text.startsWith('bestmove')) {
        const parts = text.split(/\s+/);
        const best = parts[1];
        if (!best || best === '(none)') {
          this._settle(null, null);
        } else {
          this._settle({
            from: best.slice(0, 2),
            to: best.slice(2, 4),
            promotion: best.length > 4 ? best[4] : undefined,
          }, null);
        }
        continue;
      }
      this.buffer.push(text);
      if (this._waiter) this._waiter(text);
    }
  }

  _onError(error) {
    this._settle(null, error instanceof Error ? error : new Error(String(error)));
  }

  _settle(value, error) {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    clearTimeout(pending.timer);
    if (error) pending.reject(error);
    else pending.resolve(value);
  }

  _waitFor(predicate, timeoutMs) {
    for (const line of this.buffer) {
      if (predicate(line)) return Promise.resolve(line);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._waiter = null;
        reject(new Error('等待 UCI 响应超时'));
      }, timeoutMs);
      this._waiter = (line) => {
        if (!predicate(line)) return;
        clearTimeout(timer);
        this._waiter = null;
        resolve(line);
      };
    });
  }

  dispose() {
    try {
      this.send('quit');
    } catch {
      /* ignore */
    }
    this.pending?.reject?.(new Error('引擎已关闭'));
    this.pending = null;
    this.initPromise = null;
    this.ready = false;
    if (typeof this.worker.terminate === 'function') this.worker.terminate();
  }
}
