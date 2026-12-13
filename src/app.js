/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/app.js
 * ZH: 应用总控制器：状态、输入、AI 调度、终局、自适应与存储。
 * EN: Application controller: state, input, AI scheduling, terminal flow, adaptation, and persistence.
 * Inputs / 输入: platform, engine, level/match; DOM/canvas via platform.
 * Outputs / 输出: 对局状态、渲染、输入、音效与持久化调用。
 * Reuse / 复用: High: game orchestration patterns; low: UI coupling.
 */

import { Match, PHASE, describeMoveForAnimation } from './core/match.js';
import { APP_VERSION } from './version.js';
import { LocalEngine, randomMove } from './core/ai.js';
import { findTacticalFloor } from './core/tactical-floor.js';
import { computeLayout, hitTest, pointInRect, promotionHit, render, squareAt } from './render/board.js';
import {
  INITIAL_LEVEL,
  PLACEMENT_GAMES,
  PROVISIONAL_GAMES,
  adjustCplForOpponent,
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
const GAMES_KEY = 'gamesPlayed';
const PENDING_LEVEL_KEY = 'pendingLevel';
const BLOCK_GAMES_KEY = 'blockGames';
const LEVEL_BLOCK_GAMES = 3;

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
    this.terminalDismissed = false;
    this.versionPressTimer = null;
    this.versionHideTimer = null;
    this.versionVisible = false;
    this.versionAt = 0;
    this.promotionAt = null;
    this.aiToken = 0;
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    this.confirmResign = false;
    this.resignTimer = null;
    this.staticLayer = null;
    this.reviewMoves = [];
    this.reviewToken = 0;
    this.lastReview = null;
    this.gameFinalized = false;
    this.level = this._loadLevel();
    this.pendingLevel = this._loadOptionalNumber(PENDING_LEVEL_KEY) ?? this.level;
    this.blockGames = this._loadBlockGames();
    // A completed block is committed before the next game starts.
    // 已完成的 block 在下一局开始前提交；启动时也处理一次。
    if (this.blockGames >= LEVEL_BLOCK_GAMES) this._commitLevelBlock();
    this.placementGames = this._loadPlacement();
    this.gamesPlayed = this._loadNumber(GAMES_KEY);
    this.placementWins = this._loadNumber(PLACEMENT_WINS_KEY);
    this.placementLosses = this._loadNumber(PLACEMENT_LOSSES_KEY);
    this.placementDraws = this._loadNumber(PLACEMENT_DRAWS_KEY);
    this.placementStartLevel = this._loadOptionalNumber(PLACEMENT_START_KEY);
    this.engine.setLevel?.(this.level);
    this.platform.storage?.set(LEVEL_KEY, this.level);
    this.platform.storage?.set(PENDING_LEVEL_KEY, this.pendingLevel);
    this.platform.storage?.set(BLOCK_GAMES_KEY, this.blockGames);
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
      acpl: this.lastReview?.acpl ?? null,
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
      terminalDismissed: this.terminalDismissed,
      promotionAt: this.promotionAt,
      checkSquare: this.match.checkSquare,
      anim: this.anim,
      captureFlash: this.captureFlash,
      promotion: this.pendingPromotion,
      drag: this.drag,
      pressedControl: this.pressedControl,
      confirmResign: this.confirmResign,
      version: this.versionVisible ? { text: APP_VERSION, at: this.versionAt } : null,
      staticLayer: this.staticLayer,
    });
  }

  _onInput(event) {
    if (!event) return;
    this.now = this.platform.now();
    const terminal = this.match.isOver;
    if (event.type === 'down') {
      this.pointer = {
        startX: event.x,
        startY: event.y,
        candidate: null,
        control: null,
        origin: 'none',
      };
      this._endVersionPress();
      const hit = hitTest(this.layout, event.x, event.y, terminal);
      if (hit.type === 'none' && !this.pendingPromotion && this._isTopBlank(event.x, event.y)) {
        this.pointer.versionPress = true;
        this._startVersionPress();
        return;
      }
      if (hit.type === 'square') this.pointer.origin = 'board';
      else if (hit.type === 'new' || hit.type === 'undo' || hit.type === 'resign') this.pointer.origin = 'control';
      if (hit.type !== 'resign') this._cancelResignConfirm();
      if (hit.type === 'new') {
        this.pointer.control = 'new';
        this.pressedControl = 'new';
        this.dirty = true;
        return;
      }
      if (hit.type === 'resign') {
        this.pointer.control = 'resign';
        if (!terminal && this.match.plyCount > 0) {
          this.pressedControl = 'resign';
          this.dirty = true;
        }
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
      if (this.error || terminal || this.anim || this.thinking || this.pendingPromotion) return;
      if (!this.match.isPlayerTurn) return;
      if (hit.type !== 'square') return;
      const piece = this.match.pieceAt(hit.square);
      if (piece && piece.color === this.match.turn) this.pointer.candidate = hit.square;
      return;
    }

    if (event.type === 'move') {
      if (!this.pointer) return;
      if (this.pointer.versionPress) {
        const distance = Math.hypot(event.x - this.pointer.startX, event.y - this.pointer.startY);
        if (distance > 10) {
          this.pointer.versionPress = false;
          this._endVersionPress();
        }
        return;
      }
      if (this.pressedControl) {
        const target = this._controlRect(this.pressedControl);
        if (!target || !pointInRect(target, event.x, event.y)) {
          this.pressedControl = null;
          this.dirty = true;
        }
        return;
      }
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
      const origin = this.pointer?.origin || 'none';
      const versionPress = this.pointer?.versionPress === true;
      this.pointer = null;
      this.pressedControl = null;
      this._endVersionPress();
      this.dirty = true;
      if (versionPress) return;
      if (control) {
        const target = this._controlRect(control);
        if (target && pointInRect(target, event.x, event.y)) {
          if (control === 'new') this._newGame();
          else if (control === 'resign') this._onResignTap();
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
      if (this.pointer?.candidate) {
        const candidate = this.pointer.candidate;
        if (this.match.selected) this._attemptMove(this.match.selected, candidate);
        else this.match.select(candidate);
        this.dirty = true;
        return;
      }
      if (origin === 'board') {
        if (squareAt(this.layout, event.x, event.y)) this._onTap(event.x, event.y);
        return;
      }
      this._onTap(event.x, event.y);
      return;
    }

    if (event.type === 'cancel') {
      this._endVersionPress();
      this.pointer = null;
      this.drag = null;
      this.pressedControl = null;
      this.dirty = true;
    }
  }

  _isTopBlank(x, y) {
    const top = this.layout.safeTop + 6;
    return x >= 0 && x <= this.layout.width && y >= top && y < this.layout.board.y - 4;
  }

  _startVersionPress() {
    this._endVersionPress();
    this.versionPressTimer = setTimeout(() => {
      this.versionPressTimer = null;
      this._showVersion();
    }, 1200);
  }

  _endVersionPress() {
    if (this.versionPressTimer != null) {
      clearTimeout(this.versionPressTimer);
      this.versionPressTimer = null;
    }
  }

  _showVersion() {
    if (this.versionHideTimer != null) clearTimeout(this.versionHideTimer);
    this.versionVisible = true;
    this.versionAt = this.platform.now();
    this.dirty = true;
    this.versionHideTimer = setTimeout(() => {
      this.versionHideTimer = null;
      this.versionVisible = false;
      this.dirty = true;
    }, 1800);
  }

  _hideVersion() {
    this._endVersionPress();
    if (this.versionHideTimer != null) {
      clearTimeout(this.versionHideTimer);
      this.versionHideTimer = null;
    }
    this.versionVisible = false;
    this.dirty = true;
  }

  _controlRect(name) {
    const terminal = this.match.isOver;
    if (name === 'new') return terminal ? this.layout.terminalNewGame : this.layout.newGame;
    if (name === 'resign') return this.layout.resign;
    if (name === 'undo') return terminal ? null : this.layout.undo;
    return null;
  }

  _cancelResignConfirm() {
    if (!this.confirmResign && this.resignTimer == null) return;
    this.confirmResign = false;
    if (this.resignTimer != null) {
      clearTimeout(this.resignTimer);
      this.resignTimer = null;
    }
    this.dirty = true;
  }

  _onResignTap() {
    if (this.match.isOver || this.match.plyCount === 0) return;
    if (this.confirmResign) {
      this._resign();
      return;
    }
    this.confirmResign = true;
    if (this.resignTimer != null) clearTimeout(this.resignTimer);
    this.resignTimer = setTimeout(() => {
      this.resignTimer = null;
      this.confirmResign = false;
      this.dirty = true;
    }, 2000);
    this.dirty = true;
  }

  _resign() {
    if (this.match.isOver || this.match.plyCount === 0) return;
    this._cancelResignConfirm();
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.promotionAt = null;
    this.error = null;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    if (!this.match.resign()) return;
    this.terminalAt = this.platform.now();
    this.gameFinalized = false;
    this.dirty = true;
    this.platform.vibrate?.();
    this._persist();
    this._finalizeGame();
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
    const hit = hitTest(this.layout, px, py, this.match.isOver);
    if (hit.type !== 'resign') this._cancelResignConfirm();
    if (hit.type === 'new' || hit.type === 'undo' || hit.type === 'resign') {
      if (!allowControls) return;
      if (hit.type === 'new') return this._newGame();
      if (hit.type === 'resign') return this._onResignTap();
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
    if (this.match.isOver) {
      this.terminalDismissed = true;
      this.dirty = true;
      return;
    }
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
    this.pendingPromotion = null;
    const reviewFen = this.match.fen;
    const result = this.match.move(from, to, promotion);
    if (!result) return;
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

    // Tactical floor: mate-in-one / obvious free capture must not be hidden by sampling.
    // 战术底线：一步杀/明显自由吃子不能被随机采样掩盖。
    let best = null;
    try {
      best = findTacticalFloor(fen);
    } catch {
      best = null;
    }
    if (!best) {
      try {
        best = await this.engine.chooseMove(fen, {
          ply: this.match.plyCount,
          lastMove: this.match.lastMove,
          history: this.match.history.map((move) => move.san),
        });
      } catch {
        best = null;
      }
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
      this.error = { kind: 'error', title: '引擎异常', subtitle: '这一局无法继续' };
      return;
    }

    this._afterMove(result.move);
    this._persist();
    if (this.match.isOver) this._finalizeGame();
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
    this._cancelResignConfirm();
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.terminalAt = null;
    this.terminalDismissed = false;
    this.promotionAt = null;
    this.error = null;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    if (this.match.undo()) {
      this.dirty = true;
      this.reviewMoves.pop();
      this.gameFinalized = false;
      this._persist();
      this.platform.vibrate?.();
    }
  }

  _newGame() {
    // 新局是“本局作废”，不是认输：不结算胜负、level、placement 或复盘。
    this._reset();
  }

  /** 三局 block 结束后，才把 pendingLevel 应用到引擎；局中绝不调用。 */
  _commitLevelBlock() {
    if (this.blockGames < LEVEL_BLOCK_GAMES) return false;
    this.level = clampLevel(this.pendingLevel);
    this.pendingLevel = this.level;
    this.blockGames = 0;
    this.platform.storage?.set(LEVEL_KEY, this.level);
    this.platform.storage?.set(PENDING_LEVEL_KEY, this.pendingLevel);
    this.platform.storage?.set(BLOCK_GAMES_KEY, this.blockGames);
    this.engine.setLevel?.(this.level);
    return true;
  }

  _reset() {
    this._commitLevelBlock();
    this._hideVersion();
    this._cancelResignConfirm();
    this.terminalDismissed = false;
    this.aiToken += 1;
    this.thinking = false;
    this.anim = null;
    this.captureFlash = null;
    this.terminalAt = null;
    this.promotionAt = null;
    this.error = null;
    this.engine.cancel?.();
    this.pendingPromotion = null;
    this.pointer = null;
    this.drag = null;
    this.pressedControl = null;
    this.reviewMoves = [];
    this.reviewToken += 1;
    this.lastReview = null;
    this.gameFinalized = false;
    this.match.reset();
    this.dirty = true;
    this.platform.storage?.remove(SESSION_KEY);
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

  _loadBlockGames() {
    const value = Number(this.platform.storage?.get(BLOCK_GAMES_KEY));
    if (!Number.isFinite(value) || value < 0) return 0;
    return Math.min(LEVEL_BLOCK_GAMES, Math.floor(value));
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

  _finishPlacement(strength = 0.75) {
    if (this.placementStartLevel == null) return;
    const next = finishPlacementLevel(
      this.pendingLevel,
      this.placementStartLevel,
      this.placementWins,
      this.placementLosses,
      strength,
    );
    if (next !== this.pendingLevel) {
      this.pendingLevel = next;
      this.platform.storage?.set(PENDING_LEVEL_KEY, next);
    }
  }

  _scheduleReview(placement, levelAtEnd, levelBeforeGame, finishPlacementAfterReview = false, outcome = 'draw', provisional = false) {
    if (typeof this.engine.analyzePosition !== 'function') return;
    const candidates = this.reviewMoves.filter((move) => move.ply > 6);
    if (candidates.length < 3) return;
    const count = Math.min(8, candidates.length);
    const sampled = Array.from({ length: count }, (_, i) => {
      const index = count === 1 ? 0 : Math.round((i * (candidates.length - 1)) / (count - 1));
      return candidates[index];
    });
    const token = ++this.reviewToken;
    setTimeout(() => {
      if (token === this.reviewToken) this._reviewGame(token, sampled, placement, levelAtEnd, levelBeforeGame, finishPlacementAfterReview, outcome, provisional);
    }, 700);
  }

  async _reviewGame(token, moves, placement, levelAtEnd, levelBeforeGame, finishPlacementAfterReview = false, outcome = 'draw', provisional = false) {
    const cplSamples = [];
    const winLosses = [];
    for (const move of moves) {
      if (token !== this.reviewToken) return;
      let before;
      let after;
      try {
        before = await this.engine.analyzePosition(move.fenBefore, { depth: 6, movetime: 250 });
        if (token !== this.reviewToken) return;
        after = await this.engine.analyzePosition(move.fenAfter, { depth: 6, movetime: 250 });
      } catch {
        return;
      }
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
    const cap = placement ? 0.6 : provisional ? 0.4 : 0.35;
    const used = Math.abs(levelAtEnd - levelBeforeGame);
    const remaining = Math.max(0, cap - used);
    if (remaining <= 0) return;
    const candidate = updateLevel(this.pendingLevel, {
      acpl,
      outcome: 'draw',
      placement,
      provisional,
    });
    const limited = clampLevel(this.pendingLevel + Math.max(-remaining, Math.min(remaining, candidate - this.pendingLevel)));
    const next = constrainReviewLevel(limited, levelAtEnd, outcome);
    if (next !== this.pendingLevel) {
      this.pendingLevel = next;
      this.platform.storage?.set(PENDING_LEVEL_KEY, next);
    }
    // 第 3 局复盘可能把档位再次推高；placement 结束校正必须放在复盘之后。
    if (finishPlacementAfterReview) this._finishPlacement(1);
  }

  _finalizeGame() {
    if (!this.match.isOver || this.gameFinalized) return;
    this.gameFinalized = true;
    this.terminalDismissed = false;
    const placement = this.placementGames < PLACEMENT_GAMES;
    const provisional = !placement && this.gamesPlayed < PROVISIONAL_GAMES;
    const levelBeforeGame = this.pendingLevel;
    const outcome = outcomeFromResult(this.match.result);
    if (placement) {
      if (this.placementStartLevel == null) {
        this.placementStartLevel = this.pendingLevel;
        this.platform.storage?.set(PLACEMENT_START_KEY, this.placementStartLevel);
      }
      if (outcome === 'win') this.placementWins += 1;
      else if (outcome === 'loss') this.placementLosses += 1;
      else this.placementDraws += 1;
      this.platform.storage?.set(PLACEMENT_WINS_KEY, this.placementWins);
      this.platform.storage?.set(PLACEMENT_LOSSES_KEY, this.placementLosses);
      this.platform.storage?.set(PLACEMENT_DRAWS_KEY, this.placementDraws);
    }
    const next = updateLevel(this.pendingLevel, {
      acpl: null,
      outcome,
      placement,
      provisional,
    });
    this.pendingLevel = next;
    this.platform.storage?.set(PENDING_LEVEL_KEY, next);
    if (placement) {
      this.placementGames = Math.min(PLACEMENT_GAMES, this.placementGames + 1);
      this.platform.storage?.set(PLACEMENT_KEY, this.placementGames);
    }
    this.gamesPlayed += 1;
    this.platform.storage?.set(GAMES_KEY, this.gamesPlayed);
    this.blockGames += 1;
    this.platform.storage?.set(BLOCK_GAMES_KEY, this.blockGames);
    if (placement && this.placementGames === PLACEMENT_GAMES) {
      this._finishPlacement();
    }
    this._scheduleReview(placement, this.pendingLevel, levelBeforeGame, placement && this.placementGames === PLACEMENT_GAMES, outcome, provisional);
  }

  _persist() {
    const session = this.match.toSession();
    if (!session) {
      this.platform.storage?.remove(SESSION_KEY);
      return;
    }
    this.platform.storage?.set(SESSION_KEY, {
      ...session,
      reviewMoves: this.reviewMoves,
    });
  }

  _onHide() {
    this._hideVersion();
    this._cancelResignConfirm();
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
    this.reviewMoves = Array.isArray(data.reviewMoves)
      ? data.reviewMoves.filter((m) => m && typeof m.fenBefore === 'string' && typeof m.fenAfter === 'string').slice(-160)
      : [];
    this.gameFinalized = this.match.isOver;
    this.terminalDismissed = false;
    if (this.match.isAiTurn) {
      this.thinking = true;
      this._runAi();
    }
  }
}
