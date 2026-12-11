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
  const movetime = Math.max(100, Math.min(3000, Number.parseInt(params.get('movetime') || '700', 10) || 700));
  const workerUrl = new URL('engine/stockfish.js', window.location.href).href;
  const worker = new Worker(workerUrl);
  // 注意：这个 asm.js 构建收到 setoption Threads 会卡住握手；不要下发 Threads。
  const uci = new UciEngine(worker, {
    movetime,
    initTimeout: 10000,
    options: { Hash: 16 },
  });
  uci.warmup();
  const human = new HumanEngine(uci);
  human.profile.movetime = movetime;
  engine = new FallbackEngine(human, new LocalEngine());
}

const app = new App(platform, { engine });
window.__pureChess = app;
app.start();
