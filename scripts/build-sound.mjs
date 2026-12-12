#!/usr/bin/env node
/**
 * 生成落子音：实木棋子落在木质棋盘上的短促“笃”声。
 *
 * A 版（0.66.1）：
 *  - 240ms，比旧 click 更长；
 *  - 128/225/372/610Hz 非谐木质模态；
 *  - 低通过接触噪声，频谱重心约 0.6kHz；
 *  - 轻微第二接触，不拖尾，不做电子高频 click。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'assets/audio/click.wav');
const SR = 44100;
const DURATION = 0.24;
const FRAMES = Math.floor(SR * DURATION);

let seed = 0x6d2b79f5;
function noise() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 0xffffffff) * 2 - 1;
}

const MODES = [
  { freq: 128, amp: 0.44, decay: 12, phase: 0.1 },
  { freq: 225, amp: 0.36, decay: 16, phase: 1.3 },
  { freq: 372, amp: 0.22, decay: 21, phase: 2.2 },
  { freq: 610, amp: 0.10, decay: 28, phase: 0.7 },
];

const samples = new Float64Array(FRAMES);
const lpAlpha = 1 - Math.exp((-2 * Math.PI * 1400) / SR);
const hpAlpha = 1 - Math.exp((-2 * Math.PI * 140) / SR);
let low1 = 0;
let low2 = 0;
let highState = 0;

for (let i = 0; i < FRAMES; i += 1) {
  const t = i / SR;
  const attack = Math.min(1, t / 0.003);
  const body = attack * Math.exp(-t * 17);

  let modal = 0;
  for (const mode of MODES) {
    modal += mode.amp
      * Math.sin(2 * Math.PI * mode.freq * t + mode.phase)
      * Math.exp(-t * mode.decay);
  }

  const n = noise();
  low1 += lpAlpha * (n - low1);
  low2 += lpAlpha * (low1 - low2);
  highState += hpAlpha * (low2 - highState);
  const contact = (low2 - highState) * Math.exp(-t * 130);
  const bounce = t > 0.009
    ? (low2 - highState) * Math.exp(-(t - 0.009) * 210) * 0.12
    : 0;
  const woodBody = Math.sin(2 * Math.PI * 88 * t) * Math.exp(-t * 22) * 0.08;
  const fadeStart = DURATION - 0.03;
  const fade = t > fadeStart ? Math.max(0, (DURATION - t) / 0.03) : 1;
  samples[i] = (modal * 0.66 + contact * 0.18 + bounce + woodBody) * body * fade;
}

let peak = 0;
for (const value of samples) peak = Math.max(peak, Math.abs(value));
const gain = peak > 0 ? 0.55 / peak : 0;
const data = Buffer.alloc(FRAMES * 2);
for (let i = 0; i < FRAMES; i += 1) {
  const value = Math.max(-1, Math.min(1, samples[i] * gain));
  data.writeInt16LE(Math.round(value * 32767), i * 2);
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(SR, 24);
header.writeUInt32LE(SR * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

await mkdir(resolve(ROOT, 'assets/audio'), { recursive: true });
await writeFile(OUT, Buffer.concat([header, data]));
console.log(`已生成木质落子音 ${OUT}`);
