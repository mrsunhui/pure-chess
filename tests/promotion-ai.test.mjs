import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../src/core/match.js';
import { chooseAiPromotion } from '../src/core/promotion.js';

test('升后逼和时 AI 改升车', () => {
  const fen = '8/1P6/k7/8/K7/8/8/8 w - - 0 1';
  assert.equal(chooseAiPromotion(fen, 'b7', 'b8'), 'r');
  assert.equal(chooseAiPromotion('8/8/8/7k/8/7K/6p1/8 b - - 0 1', 'g2', 'g1'), 'r');
});

test('普通升变仍升后', () => {
  const fen = '4k3/8/8/8/8/8/1p6/4K3 b - - 0 1';
  assert.equal(chooseAiPromotion(fen, 'b2', 'b1'), 'q');
});

test('applyAiMove 会使用升变策略', () => {
  const match = new Match('8/8/8/7k/8/7K/6p1/8 b - - 0 1');
  const result = match.applyAiMove({ from: 'g2', to: 'g1' });
  assert.equal(result.move.promotion, 'r');
  assert.equal(match.chess.isStalemate(), false);
});
