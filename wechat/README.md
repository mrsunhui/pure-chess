# 微信小游戏壳

构建产物不提交；首次和改代码后在项目根目录执行：

```bash
npm run engine:install   # 可选：不装则全程本地陪练
npm run build:wechat
```

1. 用微信开发者工具「导入项目」，目录选择本 `wechat/` 文件夹。
2. `project.config.json` 里的 `appid` 是 `touristappid`，正式发布前换成自己的小游戏 AppID。
3. `game.json` 把 `workers/` 配成 **Worker 分包**；主包约 100 KB，引擎分包 1.51 MB。
   启动时 `wx.preDownloadSubpackage` 后台预下载，就绪前先用本地陪练，之后切 Stockfish。

Stockfish 为 GPLv3；发布前必须处理源码提供与许可证声明。
