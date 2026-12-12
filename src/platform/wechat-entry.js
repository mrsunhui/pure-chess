/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/platform/wechat-entry.js
 * ZH: 微信小游戏入口：Worker 包装、引擎预下载、分包与启动。
 * EN: WeChat mini-game entry: worker wrapper, engine preload, subpackage, startup.
 * Inputs / 输入: wx APIs, Stockfish worker.
 * Outputs / 输出: App startup and engine factory.
 * Reuse / 复用: Low: WeChat-specific.
 */

import { App } from '../app.js';
import { createWechatPlatform } from './wechat.js';
import { LocalEngine } from '../core/ai.js';
import { UciEngine } from '../core/uci-engine.js';
import { FallbackEngine } from '../core/engine.js';
import { HumanEngine } from '../core/human-engine.js';
import { FONT } from '../render/theme.js';
import { DeferredEngine } from '../core/deferred-engine.js';

/**
 * 微信 Worker 与浏览器 Worker 的差异：
 *  - 微信 Worker 用全局 worker.onMessage/postMessage；
 *  - 消息会被包成 { type, msg: { data } }；
 *  - Worker 分包下载完成前不能 createWorker；
 *  - 首条消息可能早于接收队列就绪而丢失。
 */
function wrapWorker(rawWorker) {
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

  return {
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
}

function chooseDepth(wxApi) {
  try {
    const info = wxApi.getDeviceInfo ? wxApi.getDeviceInfo() : wxApi.getSystemInfoSync();
    const bench = Number(info && info.benchmarkLevel);
    if (Number.isFinite(bench) && bench > 0) {
      if (bench < 10) return 6;
      if (bench < 20) return 7;
    }
  } catch {
    /* ignore */
  }
  return 8;
}

function createEngine(wxApi) {
  const hasEngine = typeof __STOCKFISH__ !== 'undefined' ? __STOCKFISH__ : false;
  const local = new LocalEngine();
  if (!hasEngine) return local;
  if (typeof wxApi.preDownloadSubpackage !== 'function' || typeof wxApi.createWorker !== 'function') {
    return local;
  }

  const deferred = new DeferredEngine(local);
  const startWorker = () => {
    try {
      const rawWorker = wxApi.createWorker('workers/index.js');
      const worker = wrapWorker(rawWorker);
      // 不要下发 Threads：这个 asm.js 构建会卡住握手。
      const uci = new UciEngine(worker, {
        movetime: 700,
        initTimeout: 12000,
        options: { Hash: 8 },
      });
      uci.warmup();
      deferred.upgrade(async () => {
        await uci.init();
        const human = new HumanEngine(uci);
        human.setDepth(chooseDepth(wxApi));
        return new FallbackEngine(human, local);
      });
    } catch {
      /* 保持本地陪练 */
    }
  };

  // 首帧之后再开始下载引擎分包，避免首启阶段同时抢网络和内存。
  setTimeout(() => {
    try {
      wxApi.preDownloadSubpackage({
        packageType: 'workers',
        success: startWorker,
        fail: () => {
        },
      });
    } catch {
      /* 保持本地陪练 */
    }
  }, 800);

  return deferred;
}

const platform = createWechatPlatform();
try {
  const family = wx.loadFont?.('fonts/terminal-title.ttf');
  if (family) FONT.display = `"${family}", ${FONT.serif}`;
  const action = wx.loadFont?.('fonts/action-label.ttf');
  if (action) FONT.action = `"${action}", ${FONT.serif}`;
} catch {
  /* 字体加载失败就回退系统宋体 */
}
const app = new App(platform, { engine: createEngine(wx) });
// 只在 QA/调试构建里暴露测试钩子；正式构建不挂全局。
if (typeof __PURE_CHESS_DEBUG__ !== 'undefined' && __PURE_CHESS_DEBUG__) {
  globalThis.__pureChess = app;
}
app.start();

// 首帧后上报启动完成场景，云测试才能统计“游戏可交互耗时”。
if (typeof wx.reportScene === 'function') {
  setTimeout(() => wx.reportScene({ sceneId: 7 }), 0);
}
