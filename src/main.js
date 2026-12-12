/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/main.js
 * ZH: Web 入口：创建 Canvas 平台、引擎与 App。
 * EN: Web entry: create the canvas platform, engine, and App.
 * Inputs / 输入: DOM, web platform, UCI worker.
 * Outputs / 输出: 启动 Web 版应用。
 * Reuse / 复用: Low: Web bootstrap only.
 */

import './styles.css';
import { App } from './app.js';
import { createWebPlatform } from './platform/web.js';
import { LocalEngine } from './core/ai.js';
import { UciEngine } from './core/uci-engine.js';
import { FallbackEngine } from './core/engine.js';
import { HumanEngine } from './core/human-engine.js';

const params = new URLSearchParams(window.location.search);
const canvas = document.getElementById('board');
const platform = createWebPlatform(canvas);

const requested = params.get('engine');
const hasEngine = typeof __STOCKFISH__ !== 'undefined' ? __STOCKFISH__ : false;
const useStockfish = requested === 'stockfish'
  ? hasEngine
  : requested !== 'local' && hasEngine;

let engine = new LocalEngine();
if (useStockfish) {
  // 默认使用 Stockfish；?engine=local 可强制回到本地陪练，&movetime 仅开发用。
  try {
    const movetime = Math.max(100, Math.min(3000, Number.parseInt(params.get('movetime') || '700', 10) || 700));
    const workerUrl = new URL('engine/stockfish.js', window.location.href).href;
    const worker = new Worker(workerUrl);
    // 注意：这个 asm.js 构建收到 setoption Threads 会卡住握手；不要下发 Threads。
    const uci = new UciEngine(worker, {
      movetime,
      initTimeout: 10000,
      options: { Hash: 8 },
    });
    uci.warmup();
    const human = new HumanEngine(uci);
    human.profile.movetime = movetime;
    engine = new FallbackEngine(human, new LocalEngine());
  } catch {
    // Worker/CSP/资源缺失时直接退回本地陪练，不能让首屏白屏。
    engine = new LocalEngine();
  }
}

const app = new App(platform, { engine });
window.__pureChess = app;
app.start();

// Canvas 首帧可能早于 Web Font 加载完成；字体就绪后主动重绘一次。
if (document.fonts?.load) {
  Promise.all([
    document.fonts.load('900 36px "PureChess Display"'),
    document.fonts.load('500 16px "PureChess Action"'),
  ])
    .then(() => { app.dirty = true; })
    .catch(() => {});
}
