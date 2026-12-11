import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout } from '../src/render/board.js';

test('手机底栏铺满宽度', () => {
  const layout = computeLayout(390, 844, 0, 0);
  assert.equal(layout.bar.contentX, 0);
  assert.equal(layout.bar.contentWidth, 390);
  assert.equal(layout.newGame.x, 0);
  assert.equal(layout.undo.x + layout.undo.w, 390);
});

test('大屏底栏限制在棋盘宽度内', () => {
  const layout = computeLayout(768, 1024, 0, 0);
  assert.ok(layout.bar.contentX > 0);
  assert.ok(layout.bar.contentWidth < 768);
  assert.equal(layout.undo.x + layout.undo.w, layout.bar.contentX + layout.bar.contentWidth);
  assert.ok(layout.newGame.w >= 44);
});

test('320px 小屏不溢出', () => {
  const layout = computeLayout(320, 568, 0, 0);
  assert.equal(layout.newGame.x, 0);
  assert.equal(layout.undo.x + layout.undo.w, 320);
  assert.ok(layout.board.x >= 0);
  assert.ok(layout.board.x + layout.board.size <= 320);
});
