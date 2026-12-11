# 棋子素材

12 个 SVG 为传统 Staunton 造型的国际象棋棋子。

- 作者：Colin M. L. Burnett（Wikimedia Commons 用户 Cburnett）
- 来源：https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces
- 许可：CC BY-SA 3.0 — https://creativecommons.org/licenses/by-sa/3.0/

这些文件仅作为构建源。`scripts/build-pieces.mjs` 会把路径数据提取到
`src/render/piece-paths.js`，运行时不需要加载 SVG，也不会发起网络请求。

棋子图形作为作品的组成部分按 CC BY-SA 3.0 使用；代码本身使用 MIT。
发布微信小游戏时，需在发布页/游戏详情页保留上述署名与许可链接。
