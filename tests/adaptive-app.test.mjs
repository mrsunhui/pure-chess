import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../src/app.js';
import { Match } from '../src/core/match.js';

const LOSS_FEN = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
const WIN_FEN = '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1';
const DRAW_FEN = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';

function makeStorage() {
  const map = new Map();
  return {
    get: (key) => (map.has(key) ? map.get(key) : null),
    set: (key, value) => map.set(key, String(value)),
    remove: (key) => map.delete(key),
  };
}

function makeApp(fen, initial = {}) {
  const storage = makeStorage();
  for (const [key, value] of Object.entries(initial)) storage.set(key, value);
  const platform = {
    width: 390,
    height: 844,
    ctx: {},
    storage,
    now: () => Date.now(),
    vibrate() {},
    playSound() {},
    measure: () => ({ width: 390, height: 844, safeTop: 0, safeBottom: 0, dpr: 1 }),
    prepare() {},
    createLayer: () => null,
    requestFrame() {},
    onResize() {},
    onInput() {},
    onHide() {},
    onShow() {},
  };
  const engine = {
    name: 'fake',
    lastEval: 0,
    setLevel() {},
    cancel() {},
    dispose() {},
    chooseMove: async () => null,
    analyzePosition: async () => 0,
  };
  const app = new App(platform, { engine });
  app.match = new Match(fen);
  app.gameFinalized = false;
  app.reviewMoves = Array.from({ length: 5 }, (_, i) => ({
    fenBefore: '8/8/8/8/8/8/8/8 w - - 0 1',
    fenAfter: '8/8/8/8/8/8/8/8 b - - 0 1',
    ply: 8 + i * 2,
  }));
  return app;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('负局复盘不能把 level 推高', async () => {
  const app = makeApp(LOSS_FEN);
  app._finalizeGame();
  const immediate = app.pendingLevel;
  assert.equal(app.placementGames, 1);
  assert.equal(app.level, 4);
  await wait(1000);
  assert.ok(app.lastReview);
  assert.ok(app.pendingLevel <= immediate, `pending ${app.pendingLevel} > ${immediate}`);
  assert.equal(app.level, 4);
});

test('胜局复盘可以继续上升，但不能下降', async () => {
  const app = makeApp(WIN_FEN);
  app._finalizeGame();
  const immediate = app.pendingLevel;
  await wait(1000);
  assert.ok(app.lastReview);
  assert.ok(app.pendingLevel >= immediate, `pending ${app.pendingLevel} < ${immediate}`);
  assert.equal(app.level, 4);
});

test('和局复盘不改变 level', async () => {
  const app = makeApp(DRAW_FEN);
  app._finalizeGame();
  const immediate = app.pendingLevel;
  await wait(1000);
  assert.ok(app.lastReview);
  assert.equal(app.pendingLevel, immediate);
  assert.equal(app.level, 4);
});

test('新对局会取消未完成的复盘，且不串 level', async () => {
  const app = makeApp(LOSS_FEN);
  app._finalizeGame();
  const immediate = app.pendingLevel;
  app._reset();
  await wait(1000);
  assert.equal(app.pendingLevel, immediate);
  assert.equal(app.level, 4);
  assert.equal(app.lastReview, null);
});


test('3 胜 placement 复盘后落在对称目标', async () => {
  const app = makeApp(WIN_FEN);
  for (let i = 0; i < 3; i += 1) {
    app.match = new Match(WIN_FEN);
    app.gameFinalized = false;
    app.reviewMoves = Array.from({ length: 5 }, (_, index) => ({
      fenBefore: '8/8/8/8/8/8/8/8 w - - 0 1',
      fenAfter: '8/8/8/8/8/8/8/8 b - - 0 1',
      ply: 8 + index * 2,
    }));
    app._finalizeGame();
    await wait(1000);
    if (i < 2) app._reset();
  }
  assert.equal(app.placementGames, 3);
  assert.equal(app.blockGames, 3);
  assert.equal(app.level, 4);
  assert.equal(app.pendingLevel, 5.4);
  app._reset();
  assert.equal(app.level, 5.4);
});

test('重复 finalize 只结算一次，不重复复盘', async () => {
  const app = makeApp(LOSS_FEN);
  app._finalizeGame();
  const level = app.pendingLevel;
  app._finalizeGame();
  assert.equal(app.pendingLevel, level);
  assert.equal(app.placementGames, 1);
  await wait(1000);
  assert.ok(app.lastReview);
  assert.equal(app.placementGames, 1);
  assert.equal(app.level, 4);
});

test('损坏的本地档位数据不会让 App 构造失败', () => {
  const app = makeApp(LOSS_FEN, {
    level: 'NaN',
    placement: '99',
    placementWins: 'bad',
    placementLosses: '-3',
    placementStart: 'oops',
  });
  assert.equal(app.level, 4);
  assert.equal(app.placementGames, 3);
  assert.equal(app.placementWins, 0);
  assert.equal(app.placementLosses, 0);
  assert.equal(app.placementStartLevel, null);
});

test('认输需要二次确认，并按负局更新 level', () => {
  const app = makeApp(LOSS_FEN);
  app.match = new Match();
  app.match.select('e2');
  app.match.move('e2', 'e4');
  app.match.applyAiMove({ from: 'e7', to: 'e5' });
  app.placementGames = 3;
  app.gameFinalized = false;
  app._onResignTap();
  assert.equal(app.confirmResign, true);
  assert.equal(app.match.isOver, false);
  app._onResignTap();
  assert.equal(app.confirmResign, false);
  assert.equal(app.match.isOver, true);
  assert.equal(app.match.result.kind, 'resign');
  assert.ok(app.pendingLevel < 4);
  assert.equal(app.level, 4);
  // P1：单局结束只更新 pending，满 3 局 block 后才提交到引擎。
  app.blockGames = 3;
  app._reset();
  assert.ok(app.level < 4);
  app._cancelResignConfirm();
});

test('新局会取消认输确认，不留下误触状态', () => {
  const app = makeApp(LOSS_FEN);
  app.match = new Match();
  app.match.select('e2');
  app.match.move('e2', 'e4');
  app.match.applyAiMove({ from: 'e7', to: 'e5' });
  app._onResignTap();
  assert.equal(app.confirmResign, true);
  app._newGame();
  assert.equal(app.confirmResign, false);
  assert.equal(app.match.isOver, false);
});


test('新局是本局作废：不改变 level、placement 或复盘状态', () => {
  const app = makeApp(LOSS_FEN);
  app.level = 5.2;
  app.placementGames = 2;
  app.confirmResign = true;
  app.lastReview = { acpl: 100, winLoss: 0.1 };
  app.reviewMoves = [{ fenBefore: 'a', fenAfter: 'b', ply: 8 }];
  const reviewToken = app.reviewToken;
  app._newGame();
  assert.equal(app.level, 5.2);
  assert.equal(app.placementGames, 2);
  assert.equal(app.confirmResign, false);
  assert.equal(app.lastReview, null);
  assert.deepEqual(app.reviewMoves, []);
  assert.notEqual(app.reviewToken, reviewToken);
  assert.equal(app.match.isOver, false);
});


test('终局点棋盘只关闭卡片，不重开', () => {
  const app = makeApp(LOSS_FEN);
  const { x, y, size } = app.layout.board;
  app._onTap(x + size / 2, y + size / 2);
  assert.equal(app.match.isOver, true);
  assert.equal(app.terminalDismissed, true);
});

test('顶部空白长按显示版本号', async () => {
  const app = makeApp(LOSS_FEN);
  const x = app.layout.width / 2;
  const y = app.layout.safeTop + 10;
  app._onInput({ type: 'down', x, y });
  await wait(1300);
  assert.equal(app.versionVisible, true);
  app._onInput({ type: 'up', x, y });
  app._hideVersion();
});
