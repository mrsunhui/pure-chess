/**
 * BILINGUAL FILE HEADER / 中英双语文件头
 * File / 文件: src/render/svg-path.js
 * ZH: SVG path 解析与 Canvas 描边。
 * EN: SVG path parser and Canvas tracer.
 * Inputs / 输入: SVG path strings.
 * Outputs / 输出: parsePath()/tracePath().
 * Reuse / 复用: High: generic SVG path utility.
 */

/**
 * 极简 SVG path 解析器。
 *
 * 只支持棋子素材实际使用的命令：M L H V C S Q T A Z（大小写）。
 * 弧线在解析阶段转成三次贝塞尔，运行时只需 moveTo/lineTo/bezierCurveTo/
 * quadraticCurveTo/closePath，兼容微信 Canvas 2D 与浏览器。
 */

const CMD_RE = /[MmLlHhVvCcSsQqTtAaZz]/;
const NUM_RE = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/;

function tokenize(d) {
  const out = [];
  let i = 0;
  while (i < d.length) {
    const ch = d[i];
    if (ch === ',' || ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') {
      i += 1;
      continue;
    }
    if (CMD_RE.test(ch)) {
      out.push(ch);
      i += 1;
      continue;
    }
    const slice = d.slice(i);
    const m = NUM_RE.exec(slice);
    if (!m) throw new Error(`无法解析路径片段: ${slice.slice(0, 24)}`);
    out.push(Number.parseFloat(m[0]));
    i += m[0].length;
  }
  return out;
}

function reflect(px, py, x, y) {
  return [2 * x - px, 2 * y - py];
}

/**
 * SVG 端点参数弧 → 若干段三次贝塞尔（每段不超过 90°）。
 */
