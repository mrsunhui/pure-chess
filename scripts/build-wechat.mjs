#!/usr/bin/env node
import { build } from 'esbuild';
import { mkdir, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'wechat/dist/game.js');

await mkdir(resolve(ROOT, 'wechat/dist'), { recursive: true });

await build({
  absWorkingDir: ROOT,
  entryPoints: ['src/platform/wechat-entry.js'],
  outfile: OUT,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2017'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  logLevel: 'info',
});

const info = await stat(OUT);
console.log(`微信小游戏构建完成：wechat/dist/game.js ${(info.size / 1024).toFixed(1)} KB`);
