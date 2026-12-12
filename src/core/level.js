/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/core/level.js
 * ZH: 隐藏难度与局末自适应：placement、CPL 修正、复盘约束。
 * EN: Hidden level and post-game adaptation: placement, CPL correction, review constraints.
 * Inputs / 输入: Pure functions; no external dependencies.
 * Outputs / 输出: level 更新、CPL 换算、Stockfish profile。
 * Reuse / 复用: Highest: pure, portable, testable.
 */

/**
 * 隐藏水平档位。
 *
 * 用户永远看不到数字。系统只记一个 1–10 的 level，用来决定：
 *  - Stockfish 的 Skill Level；
 *  - 人类失误层的温度/允许损失；
 *  - 开局库使用概率（目前只在 AI 第一手用）。
 *
 * 每局结束更新一次，局中不调。CPL 只是估计值，不追求真 Elo。
 */

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 10;
export const INITIAL_LEVEL = 4;
export const PLACEMENT_GAMES = 3;
export const PROVISIONAL_GAMES = 8;
export const CPL_REFERENCE_LEVEL = 4;
export const MIN_CPL_SAMPLES = 3;

// EN: Clamp and round a level to 0.1 within 1–10.
export function clampLevel(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return INITIAL_LEVEL;
  return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.round(n * 10) / 10));
}

/**
 * 对手强度修正：CPL 是在“当前 AI 档位”下测的，强 AI 会让玩家显得更差。
 * 折算回 level 4 基准，避免档位越高 → CPL 越高 → 档位更高的反馈。
 * 系数是启发式（3.5%/档，夹在 0.8–1.12），真人校准后应重标。
 * EN: Adjust CPL so a stronger opponent is not penalized as much.
 */
export function adjustCplForOpponent(acpl, opponentLevel, reference = CPL_REFERENCE_LEVEL) {
  if (!Number.isFinite(acpl) || acpl < 0) return null;
  const delta = clampLevel(opponentLevel) - clampLevel(reference);
  const factor = Math.max(0.8, Math.min(1.12, 1 - delta * 0.035));
  return Math.max(0, Math.min(1000, acpl * factor));
}

/** 平均每步 centipawn loss → 观察到的水平档位（粗表，待真人校准）。 */
// EN: Map average centipawn loss to a coarse 1–10 level.
export function acplToLevel(acpl) {
  if (!Number.isFinite(acpl) || acpl < 0) return null;
  if (acpl <= 20) return 10;
  if (acpl <= 35) return 9;
  if (acpl <= 55) return 8;
  if (acpl <= 80) return 7;
  if (acpl <= 110) return 6;
  if (acpl <= 150) return 5;
  if (acpl <= 200) return 4;
  if (acpl <= 270) return 3;
  if (acpl <= 380) return 2;
  return 1;
}

/**
 * 复盘修正不能反转本局胜负方向：
 * 胜局只能持平或继续上升，负局只能持平或继续下降，和局不调整。
 * EN: Keep a review-driven level aligned with the game outcome.
 */
export function constrainReviewLevel(candidate, levelAtEnd, outcome) {
  const end = clampLevel(levelAtEnd);
  const next = clampLevel(candidate);
  if (outcome === 'win') return Math.max(next, end);
  if (outcome === 'loss') return Math.min(next, end);
  return end;
}

/** Placement 3 局后的对称目标：每胜 +0.45，每负 −0.45。 */
// EN: Target level after placement from wins and losses.
export function placementTarget(startLevel, wins = 0, losses = 0) {
  return clampLevel(clampLevel(startLevel) + (wins - losses) * 0.45);
}

/** 3 局结束后把当前档位向对称目标收 75%，消除先赢后输的顺序偏差。 */
// EN: Converge the placement level toward its target.
export function finishPlacementLevel(level, startLevel, wins = 0, losses = 0, strength = 0.5) {
  const current = clampLevel(level);
  const target = placementTarget(startLevel, wins, losses);
  return clampLevel(current + (target - current) * Math.max(0, Math.min(1, strength)));
}

/** 1–10 → Stockfish Skill Level 0–20。 */
// EN: Map the hidden level to Stockfish Skill Level 0–20.
export function skillForLevel(level) {
  const l = clampLevel(level);
  return Math.max(1, Math.min(20, Math.round(1 + ((l - 1) * 19) / 9)));
}

/**
 * 自适应对手的结果优先更新。
 *
 * 胜负是主信号：快棋没有可靠 CPL 时也必须能快速响应。
 * CPL 只做有上限的修正，不能再单独把档位撑住。
 * 前 3 局是 placement：步长更大，但仍设单局上限。
 * EN: Update the hidden level after one game.
 */
