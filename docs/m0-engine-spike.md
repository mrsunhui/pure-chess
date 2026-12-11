# M0 引擎可行性验证

- 日期：2026-12-11
- 问题：Stockfish 能不能在微信小游戏里跑？走 WASM 还是别的路？包体积/首启/强度怎么办？
- 结论状态：**微信开发者工具已通过，真机待验**。浏览器 Worker、无 WebAssembly/无 SharedArrayBuffer、微信开发者工具（Canvas/触摸/Stockfish Worker/UCI 握手）均通过。详见 [`wechat-runtime.md`](wechat-runtime.md)。

## 1. 结论先说

**M3 采用 `stockfish.js@10.0.2` 的 `stockfish.js` asm.js 单线程构建，不采用 WASM/NNUE。**

- 1.51 MB 原始大小，324 KB gzip；单文件纯 JS；
- 不需要 `WebAssembly`，不需要 `SharedArrayBuffer`，不需要 COOP/COEP；
- 在 Worker 里用标准 `onmessage` / `postMessage`；
- 支持 `Skill Level 0–20`、`MultiPV`、`Hash 16`；
- **不支持 `UCI_Elo`**。

这推翻了一个隐含假设：「微信小游戏里必须解决 WASM in Worker」。至少对这个引擎，不需要。

代价是：

- 它是 2019 年的 Stockfish 10 多变体分支，不是最新 NNUE；
- 棋力仍然远超普通人，但「拟人」只能靠 `Skill Level` + 外层人类失误层；
- 发布涉及 GPLv3，必须处理源码提供/许可证声明。

## 2. 候选对比

| 候选 | 体积 | 运行要求 | UCI 能力 | 结论 |
|---|---|---|---|---|
| `stockfish.wasm@0.10.0` | 339 KB wasm + 30 KB JS + 3 KB worker | `SharedArrayBuffer`、Atomics、COOP/COEP、WASM threads | 强，但线程受限 | **否决**：微信常规环境没有 SharedArrayBuffer |
| `stockfish.js@10.0.2` 的 `stockfish.js` | 1.51 MB / 324 KB gzip | 纯 JS，Worker 即可 | `Skill Level`、`MultiPV`、`Hash`；**无 `UCI_Elo`** | **选用** |
| `stockfish` npm 19.x | 解包约 205 MB，含多套 NNUE 构建 | 需挑单线程构建，体积/内存未知 | 现代，含 `UCI_Elo` | 暂不采用：先解决微信真机与体积，再谈 NNUE |
| 本地 `LocalEngine` | 约 20 KB 代码 | 无 | 自定义 | 保留为兜底/离线备用 |

## 3. 实测

环境：Apple Silicon Mac，Chrome headless，单线程，非手机。

### 3.1 裸 Worker：无 WebAssembly / 无 SharedArrayBuffer

用一个包装 Worker 把两者置为 `undefined`，再加载 `stockfish.js`：

```
FLAGS undefined undefined
uciok          123 ms
readyok        125 ms
go movetime 700
depth 10, nodes 74177, nps 104917
bestmove d2d4 ponder d7d5
total          841 ms
```

说明：这个构建确实不依赖 WASM；握手与搜索都正常。

### 3.2 Web 应用内

`?engine=stockfish&skill=6&movetime=700`，玩家 `e2e4`：

- 引擎：`stockfish`（未降级到 local）
- AI 回着：`...Nc6`
- 从点击到 AI 落子：约 922 ms（含应用侧 160 ms 延迟与人类节奏下限）
- 页面无脚本错误

### 3.3 微信 bundle + `wx` mock

用浏览器 Worker 模拟 `wx.createWorker` 的 `onMessage` 接口（回调直接收字符串）：

- `__STOCKFISH__` 在构建时注入为 true；
- `wechat/dist/game.js` 约 75 KB；
- 引擎复制到 `wechat/workers/stockfish.js`；
- 触摸 `e2e4` 后 AI 用 Stockfish 回 `...d5`；
- 状态 `engine: "stockfish"`，无脚本错误。

这不是微信真机，但验证了「`wx.createWorker` + `onMessage` 字符串」这层适配逻辑。

## 4. 一个必须记住的坑

这个 asm.js 构建收到：

```
setoption name Threads value 1
```

会**卡住握手**，之后 `isready` 永远不返回 `readyok`。`Threads` 本来就是固定 1，所以：

