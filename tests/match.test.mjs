import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, PHASE, describeMoveForAnimation } from '../src/core/match.js';

test('初始局面：玩家执白、无选中、无棋谱', () => {
  const match = new Match();
  assert.equal(match.phase, PHASE.PLAYER);
  assert.equal(match.turn, 'w');
  assert.equal(match.plyCount, 0);
  assert.equal(match.selected, null);
  assert.equal(match.canUndo, false);
  assert.equal(match.pieceAt('e2').type, 'p');
});

test('选中己方兵会给出合法落点，选中对方棋子会取消', () => {
  const match = new Match();
  const event = match.select('e2');
  assert.equal(event.type, 'select');
  assert.deepEqual(match.legal.map((m) => m.to).sort(), ['e3', 'e4']);
  const cleared = match.select('e7');
  assert.equal(cleared.type, 'deselect');
  assert.equal(match.selected, null);
});

test('玩家走子后进入 AI 回合，AI 走子后回到玩家回合', () => {
  const match = new Match();
  match.select('e2');
  const first = match.move('e2', 'e4');
  assert.equal(first.phase, PHASE.AI);
  assert.equal(match.turn, 'b');
  assert.equal(match.canUndo, false);

  const reply = match.applyAiMove({ from: 'e7', to: 'e5' });
  assert.equal(reply.phase, PHASE.PLAYER);
  assert.equal(match.turn, 'w');
  assert.deepEqual(match.lastMove, { from: 'e7', to: 'e5' });
  assert.equal(match.canUndo, true);
});

test('非法走子被拒绝；AI 期玩家不能走子', () => {
  const match = new Match();
  assert.equal(match.move('e2', 'e5'), null);
  match.select('e2');
  assert.equal(match.move('e2', 'e5'), null);
  match.move('e2', 'e4');
  assert.equal(match.phase, PHASE.AI);
  match.select('d2');
  assert.equal(match.selected, null);
  assert.equal(match.move('d2', 'd4'), null);
});

test('悔棋撤回双方各一步', () => {
  const match = new Match();
  match.select('e2');
  match.move('e2', 'e4');
  match.applyAiMove({ from: 'e7', to: 'e5' });
  assert.equal(match.undo(), true);
  assert.equal(match.plyCount, 0);
  assert.equal(match.lastMove, null);
  assert.equal(match.phase, PHASE.PLAYER);
  assert.equal(match.undo(), false);
});

test('将死判定与终局描述', () => {
  const match = new Match('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(match.phase, PHASE.OVER);
  assert.equal(match.checkSquare, 'h8');
  assert.deepEqual(match.result, { kind: 'checkmate', title: '将死', subtitle: '你获胜了' });
});

test('逼和判定', () => {
  const match = new Match('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1');
  assert.equal(match.phase, PHASE.OVER);
  assert.deepEqual(match.result, { kind: 'stalemate', title: '和棋', subtitle: '逼和' });
});

test('子力不足与五十回合', () => {
  const bare = new Match('4k3/8/8/8/8/8/4K3/8 w - - 0 1');
  assert.equal(bare.phase, PHASE.OVER);
  assert.equal(bare.result.kind, 'material');

  const fifty = new Match('7k/8/8/8/8/8/8/4K2R w - - 99 80');
  fifty.move('h1', 'h2');
  assert.equal(fifty.phase, PHASE.OVER);
  assert.equal(fifty.result.kind, 'fifty');
});

test('三次重复局面判定', () => {
  const match = new Match();
  const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (const lan of moves) {
    const from = lan.slice(0, 2);
    const to = lan.slice(2, 4);
    if (match.phase === PHASE.PLAYER) {
      match.select(from);
      match.move(from, to);
    } else {
      match.applyAiMove({ from, to });
    }
  }
  assert.equal(match.phase, PHASE.OVER);
  assert.equal(match.result.kind, 'repetition');
});

test('存档往返：保留着法历史、悔棋能力与动画信息', () => {
  const match = new Match();
  match.select('e2');
  const result = match.move('e2', 'e4');
  match.applyAiMove({ from: 'e7', to: 'e5' });
  const session = match.toSession();
  const restored = Match.fromSession(session);
  assert.equal(restored.fen, match.fen);
  assert.equal(restored.phase, PHASE.PLAYER);
  assert.equal(restored.plyCount, 2);
  assert.equal(restored.canUndo, true);
  assert.deepEqual(restored.lastMove, { from: 'e7', to: 'e5' });
  assert.equal(restored.undo(), true);
  assert.equal(restored.plyCount, 0);

  const info = describeMoveForAnimation(result.move);
  assert.equal(info.from, 'e2');
  assert.equal(info.to, 'e4');
  assert.equal(info.captured, null);
});

test('认输进入终局，并能从存档恢复', () => {
  const match = new Match();
  match.select('e2');
  match.move('e2', 'e4');
  match.applyAiMove({ from: 'e7', to: 'e5' });
  assert.equal(match.resign().kind, 'resign');
  assert.equal(match.phase, PHASE.OVER);
  assert.equal(match.result.subtitle, '你认输了');
  assert.equal(match.resign(), null);

  const restored = Match.fromSession(match.toSession());
  assert.equal(restored.phase, PHASE.OVER);
  assert.equal(restored.result.kind, 'resign');
  assert.equal(restored.canUndo, false);
});

test('易位动画包含车的信息', () => {
  const match = new Match('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  match.select('e1');
  const result = match.move('e1', 'g1');
  const info = describeMoveForAnimation(result.move);
  assert.deepEqual(info.castleRook, { from: 'h1', to: 'f1' });
});

test('吃过路兵动画指向被吃兵格', () => {
  const match = new Match('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  match.select('e5');
  const result = match.move('e5', 'd6');
  const info = describeMoveForAnimation(result.move);
  assert.equal(info.captured, 'p');
  assert.equal(info.capturedSquare, 'd5');
});
