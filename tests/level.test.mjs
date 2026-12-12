import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acplToLevel,
  averageCpl,
  reliableAverageCpl,
  clampLevel,
  cplFromScores,
  outcomeFromResult,
  profileForLevel,
  skillForLevel,
  updateLevel,
  adjustCplForOpponent,
  winProbability,
  winProbLoss,
  placementTarget,
  finishPlacementLevel,
  constrainReviewLevel,
} from '../src/core/level.js';

test('level 边界与粗映射', () => {
  assert.equal(clampLevel(0), 1);
  assert.equal(clampLevel(11), 10);
  assert.equal(clampLevel(4.26), 4.3);
  assert.equal(acplToLevel(0), 10);
  assert.equal(acplToLevel(100), 6);
  assert.equal(acplToLevel(200), 4);
  assert.equal(acplToLevel(400), 1);
  assert.equal(acplToLevel(null), null);
  assert.equal(averageCpl([]), null);
  assert.equal(averageCpl([100, 100, 100]), 100);
  assert.ok(averageCpl([0, 0, 0, 0, 1000]) < 1000);
  assert.equal(reliableAverageCpl([100, 100]), null);
  assert.equal(reliableAverageCpl([100, 100, 100]), 100);
});

test('CPL 合并与胜负平滑', () => {
  assert.equal(cplFromScores(20, 300), 320);
  assert.equal(cplFromScores(-50, 100), 50);
  assert.equal(cplFromScores(20, -100), 0);
  assert.equal(cplFromScores(null, 100), null);

  // 胜负是主信号：没有 CPL 也要更新。
  assert.equal(updateLevel(4, { acpl: null, outcome: 'win' }), 4.2);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'loss' }), 3.8);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'draw' }), 4.0);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'win', placement: true }), 4.3);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'loss', placement: true }), 3.7);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'win', provisional: true }), 4.3);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'loss', provisional: true }), 3.7);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'draw', provisional: true }), 4.0);

  // CPL 只做有限修正，不压过胜负。
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'draw' }), 4.2);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'win' }), 4.4);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'loss' }), 4.0);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'draw', placement: true }), 4.3);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'win', placement: true }), 4.6);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'loss', placement: true }), 4.0);
  assert.ok(updateLevel(4, { acpl: 20, outcome: 'draw', placement: true })
    > updateLevel(4, { acpl: 200, outcome: 'draw', placement: true }));
});

test('placement 对称目标与结束校正', () => {
  assert.equal(placementTarget(4, 3, 0), 5.4);
  assert.equal(placementTarget(4, 1, 2), 3.6);
  assert.equal(placementTarget(4, 1, 1), 4.0);
  assert.equal(finishPlacementLevel(5.1, 4, 3, 0), 5.3);
  assert.equal(finishPlacementLevel(4.6, 4, 1, 2), 4.1);
  assert.equal(finishPlacementLevel(5.4, 4, 3, 0, 1), 5.4);
});

test('复盘修正不能反转胜负方向', () => {
  assert.equal(constrainReviewLevel(4.7, 4.4, 'loss'), 4.4);
  assert.equal(constrainReviewLevel(4.0, 4.4, 'loss'), 4.0);
  assert.equal(constrainReviewLevel(4.2, 4.5, 'win'), 4.5);
  assert.equal(constrainReviewLevel(4.9, 4.5, 'win'), 4.9);
  assert.equal(constrainReviewLevel(5.0, 4.5, 'draw'), 4.5);
});

test('胜率与胜率损失', () => {
  assert.equal(winProbability(0), 0.5);
  assert.ok(winProbability(200) > 0.5);
  assert.ok(winProbability(-200) < 0.5);
  assert.equal(winProbLoss(0, 0), 0);
  assert.ok(winProbLoss(200, 200) > 0);
  assert.equal(winProbLoss(null, 0), null);
});

test('对手强度修正把 CPL 折算回 level 4 基准', () => {
  assert.equal(adjustCplForOpponent(100, 4), 100);
  assert.ok(adjustCplForOpponent(100, 10) < 100);
  assert.ok(adjustCplForOpponent(100, 1) > 100);
  assert.equal(adjustCplForOpponent(null, 4), null);
});

test('档位参数与终局描述', () => {
  assert.equal(skillForLevel(1), 1);
  assert.equal(skillForLevel(4), 7);
  assert.equal(skillForLevel(8), 16);
  assert.equal(skillForLevel(10), 20);
  assert.equal(profileForLevel(4).multipv, 4);
  assert.ok(profileForLevel(1).maxLoss > profileForLevel(10).maxLoss);
  assert.equal(profileForLevel(1).depth, 2);
  assert.equal(profileForLevel(1).movetime, 200);
  assert.equal(profileForLevel(1).skill, 0);
  assert.equal(profileForLevel(2).depth, 3);
  assert.equal(profileForLevel(3).depth, 4);
  let prev = profileForLevel(1);
  for (let l = 1.1; l <= 10; l += 0.1) {
    const next = profileForLevel(Number(l.toFixed(1)));
    assert.ok(next.depth >= prev.depth, `depth not monotonic at ${l}`);
    assert.ok(next.movetime >= prev.movetime, `movetime not monotonic at ${l}`);
    assert.ok(next.skill >= prev.skill, `skill not monotonic at ${l}`);
    prev = next;
  }
  assert.equal(outcomeFromResult({ kind: 'checkmate', subtitle: '你获胜了' }), 'win');
  assert.equal(outcomeFromResult({ kind: 'checkmate', subtitle: '你输了' }), 'loss');
  assert.equal(outcomeFromResult({ kind: 'resign', subtitle: '你认输了' }), 'loss');
  assert.equal(outcomeFromResult({ kind: 'stalemate', subtitle: '逼和' }), 'draw');
});
