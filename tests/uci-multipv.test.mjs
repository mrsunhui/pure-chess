import test from 'node:test';
import assert from 'node:assert/strict';
import { UciEngine } from '../src/core/uci-engine.js';

class MultiPvWorker {
  constructor() {
    this.listeners = [];
    this.sent = [];
  }

  addEventListener(type, callback) {
    if (type === 'message') this.listeners.push(callback);
  }

  postMessage(command) {
    this.sent.push(command);
    const emit = (data) => queueMicrotask(() => {
      for (const listener of this.listeners) listener({ data });
    });
    if (command === 'uci') emit('uciok');
    if (command === 'isready') emit('readyok');
    if (command.startsWith('go ')) {
      emit('info depth 8 seldepth 8 multipv 1 score cp 30 nodes 100 pv e2e4 e7e5');
      emit('info depth 8 seldepth 8 multipv 2 score cp 10 nodes 100 pv d2d4 d7d5');
      emit('info depth 8 seldepth 8 multipv 3 score mate 3 nodes 100 pv g1f3 g8f6');
      emit('bestmove e2e4');
    }
  }

  terminate() {}
}

test('MultiPV 搜索解析候选着法与评分', async () => {
  const worker = new MultiPvWorker();
  const engine = new UciEngine(worker, { movetime: 100 });
  const result = await engine.search('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', {
    movetime: 100,
    multipv: 3,
  });

  assert.equal(result.move.from, 'e2');
  assert.equal(result.move.to, 'e4');
  assert.equal(result.candidates.length, 3);
  assert.equal(result.candidates[0].score, 30);
  assert.equal(result.candidates[1].score, 10);
  assert.equal(result.candidates[2].mate, 3);
  assert.ok(result.candidates[2].score > 90000);
  assert.ok(worker.sent.includes('setoption name MultiPV value 3'));
});
