#!/usr/bin/env node
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');
const hasEngine = existsSync(resolve(ROOT, 'public/engine/stockfish.js'));
const pkg = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8'));

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });

await build({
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
  define: {
    __STOCKFISH__: JSON.stringify(hasEngine),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  logLevel: 'info',
});

await cp(resolve(ROOT, 'index.html'), resolve(DIST, 'index.html'));
if (existsSync(resolve(ROOT, 'public/engine'))) {
  await cp(resolve(ROOT, 'public/engine'), resolve(DIST, 'engine'), { recursive: true });
}
if (existsSync(resolve(ROOT, 'assets/audio'))) {
  await cp(resolve(ROOT, 'assets/audio'), resolve(DIST, 'audio'), { recursive: true });
}
if (existsSync(resolve(ROOT, 'assets/fonts'))) {
  await cp(resolve(ROOT, 'assets/fonts'), resolve(DIST, 'fonts'), { recursive: true });
}
if (existsSync(resolve(ROOT, 'assets/brand'))) {
  await cp(resolve(ROOT, 'assets/brand'), resolve(DIST, 'brand'), { recursive: true });
}

const js = await stat(resolve(DIST, 'app.js'));
const css = await stat(resolve(DIST, 'app.css'));
console.log(`Web 构建完成：app.js ${(js.size / 1024).toFixed(1)} KB，app.css ${(css.size / 1024).toFixed(1)} KB`);
