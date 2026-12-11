# Stockfish Worker

- `index.js`：提交的桥接层。负责微信 Worker 的
  `worker.onMessage/postMessage`、消息信封 `{ type, msg: { data } }`、
  `WRAPPER_PING/READY` 握手，以及把字符串 UCI 命令交给 Stockfish。
- `stockfish.js`：不提交，由 `npm run engine:install` 下载、
  `npm run build:wechat` 复制到本目录。

入口：

```js
wx.createWorker('workers/index.js')
```

`game.json` 必须声明：

```json
{ "workers": "workers" }
```

Stockfish 为 GPLv3；发布前必须处理源码提供与许可证声明。
