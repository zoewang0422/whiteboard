// Stroke-order glyphs: unpacking and drawing. The page says where they come from: the teacher's page reads the
// files (hanzi.js), a student's page asks the teacher's page.
const cache = new Map();
const key = (std, ch) => std + ch;
let source = null;
/** f(characters, standard) promises { character: line of dict/strokes.txt or null }. */
export const glyphsFrom = (f) => { source = f; };

export const SOURCE = { moe: '教育部', ani: 'AnimCJK', mmh: '大陸筆順' };
const LOOK = { moe: { u: 2150, inset: 0.055 }, ani: { u: 1024, flip: true, inset: 0.03 }, mmh: { u: 1024, flip: true, inset: 0.03 } };

/** Characters, zhuyin, radicals and single strokes: everything that may have stroke data. */
export const isHan = (ch) => /[\u2e80-\u2fdf\u3007\u3105-\u312f\u31a0-\u31bf\u31c0-\u31ef\u3400-\u9fff\uf900-\ufaff]|[\ud840-\ud8bf][\udc00-\udfff]/.test(ch);

/** Load every character of a text; resolves once all are cached (null = no stroke data). */
export async function loadGlyphs(chars, std) {
  const need = [...new Set(chars)].filter((c) => isHan(c) && !cache.has(key(std, c)));
  if (!need.length) return;
  const got = await source(need, std);
  for (const c of need) {
    if (!(c in got)) continue;                                                  // not a word of this class any more
    const g = got[c] ? unpack(got[c]) : null, l = g && LOOK[g.src];
    cache.set(key(std, c), g ? { ...l, src: g.src, n: g.s.length, path: g.s.map((s) => new Path2D(s[0])), med: g.s.map((s) => median(s[1], l.u)) } : null);
  }
}

// ---------------------------------------------------------------- the packed form

/**
 * One line of dict/strokes.txt -> { src, s: [[outline, centre line], …] }, outline = SVG path, centre line = [[x, y, width?], …].
 * The numbers are exactly the published ones; only the way of writing them is shorter:
 *   strokes are separated by a space, the parts of a stroke by "!":  flags ! points … ! centre line
 *   points: steps from one point to the next. flags, six to a character: 1 = the outline passes through the point, 0 = it
 *   only bends towards it. Two bends in a row pass halfway between them, as in font files, so that point is left out.
 *   "!" in front: steps of half a unit. "!!" in front: a path as published. A line starting with a space is JSON.
 */
export function unpack(line) {
  if (line[0] === ' ') return JSON.parse(line);
  return { src: 'moe', s: line.split(' ').map((stroke) => {
    const p = stroke.split('!'), mid = numbers(p.pop(), true);
    let path, x, y, k = 1;
    if (p[0] === '' && p[1] === '') { path = p[2]; [x, y] = path.slice(1).split(/[A-Z,]/).map(Number); x = Math.trunc(x); y = Math.trunc(y); }
    else {
      if (p[0] === '') { k = 0.5; p.shift(); }
      const first = numbers(p[1]); x = Math.trunc(first[0] * k); y = Math.trunc(first[1] * k); path = '';
      for (let i = 0; i < p.length; i += 2) path += outline(p[i], i ? numbers(p[i + 1]) : first, k);
    }
    return [path, mid.map(([dx, dy, w]) => { x += dx; y += dy; return w ? [x, y, w * 5] : [x, y]; })];
  }) };
}

const digit = (s, i) => { const c = s.charCodeAt(i); return c > 92 ? c - 36 : c - 35; };              // 91 characters, " and \ left out
function numbers(s, triples) {
  const out = [];
  let i = 0;
  const next = () => {
    const v = digit(s, i++);
    if (v < 77) return v - 38;
    if (v < 90) { const m = (v - 77) * 91 + digit(s, i++); return m & 1 ? -(m >> 1) - 39 : (m >> 1) + 39; }
    return digit(s, i++) * 91 + digit(s, i++) - 4140;
  };
  while (i < s.length) out.push(triples ? [next(), next(), digit(s, i++)] : next());
  return out;
}

