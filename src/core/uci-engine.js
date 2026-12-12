/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/uci-engine.js
 * ZH: UCI 引擎适配：Worker 握手、搜索队列、MultiPV、取消。
 * EN: UCI engine adapter: worker handshake, search queue, MultiPV, cancellation.
 * Inputs / 输入: Worker-like object; UCI text protocol.
 * Outputs / 输出: search()/chooseMove()/analyzePosition().
 * Reuse / 复用: Medium-high: adapt the worker interface.
 */

/**
 * 通用 UCI 引擎适配器（Stockfish 等）。
 *
 * 设计目标：
 *  - UI 只依赖 chooseMove(fen) 或 search(fen)；
 *  - Worker 由调用方注入，方便 Web Worker、微信 wx.createWorker、测试假 Worker；
 *  - 一次只跑一个搜索，内部排队，避免 UCI 输出串线；
 *  - 支持 MultiPV，供 HumanEngine 在候选着法里采样；
 *  - 支持 UCI_LimitStrength / UCI_Elo / Skill Level 等 setoption。
 *
 * 注意：当前使用的 asm.js Stockfish 10 收到 `setoption name Threads` 会卡住
 * 握手，所以项目里不要下发 Threads。
 * EN: Adapt a Worker-like UCI engine to a promise-based search API.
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
    this.options = { ...options };
    this.initPromise = null;
    this.queue = Promise.resolve();
    this.pending = null;
    this.buffer = [];
    this.candidates = new Map();
    this._waiter = null;
    this._waiterReject = null;
    this.currentMultipv = null;
    this.generation = 0;
    this.ready = false;
    this._onMessage = this._onMessage.bind(this);
    this._onError = this._onError.bind(this);
    if (typeof worker.addEventListener === 'function') {
      worker.addEventListener('message', this._onMessage);
      worker.addEventListener('error', this._onError);
    } else {
      worker.onMessage?.(this._onMessage);
      worker.onError?.(this._onError);
      worker.onmessage = (event) => this._onMessage(event);
      worker.onerror = this._onError;
    }
  }

  send(command) {
    this.worker.postMessage(command);
  }

  setOption(name, value) {
    this.options[name] = value;
    if (this.ready && !this.pending) {
      this.send(`setoption name ${name} value ${value}`);
    }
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
    if (this.worker.whenReady) {
      await this.worker.whenReady;
      // 微信 Worker 的 ready 信号可能早于接收队列就绪，稍等一拍再发首条 uci。
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    this.send('uci');
    await this._waitFor((line) => line === 'uciok', this.initTimeout);
    for (const [name, value] of Object.entries(this.options)) {
      this.send(`setoption name ${name} value ${value}`);
    }
    const mpv = Number(this.options.MultiPV);
    if (Number.isFinite(mpv) && mpv > 0) this.currentMultipv = mpv;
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

  // EN: Return the best move as { from, to, promotion }.
  async chooseMove(fen, options = {}) {
    const result = await this.search(fen, {
      movetime: options.movetime ?? this.movetime,
      multipv: 1,
    });
    return result?.move ?? null;
  }

  /**
   * @param {string} fen
   * @param {{movetime?:number,multipv?:number}} [options]
   * @returns {Promise<{move:{from:string,to:string,promotion?:string},candidates:Array}|null>}
   * EN: Run a search and return the move plus MultiPV candidates.
   */
  search(fen, { movetime = this.movetime, multipv = 1, depth = null } = {}) {
    const generation = this.generation;
    const task = () => generation !== this.generation
      ? null
      : this._search(fen, movetime, multipv, depth, generation);
    this.queue = this.queue.then(task, task);
    return this.queue;
  }

  async _search(fen, movetime, multipv, depth, generation) {
    if (!this.ready) await this.init();
    if (generation !== this.generation) return null;
    if (this.pending) throw new Error('UCI 引擎已有搜索在进行');

    const count = Math.max(1, Math.min(500, Math.round(multipv) || 1));
    if (this.currentMultipv !== count) {
      this.buffer = [];
      this.send(`setoption name MultiPV value ${count}`);
      this.send('isready');
      await this._waitFor((line) => line === 'readyok', this.initTimeout);
      this.currentMultipv = count;
    }
    if (generation !== this.generation) return null;

    this.buffer = [];
    this.candidates = new Map();

    const result = new Promise((resolve, reject) => {
      this.pending = { resolve, reject, timer: null };
      this.pending.timer = setTimeout(() => {
        this.send('stop');
        this._settle(null, new Error('引擎搜索超时'));
      }, Math.max(50, movetime) + 5000);
    });

    this.send(`position fen ${fen}`);
    this.send(depth
      ? `go depth ${Math.max(1, Math.round(depth))} movetime ${Math.max(50, Math.round(movetime))}`
      : `go movetime ${Math.max(50, Math.round(movetime))}`);
    return result;
  }

  _parseInfo(text) {
    if (!text.startsWith('info ')) return null;
    const scoreMatch = text.match(/\bscore (cp|mate) (-?\d+)\b/);
    const pvMatch = text.match(/\bpv (.+)$/);
    if (!scoreMatch || !pvMatch) return null;

    const pv = pvMatch[1].trim().split(/\s+/);
    const uci = pv[0];
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;

    const type = scoreMatch[1];
    const raw = Number(scoreMatch[2]);
    const score = type === 'cp'
      ? raw
      : (raw > 0 ? 100000 - raw * 100 : -100000 - Math.abs(raw) * 100);
    const multipv = Number(text.match(/\bmultipv (\d+)\b/)?.[1] || 1);
    const depth = Number(text.match(/\bdepth (\d+)\b/)?.[1] || 0);

    return {
      multipv,
      depth,
      score,
      mate: type === 'mate' ? raw : null,
      uci,
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
      pv,
    };
  }

  _sortedCandidates() {
    return [...this.candidates.values()].sort((a, b) => a.multipv - b.multipv);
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
        let move = null;
        if (best && best !== '(none)' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(best)) {
          move = {
            from: best.slice(0, 2),
            to: best.slice(2, 4),
            promotion: best.length > 4 ? best[4] : undefined,
          };
        }
        const candidates = this._sortedCandidates();
        if (move && !candidates.some((candidate) => candidate.uci === best)) {
          candidates.unshift({
            ...move,
            multipv: 0,
            depth: 0,
            score: candidates[0]?.score ?? 0,
            mate: null,
            uci: best,
            pv: [best],
          });
        }
        this._settle(move ? { move, candidates } : null, null);
        continue;
      }

      if (text.startsWith('WRAPPER_')) continue;

      if (text.startsWith('info ')) {
        const info = this._parseInfo(text);
        if (info) {
          const previous = this.candidates.get(info.multipv);
          if (!previous || info.depth >= previous.depth) {
            this.candidates.set(info.multipv, info);
          }
        }
        this.buffer.push(text);
        if (this._waiter) this._waiter(text);
        continue;
      }

      this.buffer.push(text);
      if (this._waiter) this._waiter(text);
    }
  }

  _onError(error) {
    const err = error instanceof Error ? error : new Error(String(error));
    if (this._waiterReject) this._waiterReject(err);
    this._settle(null, err);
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
        this._waiterReject = null;
        reject(new Error('等待 UCI 响应超时'));
      }, timeoutMs);
      this._waiterReject = (error) => {
        clearTimeout(timer);
        this._waiter = null;
        this._waiterReject = null;
        reject(error);
      };
      this._waiter = (line) => {
        if (!predicate(line)) return;
        clearTimeout(timer);
        this._waiter = null;
        this._waiterReject = null;
        resolve(line);
      };
    });
  }

  /** 取消当前搜索，并让尚未开始的排队任务失效。 */
  // EN: Cancel the active search.
  cancel() {
    this.generation += 1;
    if (this.pending) {
      try { this.send('stop'); } catch (e) { /* ignore */ }
    }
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
