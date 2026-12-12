# 微信开发者工具实测

- 日期：2026-12-11
- 工具：微信开发者工具 2.02.2611301（基础库 3.7.12），`wechatide` skill CLI v0.3.16
- 方式：`open_project_window --window-mode fullMode` + `simulator_screenshot` + `automation_game_action` + `automation_evaluate` + `get_simulator_console`
- 项目：`wechat/`（构建时带 Stockfish asm.js）

## 结论

**能跑，且用的是 Stockfish，不是本地兜底。**

关键日志（来自 `get_simulator_console` / 运行时诊断）：

```
engine stockfish worker
uci → uciok
setoption Hash 16
setoption Skill Level 7
setoption MultiPV 4
isready → readyok
position fen ...
go movetime 220
info depth 5 ... bestmove d2d4
```

Canvas 渲染、触摸坐标、新局重置、认输、悔棋、AI 落子、升变四子面板都在模拟器里实际操作过。本地音频 `audio/click.wav` 也实测 `canplay`。静态棋盘缓存也验证 `ready: true`：微信端 `wx.createOffscreenCanvas` 不可用时，回退到第二次 `wx.createCanvas()` 的离屏画布；DPR 上限 2 控制显存。

升变实测：把 session 设成 `4k3/1P6/8/8/8/8/8/4K3 w - - 0 1`，点 b7→b8 弹出面板，点皇后；session 记录为：

```json
{ "moves": ["b8=Q+", "Ke7"], "fen": "1Q6/4k3/8/8/8/8/8/4K3 w - - 1 2" }
```

![微信模拟器升变面板](design-preview/final-ivory-promotion.png)

## M3 收尾：Worker 分包

`game.json`：

```json
{ "workers": { "path": "workers", "isSubpackage": true } }
```

启动时调 `wx.preDownloadSubpackage({ packageType: 'workers' })`，成功后才 `wx.createWorker`。
下载/初始化期间用本地陪练顶着，`DeferredEngine` 在 UCI 就绪后切到 Stockfish。

实测（微信开发者工具，本地分包）：

| 阶段 | 首次启动 | 第二次启动 |
|---|---|---|
| 分包 success + 创建 Worker | 约 10ms | 约 8ms |
| UCI ready | 约 5.3s | 约 0.9s |

主包约 **100 KB**，Worker 分包约 **1.51 MB**。开发者工具里分包是本地文件，真实网络下载会更慢；
所以首手如果引擎没就绪，会先用本地，之后自动切 Stockfish。

## 踩到的四个坑

1. **`game.json` 必须配置 Worker 根目录**
   ```json
   { "workers": "workers" }
   ```
   没有它，`wx.createWorker('workers/index.js')` 会报 `worker path empty`，随后静默失败并回退本地。

2. **微信 Worker 不是浏览器 Worker**
   - 主线程：`worker.onMessage / worker.postMessage`；
   - Worker 内：全局 `worker.onMessage / worker.postMessage`；
   - Stockfish 的 asm.js 构建用浏览器全局 `onmessage / postMessage`。
   需要 `wechat/workers/index.js` 做桥接。

3. **消息有信封**
   实测 Worker 收到的是：
   ```js
   { type: 2, msg: { data: 'uci' } }
   ```
   不是裸字符串。桥接层要解 `msg.data`，同时兼容直接字符串。

4. **首条 `uci` 会丢**
   Worker 的 `WRAPPER_READY` 可能早于接收队列真正就绪。现在用
   `WRAPPER_PING` / `WRAPPER_READY` 握手，并在 ready 后等 300ms 再发首条 UCI。
   这个坑不修，表现为“一直思考，12 秒后回退本地”。

## 还没验证

- **真机**：Worker 分包下载、首启、内存、帧率、发热；
- **微信包上传/提审**、类目/软著/备案；
- 升变面板已在模拟器里实际点击验证；真机仍需点一次确认。
- 引擎分析已改为固定 depth 8 / 1200ms 上限；真机耗时另测。
- 分包下载/切 Stockfish 期间首手用本地，可能造成一局内棋力轻微跳变；需要真机手感确认。

## 备注

- 测试期间临时把 `wechat/project.config.json` 的 `appid` 换成了本机已有的有效 AppID；**已恢复 `touristappid`，没有提交真实 AppID**。
- `wechat/workers/stockfish.js` 和 `wechat/dist/` 仍不提交。


## iOS Worker JSError 修复（0.49.0）

云测试在 iPhone 11 / 15 Pro 上出现 `Can't find variable: onmessage`。根因是 `stockfish.js` 顶层直接给未声明的 `onmessage` 赋值；iOS JavaScriptCore 在 worker 模块环境里会抛 ReferenceError。桥接层现在在 `require('./stockfish.js')` 之前先建立 `globalThis.onmessage` / `onerror` 占位属性，再由 stockfish 覆盖为真实处理器。需要重新上传并做云测试确认。


## stockfish callMain JSError 修复（0.50.0）

0.49.0 云测试推进到下一层：iOS 上 `callMain` 把 CommonJS 包装器的 `arguments` 当成 CLI 参数，`lengthBytesUTF8` 对对象调用 `charCodeAt` 报错。Worker 桥接层在 require stockfish 前设置 `globalThis.scriptArgs = []`，Emscripten 会优先使用它，不再回退到 `arguments`。同时在首帧后调用 `wx.reportScene({ sceneId: 7 })` 补上“游戏可交互耗时”数据。
