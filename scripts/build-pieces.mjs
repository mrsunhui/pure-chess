#!/usr/bin/env node
/**
 * 从 assets/pieces/*.svg 提取棋子路径，生成 src/render/piece-paths.js。
 *
 * 棋子造型：Colin M. L. Burnett（Cburnett），Wikimedia Commons，CC BY-SA 3.0。
 * 生成数据只保留绘制所需的路径与填色/描边语义，运行时不再解析 SVG。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'assets/pieces');
const OUT = resolve(ROOT, 'src/render/piece-paths.js');

const FILES = {
  w: { p: 'plt', n: 'nlt', b: 'blt', r: 'rlt', q: 'qlt', k: 'klt' },
  b: { p: 'pdt', n: 'ndt', b: 'bdt', r: 'rdt', q: 'qdt', k: 'kdt' },
};

const DEFAULT_STATE = {
  fill: '#000000',
  stroke: 'none',
  'stroke-width': '1.5',
  'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter',
};

function parseAttrs(raw) {
  const out = {};
  const re = /([a-zA-Z-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(raw))) out[m[1]] = m[2];
  return out;
}

function parseDeclarations(raw) {
  const out = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function normalize(color) {
  if (!color || color === 'none' || color === 'transparent') return 'none';
  if (/^#fff(?:fff)?$/i.test(color) || color.toLowerCase() === 'white') return 'light';
  if (/^#000(?:000)?$/i.test(color) || color.toLowerCase() === 'black') return 'dark';
  return 'dark';
}

function parseSvg(xml) {
  const shapes = [];
  const stack = [{ ...DEFAULT_STATE }];
  const re = /<\s*(\/?)\s*(g|path|circle)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const rawAttrs = m[3] || '';

    if (tag === 'g') {
      if (closing) {
        if (stack.length > 1) stack.pop();
      } else {
        const attrs = parseAttrs(rawAttrs);
        const style = parseDeclarations(attrs.style);
        delete attrs.style;
        stack.push({ ...stack[stack.length - 1], ...attrs, ...style });
      }
      continue;
    }
    if (closing) continue;

    const attrs = parseAttrs(rawAttrs);
    const style = parseDeclarations(attrs.style);
    delete attrs.style;
    const state = { ...stack[stack.length - 1], ...attrs, ...style };
    const f = normalize(state.fill);
    const s = normalize(state.stroke);
    const w = Number.parseFloat(state['stroke-width']) || 1.5;
    const cap = state['stroke-linecap'] || 'butt';
    const join = state['stroke-linejoin'] || 'miter';

    if (tag === 'path') {
      if (!state.d) continue;
      shapes.push({ d: state.d, f, s, w, cap, join });
    } else if (tag === 'circle') {
      const cx = Number.parseFloat(state.cx);
      const cy = Number.parseFloat(state.cy);
      const r = Number.parseFloat(state.r);
      if ([cx, cy, r].some(Number.isNaN)) continue;
      shapes.push({ c: [cx, cy, r], f, s, w, cap, join });
    }
  }
  return shapes;
}

function buildColor(color) {
  const out = {};
  for (const [type, suffix] of Object.entries(FILES[color])) {
    const xml = readFileSync(resolve(SRC, `Chess_${suffix}45.svg`), 'utf8');
    out[type] = parseSvg(xml);
  }
  return out;
}

const data = { w: buildColor('w'), b: buildColor('b') };
let pathCount = 0;
for (const color of Object.values(data)) {
  for (const shapes of Object.values(color)) pathCount += shapes.length;
}

const output = `/**
 * 棋子路径（自动生成，请勿直接编辑）
 *
 * 造型：Colin M. L. Burnett（Wikimedia Commons 用户 Cburnett）
 * 来源：https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces
 * 许可：CC BY-SA 3.0 — https://creativecommons.org/licenses/by-sa/3.0/
 *
 * 字段：
 *   d    SVG path 数据（绝对/相对命令混合，原样保留）
 *   c    [cx, cy, r] 圆（与 d 二选一）
 *   f    fill: 'light' | 'dark' | 'none'
 *   s    stroke: 'light' | 'dark' | 'none'
 *   w    描边宽度（SVG 45×45 坐标系）
 *   cap  line cap
 *   join line join
 *
 * 共 ${pathCount} 个图形。运行时由 src/render/svg-path.js 解析并缓存。
 */
export const PIECE_SHAPES = ${JSON.stringify(data, null, 2)};
`;

writeFileSync(OUT, output);
console.log(`已生成 ${OUT}：12 枚棋子，${pathCount} 个图形。`);