> **不要下发 `Threads` option。** `Hash`、`Skill Level` 可以正常设置。

已在 `src/main.js` 与 `src/platform/wechat-entry.js` 加了注释。

## 5. 对产品/架构的影响

### 5.1 包体积

| 项 | 大小 |
|---|---|
| 微信主包（bundle + 配置） | 约 100 KB |
| Worker 分包（Stockfish + 桥接） | 1.51 MB / 324 KB gzip |

`game.json` 已配置 `"workers": { "path": "workers", "isSubpackage": true }`，启动时
`wx.preDownloadSubpackage({ packageType: 'workers' })` 后台预下载；下载完成前使用本地陪练。
「主包保持极小」已经做到。

### 5.2 首启/首步

- 本地资产，不涉及首次网络下载；
- 引擎解析在 headless 下约 125 ms 到达 `readyok`，手机上可能更慢；
- 应用启动即 `warmup()`，把握手藏在用户思考第一手的时间里；
- 若首步时引擎未就绪，`UciEngine` 最多等 10 秒；失败后 `FallbackEngine` 直接切本地，不会每一步都等。

真机必须实测：低端 Android 上 1.5 MB JS 的解析/编译、Worker 启动、内存峰值。

### 5.3 棋力与拟人

- `Skill Level 6` + 700 ms 在开局会走 `...d5`/`...Nc6` 这类正常着法，但仍然偏「引擎味」；
  （M4 后已改为隐藏档位 + 人类失误层，见 `docs/m4-matching.md`。）
- M4 后 bundle 约 83 KB，M3 分包后约 87 KB；M0 表格里的 75 KB 是接入 HumanEngine 前的快照。
- 没有 `UCI_Elo`，不能直接套 PRD 的 `UCI_LimitStrength + UCI_Elo`；
- M4 第一版已按「CPL/结果 → 水平档位 → `Skill Level` + 人类失误层（MultiPV + cp loss 温度采样 + 小开局库）」实现，详见 `docs/m4-matching.md`；
- `UciEngine` 仍保留 `setoption` 通用能力，未来换支持 `UCI_Elo` 的构建不用改 UI。

### 5.4 GPLv3

- 引擎不提交进仓库，`npm run engine:install` 下载；
- 一旦随小游戏分发，整个分发物需要满足 GPLv3：提供对应源码、许可证、修改说明；
- 发布前必须决定：接受 GPL、换 permissive 引擎，还是把引擎放到服务端（但产品要求零网络）。

## 6. 微信开发者工具补充（2026-12-11）

已在 `wechat/` 里实测通过：`game.json` 配置 `workers` 根目录、Worker 桥接、消息信封解包、PING/READY 握手、`uciok`/`readyok`、220ms 分析搜索与 `bestmove`。

修正了四个问题：

1. `game.json` 缺 `workers` → `worker path empty`；
2. 微信 Worker 用 `worker.onMessage/postMessage`，不是浏览器全局；
3. 消息信封是 `{ type, msg: { data } }`；
4. 首条 `uci` 早于接收队列就绪会丢，需要 ready 握手 + 300ms 延迟。

真机仍需测 Worker 加载 1.5 MB JS、首启、内存、帧率。

## 7. 尚未验证 / 下一步

| 项 | 状态 |
|---|---|
| 微信开发者工具导入 `wechat/` | **已完成**（模拟器，2026-12-11） |
| 真机 Worker 加载 1.5 MB JS | 未做 |
| 真机首启、内存、帧率 | 未做 |
| Worker 分包 + 预下载 | **已完成**（`isSubpackage: true` + `wx.preDownloadSubpackage`） |
| `Skill Level` 与真人水平校准 | 未做 |
| GPL 合规方案 | 未定 |

**下一步（M3 收尾）**：真机跑一局 → 记录分包下载、首启、首步、内存、帧率；开发者工具已通过，真机若 Worker 不可用，`DeferredEngine`/`FallbackEngine` 会退回本地。

## 8. 复现

```bash
npm run engine:install     # 下载 stockfish.js / Copying.txt 到 public/engine/
npm run build:web
npm run serve              # http://127.0.0.1:5173/?engine=stockfish&skill=6&movetime=700
npm run qa                 # 有引擎资产时会自动跑 Stockfish 页面
npm run qa:wechat          # 有引擎资产时会跑 wx Worker mock
```
