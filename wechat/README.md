# 微信小游戏壳

仓库已带一份 `dist/game.js` 构建产物；改了 `src/` 后，在项目根目录执行 `npm run build:wechat` 再刷新开发者工具。

1. 用微信开发者工具「导入项目」，目录选择本 `wechat/` 文件夹。
3. `project.config.json` 里的 `appid` 是 `touristappid`，正式发布前替换成自己的小游戏 AppID。

当前 M1 版本把逻辑、渲染、本地 AI 全部打进 `dist/game.js`，没有网络请求、没有分包。
后续接入 Stockfish WASM 时，引擎与 Worker 会作为分包放到这里，主包保持极小。
