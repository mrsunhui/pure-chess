# 微信小游戏壳

构建产物不提交；首次和改代码后在项目根目录执行：

```bash
npm run engine:install   # 可选：不装则全程本地陪练
npm run build:wechat
```

1. 用微信开发者工具「导入项目」，目录选择本 `wechat/` 文件夹。
2. `project.config.json` 在仓库里是 `touristappid`；本机导入开发者工具时必须换成真实小游戏 AppID，否则会报 `不存在此 AppID`，表现为黑屏。
3. `game.json` 把 `workers/` 配成 **Worker 分包**；主包约 100 KB，引擎分包 1.51 MB。
   启动时 `wx.preDownloadSubpackage` 后台预下载，就绪前先用本地陪练，之后切 Stockfish。

Stockfish 为 GPLv3；发布前必须处理源码提供与许可证声明。


## 开发工具黑屏排查

按顺序检查：

1. **`wechat/dist/game.js` 是否存在**
   - 它是构建产物，不提交；
   - 根入口 `wechat/game.js` 只负责 `require('./dist/game.js')`；
   - 清理仓库或首次拉取后先执行：

   ```bash
   npm run build:wechat:debug
   ```

2. **`project.config.json` 的 AppID**
   - 仓库里是 `touristappid`；
   - 开发者工具不能直接用这个 AppID 打开；
   - 本机改成真实 AppID 后再导入/打开。

3. **看模拟器 console**
   - 如果 console 为空且画面已出现，说明不是黑屏；
   - 如果报 `module ... is not defined` 或找不到 `dist/game.js`，回到第 1 步。

4. **不要一边清理 `wechat/dist` 一边让开发者工具运行**
   - 清理后必须重新构建，工具不会自动生成。
