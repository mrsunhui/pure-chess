# 许可与分发说明

> 这不是法律意见。发布前请让律师/合规同学确认，特别是 GPLv3 与微信平台规则。

## 仓库代码

- 本项目代码：MIT，见 `LICENSE`。
- 棋子图形：CC BY-SA 3.0，见 `NOTICE`。
- Noto Serif SC 字体：SIL OFL 1.1，见 `assets/fonts/OFL.txt`。
- chess.js：MIT，见 `NOTICE`。
- Lucide 图标：ISC（部分源自 Feather，MIT），见 `NOTICE` 与 `LICENSES/ISC-Lucide.txt`。
- Font Awesome `chess-knight` 品牌图标：CC BY 4.0，见 `NOTICE` 与 `LICENSES/CC-BY-4.0.txt`。

## 带 Stockfish 的构建

`npm run engine:install` 会把 `stockfish.js@10.0.2` 下载到 `public/engine/`，构建微信包时复制到 `wechat/workers/stockfish.js`。

Stockfish 是 GPLv3。**带引擎的构建物不是纯 MIT 分发**：

- 最稳妥的做法：把**整个带引擎的小游戏分发**按 GPLv3 处理；
- 本项目代码是 MIT，与 GPLv3 兼容，可以纳入 GPLv3 分发，但必须保留 MIT 声明；
- 必须提供对应源码（本项目 + Stockfish + Worker 桥接层）和 GPLv3 许可证文本；
- 具体检查清单见 `GPL_COMPLIANCE.md`。

## 不带引擎的构建

不执行 `engine:install`，或构建前删除 `public/engine/stockfish.js`：

```bash
npm run build:wechat   # 构建脚本会移除旧的 stockfish.js / Copying.txt
```

此时分发物不包含 Stockfish，可按 MIT + CC BY-SA 分发；AI 退回本地陪练，强度会下降。
