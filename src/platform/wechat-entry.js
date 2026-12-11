import { App } from '../app.js';
import { createWechatPlatform } from './wechat.js';
import { LocalEngine } from '../core/ai.js';
import { UciEngine } from '../core/uci-engine.js';
import { FallbackEngine } from '../core/engine.js';
import { HumanEngine } from '../core/human-engine.js';

/**
 * 微信 Worker 与浏览器 Worker 的差异：
 *  - 微信 Worker 用全局 worker.onMessage/postMessage；
 *  - 消息会被包成 { type, msg: { data } }；
 *  - 首条消息可能早于 Worker 接收队列就绪而丢失。
 * 因此这里做就绪握手（PING/READY），并等一拍再发 UCI。
 */
function createEngine(wxApi) {
  const hasEngine = typeof __STOCKFISH__ !== 'undefined' ? __STOCKFISH__ : false;
  if (!hasEngine || typeof wxApi.createWorker !== 'function') return new LocalEngine();

  try {
    const rawWorker = wxApi.createWorker('workers/index.js');

    let onWorkerMessage = null;
    let workerReady = false;
    let pingTimer = null;
    let markReady;
    let rejectReady;

    const ready = new Promise((resolve, reject) => {
      markReady = resolve;
      rejectReady = reject;
      setTimeout(() => {
        if (workerReady) return;
        if (pingTimer) clearInterval(pingTimer);
        reject(new Error('worker ready timeout'));
      }, 8000);
    });

    const finishReady = () => {
      if (workerReady) return;
      workerReady = true;
      if (pingTimer) clearInterval(pingTimer);
      markReady();
    };

    const normalize = (message) => {
      let value = message;
      for (let i = 0; i < 4; i += 1) {
        if (value && typeof value === 'object' && 'data' in value) value = value.data;
        else if (value && typeof value === 'object' && 'msg' in value) value = value.msg;
        else break;
      }
      return value;
    };

    rawWorker.onMessage((message) => {
      const payload = normalize(message);
      if (payload === 'WRAPPER_READY') {
        finishReady();
        return;
      }
      if (typeof payload === 'string' && payload.startsWith('WRAPPER_')) return;
      if (onWorkerMessage) onWorkerMessage(payload);
    });

    rawWorker.onError?.((error) => {
      if (pingTimer) clearInterval(pingTimer);
      rejectReady(error instanceof Error ? error : new Error(String(error)));
    });

    pingTimer = setInterval(() => {
      if (workerReady) return;
      try { rawWorker.postMessage('WRAPPER_PING'); } catch (e) { /* ignore */ }
    }, 250);

    const worker = {
      postMessage(message) {
        rawWorker.postMessage(message);
      },
      onMessage(callback) {
        onWorkerMessage = callback;
      },
      onError(callback) {
        rawWorker.onError?.(callback);
      },
      whenReady: ready,
      terminate() {
        if (pingTimer) clearInterval(pingTimer);
        rawWorker.terminate();
      },
    };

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
// 测试/调试钩子（微信小游戏不可见）。
if (typeof globalThis !== 'undefined') globalThis.__pureChess = app;
app.start();
