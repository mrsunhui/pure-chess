#!/usr/bin/env node
/**
 * 生成 GPLv3 源码分发归档。
 * 只包含本项目源码/文档/素材；Stockfish 源码按 GPL_COMPLIANCE.md 的上游链接单独提供。
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8'));
const outDir = resolve(ROOT, 'release');
const out = resolve(outDir, `pure-chess-source-v${pkg.version}.tar.gz`);

await mkdir(outDir, { recursive: true });
const excludes = [
  '.git',
  '.npm-cache',
  'node_modules',
  'dist',
  'qa',
  'release',
  'public/engine',
  'wechat/dist',
  'wechat/audio',
  'wechat/legal',
  'wechat/workers/stockfish.js',
  'wechat/workers/Copying.txt',
  '.DS_Store',
];
const args = ['-czf', out];
for (const pattern of excludes) args.push(`--exclude=${pattern}`);
args.push('-C', ROOT, '.');

execFileSync('tar', args, { stdio: 'inherit' });
const info = await stat(out);
console.log(`\n源码归档：${out}`);
console.log(`大小：${(info.size / 1024).toFixed(1)} KB`);
console.log('Stockfish 对应源码：https://github.com/official-stockfish/Stockfish/tree/sf_10');
