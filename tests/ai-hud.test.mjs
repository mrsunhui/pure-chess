import test from 'node:test';
import assert from 'node:assert/strict';
import { hudAllowed, installAiHud } from '../src/debug/ai-hud.js';

function fakeApp() {
  return {
    platform: { now: () => 0 },
    layout: null,
    ctx: null,
    level: 4,
    pendingLevel: 4.2,
    blockGames: 1,
    thinking: false,
    engine: { name: 'local' },
    match: { turn: 'b', plyCount: 2 },
    _draw() {},
    async _runAi() { return null; },
  };
}

function withEnv(ver, fn) {
  const prev = globalThis.wx;
  globalThis.wx = { getAccountInfoSync: () => ({ miniProgram: { envVersion: ver } }) };
  try {
    fn();
  } finally {
    if (prev === undefined) delete globalThis.wx;
    else globalThis.wx = prev;
  }
}

test('体验版不安装 HUD', () => {
  withEnv('trial', () => {
    assert.equal(hudAllowed(), false);
    assert.equal(installAiHud(fakeApp()), null);
  });
});

test('正式版不安装 HUD', () => {
  withEnv('release', () => {
    assert.equal(hudAllowed(), false);
    assert.equal(installAiHud(fakeApp()), null);
  });
});

test('开发版安装 HUD，并可卸载', () => {
  withEnv('develop', () => {
    assert.equal(hudAllowed(), true);
    const app = fakeApp();
    const uninstall = installAiHud(app);
    assert.equal(typeof uninstall, 'function');
    assert.equal(app.__aiHudInstalled, true);
    uninstall();
    assert.equal(app.__aiHudInstalled, false);
  });
});
