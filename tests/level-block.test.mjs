import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from '../src/app.js';

function makeStorage() {
  const map = new Map();
  return {
    get: (key) => (map.has(key) ? map.get(key) : null),
    set: (key, value) => map.set(key, value),
    remove: (key) => map.delete(key),
    map,
  };
}

function makeApp() {
  const storage = makeStorage();
  const levels = [];
  const engine = {
    name: 'fake',
    setLevel: (level) => levels.push(level),
    cancel: () => {},
  };
  const platform = {
    width: 390,
    height: 844,
    ctx: null,
    storage,
    now: () => 0,
    vibrate: () => {},
  };
  const app = new App(platform, { engine });
  app.placementGames = 3;
  app.gamesPlayed = 3;
  return { app, storage, levels };
}

function finishWin(app) {
  app.gameFinalized = false;
  app.match = {
    isOver: true,
    result: { kind: 'checkmate', subtitle: '你获胜了' },
    reset() {},
  };
  app._finalizeGame();
}

test('三局 block 内引擎档位不变，第四局开始才提交', () => {
  const { app, levels } = makeApp();
  assert.deepEqual(levels, [4]);

  finishWin(app);
  finishWin(app);
  finishWin(app);

  assert.equal(app.blockGames, 3);
  assert.equal(app.level, 4);
  assert.deepEqual(levels, [4]);

  app._reset();
  assert.equal(app.blockGames, 0);
  assert.ok(app.level > 4);
  assert.equal(levels.at(-1), app.level);
});

test('block 结束时 pendingLevel 才持久化到 level', () => {
  const { app, storage } = makeApp();
  finishWin(app);
  finishWin(app);
  finishWin(app);

  assert.equal(storage.get('level'), 4);
  assert.ok(storage.get('pendingLevel') > 4);
  assert.equal(storage.get('blockGames'), 3);

  app._reset();
  assert.equal(storage.get('level'), app.level);
  assert.equal(storage.get('pendingLevel'), app.level);
  assert.equal(storage.get('blockGames'), 0);
});

test('启动时发现已完成 block，会在构造阶段提交', () => {
  const { app, storage, levels } = makeApp();
  finishWin(app);
  finishWin(app);
  finishWin(app);
  const pending = app.pendingLevel;
  assert.equal(app.blockGames, 3);

  const engine = { name: 'fake2', setLevel: (level) => levels.push(level), cancel() {} };
  const platform = {
    width: 390,
    height: 844,
    ctx: null,
    storage,
    now: () => 0,
    vibrate: () => {},
  };
  const restored = new App(platform, { engine });
  assert.equal(restored.blockGames, 0);
  assert.equal(restored.level, pending);
  assert.equal(levels.at(-1), pending);
});

test('placement 三局仍是一个 block：第 4 局开始才应用 placement 结果', () => {
  const storage = makeStorage();
  const levels = [];
  const engine = { name: 'fake', setLevel: (level) => levels.push(level), cancel() {} };
  const platform = { width: 390, height: 844, ctx: null, storage, now: () => 0, vibrate: () => {} };
  const app = new App(platform, { engine });
  assert.equal(app.level, 4);
  assert.equal(app.placementGames, 0);

  finishWin(app);
  finishWin(app);
  finishWin(app);

  assert.equal(app.placementGames, 3);
  assert.equal(app.blockGames, 3);
  assert.equal(app.level, 4);
  assert.deepEqual(levels, [4]);
  assert.ok(app.pendingLevel > 4);

  app._reset();
  assert.equal(levels.at(-1), app.level);
  assert.equal(app.blockGames, 0);
});

test('block 中途重启：active 不变，pending 和 blockGames 保留', () => {
  const { app, storage } = makeApp();
  finishWin(app);
  finishWin(app);
  const pending = app.pendingLevel;
  assert.equal(app.blockGames, 2);

  const engine = { name: 'fake', setLevel: () => {}, cancel() {} };
  const platform = { width: 390, height: 844, ctx: null, storage, now: () => 0, vibrate: () => {} };
  const restored = new App(platform, { engine });
  assert.equal(restored.level, 4);
  assert.equal(restored.pendingLevel, pending);
  assert.equal(restored.blockGames, 2);
});
