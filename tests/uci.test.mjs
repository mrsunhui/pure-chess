import test from 'node:test';
import assert from 'node:assert/strict';
import { UciEngine } from '../src/core/uci-engine.js';

class FakeWorker {
  constructor() {
    this.listeners = [];
    this.sent = [];
    this.nextBest = 'e2e4';
  }

  addEventListener(type, callback) {
    if (type === 'message') this.listeners.push(callback);
  }

  postMessage(command) {
    this.sent.push(command);
    const emit = (data) => {
      for (const listener of this.listeners) listener({ data });
    };
    if (command === 'uci') queueMicrotask(() => emit('id name Fakefish\nuciok'));
    if (command === 'isready') queueMicrotask(() => emit('readyok'));
    if (command.startsWith('go ')) {
      queueMicrotask(() => emit(`info depth 1 score cp 12\nbestmove ${this.nextBest}`));
    }
  }

  terminate() {
    this.terminated = true;
  }
}

test('UCI 适配器完成握手、设置选项并返回着法', async () => {
  const worker = new FakeWorker();
  const engine = new UciEngine(worker, { options: { UCI_LimitStrength: true, UCI_Elo: 1200 } });
  const move = await engine.chooseMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { movetime: 120 });
  assert.deepEqual(move, { from: 'e2', to: 'e4', promotion: undefined });
  assert.ok(worker.sent.includes('uci'));
  assert.ok(worker.sent.includes('setoption name UCI_LimitStrength value true'));
  assert.ok(worker.sent.includes('setoption name UCI_Elo value 1200'));
  assert.ok(worker.sent.some((cmd) => cmd.startsWith('position fen ')));
  assert.ok(worker.sent.includes('go movetime 120'));
});

test('UCI 适配器处理 (none) 与升变着法', async () => {
  const worker = new FakeWorker();
  const engine = new UciEngine(worker, { movetime: 100 });
  worker.nextBest = '(none)';
  assert.equal(await engine.chooseMove('8/8/8/8/8/8/8/K6k w - - 0 1'), null);

  worker.nextBest = 'e7e8q';
  const move = await engine.chooseMove('8/4P3/8/8/8/8/8/K6k w - - 0 1');
  assert.deepEqual(move, { from: 'e7', to: 'e8', promotion: 'q' });
  engine.dispose();
  assert.equal(worker.terminated, true);
});


test('UCI 搜索支持固定 depth', async () => {
  const worker = new FakeWorker();
  const engine = new UciEngine(worker, { movetime: 1200 });
  await engine.search('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', {
    depth: 8,
    movetime: 1200,
  });
  assert.ok(worker.sent.includes('go depth 8 movetime 1200'));
});

class SlowWorker {
  constructor() {
    this.listeners = [];
    this.sent = [];
  }

  addEventListener(type, callback) {
    if (type === 'message') this.listeners.push(callback);
  }

  emit(data) {
    for (const listener of this.listeners) listener({ data });
  }

  postMessage(command) {
    this.sent.push(command);
    if (command === 'uci') queueMicrotask(() => this.emit('uciok'));
    if (command === 'isready') queueMicrotask(() => this.emit('readyok'));
    if (command.startsWith('go ')) {
      setTimeout(() => this.emit('info depth 8 score cp 20 pv e2e4'), 20);
      setTimeout(() => this.emit('bestmove e2e4'), 80);
    }
    if (command === 'stop') {
      setTimeout(() => this.emit('bestmove e2e4'), 0);
    }
  }

  terminate() {}
}

test('UCI 搜索可被 cancel，并发送 stop', async () => {
  const worker = new SlowWorker();
  const engine = new UciEngine(worker, { movetime: 1000 });
  const search = engine.search('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', {
    movetime: 1000,
    multipv: 1,
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  engine.cancel();
  const result = await search;
  assert.ok(worker.sent.includes('stop'));
  assert.equal(result.move.from, 'e2');
  engine.dispose();
});


class ErrorInitWorker {
  constructor() {
    this.listeners = [];
  }
  addEventListener(type, callback) {
    if (type === 'message') this.listeners.push(callback);
    if (type === 'error') this.errorListener = callback;
  }
  postMessage(command) {
    if (command === 'uci') queueMicrotask(() => this.errorListener?.(new Error('worker boom')));
  }
  terminate() {}
}

test('UCI 握手期间 Worker 报错会快速失败', async () => {
  const engine = new UciEngine(new ErrorInitWorker(), { initTimeout: 1000 });
  await assert.rejects(engine.init(), /worker boom/);
});
