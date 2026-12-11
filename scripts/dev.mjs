#!/usr/bin/env node
import { context } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');

await mkdir(DIST, { recursive: true });
await cp(resolve(ROOT, 'index.html'), resolve(DIST, 'index.html'));

const ctx = await context({
  absWorkingDir: ROOT,
  entryPoints: { app: 'src/main.js' },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  sourcemap: true,
  minify: false,
  loader: { '.css': 'css' },
  logLevel: 'info',
});

await ctx.watch();
const handle = await startServer({ root: 'dist', port: 5173 });
console.log(`开发预览：\u001b[36m${handle.url}\u001b[0m`);
console.log('改动 src/ 后刷新页面即可；Ctrl+C 退出。');

const shutdown = async () => {
  await ctx.dispose();
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
