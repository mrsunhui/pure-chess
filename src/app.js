import { Match, PHASE, describeMoveForAnimation } from './core/match.js';
import { LocalEngine, randomMove } from './core/ai.js';
import { computeLayout, hitTest, promotionHit, render } from './render/board.js';
import {
  INITIAL_LEVEL,
  averageCpl,
  clampLevel,
  cplFromScores,
  outcomeFromResult,
  updateLevel,
} from './core/level.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SESSION_KEY = 'session';
const LEVEL_KEY = 'level';

/**
 * 把平台、对局、AI、渲染粘在一起。
 * 平台只需提供：ctx、measure、prepare、onTap、onResize、onHide/onShow、
 * requestFrame、now、storage、vibrate。这样 Web 与微信小游戏共用同一套 UI。
 */
export class App {
  constructor(platform, { engine } = {}) {
    this.platform = platform;
    this.ctx = platform.ctx;
    this.engine = engine || new LocalEngine();
    this.match = new Match();
    this.layout = computeLayout(platform.width || 390, platform.height || 844, 0, 0);
    this.now = platform.now();
    this.anim = null;
    this.thinking = false;
    this.captureFlash = null;
    this.confirmUntil = 0;
    this.aiToken = 0;
    this.analysisToken = 0;
    this.pendingPromotion = null;
    this.turnAnalysis = null;
    this.pendingBefore = null;
    this.cplSamples = [];
    this.lastPairHadSample = false;
    this.gameFinalized = false;
    this.level = this._loadLevel();
    this.engine.setLevel?.(this.level);
    this.error = null;
    this.running = false;
    this.dirty = true;
    this.renderCount = 0;

    this._loop = this._loop.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onTap = this._onTap.bind(this);
    this._onHide = this._onHide.bind(this);
  }

  start() {
    this._onResize();
    this.platform.onResize?.(this._onResize);
    this.platform.onTap?.(this._onTap);
    this.platform.onHide?.(this._onHide);
    this.platform.onShow?.(this._onResize);
    this._restore();
    this._beginTurnAnalysis();
    this.running = true;
    this.dirty = true;
    this.platform.requestFrame(this._loop);
  }

  stop() {
    this.running = false;
  }

  getState() {
    return {
      fen: this.match.fen,
      phase: this.match.phase,
      ply: this.match.plyCount,
      selected: this.match.selected,
      thinking: this.thinking,
      over: this.match.isOver,
      result: this.match.result,
      check: this.match.inCheck,
      confirmPending: this.confirmUntil > this.platform.now(),
      engine: this.engine.name || 'unknown',
      level: this.level,
      promotion: this.pendingPromotion ? this.pendingPromotion.to : null,
      acpl: (() => {
        const value = averageCpl(this.cplSamples);
        return value == null ? null : Math.round(value);
      })(),
    };
  }

  _onResize() {
    const view = this.platform.measure();
    this.platform.prepare(view);
    this.layout = computeLayout(view.width, view.height, view.safeTop, view.safeBottom);
    this.viewport = view;
    this.dirty = true;
  }

  _loop() {
    if (!this.running) return;
    this.now = this.platform.now();

    if (this.anim && this.now - this.anim.start >= this.anim.duration) {
      this.anim = null;
      this.dirty = true;
    }
    if (this.captureFlash && this.now >= this.captureFlash.until) {
      this.captureFlash = null;
      this.dirty = true;
    }
    if (this.confirmUntil && this.now >= this.confirmUntil) {
      this.confirmUntil = 0;
      this.dirty = true;
    }

    // 思考胶囊/吃子淡出/落子动画/确认倒计时需要连续帧；静止局面只在状态变化时重绘。
    if (this.thinking || this.anim || this.captureFlash || this.confirmUntil > this.now) {
      this.dirty = true;
    }

    if (this.dirty) {
      this.dirty = false;
      this._draw();
    }
    this.platform.requestFrame(this._loop);
  }

  _draw() {
    this.renderCount += 1;
    render(this.ctx, {
      layout: this.layout,
      match: this.match,
      now: this.now,
      thinking: this.thinking,
      terminal: this.error || this.match.result,
      checkSquare: this.match.checkSquare,
      anim: this.anim,
      captureFlash: this.captureFlash,
      confirmUntil: this.confirmUntil,
      promotion: this.pendingPromotion,
    });
  }

