#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const QA = resolve(ROOT, 'qa');
const hasEngine = existsSync(resolve(ROOT, 'public/engine/stockfish.js'));
mkdirSync(QA, { recursive: true });

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find((path) => existsSync(path));
if (!executablePath) {
  console.error('找不到 Chrome/Chromium；设置 CHROME_PATH 后重试。');
  process.exit(1);
}

const failures = [];
function check(condition, message) {
  if (!condition) {
    failures.push(message);
    console.error(`✗ ${message}`);
  } else {
    console.log(`✓ ${message}`);
  }
}

const server = await startServer({ root: 'dist', port: 0 });
const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });

async function newPage(width, height, deviceScaleFactor = 2, query = '?engine=local') {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(server.url + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__pureChess && window.__pureChess.layout);
  await page.waitForTimeout(250);
  return { page, errors };
}

async function state(page) {
  return page.evaluate(() => window.__pureChess.getState());
}

async function layout(page) {
  return page.evaluate(() => window.__pureChess.layout);
}

function squarePoint(layoutData, square) {
  const files = 'abcdefgh';
  const file = files.indexOf(square[0]);
  const rank = Number(square[1]);
  const { x, y, square: size } = layoutData.board;
  return {
    x: x + file * size + size / 2,
    y: y + (8 - rank) * size + size / 2,
  };
}

async function tapSquare(page, square) {
  const l = await layout(page);
  const point = squarePoint(l, square);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(90);
}

async function waitForPlayerTurn(page) {
  await page.waitForFunction(() => {
    const app = window.__pureChess;
    return app && app.getState().phase === 'player';
  }, { timeout: 8000 });
}