function arcToCubics(x1, y1, rx, ry, phiDeg, largeArc, sweep, x2, y2) {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [['L', x2, y2]];

  const phi = (phiDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (Boolean(largeArc) === Boolean(sweep) ? -1 : 1) *
    Math.sqrt(Math.max(0, denominator === 0 ? 0 : numerator / denominator));
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * ((-ry * x1p) / rx);
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = Math.atan2(uy, ux);
  let delta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;

  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
  const step = delta / segments;
  const alpha = (4 / 3) * Math.tan(step / 4);
  const ops = [];
  for (let i = 0; i < segments; i += 1) {
    const a1 = theta1 + step * i;
    const a2 = a1 + step;
    const cos1 = Math.cos(a1);
    const sin1 = Math.sin(a1);
    const cos2 = Math.cos(a2);
    const sin2 = Math.sin(a2);

    const p1x = cx + cosPhi * rx * cos1 - sinPhi * ry * sin1;
    const p1y = cy + sinPhi * rx * cos1 + cosPhi * ry * sin1;
    const p2x = cx + cosPhi * rx * cos2 - sinPhi * ry * sin2;
    const p2y = cy + sinPhi * rx * cos2 + cosPhi * ry * sin2;

    const d1x = -cosPhi * rx * sin1 - sinPhi * ry * cos1;
    const d1y = -sinPhi * rx * sin1 + cosPhi * ry * cos1;
    const d2x = -cosPhi * rx * sin2 - sinPhi * ry * cos2;
    const d2y = -sinPhi * rx * sin2 + cosPhi * ry * cos2;

    ops.push([
      'C',
      p1x + alpha * d1x, p1y + alpha * d1y,
      p2x - alpha * d2x, p2y - alpha * d2y,
      p2x, p2y,
    ]);
  }
  return ops;
}

/**
 * @param {string} d SVG path 数据
 * @returns {Array<Array<string|number>>} 绘制指令
 */
export function parsePath(d) {
  const tokens = tokenize(d);
  const ops = [];
  let i = 0;
  let cmd = null;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let lastCubic = null;
  let lastQuad = null;

  const next = () => {
    const v = tokens[i];
    i += 1;
    if (typeof v !== 'number') throw new Error(`路径 ${d.slice(0, 18)}… 缺少数字`);
    return v;
  };

  while (i < tokens.length) {
    if (typeof tokens[i] === 'string') cmd = tokens[i++];
    if (!cmd) throw new Error('路径以数字开头或 Z 后继续出现数字');
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;

    switch (upper) {
      case 'M': {
        const nx = next();
        const ny = next();
        x = rel ? x + nx : nx;
        y = rel ? y + ny : ny;
        startX = x;
        startY = y;
        ops.push(['M', x, y]);
        lastCubic = null;
        lastQuad = null;
        // M 后续隐式为 L/l
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L': {
        const nx = next();
        const ny = next();
        x = rel ? x + nx : nx;
        y = rel ? y + ny : ny;
        ops.push(['L', x, y]);
        lastCubic = null;
        lastQuad = null;
        break;
      }
      case 'H': {
        const nx = next();
        x = rel ? x + nx : nx;
        ops.push(['L', x, y]);
        lastCubic = null;
        lastQuad = null;
        break;
      }
      case 'V': {
        const ny = next();
        y = rel ? y + ny : ny;
        ops.push(['L', x, y]);
        lastCubic = null;
        lastQuad = null;
        break;
      }
      case 'C': {
        const c1x = rel ? x + next() : next();
        const c1y = rel ? y + next() : next();
        const c2x = rel ? x + next() : next();
        const c2y = rel ? y + next() : next();
        x = rel ? x + next() : next();
        y = rel ? y + next() : next();
        ops.push(['C', c1x, c1y, c2x, c2y, x, y]);
        lastCubic = [c2x, c2y];
        lastQuad = null;
        break;
      }
      case 'S': {
        const [c1x, c1y] = lastCubic ? reflect(lastCubic[0], lastCubic[1], x, y) : [x, y];
        const c2x = rel ? x + next() : next();
        const c2y = rel ? y + next() : next();
        x = rel ? x + next() : next();
        y = rel ? y + next() : next();
        ops.push(['C', c1x, c1y, c2x, c2y, x, y]);
        lastCubic = [c2x, c2y];
        lastQuad = null;
        break;
      }
      case 'Q': {
        const cx1 = rel ? x + next() : next();
        const cy1 = rel ? y + next() : next();
        x = rel ? x + next() : next();
        y = rel ? y + next() : next();
        ops.push(['Q', cx1, cy1, x, y]);
        lastQuad = [cx1, cy1];
        lastCubic = null;
        break;
      }
      case 'T': {
        const [cx1, cy1] = lastQuad ? reflect(lastQuad[0], lastQuad[1], x, y) : [x, y];
        x = rel ? x + next() : next();
        y = rel ? y + next() : next();
        ops.push(['Q', cx1, cy1, x, y]);
        lastQuad = [cx1, cy1];
        lastCubic = null;
        break;
      }
      case 'A': {
        const rx = next();
        const ry = next();
        const rot = next();
        const large = next();
        const sweep = next();
        const ex = next();
        const ey = next();
        const nx = rel ? x + ex : ex;
        const ny = rel ? y + ey : ey;
        ops.push(...arcToCubics(x, y, rx, ry, rot, large, sweep, nx, ny));
        x = nx;
        y = ny;
        lastCubic = null;
        lastQuad = null;
        break;
      }
      case 'Z': {
        ops.push(['Z']);
        x = startX;
        y = startY;
        lastCubic = null;
        lastQuad = null;
        cmd = null;
        break;
      }
      default:
        throw new Error(`不支持的 SVG 命令: ${cmd}`);
    }
  }
  return ops;
}

/** 把解析结果写入 Canvas 2D 路径。 */
export function tracePath(ctx, ops) {
  for (const op of ops) {
    switch (op[0]) {
      case 'M': ctx.moveTo(op[1], op[2]); break;
      case 'L': ctx.lineTo(op[1], op[2]); break;
      case 'C': ctx.bezierCurveTo(op[1], op[2], op[3], op[4], op[5], op[6]); break;
      case 'Q': ctx.quadraticCurveTo(op[1], op[2], op[3], op[4]); break;
      case 'Z': ctx.closePath(); break;
      default: break;
    }
  }
}