  _onTap(px, py) {
    this.now = this.platform.now();
    this.dirty = true;
    const hit = hitTest(this.layout, px, py);
    if (hit.type === 'new') return this._newGame();
    if (hit.type === 'undo') return this._undo();

    if (this.pendingPromotion) {
      const piece = promotionHit(this.layout, this.pendingPromotion, px, py);
      if (piece) return this._playerMove(this.pendingPromotion.from, this.pendingPromotion.to, piece);
      this.pendingPromotion = null;
      this.platform.vibrate?.();
      return;
    }

    if (hit.type !== 'square') return;

    if (this.error) return this._reset();
    if (this.match.isOver) return this._reset();
    if (this.anim) return;
    if (this.thinking || this.match.isAiTurn) return;

    const square = hit.square;
    const piece = this.match.pieceAt(square);

    if (this.match.selected) {
      const legal = this.match.legal.filter((move) => move.to === square);
      if (legal.length > 0) {
        if (legal.some((move) => move.promotion)) {
          this.pendingPromotion = {
            from: this.match.selected,
            to: square,
            color: this.match.turn,
          };
          this.match.clearSelection();
          this.platform.vibrate?.();
          return;
        }
        return this._playerMove(this.match.selected, square);
      }
      if (piece && piece.color === this.match.turn) {
        this.match.select(square);
        return;
      }
      this.match.clearSelection();
      return;
    }

    if (piece && piece.color === this.match.turn) {
      this.match.select(square);
    }
  }

  _playerMove(from, to, promotion = 'q') {
    this.dirty = true;
    const before = this.turnAnalysis && this.turnAnalysis.fen === this.match.fen
      ? this.turnAnalysis.score
      : null;
    this.pendingBefore = before;
    this.turnAnalysis = null;
    this.analysisToken += 1;

    this.pendingPromotion = null;
    const result = this.match.move(from, to, promotion);
    if (!result) {
      this.pendingBefore = null;
      return;
    }
    this._afterMove(result.move);
    this._persist();
    if (result.phase === PHASE.OVER) {
      this.thinking = false;
      this.pendingBefore = null;
      this.lastPairHadSample = false;
      this._finalizeGame();
      return;
    }
    this.thinking = true;
    this.dirty = true;
    this._runAi();
  }

  async _runAi() {
    const token = ++this.aiToken;
    const fen = this.match.fen;
    const started = this.platform.now();
    // 让玩家走子动画先落定，再开始“思考”。
    await sleep(160);
    if (token !== this.aiToken || !this.match.isAiTurn) return;

    let best = null;
    try {
      best = await this.engine.chooseMove(fen, {
        ply: this.match.plyCount,
        lastMove: this.match.lastMove,
        history: this.match.history.map((move) => move.san),
      });
    } catch {
      best = null;
    }
    if (token !== this.aiToken || !this.match.isAiTurn) return;

    // 人类节奏：每步 0.65–1.1 秒，而不是固定 3 秒节拍器。
    const target = 650 + Math.random() * 450;
    const elapsed = this.platform.now() - started;
    if (elapsed < target) await sleep(target - elapsed);
    if (token !== this.aiToken || !this.match.isAiTurn) return;

    const chosen = best || randomMove(fen);
    let result = chosen ? this.match.applyAiMove(chosen) : null;
    if (!result) {
      const fallback = randomMove(fen);
      result = fallback ? this.match.applyAiMove(fallback) : null;
    }

    this.thinking = false;
    this.dirty = true;
    if (!result) {
      this.aiToken += 1;
      this.pendingBefore = null;
      this.lastPairHadSample = false;
      this.error = { kind: 'error', title: '引擎异常', subtitle: '这一局无法继续' };
      return;
    }

    const afterEval = this.engine.lastEval;
    let hadSample = false;
    // 开局前 6 个半回合不记 CPL：开局背谱/深浅搜索差会严重污染估计。
    if (this.match.plyCount > 6 && this.pendingBefore != null && Number.isFinite(afterEval)) {
      const cpl = cplFromScores(this.pendingBefore, afterEval);
      if (cpl != null) {
        this.cplSamples.push(cpl);
        hadSample = true;
      }
    }
    this.pendingBefore = null;
    this.lastPairHadSample = hadSample;

    this._afterMove(result.move);
    this._persist();
    if (this.match.isOver) this._finalizeGame();
    else this._beginTurnAnalysis();
  }

