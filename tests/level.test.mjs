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

  assert.equal(updateLevel(4, { acpl: 100, outcome: 'draw' }), 4.9);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'win' }), 5.1);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'loss' }), 4.8);
  assert.equal(updateLevel(4, { acpl: null, outcome: 'win' }), 4.2);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'draw', placement: true }), 5.5);
  assert.equal(updateLevel(4, { acpl: 100, outcome: 'win', placement: true }), 5.7);
  assert.ok(updateLevel(4, { acpl: 20, outcome: 'draw', placement: true })
    > updateLevel(4, { acpl: 20, outcome: 'draw' }));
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
  assert.equal(outcomeFromResult({ kind: 'checkmate', subtitle: '你获胜了' }), 'win');
  assert.equal(outcomeFromResult({ kind: 'checkmate', subtitle: '你输了' }), 'loss');
  assert.equal(outcomeFromResult({ kind: 'stalemate', subtitle: '逼和' }), 'draw');
});
