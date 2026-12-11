import test from 'node:test';
import assert from 'node:assert/strict';
import { FallbackEngine } from '../src/core/engine.js';

test('主引擎成功时不调用兜底', async () => {
  let fallbackCalls = 0;
  const primary = { name: 'stockfish', chooseMove: async () => ({ from: 'e7', to: 'e5' }) };
  const fallback = { name: 'local', chooseMove: async () => { fallbackCalls += 1; return { from: 'c7', to: 'c5' }; } };
  const engine = new FallbackEngine(primary, fallback);
  assert.equal(engine.name, 'stockfish');
  assert.deepEqual(await engine.chooseMove('fen'), { from: 'e7', to: 'e5' });
  assert.equal(fallbackCalls, 0);
});

test('主引擎失败后永久切到兜底，不重复等待', async () => {
  let primaryCalls = 0;
  let fallbackCalls = 0;
  const primary = {
    name: 'stockfish',
    chooseMove: async () => { primaryCalls += 1; throw new Error('worker failed'); },
  };
  const fallback = {
    name: 'local',
    chooseMove: async () => { fallbackCalls += 1; return { from: 'g1', to: 'f3' }; },
  };
  const engine = new FallbackEngine(primary, fallback);
  assert.deepEqual(await engine.chooseMove('fen'), { from: 'g1', to: 'f3' });
  assert.equal(engine.name, 'local');
  assert.equal(engine.lastError.message, 'worker failed');
  assert.deepEqual(await engine.chooseMove('fen2'), { from: 'g1', to: 'f3' });
  assert.equal(primaryCalls, 1);
  assert.equal(fallbackCalls, 2);
});

test('主引擎失败时把对局上下文传给兜底', async () => {
  const seen = [];
  const primary = { name: 'stockfish', chooseMove: async () => { throw new Error('down'); } };
  const fallback = { name: 'local', chooseMove: async (fen, context) => { seen.push(context); return { from: 'a2', to: 'a3' }; } };
  const engine = new FallbackEngine(primary, fallback);
  await engine.chooseMove('fen', { ply: 3 });
  assert.deepEqual(seen[0], { ply: 3 });
});

test('主引擎返回空着法时兜底但不永久判死', async () => {
  const primary = { name: 'stockfish', chooseMove: async () => null };
  const fallback = { name: 'local', chooseMove: async () => ({ from: 'a2', to: 'a3' }) };
  const engine = new FallbackEngine(primary, fallback);
  assert.deepEqual(await engine.chooseMove('fen'), { from: 'a2', to: 'a3' });
  assert.equal(engine.name, 'stockfish');
  assert.equal(engine.lastError, null);
});
