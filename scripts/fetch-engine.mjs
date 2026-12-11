#!/usr/bin/env node
/**
 * 下载单线程、无 SharedArrayBuffer 依赖的 Stockfish asm.js 构建。
 *
 * 为什么是 stockfish.js@10.0.2 的 stockfish.js：
 *  - 1.5MB 单文件，纯 JS，不要求 WebAssembly / SharedArrayBuffer；
 *  - 微信小游戏 Worker 的兼容面最大；
 *  - 支持 Skill Level 0–20、MultiPV、Hash 16；
 *  - 不支持 UCI_Elo（现代 NNUE 构建才有，但体积/线程要求更高）。
 *
 * 这是 GPLv3 代码，不提交进本仓库。发布前必须处理 GPL 合规。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/engine');
const VERSION = '10.0.2';
const BASE = `https://unpkg.com/stockfish.js@${VERSION}`;

await mkdir(OUT, { recursive: true });

async function download(name, target) {
  const response = await fetch(`${BASE}/${name}`, { redirect: 'follow' });
  if (!response.ok) throw new Error(`下载 ${name} 失败：HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  await writeFile(target, body);
  console.log(`${name}: ${(body.length / 1024).toFixed(1)} KB`);
}

await download('stockfish.js', resolve(OUT, 'stockfish.js'));
await download('Copying.txt', resolve(OUT, 'Copying.txt'));
console.log(`已写入 ${OUT}`);
