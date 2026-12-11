import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { LocalEngine, randomMove } from '../src/core/ai.js';

test('AI 从初始局面返回合法着法', async () => {
  const engine = new LocalEngine({ skill: 0.3, timeMs: 400 });
  const move = await engine.chooseMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.ok(move);
  const chess = new Chess();
  assert.ok(chess.move({ from: move.from, to: move.to, promotion: move.promotion }));
});

test('AI 会吃掉无保护的子', async () => {
  const engine = new LocalEngine({ skill: 0.9, timeMs: 600 });
  const fen = '4k3/8/8/8/r7/8/8/3QK3 w - - 0 1';
  const move = await engine.chooseMove(fen);
  assert.equal(move.from, 'd1');
  assert.equal(move.to, 'a4');
});

test('AI 在终局返回 null', async () => {
  const engine = new LocalEngine({ skill: 0.5, timeMs: 200 });
  assert.equal(await engine.chooseMove('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1'), null);
});

test('randomMove 始终合法', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  for (let i = 0; i < 20; i += 1) {
    const move = randomMove(fen);
    const chess = new Chess(fen);
    assert.ok(chess.move({ from: move.from, to: move.to, promotion: move.promotion }));
  }
});


test('本地引擎可随隐藏档位调整强度', () => {
  const engine = new LocalEngine();
  engine.setLevel(1);
  const weak = engine.skill;
  engine.setLevel(10);
  assert.ok(weak < engine.skill);
  assert.ok(engine.skill <= 0.85);
});
