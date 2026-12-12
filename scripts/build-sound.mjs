#!/usr/bin/env node
/**
 * 生成落子音：实木棋子落在木质棋盘上的短促“笃”声。
 *
 * 目标不是电子 click，而是：
 *  - 2ms 以内的木质接触瞬态；
 *  - 低中频的木板/棋子共鸣；
 *  - 很短的衰减，不拖尾；
 *  - 低通过噪声，避免现在这种“沙沙”的杂音。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'assets/audio/click.wav');
const SR = 44100;
const DURATION = 0.18;
const FRAMES = Math.floor(SR * DURATION);

let seed = 0x6d2b79f5;
function noise() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 0xffffffff) * 2 - 1;
}

// 木板 + 木棋子的非谐模态，避免像单一正弦“哔”声。
const MODES = [
  { freq: 158, amp: 0.46, decay: 15, phase: 0.1 },
  { freq: 286, amp: 0.34, decay: 19, phase: 1.4 },
  { freq: 472, amp: 0.20, decay: 25, phase: 2.2 },
  { freq: 716, amp: 0.12, decay: 32, phase: 0.7 },
  { freq: 1080, amp: 0.055, decay: 40, phase: 2.9 },
];

const samples = new Float64Array(FRAMES);
// 两级一阶低通，把接触噪声压到木头的中低频，而不是白噪声。
const lpAlpha = 1 - Math.exp((-2 * Math.PI * 2400) / SR);
const hpAlpha = 1 - Math.exp((-2 * Math.PI * 180) / SR);
let low1 = 0;
let low2 = 0;
let highState = 0;

for (let i = 0; i < FRAMES; i += 1) {
  const t = i / SR;
  const attack = Math.min(1, t / 0.0018);
  const body = attack * Math.exp(-t * 21);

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
  const contact = (low2 - highState) * Math.exp(-t * 190);

  // 轻微的第二接触，像棋子落稳时的一下轻碰；只保留很低的量。
  const bounce = t > 0.007
    ? (low2 - highState) * Math.exp(-(t - 0.007) * 240) * 0.16
    : 0;

  const woodBody = Math.sin(2 * Math.PI * 92 * t) * Math.exp(-t * 24) * 0.10;
  const fadeStart = DURATION - 0.025;
  const fade = t > fadeStart ? Math.max(0, (DURATION - t) / 0.025) : 1;
  samples[i] = (modal * 0.58 + contact * 0.42 + bounce + woodBody) * body * fade;
}

let peak = 0;
for (const value of samples) peak = Math.max(peak, Math.abs(value));
const gain = peak > 0 ? 0.62 / peak : 0;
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
