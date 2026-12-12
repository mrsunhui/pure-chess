/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: wechat/workers/index.js
 * ZH: Stockfish Worker 包装：加载 wasm/asm.js 并转发消息。
 * EN: Stockfish worker wrapper: load the engine and forward messages.
 * Inputs / 输入: wx worker APIs, stockfish.js.
 * Outputs / 输出: UCI worker messages.
 * Reuse / 复用: Low: WeChat worker-specific.
 */

/**
 * 微信小游戏 Worker 适配层。
 *
 * 微信 Worker：
 *  - 用全局 worker.onMessage / worker.postMessage；
 *  - 消息信封是 { type, msg: { data } }；
 *  - 首条消息可能在接收队列就绪前丢失。
 *
 * Stockfish 的 asm.js 构建用浏览器的全局 onmessage / postMessage。
 * 这里统一解包、桥接，并用 WRAPPER_PING / WRAPPER_READY 做就绪握手。
 */
(function () {
  function send(message) {
    try {
      worker.postMessage(message);
    } catch (e) {
      /* ignore */
    }
  }

  var g = typeof globalThis !== 'undefined'
    ? globalThis
    : (typeof GameGlobal !== 'undefined' ? GameGlobal : this);

  g.postMessage = function (message) {
    worker.postMessage(message);
  };

  // stockfish.js 顶层会直接写 onmessage。iOS JavaScriptCore 在未声明该标识符
  // 时会抛 “Can't find variable: onmessage”，所以必须在 require 前把全局属性
  // 建好；随后 stockfish 会覆盖成它自己的消息处理器。
  if (typeof g.onmessage === 'undefined') g.onmessage = function () {};
  if (typeof g.onerror === 'undefined') g.onerror = function () {};

  // CommonJS 包装器里的 arguments 是 [exports, require, module, ...]。
  // stockfish.js 的 Emscripten 启动代码会优先读取全局 scriptArgs，缺失时
  // 才回退到 arguments；iOS 上会把包装器参数当成 CLI 参数传给 callMain，
  // 最终在 lengthBytesUTF8 里对对象调用 charCodeAt。
  g.scriptArgs = [];

  require('./stockfish.js');

  var engineOnMessage = g.onmessage;

  function unwrap(value) {
    var v = value;
    for (var i = 0; i < 4; i += 1) {
      if (v && typeof v === 'object' && 'data' in v) v = v.data;
      else if (v && typeof v === 'object' && 'msg' in v) v = v.msg;
      else break;
    }
    return v;
  }

  var lastPayload = null;
  var lastAt = 0;

  function handle(raw) {
    var payload = unwrap(raw);
    var now = Date.now();
    if (payload === lastPayload && now - lastAt < 8) return;
    lastPayload = payload;
    lastAt = now;

    if (payload === 'WRAPPER_PING') {
      send('WRAPPER_READY');
      return;
    }
    if (payload === 'WRAPPER_READY') return;
    // 只把字符串 UCI 命令交给 Stockfish；Worker 运行时的原生对象消息忽略。
    if (typeof payload !== 'string') return;
    if (typeof engineOnMessage === 'function') {
      engineOnMessage({ data: payload });
    }
  }

  // 浏览器风格入口（部分运行时走这条）
  g.onmessage = function (event) {
    handle(event && event.data !== undefined ? event.data : event);
  };

  // 微信 Worker 风格入口
  if (typeof worker !== 'undefined' && typeof worker.onMessage === 'function') {
    worker.onMessage(handle);
  }

  send('WRAPPER_READY');
})();
