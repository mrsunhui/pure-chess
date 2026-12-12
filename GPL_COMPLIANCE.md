# GPLv3 合规清单

> 这不是法律意见。下面是工程侧可执行的清单，发布前仍需合规确认。

## 1. 分发物里有什么

带引擎的微信构建：

| 文件 | 来源 | 许可 |
|---|---|---|
| `wechat/workers/stockfish.js` | npm `stockfish.js@10.0.2` | GPLv3 |
| `wechat/workers/index.js` | 本项目 | MIT |
| `wechat/dist/game.js` | 本项目源码构建 | MIT |
| `wechat/audio/click.wav` | 本项目生成 | MIT |
| 棋子路径 | Cburnett / Wikimedia | CC BY-SA 3.0 |

Stockfish 未修改；`wechat/workers/index.js` 是独立桥接层，不修改引擎源码。

上游源码参考：

- Stockfish 10：https://github.com/official-stockfish/Stockfish/tree/sf_10
- 源码归档：https://github.com/official-stockfish/Stockfish/archive/refs/tags/sf_10.tar.gz
- npm 构建包：https://www.npmjs.com/package/stockfish.js/v/10.0.2
- asm.js 构建仓库：https://github.com/nmrugg/stockfish.js

> 具体二进制的编译来源以 `stockfish.js@10.0.2` 包为准；如你替换了引擎版本，必须同步替换这里的版本与源码链接。

## 2. 必须随分发提供

- [x] GPLv3 完整文本：`LICENSES/GPL-3.0.txt`（构建时复制到 `wechat/legal/GPL-3.0.txt`）
- [x] 本项目完整对应源码：https://github.com/mrsunhui/pure-chess
- [x] Worker 桥接层源码：https://github.com/mrsunhui/pure-chess/blob/main/wechat/workers/index.js
- [x] Stockfish 对应源码：上面的 `sf_10` 归档，或你实际使用的版本
- [x] 构建脚本与说明：`scripts/fetch-engine.mjs`、`scripts/build-wechat.mjs`
- [ ] MIT / CC BY-SA 声明：`LICENSE`、`NOTICE`

## 3. 源码怎么给

推荐顺序：

1. **公开源码仓库**：在微信小游戏详情页/隐私页放仓库 URL；
2. **同一下载位置的源码归档**：`npm run source:package` 生成 `release/pure-chess-source-v*.tar.gz`，放到发布页可访问的地址；
3. **书面要约**：如果商店不允许外链，提供可联系的书面要约，承诺提供对应源码，并按 GPLv3 要求保留。

> 公开源码仓库：https://github.com/mrsunhui/pure-chess
>
> 对应源码为 `main` 分支；带引擎的发布物必须在这个仓库可访问的前提下分发。只声明“使用了 Stockfish”不算合规。

微信详情页能放什么链接、能不能放外链，以微信当前规则为准；不能放时用书面要约，不要假设“游戏内没有关于页”就可以不提供源码。

## 4. 构建与验证

```bash
npm run engine:install
npm run build:wechat
npm run source:package

# 确认生产包不含测试钩子
grep -c __pureChess wechat/dist/game.js   # 应为 0

# 确认 GPL 文本进了发布目录
ls wechat/legal/GPL-3.0.txt
```

## 5. 不带引擎的替代方案

如果不想承担 GPLv3 分发义务：

```bash
rm -rf public/engine
npm run build:wechat
```

构建脚本会移除 `wechat/workers/stockfish.js` 和 `Copying.txt`，游戏仍可下，但 AI 退回本地陪练，强度明显下降。此时代码按 MIT、棋子按 CC BY-SA 分发。

## 6. 不要做的事

- 不要把 `stockfish.js` 提交进 git（已在 `.gitignore`）；
- 不要只写“使用了 Stockfish”而不提供源码/许可证；
- 不要在替换引擎版本后继续沿用 `sf_10` 的源码链接；
- 不要把 MIT 当成整个带引擎分发物的唯一许可。
