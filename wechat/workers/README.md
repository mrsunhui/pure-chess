# Stockfish Worker（不提交）

构建时如果存在 `public/engine/stockfish.js`，`npm run build:wechat` 会把它复制到
本目录，供 `wx.createWorker('workers/stockfish.js')` 使用。

先执行：

```bash
npm run engine:install
npm run build:wechat
```

Stockfish 为 GPLv3；发布前必须处理源码提供与许可证声明。
