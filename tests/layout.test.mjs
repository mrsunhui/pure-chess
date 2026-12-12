import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout, hitTest } from '../src/render/board.js';

test('手机：棋盘下方一条悬浮操作条', () => {
  const layout = computeLayout(390, 844, 0, 0);
  assert.ok(layout.newGame.x > 0);
  assert.ok(layout.undo.x + layout.undo.w < 390);
  assert.equal(layout.newGame.h, 44);
  assert.equal(layout.newGame.y, layout.undo.y);
  assert.equal(layout.newGame.w, layout.resign.w);
  assert.equal(layout.resign.w, layout.undo.w);
  assert.equal(layout.newGame.x + layout.newGame.w, layout.resign.x);
  assert.equal(layout.resign.x + layout.resign.w, layout.undo.x);
  assert.equal(layout.terminalNewGame.w, layout.terminalUndo.w);
  assert.equal(layout.terminalNewGame.x + layout.terminalNewGame.w, layout.terminalUndo.x);
  assert.equal(layout.newGame.y, layout.board.y + layout.board.size + 30);
  assert.equal(layout.bar.contentX, layout.newGame.x);
  assert.equal(layout.bar.contentWidth, layout.undo.x + layout.undo.w - layout.newGame.x);
  assert.ok(layout.bar.contentWidth <= 320);
});

test('大屏：操作条仍居中且不贴边', () => {
  const layout = computeLayout(768, 1024, 0, 0);
  assert.ok(layout.newGame.x > 0);
  assert.ok(layout.undo.x + layout.undo.w < 768);
  assert.ok(layout.newGame.w >= 44);
  assert.equal(layout.newGame.y, layout.board.y + layout.board.size + 30);
});

test('320px 小屏：操作条不溢出', () => {
  const layout = computeLayout(320, 568, 0, 0);
  assert.ok(layout.newGame.x > 0);
  assert.ok(layout.undo.x + layout.undo.w < 320);
  assert.ok(layout.newGame.w >= 80);
  assert.ok(layout.board.x >= 0);
  assert.ok(layout.board.x + layout.board.size <= 320);
  assert.ok(layout.newGame.y + layout.newGame.h <= 568);
  assert.equal(hitTest(layout, layout.resign.x + 5, layout.resign.y + 5).type, 'resign');
  assert.equal(hitTest(layout, layout.terminalNewGame.x + 5, layout.terminalNewGame.y + 5, true).type, 'new');
  assert.equal(hitTest(layout, layout.terminalUndo.x + 5, layout.terminalUndo.y + 5, true).type, 'undo');
});

test('终局卡在手机上 260，平板 300', async () => {
  const { terminalCardRect } = await import('../src/render/board.js');
  const phone = computeLayout(390, 844, 0, 0);
  const tablet = computeLayout(768, 1024, 0, 0);
  const small = computeLayout(320, 568, 0, 0);
  assert.equal(terminalCardRect(phone).w, 260);
  assert.equal(terminalCardRect(tablet).w, 300);
  assert.equal(terminalCardRect(small).w, 240);
});

test('上方空间不足时升变面板翻到棋盘下方', async () => {
  const { promotionPanelLayout } = await import('../src/render/board.js');
  const short = {
    width: 390,
    height: 600,
    safeTop: 0,
    safeBottom: 0,
    board: { x: 16, y: 30, size: 400, square: 50 },
    bar: { top: 550 },
  };
  const panel = promotionPanelLayout(short, { from: 'b7', to: 'b8', color: 'w' });
  assert.equal(panel.side, 'bottom');
  assert.ok(panel.y + panel.h <= short.bar.top);
});
