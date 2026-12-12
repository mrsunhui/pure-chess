import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampLevel,
  updateLevel,
  placementTarget,
  finishPlacementLevel,
  constrainReviewLevel,
  winProbLoss,
  reliableAverageCpl,
} from '../src/core/level.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const OUTCOMES = ['win', 'loss', 'draw'];

test('updateLevel 随机输入保持范围、单局上限和合法精度', () => {
  const random = rng(0x5eed1234);
  for (let i = 0; i < 20000; i += 1) {
    const level = 1 + random() * 9;
    const placement = random() < 0.4;
    const outcome = OUTCOMES[Math.floor(random() * OUTCOMES.length)];
    const acpl = random() < 0.3 ? null : random() * 1000;
    const before = clampLevel(level);
    const next = updateLevel(before, { acpl, outcome, placement });
    assert.ok(Number.isFinite(next));
    assert.ok(next >= 1 && next <= 10);
    assert.equal(next, Math.round(next * 10) / 10);
    const cap = placement ? 0.6 : 0.35;
    assert.ok(Math.abs(next - before) <= cap + 0.051, `step ${next - before} > ${cap}`);
  }
});

test('constrainReviewLevel 永远不反转胜负方向', () => {
  const random = rng(0xabc123);
  for (let i = 0; i < 20000; i += 1) {
    const candidate = 1 + random() * 9;
    const end = 1 + random() * 9;
    const outcome = OUTCOMES[Math.floor(random() * OUTCOMES.length)];
    const next = constrainReviewLevel(candidate, end, outcome);
    const e = clampLevel(end);
    assert.ok(next >= 1 && next <= 10);
    if (outcome === 'win') assert.ok(next >= e);
    else if (outcome === 'loss') assert.ok(next <= e);
    else assert.equal(next, e);
  }
});

test('placement 目标与结束校正保持对称', () => {
  const random = rng(0x777);
  for (let i = 0; i < 5000; i += 1) {
    const start = 1 + random() * 9;
    const wins = Math.floor(random() * 4);
    const losses = Math.floor(random() * 4);
    const target = placementTarget(start, wins, losses);
    assert.ok(target >= 1 && target <= 10);
    const current = 1 + random() * 9;
    assert.equal(finishPlacementLevel(current, start, wins, losses, 1), target);
    assert.equal(finishPlacementLevel(current, start, wins, losses, 0), clampLevel(current));
  }
});

test('winProbLoss 永远在 0–1，可靠样本不足返回 null', () => {
  const random = rng(0x999);
  for (let i = 0; i < 20000; i += 1) {
    const before = (random() - 0.5) * 4000;
    const after = (random() - 0.5) * 4000;
    const loss = winProbLoss(before, after);
    assert.ok(Number.isFinite(loss));
    assert.ok(loss >= 0 && loss <= 1);
  }
  assert.equal(reliableAverageCpl([1, 2]), null);
  assert.ok(Number.isFinite(reliableAverageCpl([1, 2, 3])));
});
