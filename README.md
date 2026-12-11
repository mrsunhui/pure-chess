# 纯粹下棋

> 打开即棋盘，安静地下。

一个不登录、不联网、没有菜单、没有难度的国际象棋人机对弈小游戏。当前是 **v0.1 可玩骨架**：规则、棋盘、交互、本地陪练 AI、自动存档，以及 Web / 微信小游戏双端壳。

![预览](docs/preview.png)

## 现在能玩什么

- **完整规则**：基于 chess.js，合法走法、将军、将死、逼和、王车易位、吃过路兵、兵升变（默认后）、三次重复、五十回合、子力不足。
- **点两点走子**：点选己方棋子 → 合法点/吃子环 → 点落点。支持最后一手高亮、将军王格、选中态、150ms 落子动画、吃子闪现。
- **本地陪练 AI**：2 层 alpha-beta + 吃子延伸 + 材料/位置评估 + 按 skill 采样；每步思考 0.65–1.1 秒，不采用固定 3 秒节拍。
- **悔棋**：单击执行，撤回双方各一步，无确认、无次数限制；AI 思考中/终局/开局未走子时禁用。
- **新对局**：进行中第一次点击变为红色「再点一次确认」，2.5 秒内再点才重置；终局/未开局时单击直接重置。
- **终局**：将死/逼和/三次重复/五十回合/子力不足自动判定，棋盘中央浮出胶囊，点击棋盘重开。
- **自动存档**：保存 FEN + 着法历史。刷新、切后台、被系统回收后回来，能接着下，悔棋仍然可用。
- **双端同源**：同一套 `src/` 代码，Web 用 Canvas + Pointer Events，微信小游戏用 `wx.createCanvas` + `wx.onTouchStart`。

## 快速开始

```bash
npm install
npm run dev        # http://127.0.0.1:5173
```

开发预览是 390 × 844 的手机画框；窄屏会自动铺满。

```bash
npm run build:web  # 构建到 dist/
npm run serve      # 预览 dist/
npm test           # 规则 / AI / UCI 适配器单元测试
npm run qa         # 构建 + 浏览器交互 QA + 微信 bundle mock QA
```

`npm run qa` 需要本机 Chrome/Chromium；不在默认路径时设置 `CHROME_PATH`。截图输出到 `qa/`（已忽略，不提交）。

## 微信小游戏

仓库里已带一份构建产物；改代码后重新执行：

```bash
npm run build:wechat
```

1. 微信开发者工具「导入项目」→ 目录选 `wechat/`。
2. `wechat/project.config.json` 里的 `appid` 是 `touristappid`，正式发布前换成自己的小游戏 AppID。
3. 当前主包只有约 72 KB（逻辑 + 渲染 + 本地 AI），没有网络请求、没有分包。

> 已用 Playwright + `wx` mock 验证入口能启动、Canvas 能渲染、触摸能走子；**还没有在微信开发者工具/真机上跑过**。下一步必须在真机验证 Canvas 2D、字体、触摸坐标和性能。

## 目录

```
src/
  app.js                    平台无关控制器：回合、AI 调度、悔棋/新对局、存档
  main.js                   Web 入口
  core/
    match.js                对局状态机（chess.js 封装）
    ai.js                   本地陪练引擎（可替换）
    uci-engine.js           Stockfish/UCI 适配器（Worker 注入）
  render/
    board.js                Canvas 棋盘、按钮、胶囊、动画
    pieces.js               棋子绘制
    piece-paths.js          由 SVG 生成的棋子路径（自动生成）
    svg-path.js             SVG path → Canvas 路径（含弧线转贝塞尔）
    theme.js                颜色、字体
  platform/
    web.js                  Web 平台适配
    wechat.js               微信小游戏平台适配
    wechat-entry.js         微信入口
  styles.css                Web 外壳（桌面手机画框）
wechat/                     微信小游戏壳 + 构建产物
scripts/                    构建、预览、QA、棋子数据生成
tests/                      node:test 单元测试
docs/                       设计决定与预览图
```

## 与需求文档 v1.0 的差异

这些是开始实现后做的主动决定，均已写在 `docs/design-notes.md` 里：

| 决定 | 原因 |
|---|---|
| AI 每步思考 0.65–1.1 秒，随机浮动；不是固定 3 秒 | 限强模式下多给 2 秒对棋力提升有限；固定节拍器最像程序，违背「感觉不到中间有个程序」 |
| 增加将军王格提示 | 被将军是下棋中最需要即时反馈的状态；纯视觉，不加文字/不加界面 |
| 增加 150ms 落子滑动 + 吃子淡出 | 棋子瞬移会让产品像原型；这是手感，不是新功能 |
| 吃子闪现放在棋盘上方留白，而不是盖住左上角 | 不遮挡格子里的落子提示 |
| 存 FEN + 着法历史，支持恢复 | 无存档时切后台被系统杀掉会丢整盘棋；这是对用户时间的尊重 |
| 底栏高度 72 + 安全区，而不是「64–72 含安全区」 | iPhone 安全区 34pt + 最小触控 44pt，至少 78pt |
| 本地 AI 先顶上，Stockfish 适配器已就位 | 先把规则、交互、双端壳跑通；WASM/Worker/包体积是下一个高风险验证项 |

## 还没做

- **Stockfish WASM**：`src/core/uci-engine.js` 已支持 `UCI_LimitStrength` / `UCI_Elo` 等 `setoption`，但还没有把引擎资产打进包，也没有验证 `wx.createWorker` 里的 WASM。
- **自动棋力匹配**：CPL 评估、Elo 估算、局间平滑更新、`UCI_Elo` 生效，全部未接。
- **升变选择**：当前默认升后；长按选择是 P1，且和「单击执行一切」有冲突，建议做成就地四子小面板。
- **音效 / 拖拽 / 翻转 / 棋谱 / 计时器**：按 v1.0 的否决记录，暂不做。
- **微信真机/开发者工具验证**、包体积/内存/首启实测、GPL 声明与上线合规。
- 本地 AI 在主线程分片计算（每片约 10–30ms），不是真正的 Worker；低端机上仍可能掉帧。

## 下一步（按风险排序）

1. **M0 致命验证**：Stockfish WASM 在 `wx.createWorker` 内可用？包体积/内存/首启是否扛得住？一天内回答，失败则换方案。
2. **M3 引擎**：UCI Worker + 分包按需加载 + 首次进入的等待设计；把 `LocalEngine` 换成 `UciEngine`。
3. **M4 匹配**：CPL 评估管道（跳过开局、截尾均值、对手强度修正）、Elo 估算、0.7/0.3 平滑、真人校准；不要假设 `UCI_Elo` 等于人类 Elo。
4. **M5 打磨**：升变小面板、真机性能、GPL/素材署名、微信合规。

## 许可

- 代码：MIT（见 `LICENSE`）。
- 棋子图形：Colin M. L. Burnett（Cburnett），Wikimedia Commons，CC BY-SA 3.0；详见 `assets/pieces/README.md` 与 `NOTICE`。
- chess.js：MIT。
- Stockfish：GPLv3。当前未随包分发；接入时必须在发布页/游戏详情页提供来源与许可声明，并满足 GPL 的源码提供要求。
