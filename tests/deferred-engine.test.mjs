import test from 'node:test';
import assert from 'node:assert/strict';
import { DeferredEngine } from '../src/core/deferred-engine.js';

const local = () => ({
  name: 'local',
  level: null,
  setLevel(value) { this.level = value; },
  chooseMove: async () => ({ from: 'e2', to: 'e4' }),
  analyzePosition: async () => null,
  dispose() {},
});

const stockfish = () => ({
  name: 'stockfish',
  lastEval: 42,
  level: null,
  setLevel(value) { this.level = value; },
  chooseMove: async () => ({ from: 'd2', to: 'd4' }),
  analyzePosition: async () => 24,
  dispose() {},
});

test('升级前用本地，升级后用 Stockfish，并继承档位', async () => {
  const fallback = local();
  const deferred = new DeferredEngine(fallback);
  deferred.setLevel(6);
  assert.equal(deferred.name, 'local');
  assert.deepEqual(await deferred.chooseMove('fen'), { from: 'e2', to: 'e4' });
  assert.equal(await deferred.analyzePosition('fen'), null);

  const sf = stockfish();
  assert.equal(await deferred.upgrade(async () => sf), true);
  assert.equal(deferred.name, 'stockfish');
  assert.equal(deferred.lastEval, 42);
  assert.equal(sf.level, 6);
  assert.deepEqual(await deferred.chooseMove('fen'), { from: 'd2', to: 'd4' });
  assert.equal(await deferred.analyzePosition('fen'), 24);
});

test('升级失败继续用本地', async () => {
  const deferred = new DeferredEngine(local());
  assert.equal(await deferred.upgrade(async () => { throw new Error('no worker'); }), false);
  assert.equal(deferred.name, 'local');
  assert.deepEqual(await deferred.chooseMove('fen'), { from: 'e2', to: 'e4' });
});
