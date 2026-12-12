import test from 'node:test';
import assert from 'node:assert/strict';
import { HumanEngine } from '../src/core/human-engine.js';

class FakeEngine {
  constructor(candidates) {
    this.name = 'stockfish';
    this.candidates = candidates;
    this.options = {};
    this.searches = 0;
    this.lastSearchOptions = null;
  }

  setOption(name, value) {
    this.options[name] = value;
  }

  async search(_fen, options) {
    this.searches += 1;
    this.lastSearchOptions = options;
    return {
      move: this.candidates[0],
      candidates: this.candidates,
    };
  }

  dispose() {}
}

const BEST = { from: 'e2', to: 'e4', promotion: undefined, score: 100, multipv: 1, uci: 'e2e4' };
const SECOND = { from: 'd2', to: 'd4', promotion: undefined, score: 0, multipv: 2, uci: 'd2d4' };
const THIRD = { from: 'a2', to: 'a3', promotion: undefined, score: -100, multipv: 3, uci: 'a2a3' };

test('高档位偏向最优着法', async () => {
  const engine = new FakeEngine([BEST, SECOND]);
  const human = new HumanEngine(engine, { level: 10, rng: () => 0.01 });
  const move = await human.chooseMove('fen');
  assert.deepEqual(move, { from: 'e2', to: 'e4', promotion: undefined });
  assert.equal(human.lastEval, 100);
  assert.equal(engine.options['Skill Level'], 20);
  assert.equal(engine.options.MultiPV, 4);
  assert.equal(engine.lastSearchOptions.depth, human.profile.depth);
  assert.equal(engine.lastSearchOptions.movetime, human.profile.movetime);
});

test('低档位会选到次优着法', async () => {
  const engine = new FakeEngine([BEST, SECOND, THIRD]);
  const human = new HumanEngine(engine, { level: 1, rng: () => 0.99 });
  const move = await human.chooseMove('fen');
  assert.notEqual(move.from, 'e2');
  assert.equal(human.lastEval, 100);
});

test('AI 第一手使用开局库，不调用搜索', async () => {
  const engine = new FakeEngine([BEST]);
  const human = new HumanEngine(engine, { level: 4, rng: () => 0 });
  const move = await human.chooseMove(
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    { ply: 1, lastMove: { from: 'e2', to: 'e4' } },
  );
  assert.deepEqual(move, { from: 'e7', to: 'e5', promotion: undefined });
  assert.equal(human.lastEval, null);
  assert.equal(engine.searches, 0);
});

test('setDepth 会同时影响 AI 搜索和 CPL 分析', async () => {
  const engine = new FakeEngine([BEST]);
  const human = new HumanEngine(engine, { level: 4 });
  human.setDepth(6);
  await human.chooseMove('fen');
  assert.equal(engine.lastSearchOptions.depth, Math.min(5, 6));
  human.setLevel(7);
  assert.equal(human.profile.depth, 6);
  human.setDepth(9);
  await human.analyzePosition('fen');
  assert.equal(engine.lastSearchOptions.depth, human.profile.depth);
});

test('setLevel 会更新 Stockfish Skill Level', () => {
  const engine = new FakeEngine([BEST]);
  const human = new HumanEngine(engine, { level: 4 });
  human.setLevel(8);
  assert.equal(engine.options['Skill Level'], 16);
  assert.equal(human.profile.level, 8);
});


test('AI 第二手使用线路库', async () => {
  const engine = new FakeEngine([BEST]);
  const human = new HumanEngine(engine, { level: 4, rng: () => 0 });
  const move = await human.chooseMove(
    'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
    { ply: 3, history: ['e4', 'e5', 'Nf3'] },
  );
  assert.deepEqual(move, { from: 'b8', to: 'c6', promotion: undefined });
  assert.equal(engine.searches, 0);
});


test('AI 第一手对 Nf3 / Nc3 也使用开局库', async () => {
  const engine = new FakeEngine([BEST]);
  const human = new HumanEngine(engine, { level: 4, rng: () => 0 });
  const nf3 = await human.chooseMove(
    'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1',
    { ply: 1, lastMove: { from: 'g1', to: 'f3' } },
  );
  assert.deepEqual(nf3, { from: 'd7', to: 'd5', promotion: undefined });
  assert.equal(engine.searches, 0);

  const nc3 = await human.chooseMove(
    'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq - 1 1',
    { ply: 1, lastMove: { from: 'b1', to: 'c3' } },
  );
  assert.deepEqual(nc3, { from: 'd7', to: 'd5', promotion: undefined });
  assert.equal(engine.searches, 0);
});