function outline(flags, steps, k) {
  const p = [];
  for (let i = 0, x = 0, y = 0; i < steps.length; i += 2) { x += steps[i]; y += steps[i + 1]; const j = i / 2 - 1; p.push([x * k, y * k, j < 0 || digit(flags, j / 6 | 0) >> 5 - j % 6 & 1]); }
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length; i++) {
    const [x, y, on] = p[i], q = p[i + 1] || p[0];
    if (on) d += `L${x} ${y}`;
    else if (q[2]) { d += `Q${x} ${y} ${q[0]} ${q[1]}`; i++; } else d += `Q${x} ${y} ${(x + q[0]) / 2} ${(y + q[1]) / 2}`;
  }
  return d + 'Z';
}

// ---------------------------------------------------------------- drawing

export const glyph = (ch, std) => cache.get(key(std, ch)) || null;
export const strokeCount = (ch, std) => { const g = glyph(ch, std); return g ? g.n : 0; };

/** Centre line with cumulative length, pushed out a little at both ends so the tips are covered. */
function median(pts, u) {
  const p = pts.map((q) => [q[0], q[1]]);
  const w = Math.max(...pts.map((q) => q[2] || 0)) || u * 0.075;
  const push = (a, b, d) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d]; };
  if (p.length === 1) p.push([p[0][0] + 1, p[0][1] + 1]);
  p[0] = push(p[0], p[1], w * 0.3);
  p.push(push(p[p.length - 1], p[p.length - 2], w * 0.5));
  const at = [0];
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { p, at, len: at[at.length - 1], w: Math.max(w * 1.75, u * 0.12), rel: at[at.length - 1] / u };
}
function enter(ctx, g, x, y, s) {
  const pad = s * g.inset, k = (s - 2 * pad) / g.u;
  ctx.save();
  ctx.translate(x + pad, y + pad);
  ctx.scale(k, k);
  if (g.flip) { ctx.translate(0, 900); ctx.scale(1, -1); }
}

export function fillStroke(ctx, g, j, x, y, s, color) {
  enter(ctx, g, x, y, s);
  ctx.fillStyle = color;
  ctx.fill(g.path[j]);
  ctx.restore();
}

export function fillGlyph(ctx, g, x, y, s, color, upto = g.n) {
  enter(ctx, g, x, y, s);
  ctx.fillStyle = color;
  for (let j = 0; j < upto; j++) ctx.fill(g.path[j]);
  ctx.restore();
}

/** Stroke j as far as t (0..1) along its writing direction. */
export function fillPartial(ctx, g, j, t, x, y, s, color) {
  if (t >= 1) return fillStroke(ctx, g, j, x, y, s, color);
  if (t <= 0) return undefined;
  const m = g.med[j], end = m.len * t;
  enter(ctx, g, x, y, s);
  ctx.clip(g.path[j]);
  ctx.beginPath();
  ctx.moveTo(m.p[0][0], m.p[0][1]);
  for (let i = 1; i < m.p.length; i++) {
    if (m.at[i] < end) { ctx.lineTo(m.p[i][0], m.p[i][1]); continue; }
    const f = (end - m.at[i - 1]) / (m.at[i] - m.at[i - 1] || 1);
    ctx.lineTo(m.p[i - 1][0] + (m.p[i][0] - m.p[i - 1][0]) * f, m.p[i - 1][1] + (m.p[i][1] - m.p[i - 1][1]) * f);
    break;
  }
  ctx.lineWidth = m.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
  return undefined;
}

/** Milliseconds one stroke takes in a demonstration: long strokes take longer. */
export const strokeTime = (g, j) => 260 + 620 * Math.min(g.med[j].rel, 1.5);