try {
  const { page, errors } = await newPage(390, 844);
  let s = await state(page);
  check(s.phase === 'player' && s.ply === 0, '首屏：初始局面，玩家执白');
  const rendersBefore = await page.evaluate(() => window.__pureChess.renderCount);
  await page.waitForTimeout(350);
  const rendersAfter = await page.evaluate(() => window.__pureChess.renderCount);
  check(rendersAfter - rendersBefore <= 1, '静止局面不持续重绘');
  const layerReady = await page.evaluate(() => Boolean(window.__pureChess.staticLayer?.ready));
  check(layerReady, '静态棋盘缓存已建立');
  await page.screenshot({ path: resolve(QA, '01-initial.png') });

  await tapSquare(page, 'e2');
  s = await state(page);
  check(s.selected === 'e2', '点选兵后出现选中态');
  await page.screenshot({ path: resolve(QA, '02-selected.png') });

  await tapSquare(page, 'e4');
  s = await state(page);
  check(s.ply === 1 && s.phase === 'ai' && s.thinking, '落子后进入 AI 回合并显示思考态');
  await page.screenshot({ path: resolve(QA, '03-thinking.png') });

  await waitForPlayerTurn(page);
  s = await state(page);
  check(s.ply === 2, 'AI 已回应，双方各走一步');
  check(!s.thinking, 'AI 落子后思考态消失');
  await page.screenshot({ path: resolve(QA, '04-after-ai.png') });

  const l = await layout(page);
  await page.mouse.click(l.undo.x + l.undo.w / 2, l.undo.y + 36);
  await page.waitForTimeout(150);
  s = await state(page);
  check(s.ply === 0 && s.phase === 'player', '悔棋撤回双方各一步');

  await tapSquare(page, 'd2');
  await tapSquare(page, 'd4');
  await waitForPlayerTurn(page);
  s = await state(page);
  check(s.ply === 2, '第二盘可正常落子');

  const l2 = await layout(page);
  const newGamePoint = { x: l2.newGame.x + l2.newGame.w / 2, y: l2.newGame.y + 36 };

  // 从棋盘空白处滑到操作条再松手，不应触发
  const empty = { x: l2.board.x + l2.board.square * 4 + l2.board.square / 2, y: l2.board.y + l2.board.square * 3 + l2.board.square / 2 };
  await page.mouse.move(empty.x, empty.y);
  await page.mouse.down();
  await page.mouse.move(newGamePoint.x, newGamePoint.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  s = await state(page);
  check(s.ply === 2, '从棋盘滑到操作条松手不触发新对局');

  // 从操作条起手滑到棋盘，也不应变成棋盘点击
  const piece = squarePoint(l2, 'e2');
  await page.mouse.move(newGamePoint.x, newGamePoint.y);
  await page.mouse.down();
  await page.mouse.move(piece.x, piece.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  s = await state(page);
  check(s.ply === 2 && s.selected === null, '从操作条滑到棋盘不触发选子');

  // 单击新对局直接重置
  await page.mouse.click(newGamePoint.x, newGamePoint.y);
  await page.waitForTimeout(150);
  s = await state(page);
  check(s.ply === 0 && s.phase === 'player', '单击「新对局」直接重置棋盘');
  await page.screenshot({ path: resolve(QA, '05-new-game.png') });

  await page.evaluate(() => {
    const app = window.__pureChess;
    app.match.reset('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
    app.thinking = false;
    app.anim = null;
    app.error = null;
    app.dirty = true;
  });
  await page.waitForTimeout(200);
  s = await state(page);
  check(s.over === true && s.result?.kind === 'checkmate', '将死局面自动进入终局');
  await page.screenshot({ path: resolve(QA, '06-checkmate.png') });

  const versionPage = await newPage(390, 844, 2);
  const versionLayout = await layout(versionPage.page);
  await versionPage.page.mouse.move(versionLayout.width / 2, versionLayout.safeTop + 10);
  await versionPage.page.mouse.down();
  await versionPage.page.waitForTimeout(1300);
  check(
    await versionPage.page.evaluate(() => window.__pureChess.versionVisible === true),
    '顶部空白长按显示版本号',
  );
  await versionPage.page.mouse.up();
  await versionPage.page.screenshot({ path: resolve(QA, '18-version.png') });
  check(versionPage.errors.length === 0, `版本手势无脚本错误（${versionPage.errors.join(' | ') || '0'}）`);
  await versionPage.page.close();

  const l3 = await layout(page);
  await page.mouse.click(l3.board.x + l3.board.size / 2, l3.board.y + l3.board.size / 2);
  await page.waitForTimeout(150);
  s = await state(page);
  const dismissed = await page.evaluate(() => window.__pureChess.terminalDismissed === true);
  check(s.over && dismissed, '终局点击棋盘只关闭终局卡，不重开');
  await page.mouse.click(
    l3.terminalNewGame.x + l3.terminalNewGame.w / 2,
    l3.terminalNewGame.y + l3.terminalNewGame.h / 2,
  );
  await page.waitForTimeout(150);
  s = await state(page);
  check(s.ply === 0 && !s.over, '终局点击「再来一局」重开');

  await tapSquare(page, 'e2');
  await tapSquare(page, 'e4');
  await waitForPlayerTurn(page);
  s = await state(page);
  check(s.ply === 2, '重开后可以继续对弈');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__pureChess && window.__pureChess.layout);
  await page.waitForTimeout(250);
  s = await state(page);
  check(s.ply === 2 && s.phase === 'player', '刷新后从本地存档恢复对局');
  await page.screenshot({ path: resolve(QA, '07-restored.png') });

  const pressLayout = await layout(page);
  await page.mouse.move(pressLayout.newGame.x + pressLayout.newGame.w / 2, pressLayout.newGame.y + 36);
  await page.mouse.down();
  await page.waitForTimeout(60);
  const pressed = await page.evaluate(() => window.__pureChess.pressedControl);
  check(pressed === 'new', '底栏按压态');
  await page.screenshot({ path: resolve(QA, '15-press-new-game.png') });
  await page.mouse.up();
  await page.waitForTimeout(80);

  check(errors.length === 0, `无页面脚本错误（${errors.join(' | ') || '0'}）`);
  await page.close();

  const promo = await newPage(390, 844, 2, '?engine=local');
  await promo.page.evaluate(() => {
    const app = window.__pureChess;
    app.match.reset('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
    app.pendingPromotion = null;
    app.dirty = true;
    app._persist();
  });
  await promo.page.waitForTimeout(200);
  await tapSquare(promo.page, 'b7');
  await tapSquare(promo.page, 'b8');
  let promoState = await state(promo.page);
  check(promoState.promotion === 'b8', '升变时就地显示四子面板');
  await promo.page.screenshot({ path: resolve(QA, '12-promotion-panel.png') });

  const promoLayout = await layout(promo.page);
  const promoCell = promoLayout.board.square;
  const promoWidth = promoCell * 4;
  const promoPointer = promoLayout.board.x + promoCell * 1 + promoCell / 2;
  const promoPanelX = Math.max(
    promoLayout.board.x,
    Math.min(promoLayout.board.x + promoLayout.board.size - promoWidth, promoPointer - promoWidth / 2),
  );
  const promoPanelY = promoLayout.board.y - promoCell - 10;
  await promo.page.mouse.click(promoPanelX + promoCell / 2, promoPanelY + promoCell / 2);
  await promo.page.waitForTimeout(250);
  const promoHistory = await promo.page.evaluate(() => window.__pureChess.match.history.map((m) => ({
    from: m.from,
    to: m.to,
    promotion: m.promotion,
  })));
  check(promoHistory[0]?.promotion === 'q', '升变面板选择后后落地');
  promoState = await state(promo.page);
  check(promoState.promotion === null, '选择后升变面板消失');
  await promo.page.screenshot({ path: resolve(QA, '13-promotion-queen.png') });
  check(promo.errors.length === 0, `升变页面无脚本错误（${promo.errors.join(' | ') || '0'}）`);
  await promo.page.close();

  const drag = await newPage(390, 844, 2, '?engine=local');
  const dragLayout = await layout(drag.page);
  const dragFrom = squarePoint(dragLayout, 'e2');
  const dragTo = squarePoint(dragLayout, 'e4');
  await drag.page.mouse.move(dragFrom.x, dragFrom.y);
  await drag.page.mouse.down();
  await drag.page.mouse.move(dragTo.x, dragTo.y, { steps: 8 });
  const dragging = await drag.page.evaluate(() => Boolean(window.__pureChess.drag));
  check(dragging, '拖动时显示被拖起的棋子');
  await drag.page.screenshot({ path: resolve(QA, '14-drag.png') });
  await drag.page.mouse.up();
  await drag.page.waitForTimeout(220);
  const dragState = await state(drag.page);
  check(dragState.ply === 1 && dragState.phase === 'ai', '拖拽落子后进入 AI 回合');
  check(drag.errors.length === 0, `拖拽页面无脚本错误（${drag.errors.join(' | ') || '0'}）`);
  await drag.page.close();

  const resign = await newPage(390, 844, 2, '?engine=local');
  await tapSquare(resign.page, 'e2');
  await tapSquare(resign.page, 'e4');
  await waitForPlayerTurn(resign.page);
  const resignLayout = await layout(resign.page);
  await resign.page.mouse.click(
    resignLayout.resign.x + resignLayout.resign.w / 2,
    resignLayout.resign.y + resignLayout.resign.h / 2,
  );
  await resign.page.waitForTimeout(100);
  check(
    await resign.page.evaluate(() => window.__pureChess.confirmResign === true),
    '认输一次进入确认态',
  );
  await resign.page.screenshot({ path: resolve(QA, '16-resign-confirm.png') });
  await resign.page.mouse.click(
    resignLayout.resign.x + resignLayout.resign.w / 2,
    resignLayout.resign.y + resignLayout.resign.h / 2,
  );
  await resign.page.waitForTimeout(250);
  const resignState = await state(resign.page);
  check(resignState.over && resignState.result?.kind === 'resign', '认输二次确认后进入终局');
  await resign.page.screenshot({ path: resolve(QA, '17-resign-terminal.png') });
  check(resign.errors.length === 0, `认输页面无脚本错误（${resign.errors.join(' | ') || '0'}）`);
  await resign.page.close();

  const small = await newPage(320, 568, 2);
  const smallLayout = await layout(small.page);
  check(smallLayout.board.size <= 304.5, '320px 宽屏幕棋盘不溢出');
  check(smallLayout.width === 320, '320px 屏幕布局宽正确');
  await small.page.screenshot({ path: resolve(QA, '08-small-320.png') });
  check(small.errors.length === 0, `320px 无页面脚本错误（${small.errors.join(' | ') || '0'}）`);
  await small.page.close();

  const desktop = await newPage(1200, 900, 1);
  const desktopBox = await desktop.page.evaluate(() => {
    const rect = document.getElementById('stage').getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  });
  check(Math.round(desktopBox.width) === 390, '桌面预览使用 390px 手机画框');
  await desktop.page.screenshot({ path: resolve(QA, '09-desktop.png') });
  check(desktop.errors.length === 0, `桌面预览无页面脚本错误（${desktop.errors.join(' | ') || '0'}）`);
  await desktop.page.close();

  if (hasEngine) {
    const sf = await newPage(390, 844, 2, '?engine=stockfish&skill=6&movetime=700');
    await sf.page.waitForTimeout(600);
    await tapSquare(sf.page, 'e2');
    await tapSquare(sf.page, 'e4');
    await waitForPlayerTurn(sf.page);
    const sfState = await state(sf.page);
    check(sfState.ply === 2 && sfState.engine === 'stockfish', 'Stockfish Worker 接手 AI 并返回合法着法');
    check(sfState.level === 4, '隐藏水平档位初始为 4');
    await sf.page.screenshot({ path: resolve(QA, '11-stockfish.png') });
    check(sf.errors.length === 0, `Stockfish 页面无脚本错误（${sf.errors.join(' | ') || '0'}）`);
    await sf.page.close();

    const levelPage = await newPage(390, 844, 2, '?engine=local');
    await levelPage.page.evaluate(() => localStorage.setItem('pure-chess.level', '7'));
    await levelPage.page.reload({ waitUntil: 'networkidle' });
    await levelPage.page.waitForFunction(() => window.__pureChess && window.__pureChess.layout);
    const levelState = await state(levelPage.page);
    check(levelState.level === 7, '隐藏水平档位可从本地存档恢复');
    await levelPage.page.close();
  } else {
    console.log('· 跳过 Stockfish QA（先运行 npm run engine:install）');
  }
} finally {
  await browser.close();
  await server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} 项失败`);
  process.exit(1);
}
console.log(`\n全部通过；截图在 ${QA}`);
