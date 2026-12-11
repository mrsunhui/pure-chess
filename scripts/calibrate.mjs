#!/usr/bin/env node
/**
 * M4 离线压力测试（不是真人校准）。
 *
 * 用一个可控的“虚拟玩家”模型检查隐藏档位更新是否会收敛：
 *  - 真水平 1–10；
 *  - ACPL 随真水平变化，并受对手强度影响 + 对数噪声；
 *  - 胜负由真水平与当前 AI 档位的差决定；
 *  - 每局结束用 updateLevel 更新。
 *
 * 输出 3/5/10 局后的偏差与命中率，用来发现“收敛太慢/过冲”这类算法问题。
 */
import { acplToLevel, clampLevel, updateLevel } from '../src/core/level.js';

const TRUE_ACPL = {
  1: 430, 2: 320, 3: 235, 4: 175, 5: 130,
  6: 95, 7: 68, 8: 45, 9: 28, 10: 15,
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rng) {
  const u = Math.max(1e-9, rng());
  const v = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function simulateGame(trueLevel, aiLevel, rng) {
  const base = TRUE_ACPL[trueLevel];
  const opponentEffect = 1 + 0.1 * (aiLevel - trueLevel);
  const noisy = base * opponentEffect * Math.exp(0.38 * normal(rng));
  const acpl = Math.max(5, Math.min(1000, noisy));

  const edge = (trueLevel - aiLevel) * 0.08 + 0.02;
  const pWin = Math.max(0.08, Math.min(0.88, 0.5 + edge));
  const pDraw = 0.12;
  const roll = rng();
  const outcome = roll < pWin ? 'win' : roll < pWin + pDraw ? 'draw' : 'loss';
  return { acpl, outcome };
}

function runVariant(label, updateFn, trials = 3000) {
  const rows = [];
  for (let trueLevel = 1; trueLevel <= 10; trueLevel += 1) {
    let sum3 = 0, sum5 = 0, sum10 = 0;
    let hit3 = 0, hit5 = 0, hit10 = 0;
    for (let t = 0; t < trials; t += 1) {
      const rng = mulberry32(trueLevel * 100000 + t * 7919 + 17);
      let level = 4;
      for (let game = 1; game <= 10; game += 1) {
        const sample = simulateGame(trueLevel, level, rng);
        level = updateFn(level, sample);
        if (game === 3) {
          sum3 += level;
          if (Math.abs(level - trueLevel) <= 1) hit3 += 1;
        }
        if (game === 5) {
          sum5 += level;
          if (Math.abs(level - trueLevel) <= 1) hit5 += 1;
        }
        if (game === 10) {
          sum10 += level;
          if (Math.abs(level - trueLevel) <= 1) hit10 += 1;
        }
      }
    }
    rows.push({
      trueLevel,
      after3: (sum3 / trials).toFixed(1),
      after5: (sum5 / trials).toFixed(1),
      after10: (sum10 / trials).toFixed(1),
      hit3: `${Math.round(100 * hit3 / trials)}%`,
      hit5: `${Math.round(100 * hit5 / trials)}%`,
      hit10: `${Math.round(100 * hit10 / trials)}%`,
    });
  }
  console.log(`\n=== ${label} ===`);
  console.table(rows);
}

const variants = {
  'current 0.7/0.3 ±0.2': (level, sample) => updateLevel(level, sample),
  '0.6/0.4 ±0.15': (level, { acpl, outcome }) => {
    const observed = acplToLevel(acpl);
    let next = observed == null ? level : level * 0.6 + observed * 0.4;
    if (outcome === 'win') next += 0.15;
    else if (outcome === 'loss') next -= 0.15;
    return clampLevel(next);
  },
  '0.55/0.45 ±0.15': (level, { acpl, outcome }) => {
    const observed = acplToLevel(acpl);
    let next = observed == null ? level : level * 0.55 + observed * 0.45;
    if (outcome === 'win') next += 0.15;
    else if (outcome === 'loss') next -= 0.15;
    return clampLevel(next);
  },
  '0.6/0.4 ±0.15 cap1.2': (level, { acpl, outcome }) => {
    const observed = acplToLevel(acpl);
    let target = observed == null ? level : level * 0.6 + observed * 0.4;
    if (outcome === 'win') target += 0.15;
    else if (outcome === 'loss') target -= 0.15;
    const delta = Math.max(-1.2, Math.min(1.2, target - level));
    return clampLevel(level + delta);
  },
  '0.55/0.45 ±0.15 cap1.2': (level, { acpl, outcome }) => {
    const observed = acplToLevel(acpl);
    let target = observed == null ? level : level * 0.55 + observed * 0.45;
    if (outcome === 'win') target += 0.15;
    else if (outcome === 'loss') target -= 0.15;
    const delta = Math.max(-1.2, Math.min(1.2, target - level));
    return clampLevel(level + delta);
  },
  '0.5/0.5 ±0.1': (level, { acpl, outcome }) => {
    const observed = acplToLevel(acpl);
    let next = observed == null ? level : level * 0.5 + observed * 0.5;
    if (outcome === 'win') next += 0.1;
    else if (outcome === 'loss') next -= 0.1;
    return clampLevel(next);
  },
};

for (const [label, updateFn] of Object.entries(variants)) runVariant(label, updateFn, 2000);
