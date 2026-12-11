# 微信小游戏壳

构建产物不提交；首次和改代码后在项目根目录执行 `npm run build:wechat`，再刷新开发者工具。

1. 用微信开发者工具「导入项目」，目录选择本 `wechat/` 文件夹。
2. `project.config.json` 里的 `appid` 是 `touristappid`，正式发布前替换成自己的小游戏 AppID。

当前把逻辑、渲染打进 `dist/game.js`；如果执行过 `npm run engine:install`，构建会把
Stockfish asm.js 复制到 `workers/stockfish.js`，并在 `game.js` 里通过 `wx.createWorker` 使用。
没有网络请求；引擎当前在主包（约 1.6 MB），后续移到分包。