  _afterMove(move) {
    this.anim = {
      info: describeMoveForAnimation(move),
      start: this.platform.now(),
      duration: 150,
    };
    if (move.captured) {
      const now = this.platform.now();
      this.captureFlash = {
        type: move.captured,
        color: move.color === 'w' ? 'b' : 'w',
        start: now,
        until: now + 2600,
      };
    }
    this.platform.vibrate?.();
    this.platform.playSound?.();
    this.dirty = true;
  }

  _undo() {
    if (!this.match.canUndo) return;
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.confirmUntil = 0;
    this.error = null;
    this.analysisToken += 1;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.turnAnalysis = null;
    this.pendingBefore = null;
    if (this.match.undo()) {
      this.dirty = true;
      if (this.lastPairHadSample) this.cplSamples.pop();
      this.lastPairHadSample = false;
      this.gameFinalized = false;
      this._persist();
      this._beginTurnAnalysis();
      this.platform.vibrate?.();
    }
  }

  _newGame() {
    this.now = this.platform.now();
    const inProgress = this.match.plyCount > 0 && !this.match.isOver && !this.error;
    if (inProgress) {
      if (this.now < this.confirmUntil) {
        this._reset();
        return;
      }
      this.confirmUntil = this.now + 2500;
      return;
    }
    this._reset();
  }

  _reset() {
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.confirmUntil = 0;
    this.error = null;
    this.analysisToken += 1;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.turnAnalysis = null;
    this.pendingBefore = null;
    this.cplSamples = [];
    this.lastPairHadSample = false;
    this.gameFinalized = false;
    this.match.reset();
    this.dirty = true;
    this.platform.storage?.remove(SESSION_KEY);
    this._beginTurnAnalysis();
    this.platform.vibrate?.();
  }


  _loadLevel() {
    const raw = this.platform.storage?.get(LEVEL_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? clampLevel(value) : INITIAL_LEVEL;
  }

  _beginTurnAnalysis() {
    this.turnAnalysis = null;
    if (!this.engine.analyzePosition || !this.match.isPlayerTurn || this.match.isOver || this.gameFinalized) {
      return;
    }
    const token = ++this.analysisToken;
    const fen = this.match.fen;
    Promise.resolve()
      .then(() => this.engine.analyzePosition(fen))
      .then((score) => {
        if (token !== this.analysisToken) return;
        if (!this.match.isPlayerTurn || this.match.isOver) return;
        if (this.match.fen !== fen) return;
        if (Number.isFinite(score)) this.turnAnalysis = { fen, score };
      })
      .catch(() => {
        /* 分析失败不影响对局 */
      });
  }

  _finalizeGame() {
    if (!this.match.isOver || this.gameFinalized) return;
    this.gameFinalized = true;
    const acpl = averageCpl(this.cplSamples);
    const next = updateLevel(this.level, {
      acpl,
      outcome: outcomeFromResult(this.match.result),
    });
    if (next !== this.level) {
      this.level = next;
      this.platform.storage?.set(LEVEL_KEY, next);
      this.engine.setLevel?.(next);
    }
  }

  _persist() {
    const session = this.match.toSession();
    if (!session) {
      this.platform.storage?.remove(SESSION_KEY);
      return;
    }
    this.platform.storage?.set(SESSION_KEY, {
      ...session,
      cplSamples: this.cplSamples,
      lastPairHadSample: this.lastPairHadSample,
    });
  }

  _onHide() {
    this._persist();
  }

  _restore() {
    const data = this.platform.storage?.get(SESSION_KEY);
    const restored = data ? Match.fromSession(data) : null;
    if (!restored || !restored.hasPosition) return;
    this.match = restored;
    this.dirty = true;
    this.cplSamples = Array.isArray(data.cplSamples)
      ? data.cplSamples.filter(Number.isFinite).slice(-120)
      : [];
    this.lastPairHadSample = Boolean(data.lastPairHadSample);
    this.gameFinalized = this.match.isOver;
    if (this.match.isAiTurn) {
      this.thinking = true;
      this._runAi();
    }
  }
}
