import { App } from '../app.js';
import { createWechatPlatform } from './wechat.js';
import { LocalEngine } from '../core/ai.js';
import { UciEngine } from '../core/uci-engine.js';
import { FallbackEngine } from '../core/engine.js';
import { HumanEngine } from '../core/human-engine.js';

function createEngine(wxApi) {
  // 构建时由 scripts/build-wechat.mjs 注入；引擎文件不存在时为 false。
  const hasEngine = typeof __STOCKFISH__ !== 'undefined' ? __STOCKFISH__ : false;
  if (!hasEngine || typeof wxApi.createWorker !== 'function') return new LocalEngine();
  try {
    const worker = wxApi.createWorker('workers/stockfish.js');
    // 不要下发 Threads：这个 asm.js 构建会卡住握手。
    const uci = new UciEngine(worker, {
      movetime: 700,
      initTimeout: 12000,
      options: { Hash: 16 },
    });
    uci.warmup();
    return new FallbackEngine(new HumanEngine(uci), new LocalEngine());
  } catch {
    return new LocalEngine();
  }
}

const platform = createWechatPlatform();
const app = new App(platform, { engine: createEngine(wx) });
// 开发者工具/真机调试钩子；不参与游戏逻辑。
if (typeof globalThis !== 'undefined') globalThis.__pureChess = app;
app.start();
