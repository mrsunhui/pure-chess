# 界面预览

灰格国象当前版本的最终界面截图：

- `final-ivory-selected.png`：选中棋子与合法落点；
- `final-ivory-after-ai.png`：AI 落子后的最后一手；
- `final-ivory-small.png`：320px 小屏；
- `final-ivory-terminal.png`：终局卡片；
- `final-ivory-promotion.png`：升变四子面板；
- `final-ivory-thinking.png`：思考状态；
- `final-ivory-new-game.png`：新局；
- `final-ivory-press.png`：操作条按压态。

设计取舍的历史对比图不再保留，避免和当前版本混淆。


## 三区操作栏布局

`compare-bar-three.png`：A 新局 | 认输 | 悔棋；B 认输 | 新局 | 悔棋；C A 的加权版；以及 A 的 320 小屏。

`bar-three-A-confirm.png`：认输二次确认态，中间文案缩成“确认”，避免 80px 小屏放不下“确认认输”。


## 认输与三区操作栏

`final-ivory-selected.png` / `final-ivory-after-ai.png`：进行中三区「新局 | 认输 | 悔棋」。

`final-ivory-resign-confirm.png`：认输二次确认态，中间文案为“确认”。

`final-ivory-resign-terminal.png`：认输终局。

`compare-bar-three.png` 是早期布局对比，包含 A/B/C 方案；当前落地为 A 方案（三段等宽），并在 240/264/300 宽下适配。


## 0.66 棋盘配色

浅格改为 `#ECE6D8`，深格改为 `#71777A`；终局、认输、升变截图已同步为 0.66 配色。


## 0.66.2 暗纸

全局背景改为 `#DDD5C7`，底栏降至 `rgba(242,236,226,0.68)`；终局、认输、升变截图已同步。


## 0.66.3 操作条

B 版纸条边：左右两端自然毛边，上下直边；认输图标与另外两个动作统一为线性风格。


## 0.66.4 选中态

选中框改为暖赭金 `#B08A4A`，红色保留给将军/危险。


## 0.66.5 显示修复

- `final-ivory-capture.png`：四角括号吃子提示；
- `final-ivory-terminal.png`：将军固定红色；
- `final-ivory-promotion.png`：升变改为暖金；
- `final-ivory-selected.png`：选中/旗标/禁用态最终效果。


## 0.66.6 隐藏版本号

- 顶部空白长按 1.2 秒，显示 `灰格国象 · v0.66.6`；
- 1.8 秒后自动消失；
- 不占主界面；
- 版本由 `package.json` 在构建时注入，避免多处手写。

`final-ivory-version.png`：显示效果。
