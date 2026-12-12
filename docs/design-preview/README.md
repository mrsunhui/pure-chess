# 配色预览

- `compare.png`：当前 / 方案 A 暖纸 / 方案 B 冷石；
- 单张：`current.png`、`warm.png`、`cool.png`。

这组图只改了颜色 token，**没有**包含：

- 棋子纸色描边；
- 双色合法点 / 吃子环；
- 底栏按压态；
- 大屏底栏限宽、终局「再来一局」文案。

因此 A 和当前看起来差别很小；真正的对比度收益要靠棋子描边和双色落点。


## 棋子颜色方案

`compare-pieces.png` 是四套棋子配色，棋盘统一用暖纸方案：

- **当前**：朱砂 / 墨蓝，插画感强；
- **Clay / Charcoal**：陶土 / 炭黑，暖、现代、改动最小；
- **Ivory / Ink**：米白 / 墨黑，最简约；需要把棋子色和 UI 强调色拆开；
- **Slate / Copper**：石板蓝 / 铜，接近当前但更低饱和。

`compare-pieces-small.png` 是按微信 294px 宽度缩小的版本，用来看小尺寸下线稿是否还站得住。

同样没有包含棋子描边、双色落点、按压态。


## 已落地

最终采用 **米白 / 墨黑 + 暖纸 A**：

- `final-ivory-selected.png`：选中态 + 双色合法点；
- `final-ivory-play.png`：AI 落子后的最后一手；
- `final-ivory-confirm.png`：新对局确认态；
- `final-ivory-promotion.png`：直角升变四子面板；
- `final-ivory-thinking.png`：直角思考状态条；
- 所有矩形界面（棋盘、选中/将军框、思考条、吃子提示卡、升变面板、终局卡、按压 wash）都已改直角；
- 思考条只留「思考中」文字和跳动点，无边框、无底色；按压态改 1px 方框；棋盘深格加深到 `#837D71`，棋子加纸色细描边；
- `compare-square-ui.png` 是四类界面的合成对照；
- `compare-final-fixes.png` 是深格/棋子描边、纸底思考条、1px 按压框、无阴影终局卡的合成对照。
- `final-ivory-small.png`：320px 小屏；
- `final-ivory-press.png`：底栏按住新对局的 wash；
- `final-ivory-terminal.png`：将死终局 + 「再来一局」。

`final-clay-*` 是上一版陶土 / 炭黑的渲染，保留作对比。


## 终局卡片

`compare-terminal.png`：将死胜/负、逼和、三次重复、子力不足、五十回合、引擎异常七种内容。
终局卡片改成暖纸渐变、顶部结果色细线、对局结束 eyebrow、28px 标题、13px 副标题、细分隔线和 10.5px 提示。


## 克制版终局卡片

最终卡片：手机 260×108、大屏 300×108、直角平纸、**无阴影**、无 eyebrow、无顶部结果线、无分隔点、无提示；
标题 34px Noto Serif SC Black，副标题 14px，结果色只出现在副标题。重开交给底栏「再来一局」或直接点棋盘。


## 底栏字体对比

`compare-footer-font.png`：宋体 15 / Sans 14 / Sans 15，常态与确认态。
最终采用一条 300×44 的悬浮双区操作条；`compare-longbar.png` 是两枚独立按钮 vs 长操作条的对比。中间接缝和半区按压反馈已加强。


## 纸面质感

`compare-texture.png`：之前纯色纸面 vs 现在纸纤维 + 径向光池 + 棋盘内沿高光 + 底线渐变。
纤维是确定性绘制，缓存在静态层，不增加每帧成本。


## 小屏终局

`terminal-small-win.png` / `terminal-small-error.png`：320px 下卡片 240×108，将死标题 31px、异常标题 26px。


## 动效

- 吃子提示：纸卡 900ms 淡出，右上角小 `×`（见 `capture-flash.png`）。
- 终局卡：160ms 淡入 + 4px 上移。
- 升变面板：160ms 淡入。


## 背景加强预览

`compare-background-rich.png`：现在 vs 纸面加强（1400 根纤维 + 长纤维 + 暗角 + 更强光池 + 大尺度斑驳）。
这版只是对比渲染，代码暂未落地。


## 暗角与厚度

`compare-depth.png`：之前平面版 vs 现在加 2.5% 暗角、棋盘 2px 右下厚度、操作条 2px 右下纸边。


## 棋盘放大

`compare-board-8px.png`：满宽 390 vs 留 8px 的 374。手机留 8px，平板上限 720。


## 功能键图标预览

`icons-preview.png`：在现有双区操作条上加 16px 线性 `+` / `↶` 图标，保留文案、接缝和 44px 高度。
这版只是预览，代码未落地。


## 操作条位置对比

`compare-action-corners.png`：居中 320 vs 左下 192 vs 右下 192。均为文字版；192 宽下确认态只剩约 3px 内边距，实际落地建议 200–208。


## 方案一：居中图标 + 文案

`scheme1-icons.png`：320×44 居中双区操作条，左侧 `+ 新对局`，右侧 `↶ 悔棋`。


## 纯文字美化版

`text-beautified.png` / `text-beautified-confirm.png`：300×44 居中纯文字操作条，16px 宋体，短中缝，无图标。


## 凹字预览

`compare-deboss.png`：锐利文字 vs 墨色凹印预览。16px 下凹印会损失锐度，代码暂未落地。


## 新对局

单击「新对局」直接重置；操作条距棋盘 30px。


## 去软阴影 / 像素网格预览

`compare-print-pass.png`：现版（374 / 软阴影）vs 印刷版（376 / 硬边 / 无软阴影）。
这版只是预览，代码未落地；棋子仍是现有 Cburnett SVG path。


## 最终：印刷版

`print-after.png` / `final-ivory-selected.png`：平涂纸面 + 纸纤维、无软阴影、无暗角、8px 网格（376/304/280），棋盘 376、操作条 300。


## 坐标位置对比

`compare-coordinates.png`：A 全部坐标移到棋盘外（360 棋盘）vs B 只把字母移到棋盘下方（376 棋盘）。B 的左侧数字仍会被棋子遮挡。


## 操作栏两个自洽方向

`compare-actionbar-two.png`：A 印刷页脚（无卡片）vs B 卡片 + 线性图标。B 的新对局降为墨色 0.72，悔棋为主墨色。


## 操作栏材质对比

`compare-bar-material.png`：不透明卡片 / 透明描边卡 / 半透明+纸纹。三者都带线性图标与新对局降权；点击区域和 300×44 尺寸不变。


## 图标集对比

`icons-sets.png`：Lucide / Heroicons / Tabler 的 plus + undo 图标，16px。Lucide 的 undo-2 最清楚；Heroicons 1.5px 在 16px 下偏细。
