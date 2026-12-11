# 引擎资产（不提交）

`stockfish.js` 是从 `stockfish.js@10.0.2` 取出的单线程 asm.js 构建，约 1.5MB。
它不需要 WebAssembly，也不需要 SharedArrayBuffer，因此是微信小游戏 Worker
兼容面最大的选择。

```bash
npm run engine:install
```

- 许可：GPLv3，见同目录 `Copying.txt`。
- 当前版本不支持 `UCI_Elo`，只有 `Skill Level 0–20`；自动棋力匹配需要在
  Skill Level 之上再加人类失误层，或换支持 `UCI_Elo` 的现代构建。
- 该文件不进入 git；发布微信小游戏前必须处理 GPLv3 合规（源码提供、许可证声明）。
