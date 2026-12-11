import test from 'node:test';
import assert from 'node:assert/strict';
import { promotionHit, promotionPanelLayout } from '../src/render/board.js';

const layout = {
  board: { x: 0, y: 200, size: 400, square: 50 },
  safeTop: 0,
};

test('白方升变面板在棋盘上方，四子横向排列', () => {
  const promotion = { from: 'b7', to: 'b8', color: 'w' };
  const panel = promotionPanelLayout(layout, promotion);
  assert.deepEqual(panel.types, ['q', 'r', 'b', 'n']);
  assert.equal(panel.side, 'top');
  assert.equal(panel.y, 140);
  assert.equal(panel.h, 50);
  assert.equal(promotionHit(layout, promotion, 25, 165), 'q');
  assert.equal(promotionHit(layout, promotion, 75, 165), 'r');
  assert.equal(promotionHit(layout, promotion, 125, 165), 'b');
  assert.equal(promotionHit(layout, promotion, 175, 165), 'n');
  assert.equal(promotionHit(layout, promotion, 25, 250), null);
});

test('黑方升变面板在棋盘下方', () => {
  const promotion = { from: 'b2', to: 'b1', color: 'b' };
  const panel = promotionPanelLayout(layout, promotion);
  assert.equal(panel.side, 'bottom');
  assert.equal(panel.y, 610);
  assert.equal(promotionHit(layout, promotion, 25, 635), 'q');
  assert.equal(promotionHit(layout, promotion, 175, 635), 'n');
});

test('靠近边线时面板被夹在棋盘宽度内', () => {
  const promotion = { from: 'a7', to: 'a8', color: 'w' };
  const panel = promotionPanelLayout(layout, promotion);
  assert.equal(panel.x, 0);
  assert.equal(panel.x + panel.w, 200);
  assert.equal(promotionHit(layout, promotion, 25, 165), 'q');
});
