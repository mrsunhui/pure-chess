#!/usr/bin/env node
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'wechat/dist/game.js');

await mkdir(resolve(ROOT, 'wechat/dist'), { recursive: true });
await mkdir(resolve(ROOT, 'wechat/audio'), { recursive: true });
await mkdir(resolve(ROOT, 'wechat/fonts'), { recursive: true });
await mkdir(resolve(ROOT, 'wechat/workers'), { recursive: true });
const legalDir = resolve(ROOT, 'wechat/legal');
await rm(legalDir, { recursive: true, force: true });
await mkdir(legalDir, { recursive: true });
await cp(resolve(ROOT, 'LICENSE'), resolve(legalDir, 'LICENSE.txt'));
await cp(resolve(ROOT, 'NOTICE'), resolve(legalDir, 'NOTICE.txt'));
await cp(resolve(ROOT, 'LICENSING.md'), resolve(legalDir, 'LICENSING.txt'));
await cp(resolve(ROOT, 'GPL_COMPLIANCE.md'), resolve(legalDir, 'GPL_COMPLIANCE.txt'));
await cp(resolve(ROOT, 'LICENSES/GPL-3.0.txt'), resolve(legalDir, 'GPL-3.0.txt'));
await cp(resolve(ROOT, 'LICENSES/ISC-Lucide.txt'), resolve(legalDir, 'ISC-Lucide.txt'));
await cp(resolve(ROOT, 'assets/fonts/OFL.txt'), resolve(legalDir, 'OFL-NotoSerifSC.txt'));

await cp(resolve(ROOT, 'assets/audio/click.wav'), resolve(ROOT, 'wechat/audio/click.wav'));
await cp(resolve(ROOT, 'assets/fonts/terminal-title.ttf'), resolve(ROOT, 'wechat/fonts/terminal-title.ttf'));
await cp(resolve(ROOT, 'assets/fonts/action-label.ttf'), resolve(ROOT, 'wechat/fonts/action-label.ttf'));
const hasEngine = existsSync(resolve(ROOT, 'public/engine/stockfish.js'));
const pkg = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8'));
const debug = process.env.PURE_CHESS_DEBUG === '1';
if (hasEngine) {
  await cp(resolve(ROOT, 'public/engine/stockfish.js'), resolve(ROOT, 'wechat/workers/stockfish.js'));
  await cp(resolve(ROOT, 'public/engine/Copying.txt'), resolve(ROOT, 'wechat/workers/Copying.txt'));
} else {
  await rm(resolve(ROOT, 'wechat/workers/stockfish.js'), { force: true });
  await rm(resolve(ROOT, 'wechat/workers/Copying.txt'), { force: true });
}

await build({
  absWorkingDir: ROOT,
  // Debug entry loads the HUD; release entry never imports it.
  // debug 入口加载 HUD；正式入口完全不引用它。
  entryPoints: [
    debug ? 'src/debug/wechat-debug-entry.js' : 'src/platform/wechat-entry.js',
  ],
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
    __STOCKFISH__: JSON.stringify(hasEngine),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __PURE_CHESS_DEBUG__: JSON.stringify(debug),
  },
  logLevel: 'info',
});

const info = await stat(OUT);
console.log(`微信小游戏构建完成：wechat/dist/game.js ${(info.size / 1024).toFixed(1)} KB，引擎 ${hasEngine ? '已复制' : '未安装'}`);
