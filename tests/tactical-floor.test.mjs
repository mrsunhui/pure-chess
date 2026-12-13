import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { findTacticalFloor } from '../src/core/tactical-floor.js';
import { Match, PHASE } from '../src/core/match.js';

function assertLegal(fen, move) {
  assert.ok(move, 'expected a tactical floor move');
  const game = new Chess(fen);
  const applied = game.move({
    from: move.from,
    to: move.to,
    promotion: move.promotion,
  });
  assert.ok(applied, 'tactical floor move must be legal');
  return game;
}

test('优先级：一步将死必须走', () => {
  const fen = '8/8/8/8/8/6q1/5k2/7K b - - 0 1';
  const move = findTacticalFloor(fen);
  assert.ok(move);
  const game = assertLegal(fen, move);
  assert.equal(game.isCheckmate(), true);
});

test('白吃后：净收益 >=3 的自由吃子必须走', () => {
  const fen = '7k/8/8/3Q4/8/8/8/K2r4 b - - 0 1';
  const move = findTacticalFloor(fen);
  assert.deepEqual(move, { from: 'd1', to: 'd5' });
});

test('白吃兵：低于阈值，不触发战术底线', () => {
  const fen = '7k/8/8/3P4/8/8/8/K2r4 b - - 0 1';
  assert.equal(findTacticalFloor(fen), null);
});

test('被保护的兵：回吃损失大于收益，不触发', () => {
  const fen = '7k/8/8/3P4/4K3/8/q7/8 b - - 0 1';
  assert.equal(findTacticalFloor(fen), null);
});

test('兵吃后被回吃：净收益仍 >=3，必须走', () => {
  const fen = '7k/8/4p3/3Q4/4K3/8/8/8 b - - 0 1';
  const move = findTacticalFloor(fen);
  assert.deepEqual(move, { from: 'e6', to: 'd5' });
});

test('普通局面不触发', () => {
  const fen = '7k/8/8/8/8/8/8/K7 b - - 0 1';
  assert.equal(findTacticalFloor(fen), null);
});

test('白方回合不触发；无效 FEN 返回 null', () => {
  assert.equal(findTacticalFloor(new Chess().fen()), null);
  assert.equal(findTacticalFloor('not-a-fen'), null);
});

test('返回的着法必须合法', () => {
  const fen = '7k/8/8/3Q4/8/8/8/K2r4 b - - 0 1';
  const move = findTacticalFloor(fen);
  assertLegal(fen, move);
});

test('Match 集成：玩家送马后，战术底线可被合法执行', () => {
  const match = new Match('3r3k/8/8/8/8/2N5/8/K7 w - - 0 1');
  assert.ok(match.move('c3', 'd5'));
  const floor = findTacticalFloor(match.fen);
  assert.deepEqual(floor, { from: 'd8', to: 'd5' });
  const applied = match.applyAiMove(floor);
  assert.equal(applied.type, 'move');
  assert.equal(match.pieceAt('d5').type, 'r');
  assert.equal(match.phase, PHASE.PLAYER);
});

test('Match 集成：玩家送车后，战术底线可被合法执行', () => {
  const match = new Match('3q3k/8/8/8/8/8/8/K2R4 w - - 0 1');
  assert.ok(match.move('d1', 'd4'));
  const floor = findTacticalFloor(match.fen);
  assert.deepEqual(floor, { from: 'd8', to: 'd4' });
  const applied = match.applyAiMove(floor);
  assert.equal(applied.type, 'move');
  assert.equal(match.pieceAt('d4').type, 'q');
  assert.equal(match.phase, PHASE.PLAYER);
});
