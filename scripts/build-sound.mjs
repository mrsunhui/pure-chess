#!/usr/bin/env node
/** 生成一个很短的木质落子点击声（单声道 16-bit WAV）。 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'assets/audio/click.wav');
const sampleRate = 44100;
const duration = 0.05;
const frames = Math.floor(sampleRate * duration);
const data = Buffer.alloc(frames * 2);

let seed = 0x12345678;
function noise() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0xffffffff * 2 - 1;
}

for (let i = 0; i < frames; i += 1) {
  const t = i / sampleRate;
  const attack = Math.min(1, t / 0.002);
  const env = attack * Math.exp(-t * 70);
  const body = Math.sin(2 * Math.PI * 190 * t) * 0.55
    + Math.sin(2 * Math.PI * 430 * t) * 0.2
    + noise() * 0.25;
  const sample = Math.max(-1, Math.min(1, body * env * 0.7));
  data.writeInt16LE(Math.round(sample * 32767), i * 2);
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(sampleRate, 24);
header.writeUInt32LE(sampleRate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

await mkdir(resolve(ROOT, 'assets/audio'), { recursive: true });
await writeFile(OUT, Buffer.concat([header, data]));
console.log(`已生成 ${OUT}`);
