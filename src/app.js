import { Match, PHASE, describeMoveForAnimation } from './core/match.js';
import { LocalEngine, randomMove } from './core/ai.js';
import { computeLayout, hitTest, pointInRect, promotionHit, render, squareAt } from './render/board.js';
import {
  INITIAL_LEVEL,
  PLACEMENT_GAMES,
  adjustCplForOpponent,
  averageCpl,
  reliableAverageCpl,
  clampLevel,
  cplFromScores,
  outcomeFromResult,
  updateLevel,
  winProbLoss,
  finishPlacementLevel,
  constrainReviewLevel,
} from './core/level.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SESSION_KEY = 'session';
const LEVEL_KEY = 'level';
const PLACEMENT_KEY = 'placement';
const PLACEMENT_WINS_KEY = 'placementWins';
const PLACEMENT_LOSSES_KEY = 'placementLosses';
const PLACEMENT_DRAWS_KEY = 'placementDraws';
const PLACEMENT_START_KEY = 'placementStart';

/**
 * 把平台、对局、AI、渲染粘在一起。
 * 平台只需提供：ctx、measure、prepare、onInput/onTap、onResize、onHide/onShow、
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
    this.terminalAt = null;
    this.promotionAt = null;
    this.aiToken = 0;
    this.analysisToken = 0;
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    this.staticLayer = null;
    this.turnAnalysis = null;
    this.pendingBefore = null;
    this.cplSamples = [];
    this.lastPairHadSample = false;
    this.reviewMoves = [];
    this.reviewToken = 0;
    this.lastReview = null;
    this.gameFinalized = false;
    this.level = this._loadLevel();
    this.placementGames = this._loadPlacement();
    this.placementWins = this._loadNumber(PLACEMENT_WINS_KEY);
    this.placementLosses = this._loadNumber(PLACEMENT_LOSSES_KEY);
    this.placementDraws = this._loadNumber(PLACEMENT_DRAWS_KEY);
    this.placementStartLevel = this._loadOptionalNumber(PLACEMENT_START_KEY);
    this.engine.setLevel?.(this.level);
    this.error = null;
    this.running = false;
    this.dirty = true;
    this.renderCount = 0;

    this._loop = this._loop.bind(this);
    this._onResize = this._onResize.bind(this);
    this._onTap = this._onTap.bind(this);
    this._onInput = this._onInput.bind(this);
    this._onHide = this._onHide.bind(this);
  }

  start() {
    this._onResize();
    this.platform.onResize?.(this._onResize);
    if (this.platform.onInput) this.platform.onInput(this._onInput);
    else this.platform.onTap?.(this._onTap);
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
      engine: this.engine.name || 'unknown',
      level: this.level,
      promotion: this.pendingPromotion ? this.pendingPromotion.to : null,
      acpl: (() => {
        const value = averageCpl(this.cplSamples);
        return value == null ? null : Math.round(value);
      })(),
      lastReview: this.lastReview,
    };
  }

  _onResize() {
    const view = this.platform.measure();
    this.platform.prepare(view);
    this.layout = computeLayout(view.width, view.height, view.safeTop, view.safeBottom);
    this.viewport = view;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    this.staticLayer = this.platform.createLayer?.(view.width, view.height, view.dpr) || null;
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

    // 思考胶囊/吃子淡出/落子动画需要连续帧；静止局面只在状态变化时重绘。
    if (this.thinking || this.anim || this.captureFlash) {
      this.dirty = true;
    }
    if (this.terminalAt && this.now - this.terminalAt < 160) this.dirty = true;
    if (this.promotionAt && this.now - this.promotionAt < 160) this.dirty = true;

    if (this.dirty) {
      this.dirty = false;
      this._draw();
    }
    this.platform.requestFrame(this._loop);
  }

  _draw() {
    this.renderCount += 1;
    const terminal = this.error || this.match.result;
    if (terminal && !this.terminalAt) this.terminalAt = this.now;
    if (!terminal) this.terminalAt = null;
    if (this.pendingPromotion && !this.promotionAt) this.promotionAt = this.now;
    if (!this.pendingPromotion) this.promotionAt = null;
    render(this.ctx, {
      layout: this.layout,
      match: this.match,
      now: this.now,
      thinking: this.thinking,
      terminal,
      terminalAt: this.terminalAt,
      promotionAt: this.promotionAt,
      checkSquare: this.match.checkSquare,
      anim: this.anim,
      captureFlash: this.captureFlash,
      promotion: this.pendingPromotion,
      drag: this.drag,
      pressedControl: this.pressedControl,
      staticLayer: this.staticLayer,
    });
  }

  _onInput(event) {
    if (!event) return;
    this.now = this.platform.now();
    if (event.type === 'down') {
      this.pointer = {
        startX: event.x,
        startY: event.y,
        candidate: null,
        control: null,
      };
      const hit = hitTest(this.layout, event.x, event.y);
      if (hit.type === 'new') {
        this.pointer.control = 'new';
        this.pressedControl = 'new';
        this.dirty = true;
        return;
      }
      if (hit.type === 'undo') {
        this.pointer.control = 'undo';
        if (this.match.canUndo) {
          this.pressedControl = 'undo';
          this.dirty = true;
        }
        return;
      }
      this.pressedControl = null;
      if (this.error || this.match.isOver || this.anim || this.thinking || this.pendingPromotion) return;
      if (!this.match.isPlayerTurn) return;
      if (hit.type !== 'square') return;
      const piece = this.match.pieceAt(hit.square);
      if (piece && piece.color === this.match.turn) this.pointer.candidate = hit.square;
      return;
    }

    if (event.type === 'move') {
      if (!this.pointer) return;
      if (this.pressedControl) {
        const target = this.pressedControl === 'new' ? this.layout.newGame : this.layout.undo;
        if (!pointInRect(target, event.x, event.y)) {
          this.pressedControl = null;
          this.dirty = true;
        }
        return;
      }
      // 起手在操作条上的手势，移出后也不应该变成棋盘手势。
      if (this.pointer.control) return;
      const distance = Math.hypot(event.x - this.pointer.startX, event.y - this.pointer.startY);
      if (!this.drag && this.pointer.candidate && distance > 6) {
        const from = this.pointer.candidate;
        const piece = this.match.pieceAt(from);
        if (!piece) return;
        this.match.select(from);
        this.drag = { from, type: piece.type, color: piece.color, x: event.x, y: event.y };
        this.dirty = true;
      } else if (this.drag) {
        this.drag.x = event.x;
        this.drag.y = event.y;
        this.dirty = true;
      }
      return;
    }

    if (event.type === 'up') {
      const control = this.pressedControl;
      const startedOnControl = this.pointer?.control || null;
      this.pointer = null;
      this.pressedControl = null;
      this.dirty = true;
      if (control) {
        const target = control === 'new' ? this.layout.newGame : this.layout.undo;
        if (pointInRect(target, event.x, event.y)) {
          if (control === 'new') this._newGame();
          else if (this.match.canUndo) this._undo();
        }
        return;
      }
      if (startedOnControl) return;
      if (this.drag) {
        const drag = this.drag;
        this.drag = null;
        const square = squareAt(this.layout, event.x, event.y);
        if (square) {
          this._attemptMove(drag.from, square);
        } else {
          this.match.clearSelection();
        }
        this.dirty = true;
        return;
      }
      this._onTap(event.x, event.y, false);
      return;
    }

    if (event.type === 'cancel') {
      this.pointer = null;
      this.drag = null;
      this.pressedControl = null;
      this.match.clearSelection();
      this.dirty = true;
    }
  }

  _attemptMove(from, to) {
    const legal = this.match.legal.filter((move) => move.to === to);
    if (legal.length === 0) return false;
    if (legal.some((move) => move.promotion)) {
      this.pendingPromotion = { from, to, color: this.match.turn };
      this.match.clearSelection();
      this.platform.vibrate?.();
      this.dirty = true;
      return true;
    }
    this._playerMove(from, to);
    return true;
  }

  _onTap(px, py, allowControls = true) {
    this.now = this.platform.now();
    this.dirty = true;
    const hit = hitTest(this.layout, px, py);
    if (hit.type === 'new' || hit.type === 'undo') {
      if (!allowControls) return;
      if (hit.type === 'new') return this._newGame();
      return this._undo();
    }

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
      if (this._attemptMove(this.match.selected, square)) return;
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
    const reviewFen = this.match.fen;
    const result = this.match.move(from, to, promotion);
    if (!result) {
      this.pendingBefore = null;
      return;
    }
    this.reviewMoves.push({
      fenBefore: reviewFen,
      fenAfter: this.match.fen,
      ply: this.match.plyCount,
    });
    // 停掉用户回合的后台分析，避免它占着 UCI 队列拖慢下一步 AI。
    this.engine.cancel?.();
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
      const adjusted = adjustCplForOpponent(cpl, this.level);
      if (adjusted != null) {
        this.cplSamples.push(adjusted);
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
        until: now + 900,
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
    this.terminalAt = null;
    this.promotionAt = null;
    this.error = null;
    this.analysisToken += 1;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    this.turnAnalysis = null;
    this.pendingBefore = null;
    if (this.match.undo()) {
      this.dirty = true;
      if (this.lastPairHadSample) this.cplSamples.pop();
      this.reviewMoves.pop();
      this.lastPairHadSample = false;
      this.gameFinalized = false;
      this._persist();
      this._beginTurnAnalysis();
      this.platform.vibrate?.();
    }
  }

  _newGame() {
    this._reset();
  }

  _reset() {
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.terminalAt = null;
    this.promotionAt = null;
    this.error = null;
    this.analysisToken += 1;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    this.turnAnalysis = null;
    this.pendingBefore = null;
    this.cplSamples = [];
    this.lastPairHadSample = false;
    this.reviewMoves = [];
    this.reviewToken = 0;
    this.lastReview = null;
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

  _loadPlacement() {
    const raw = this.platform.storage?.get(PLACEMENT_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.min(PLACEMENT_GAMES, Math.floor(value)) : 0;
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

  _loadNumber(key) {
    const value = Number(this.platform.storage?.get(key));
    return Number.isFinite(value) && value >= 0 ? value : 0;
  }

  _loadOptionalNumber(key) {
    const raw = this.platform.storage?.get(key);
    if (raw == null || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? clampLevel(value) : null;
  }

  _finishPlacement(strength = 0.5) {
    if (this.placementStartLevel == null) return;
    const next = finishPlacementLevel(
      this.level,
      this.placementStartLevel,
      this.placementWins,
      this.placementLosses,
      strength,
    );
    if (next !== this.level) {
      this.level = next;
      this.platform.storage?.set(LEVEL_KEY, next);
      this.engine.setLevel?.(next);
    }
  }

  _scheduleReview(placement, levelAtEnd, levelBeforeGame, finishPlacementAfterReview = false, outcome = 'draw') {
    if (typeof this.engine.analyzePosition !== 'function') return;
    const candidates = this.reviewMoves.filter((move) => move.ply > 6);
    if (candidates.length < 3) return;
    const count = Math.min(12, candidates.length);
    const sampled = Array.from({ length: count }, (_, i) => {
      const index = count === 1 ? 0 : Math.round((i * (candidates.length - 1)) / (count - 1));
      return candidates[index];
    });
    const token = ++this.reviewToken;
    setTimeout(() => {
      if (token === this.reviewToken) this._reviewGame(token, sampled, placement, levelAtEnd, levelBeforeGame, finishPlacementAfterReview, outcome);
    }, 700);
  }

  async _reviewGame(token, moves, placement, levelAtEnd, levelBeforeGame, finishPlacementAfterReview = false, outcome = 'draw') {
    const cplSamples = [];
    const winLosses = [];
    for (const move of moves) {
      if (token !== this.reviewToken) return;
      const before = await this.engine.analyzePosition(move.fenBefore, { depth: 6, movetime: 300 });
      if (token !== this.reviewToken) return;
      const after = await this.engine.analyzePosition(move.fenAfter, { depth: 6, movetime: 300 });
      if (token !== this.reviewToken) return;
      if (!Number.isFinite(before) || !Number.isFinite(after)) continue;
      const cpl = adjustCplForOpponent(cplFromScores(before, after), levelAtEnd);
      if (cpl != null) cplSamples.push(cpl);
      const loss = winProbLoss(before, after);
      if (loss != null) winLosses.push(loss);
    }
    const acpl = reliableAverageCpl(cplSamples);
    if (token !== this.reviewToken || acpl == null) return;
    const winLoss = winLosses.length
      ? winLosses.reduce((sum, value) => sum + value, 0) / winLosses.length
      : null;
    this.lastReview = { acpl: Math.round(acpl), winLoss };
    // 即时胜负更新和复盘修正合起来不能突破单局上限。
    const cap = placement ? 0.6 : 0.35;
    const used = Math.abs(levelAtEnd - levelBeforeGame);
    const remaining = Math.max(0, cap - used);
    if (remaining <= 0) return;
    const candidate = updateLevel(this.level, {
      acpl,
      outcome: 'draw',
      placement,
    });
    const limited = clampLevel(this.level + Math.max(-remaining, Math.min(remaining, candidate - this.level)));
    const next = constrainReviewLevel(limited, levelAtEnd, outcome);
    if (next !== this.level) {
      this.level = next;
      this.platform.storage?.set(LEVEL_KEY, next);
      this.engine.setLevel?.(next);
    }
    // 第 3 局复盘可能把档位再次推高；placement 结束校正必须放在复盘之后。
    if (finishPlacementAfterReview) this._finishPlacement(1);
  }

  _finalizeGame() {
    if (!this.match.isOver || this.gameFinalized) return;
    this.gameFinalized = true;
    const placement = this.placementGames < PLACEMENT_GAMES;
    const levelBeforeGame = this.level;
    const outcome = outcomeFromResult(this.match.result);
    if (placement) {
      if (this.placementStartLevel == null) {
        this.placementStartLevel = this.level;
        this.platform.storage?.set(PLACEMENT_START_KEY, this.placementStartLevel);
      }
      if (outcome === 'win') this.placementWins += 1;
      else if (outcome === 'loss') this.placementLosses += 1;
      else this.placementDraws += 1;
      this.platform.storage?.set(PLACEMENT_WINS_KEY, this.placementWins);
      this.platform.storage?.set(PLACEMENT_LOSSES_KEY, this.placementLosses);
      this.platform.storage?.set(PLACEMENT_DRAWS_KEY, this.placementDraws);
    }
    const next = updateLevel(this.level, {
      acpl: null,
      outcome,
      placement,
    });
    if (placement) {
      this.placementGames = Math.min(PLACEMENT_GAMES, this.placementGames + 1);
      this.platform.storage?.set(PLACEMENT_KEY, this.placementGames);
    }
    if (next !== this.level) {
      this.level = next;
      this.platform.storage?.set(LEVEL_KEY, next);
      this.engine.setLevel?.(next);
    }
    if (placement && this.placementGames === PLACEMENT_GAMES) {
      this._finishPlacement();
    }
    this._scheduleReview(placement, this.level, levelBeforeGame, placement && this.placementGames === PLACEMENT_GAMES, outcome);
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
      reviewMoves: this.reviewMoves,
    });
  }

  _onHide() {
    this._persist();
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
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
    this.reviewMoves = Array.isArray(data.reviewMoves)
      ? data.reviewMoves.filter((m) => m && typeof m.fenBefore === 'string' && typeof m.fenAfter === 'string').slice(-160)
      : [];
    this.gameFinalized = this.match.isOver;
    if (this.match.isAiTurn) {
      this.thinking = true;
      this._runAi();
    }
  }
}
