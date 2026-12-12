# 灰格国象

> 打开即棋盘，安静地下。

一个不登录、不联网、没有菜单、没有难度的国际象棋人机对弈小游戏。

源码：https://github.com/mrsunhui/pure-chess

当前是 **v0.66.2 可玩版**：规则、棋盘、交互、Stockfish AI（未安装引擎时自动退回本地陪练）、隐藏水平档位、自动存档，以及 Web / 微信小游戏双端壳。

![预览](docs/design-preview/final-ivory-selected.png)

## 现在能玩什么

- **完整规则**：基于 chess.js，合法走法、将军、将死、逼和、王车易位、吃过路兵、兵升变（后/车/象/马四选一）、三次重复、五十回合、子力不足。
- **点两点 / 拖拽走子**：点选己方棋子 → 合法点/吃子环 → 点落点；也可以按住棋子拖到目标格。支持最后一手高亮、将军王格、选中态、150ms 落子动画、吃子闪现。
- **升变四子面板**：兵到底线时，在升变线上方/下方就地弹出后/车/象/马；不盖棋盘，也不盖正在升变的兵；点其他位置取消。
- **固定落子音**：落子/吃子时播放一个很短的木质点击声；无音效设置，音量/静音交系统。
- **自适应搜索深度**：搜索深度和思考时间随隐藏档位缩放；微信端再用设备 benchmark 封顶。
- **Stockfish AI**：执行过 `engine:install` 后默认使用单线程 asm.js Stockfish；引擎在 Worker 分包里，启动后台预下载，未就绪时先用本地陪练，就绪后自动切换。
- **隐藏自适应**：内部维护 1–10 档，用户永远看不到；前 3 局 placement，胜负为主信号，局末最多复盘 12 个玩家回合；CPL 只做有限修正，不能反转本局胜负方向。档位在下一局生效。
- **人类失误层**：Stockfish `MultiPV 4` + cp 损失温度采样 + 前两手小开局库，减少「引擎味」。
- **AI 升变策略**：默认升后；升后会逼和/和棋时改升车/象/马，升马能直接将死时升马，不随机炫技。
- **稳定性**：可取消旧搜索；局末复盘独立于玩家思考时间；Stockfish 不可用时本地档位仍然生效。
- **本地兜底 AI**：2 层 alpha-beta + 吃子延伸 + 材料/位置评估 + 按 skill 采样；每步 0.65–1.1 秒随机节奏。
- **悔棋**：单击执行，撤回双方各一步，无确认、无次数限制；AI 思考中/终局/开局未走子时禁用。底栏有按压反馈，大屏限宽到棋盘宽度。
- **新局 / 认输 / 悔棋**：进行中三区操作条；新局是本局作废，不判负、不更新 level；认输单击后原地变「确认」，2 秒内再点才生效；终局恢复「再来一局 | 悔棋」。
- **终局**：将死/逼和/三次重复/五十回合/子力不足自动判定，棋盘中央浮出胶囊，点击棋盘重开。
- **自动存档**：保存 FEN + 着法历史。刷新、切后台、被系统回收后回来，能接着下，悔棋仍然可用。
- **按需渲染 + 静态缓存**：背景、棋盘、格子缓存到离屏层；坐标/棋子/高亮动态绘制；静止局面不重绘，思考/动画期间只重绘动态层。
- **双端同源**：同一套 `src/` 代码，Web 用 Canvas + Pointer Events，微信小游戏用 `wx.createCanvas` + `wx.onTouchStart`。

## 快速开始

```bash
npm install
npm run engine:install   # 可选：下载 Stockfish asm.js（GPLv3，不提交）
npm run dev              # http://127.0.0.1:5173
```

装了引擎就默认用 Stockfish；想回到本地陪练，打开 `?engine=local`。

开发预览是 390 × 844 的手机画框；窄屏会自动铺满。

```bash
npm run build:web  # 构建到 dist/
npm run serve      # 预览 dist/
npm test           # 规则 / AI / UCI / 档位 / 升变单元测试（51 项）
npm run calibrate  # 虚拟玩家压力测试（不是真人校准）
npm run qa         # 构建 + 浏览器交互 QA + Stockfish QA + 微信 bundle mock QA
```

`npm run qa` 需要本机 Chrome/Chromium；不在默认路径时设置 `CHROME_PATH`。截图输出到 `qa/`（已忽略，不提交）。

## 微信小游戏

构建产物不提交；首次和改代码后执行：

```bash
npm run engine:install   # 可选：不装则用本地陪练
npm run build:wechat
```

1. 微信开发者工具「导入项目」→ 目录选 `wechat/`。
2. `wechat/project.config.json` 里的 `appid` 是 `touristappid`，正式发布前换成自己的小游戏 AppID。
3. 装了引擎后，构建会把 `stockfish.js` 复制到 `wechat/workers/`；`game.json` 把 workers 配成**分包**。主包约 **100 KB**，Worker 分包约 **1.51 MB**；启动时 `wx.preDownloadSubpackage` 后台预下载。