export function updateLevel(level, { acpl = null, outcome = 'draw', placement = false, provisional = false } = {}) {
  const current = clampLevel(level);
  // 初始 8 局（含 placement）用更大的 K，让 4.0 更快接近 2.x/6.x；
  // 第 9 局开始回到常规步长，避免均衡附近来回跳。
  const base = placement ? 0.3 : provisional ? 0.3 : 0.2;
  let delta = 0;
  if (outcome === 'win') delta += base;
  else if (outcome === 'loss') delta -= base;

  if (Number.isFinite(acpl)) {
    const observed = acplToLevel(acpl);
    if (observed != null) {
      const factor = placement ? 0.15 : 0.08;
      const limit = placement ? 0.3 : 0.15;
      const correction = (observed - current) * factor;
      delta += Math.max(-limit, Math.min(limit, correction));
    }
  }

  const cap = placement ? 0.6 : provisional ? 0.4 : 0.35;
  delta = Math.max(-cap, Math.min(cap, delta));
  return clampLevel(current + delta);
}

/** 把终局描述转成 win/loss/draw（从用户视角）。 */
// EN: Convert a terminal result into win/loss/draw.
export function outcomeFromResult(result) {
  if (!result) return 'draw';
  if (result.kind === 'resign') return 'loss';
  if (result.kind === 'checkmate') {
    return result.subtitle === '你获胜了' ? 'win' : 'loss';
  }
  return 'draw';
}

/**
 * CPL：beforeUser 是用户走子前、从用户视角的评分；
 * afterAi 是用户走子后、从 AI 视角的评分。
 * 用户走子后的评分 = -afterAi，所以 CPL = beforeUser - (-afterAi)。
 * EN: Compute CPL from the user and AI evaluations.
 */
export function cplFromScores(beforeUser, afterAi) {
  if (!Number.isFinite(beforeUser) || !Number.isFinite(afterAi)) return null;
  return Math.max(0, Math.min(1000, beforeUser + afterAi));
}

/** 抗噪的平均 CPL：样本足够时去掉首尾 10%。 */
// EN: Average valid CPL samples.
export function averageCpl(samples) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const sorted = samples.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const trim = sorted.length >= 6 ? Math.floor(sorted.length * 0.1) : 0;
  const kept = sorted.slice(trim, sorted.length - trim);
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}

/** 样本太少时不要把噪声当成档位信号。 */
// EN: Require a minimum number of CPL samples.
export function reliableAverageCpl(samples, min = MIN_CPL_SAMPLES) {
  if (!Array.isArray(samples)) return null;
  const count = samples.filter(Number.isFinite).length;
  if (count < Math.max(1, min)) return null;
  return averageCpl(samples);
}


/** cp（行棋方视角）→ 胜率。只用于复盘质量，不是 Elo。 */
// EN: Logistic win probability from centipawns.
export function winProbability(cp) {
  if (!Number.isFinite(cp)) return null;
  const clamped = Math.max(-1200, Math.min(1200, cp));
  return 1 / (1 + 10 ** (-clamped / 400));
}

/**
 * 一步棋的胜率损失：走子前是玩家视角，走子后是 AI 视角。
 * 返回 0–1；越大表示这步越差。
 * EN: Difference in win probability before and after a move.
 */
export function winProbLoss(beforeUser, afterAi) {
  if (!Number.isFinite(beforeUser) || !Number.isFinite(afterAi)) return null;
  const before = winProbability(beforeUser);
  const after = winProbability(-afterAi);
  if (before == null || after == null) return null;
  return Math.max(0, Math.min(1, before - after));
}

/**
 * 给 HumanEngine 用的档位参数。
 *
 * 1–3 档单独定义，避免 Stockfish 在 depth 4 仍然能靠战术碾压初学者；
 * 4 档以上继续按 level 连续缩放。
 */
const LOW_ANCHORS = [
  { level: 1, depth: 2, movetime: 200, skill: 0 },
  { level: 2, depth: 3, movetime: 300, skill: 1 },
  { level: 3, depth: 4, movetime: 400, skill: 3 },
  { level: 4, depth: 5, movetime: 600, skill: 7 },
];

function interpolateLow(l) {
  if (l <= 1) return LOW_ANCHORS[0];
  if (l >= 4) return LOW_ANCHORS[3];
  const lower = LOW_ANCHORS[Math.floor(l) - 1];
  const upper = LOW_ANCHORS[Math.floor(l)];
  const t = l - lower.level;
  return {
    depth: Math.round(lower.depth + (upper.depth - lower.depth) * t),
    movetime: Math.round(lower.movetime + (upper.movetime - lower.movetime) * t),
    skill: Math.round(lower.skill + (upper.skill - lower.skill) * t),
  };
}

// EN: Build the Stockfish/HumanEngine profile for a level.
export function profileForLevel(level) {
  const l = clampLevel(level);
  const weakness = 10 - l;
  // 1–4 档在锚点之间连续插值，避免 1.9 比 1.0 还强。
  const low = l < 4 ? interpolateLow(l) : null;
  return {
    level: l,
    skill: low ? low.skill : skillForLevel(l),
    // 低档不再和 10 档用同样的搜索强度；否则“变简单”只剩随机失误。
    depth: low ? low.depth : 4 + Math.round(((l - 1) * 4) / 9),
    movetime: low ? low.movetime : 300 + (l - 1) * 100,
    analyzeMs: 1200,
    multipv: 4,
    temperature: low ? 10 + weakness * 11 : 10 + weakness * 9,
    maxLoss: low ? 24 + weakness * 32 : 24 + weakness * 28,
    blunderChance: weakness * (low ? 0.018 : 0.012),
  };
}
