#!/usr/bin/env node
/**
 * 在没有微信开发者工具的环境里，用浏览器 + wx mock 跑一遍小游戏 bundle。
 * 只验证“入口能启动、触摸能走子、渲染不报错”，不能替代真机验证。
 */
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const QA = resolve(ROOT, 'qa');
await mkdir(QA, { recursive: true });

const candidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const executablePath = candidates.find((path) => existsSync(path));
if (!executablePath) {
  console.error('找不到 Chrome/Chromium；设置 CHROME_PATH 后重试。');
  process.exit(1);
}

const server = await startServer({ root: '.', port: 0 });
const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') {
    const url = message.location()?.url || '';
    if (url.endsWith('/favicon.ico')) return;
    errors.push(message.text());
  }
});

const harness = `<!doctype html><html><body style="margin:0;background:#ddd">
<link rel="icon" href="data:,">
<script>
  const state = { start: null, move: null, end: null };
  window.__wxMock = state;
  window.wx = {
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenHeight: 844, pixelRatio: 2, safeArea: { top: 0, bottom: 844 } }),
    createCanvas: () => { const c = document.createElement('canvas'); c.style.width = '390px'; c.style.height = '844px'; document.body.appendChild(c); return c; },
    createOffscreenCanvas: () => document.createElement('canvas'),
    onTouchStart: (cb) => { state.start = cb; },
    onTouchMove: (cb) => { state.move = cb; },
    onTouchEnd: (cb) => { state.end = cb; },
    onTouchCancel: (cb) => { state.cancel = cb; },
    onHide: () => {}, onShow: () => {}, onWindowResize: () => {},
    getStorageSync: (k) => localStorage.getItem(k) || '',
    setStorageSync: (k,v) => localStorage.setItem(k, JSON.stringify(v)),
    removeStorageSync: (k) => localStorage.removeItem(k),
    vibrateShort: () => {},
  };
  window.__tap = (x,y) => {
    const t = { clientX: x, clientY: y };
    if (state.start) state.start({ touches: [t] });
    if (state.end) state.end({ touches: [], changedTouches: [t] });
  };
</script>
<script src="/wechat/dist/game.js"></script>
</body></html>`;
await writeFile(resolve(QA, 'wechat-harness.html'), harness);
await page.goto(`${server.url}/qa/wechat-harness.html`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__pureChess && window.__pureChess.layout);
await page.waitForTimeout(250);
const appState = await page.evaluate(() => window.__pureChess.getState());
if (appState.phase !== 'player' || appState.ply !== 0) throw new Error('小游戏入口初始状态不正确');
const layerReady = await page.evaluate(() => Boolean(window.__pureChess.staticLayer?.ready));
if (!layerReady) throw new Error('小游戏静态棋盘缓存没有建立');
const layout = await page.evaluate(() => window.__pureChess.layout);
const point = (square) => {
  const files = 'abcdefgh';
  const f = files.indexOf(square[0]);
  const r = Number(square[1]);
  return {
    x: layout.board.x + f * layout.board.square + layout.board.square / 2,
    y: layout.board.y + (8 - r) * layout.board.square + layout.board.square / 2,
  };
};
await page.evaluate((p) => window.__tap(p.x, p.y), point('e2'));
await page.waitForTimeout(80);
await page.evaluate((p) => window.__tap(p.x, p.y), point('e4'));
await page.waitForFunction(() => window.__pureChess.getState().phase === 'player', { timeout: 8000 });
const after = await page.evaluate(() => window.__pureChess.getState());
if (after.ply !== 2) throw new Error(`小游戏触摸流程走子数不正确：${after.ply}`);
if (after.engine !== 'local' && after.engine !== 'stockfish') {
  throw new Error(`小游戏引擎状态异常：${after.engine}`);
}
await page.screenshot({ path: resolve(QA, '10-wechat-mock.png') });
if (errors.length > 0) throw new Error(`小游戏 bundle 报错：${errors.join(' | ')}`);

console.log(`✓ 微信小游戏 bundle 启动、渲染、触摸走子均通过（引擎：${after.engine}）`);
await browser.close();
await server.close();
