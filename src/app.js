import { Match, PHASE, describeMoveForAnimation } from './core/match.js';
import { LocalEngine, randomMove } from './core/ai.js';
import { computeLayout, hitTest, render } from './render/board.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SESSION_KEY = 'session';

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
    this.error = null;
    this.running = false;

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
    this.running = true;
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
    };
  }

  _onResize() {
    const view = this.platform.measure();
    this.platform.prepare(view);
    this.layout = computeLayout(view.width, view.height, view.safeTop, view.safeBottom);
    this.viewport = view;
  }

  _loop() {
    if (!this.running) return;
    this.now = this.platform.now();
    if (this.anim && this.now - this.anim.start >= this.anim.duration) this.anim = null;
    if (this.captureFlash && this.now >= this.captureFlash.until) this.captureFlash = null;
    if (this.confirmUntil && this.now >= this.confirmUntil) this.confirmUntil = 0;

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
    });

    this.platform.requestFrame(this._loop);
  }

  _onTap(px, py) {
    this.now = this.platform.now();
    const hit = hitTest(this.layout, px, py);
    if (hit.type === 'new') return this._newGame();
    if (hit.type === 'undo') return this._undo();
    if (hit.type !== 'square') return;

    if (this.error) return this._reset();
    if (this.match.isOver) return this._reset();
    if (this.anim) return;
    if (this.thinking || this.match.isAiTurn) return;

    const square = hit.square;
    const piece = this.match.pieceAt(square);

    if (this.match.selected) {
      if (this.match.legal.some((move) => move.to === square)) {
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

  _playerMove(from, to) {
    const result = this.match.move(from, to, 'q');
    if (!result) return;
    this._afterMove(result.move);
    this._persist();
    if (result.phase === PHASE.OVER) {
      this.thinking = false;
      return;
    }
    this.thinking = true;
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
      best = await this.engine.chooseMove(fen);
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
    if (!result) {
      this.aiToken += 1;
      this.error = { kind: 'error', title: '引擎异常', subtitle: '这一局无法继续' };
      return;
    }

    this._afterMove(result.move);
    this._persist();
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
  }

  _undo() {
    if (!this.match.canUndo) return;
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.confirmUntil = 0;
    this.error = null;
    if (this.match.undo()) {
      this._persist();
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
    this.match.reset();
    this.platform.storage?.remove(SESSION_KEY);
    this.platform.vibrate?.();
  }

  _persist() {
    const session = this.match.toSession();
    if (!session) {
      this.platform.storage?.remove(SESSION_KEY);
      return;
    }
    this.platform.storage?.set(SESSION_KEY, session);
  }

  _onHide() {
    this._persist();
  }

  _restore() {
    const data = this.platform.storage?.get(SESSION_KEY);
    const restored = data ? Match.fromSession(data) : null;
    if (!restored || !restored.hasPosition) return;
    this.match = restored;
    if (this.match.isAiTurn) {
      this.thinking = true;
      this._runAi();
    }
  }
}
