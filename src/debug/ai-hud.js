/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/debug/ai-hud.js
 * ZH: 仅开发版使用的 AI 状态 HUD；体验版/正式版绝不加载。
 * EN: AI status HUD for the development build only; never loaded in trial/release.
 * Inputs / 输入: App instance.
 * Outputs / 输出: canvas HUD drawn after the normal frame.
 * Reuse / 复用: None: debug-only.
 */

/** 只在 debug bundle 中出现；发布包没有这个字符串。 / Only exists in the debug bundle. */
const AI_HUD_MARKER = 'AI HUD DEBUG ONLY';

/**
 * 微信环境守卫：
 * - develop：开发版，允许；
 * - trial：体验版，禁止；
 * - release：正式版，禁止；
 * - Web 没有 wx：仅用于本地截图/调试。
 * EN: Only develop allows the HUD. Web is allowed for local screenshots.
 */
export function hudAllowed(api = globalThis.wx) {
  try {
    const env = api?.getAccountInfoSync?.()?.miniProgram?.envVersion;
    if (env) return env === 'develop';
  } catch {
    /* ignore */
  }
  return true;
}

function findEngineNodes(root) {
  const nodes = [];
  const walk = (node, depth) => {
    if (!node || depth > 5 || nodes.includes(node)) return;
    nodes.push(node);
    if (node.active) walk(node.active, depth + 1);
    if (node.primary) walk(node.primary, depth + 1);
    if (node.engine) walk(node.engine, depth + 1);
  };
  walk(root, 0);
  return nodes;
}

function engineSnapshot(app) {
  const nodes = findEngineNodes(app.engine);
  const human = nodes.find((node) => node.profile && node.engine);
  const uci = nodes.find((node) => node.ready !== undefined);
  const fallback = nodes.find((node) => node.primaryAlive !== undefined);
  const deferred = nodes.find((node) => node.upgrading !== undefined);
  const profile = human?.profile;
  const candidates = uci?.candidates
    ? [...uci.candidates.values()].sort((a, b) => a.multipv - b.multipv)
    : [];

  let worker = 'local';
  if (uci?.ready) worker = 'ready';
  else if (deferred?.upgrading) worker = 'loading';
  else if (fallback && !fallback.primaryAlive) worker = 'fallback';
  else if (uci) worker = 'waiting';

  return {
    name: app.engine?.name || 'unknown',
    worker,
    profile,
    eval: human?.lastEval ?? candidates[0]?.score ?? null,
    candidates: candidates.length,
    error: fallback?.lastError || null,
  };
}

function colorFor(worker) {
  if (worker === 'ready') return '#4E7A5B';
  if (worker === 'loading' || worker === 'waiting') return '#9A7432';
  if (worker === 'fallback') return '#A64A3E';
  return '#7B746A';
}

function drawHud(ctx, app, now) {
  const snap = engineSnapshot(app);
  const layout = app.layout;
  if (!layout || !ctx) return;
  const compact = layout.width < 360;
  const x = 10;
  const y = (layout.safeTop || 0) + 10;
  const w = compact ? 190 : 204;
  const h = compact ? 116 : 124;
  const pad = 9;
  const ink = '#2A2723';
  const soft = 'rgba(42,39,35,.62)';

  ctx.save();
  ctx.fillStyle = 'rgba(245,239,229,.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(42,39,35,.20)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = 'rgba(176,138,74,.70)';
  ctx.fillRect(x, y, 2, h);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = soft;
  ctx.font = '600 8px Menlo, monospace';
  ctx.fillText(AI_HUD_MARKER, x + pad, y + 12);

  ctx.beginPath();
  ctx.fillStyle = colorFor(snap.worker);
  ctx.arc(x + pad + 4, y + 27, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = ink;
  ctx.font = '600 10px Menlo, monospace';
  ctx.fillText(`engine ${snap.name}`, x + pad + 12, y + 27);

  const lines = [
    `worker ${snap.worker}`,
    `level  ${Number(app.level).toFixed(1)} → ${Number(app.pendingLevel).toFixed(1)}  B${app.blockGames}/3`,
    `turn   ${String(app.match?.turn || '-').toUpperCase()}  P${app.match?.plyCount ?? 0}  ${app.thinking ? 'think' : 'idle'}`,
    `step   ${Number(app.__aiHudMs || 0)}ms`,
    snap.profile
      ? `prof   D${snap.profile.depth} T${snap.profile.movetime} S${snap.profile.skill} M${snap.profile.multipv}`
      : 'prof   local fallback',
    `eval   ${Number.isFinite(snap.eval) ? (snap.eval > 0 ? '+' : '') + snap.eval : 'n/a'}${snap.candidates ? ` · ${snap.candidates}c` : ''}`,
    snap.error ? 'error  engine fallback' : 'error  none',
  ];
  ctx.font = '9px Menlo, "PingFang SC", monospace';
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillStyle = i === lines.length - 1 && snap.error ? '#A64A3E' : ink;
    ctx.fillText(lines[i], x + pad, y + 44 + i * 11);
  }
  ctx.restore();
}

/**
 * 安装 HUD。体验版/正式版直接返回 null，连绘制钩子都不会挂。
 * EN: Install the HUD; trial/release return null before touching the App.
 */
export function installAiHud(app) {
  if (!app || app.__aiHudInstalled) return null;
  if (!hudAllowed()) return null;
  app.__aiHudInstalled = true;

  const originalDraw = app._draw.bind(app);
  app._draw = function debugDraw(...args) {
    originalDraw(...args);
    try {
      drawHud(app.ctx, app, app.platform.now());
    } catch {
      /* HUD 不能影响正常渲染 / HUD must never affect normal rendering */
    }
  };

  const originalRunAi = app._runAi.bind(app);
  app._runAi = async function debugRunAi(...args) {
    const started = app.platform.now();
    try {
      return await originalRunAi(...args);
    } finally {
      app.__aiHudMs = Math.round(app.platform.now() - started);
      app.__aiHudAt = app.platform.now();
    }
  };

  return () => {
    app._draw = originalDraw;
    app._runAi = originalRunAi;
    app.__aiHudInstalled = false;
  };
}