> **已在微信开发者工具里实测**：Canvas、触摸走子、新局重置、认输、升变四子面板、Worker 分包预下载、`uciok`/`readyok` 和 220ms 分析搜索均通过。开发者工具里 UCI 首次就绪约 **5.3s**（含分包/Worker 初始化），第二次约 **0.9s**；这段时间用本地陪练，不阻塞棋盘。**真机与真实网络仍未验证**。实测记录见 [`docs/wechat-runtime.md`](docs/wechat-runtime.md)。

隐藏档位/CPL/人类失误层的公式、局限与校准计划见 [`docs/m4-matching.md`](docs/m4-matching.md)；虚拟玩家压力测试见 [`docs/m4-calibration.md`](docs/m4-calibration.md)；自适应对手的测试矩阵、指标和当前记录见 [`docs/adaptive-test-plan.md`](docs/adaptive-test-plan.md)。

升变面板预览：

![升变四子面板](docs/design-preview/final-ivory-promotion.png)

## 目录

```
src/
  app.js                    平台无关控制器：回合、AI 调度、悔棋/新局/认输、存档
  main.js                   Web 入口
  core/
    match.js                对局状态机（chess.js 封装）
    ai.js                   本地陪练引擎（兜底）
    engine.js               主引擎失败后的自动降级包装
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
docs/                       设计决定、M0 引擎报告、M4 匹配说明、预览图
public/engine/              可选引擎资产（不提交；engine:install 下载）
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
| Stockfish 用 asm.js 单线程，而不是 WASM/NNUE | 实测无 WebAssembly/SharedArrayBuffer 也能跑；1.51 MB，微信 Worker 兼容面最大；代价是没有 `UCI_Elo` |
| 用 `Skill Level 0–20` 而不是 `UCI_Elo` | 这个构建不支持 `UCI_Elo`；M4 在 Skill Level 上再加人类失误层 |
| 隐藏 1–10 档，而不是显示 Elo | 没有真人校准，数字是假精确；用户只需要「对手刚好」 |
| CPL 跳过开局 + 截尾平均 | 开局背谱和深浅搜索差会污染估计；单步上限 1000 |
| 升变面板放在棋盘外沿，而不是盖住升变格 | 不遮棋盘、不遮正在升变的兵；四子横排，单击选择 |

## 还没做

- **微信真机验证**：Worker 分包下载、首启、内存、帧率、音效；开发者工具已通过，真机/真实网络还没有。
- **真人校准**：10–20 位用户、5–10 局/人，重标 ACPL→档位表；见 `docs/m4-matching.md`。
- **自动棋力匹配的校准**：第一版已接（隐藏档位 + CPL + 人类失误层），但参数未用真人校准；深度/对手依赖仍是噪声源。
- **翻转 / 棋谱 / 计时器**：按 v1.0 的否决记录，暂不做。
- **真机帧率**：静态缓存已建立，真机上的实际收益还要测。
- **GPLv3 合规方案**、微信类目/软著/备案。
- 本地兜底 AI 在主线程分片计算（每片约 10–30ms），不是真正的 Worker；低端机上仍可能掉帧。

## 下一步（按风险排序）

1. **M3 真机收尾**：真机验证 Worker 分包下载/首启/内存/帧率；开发者工具已通过。
2. **首盘体验**：引擎就绪前本地陪练会先下；确认切换时不出现明显棋力跳变。
3. **M4 校准**：用真人数据重标 ACPL→档位表；对比固定 Skill 与档位 + 失误层的 ACPL/失误率/主观拟人度。
4. **M5 打磨**：引擎移入分包、GPL/素材署名、微信合规。

## 发布

GPLv3、微信类目/备案、真机测试矩阵、商店素材清单见 [`docs/release.md`](docs/release.md) 与 [`docs/store-listing.md`](docs/store-listing.md)。

- GPLv3 合规清单：[`GPL_COMPLIANCE.md`](GPL_COMPLIANCE.md)
- 许可说明：[`LICENSING.md`](LICENSING.md)
- 源码归档：`npm run source:package`

## 许可

带 Stockfish 的构建按 GPLv3 分发；具体见 [`GPL_COMPLIANCE.md`](GPL_COMPLIANCE.md)。

- 代码：MIT（见 `LICENSE`）；带引擎分发时整体按 GPLv3 合规。
- 棋子图形：Colin M. L. Burnett（Cburnett），Wikimedia Commons，CC BY-SA 3.0；详见 `assets/pieces/README.md` 与 `NOTICE`。
- chess.js：MIT。
- Stockfish：GPLv3。仓库不提交引擎；`engine:install` 只下载到本地。构建微信包时如果带上引擎，分发物就受 GPLv3 约束，必须在发布页/游戏详情页提供来源、许可证与对应源码的获取方式。
