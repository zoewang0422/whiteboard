// Where everything sits on a board. One fixed sheet of 1500 x 1000 units, so every screen shows the same board.
export const W = 1500, H = 1000, M = 34;
const PY = 0.4, ZY = 0.36;                 // pinyin line and zhuyin column, as a share of the square beside them
const FREE_COLS = [3, 4, 6, 8, 10, 12];
const LINE_ROWS = [3, 4, 5, 6, 8, 10];

export const GRIDS = [
  ['blank', '空白'], ['mi', '米字格'], ['tian', '十字格'], ['jiu', '九宮格'],
  ['hui', '回宮格'], ['pinyin', '拼音格'], ['zhuyin', '注音格'], ['lines', '橫線'],
];

/**
 * chars: the word split into characters ([] = free page), set: class settings, count(ch): number of strokes.
 * band  = the reference strip at the top; cells = the squares students write in.
 * open  = no squares: ink belongs to the board itself and never moves.
 */
export function plan(chars, set, count) {
  const n = chars.length;
  const open = (set.grid === 'blank' || set.grid === 'lines') && !(set.trace && n);
  const band = n && (set.model || set.steps || (open && (set.pinyin || set.zhuyin))) ? planBand(chars, set, count) : null;
  const top = band ? band.h + 20 : M;
  const area = { x: M, y: top, w: W - 2 * M, h: H - M - top };
  const out = { n, open, band, area, cells: [], strip: 0, side: 0, lines: [] };
  if (set.grid === 'lines') {
    if (open) {
      const rows = LINE_ROWS[set.reps - 1], d = (H - 2 * M) / rows;
      for (let j = 1; j <= rows; j++) if (M + j * d > top + d * 0.5) out.lines.push(M + j * d);
    }
  }
  if (open) return out;
  out.strip = set.grid === 'pinyin' || (n && !band && set.pinyin) ? PY : 0;
  out.side = set.grid === 'zhuyin' || (n && !band && set.zhuyin) ? ZY : 0;
  if (n) planWord(out, n, set.reps); else planFree(out, set.reps);
  if (set.grid === 'lines') out.lines = [...new Set(out.cells.map((c) => c.y + c.s))];
  return out;
}

function planWord(out, n, reps) {
  const { area, strip, side } = out, cw = 1 + side, ch = 1 + strip, GW = 0.24, GR = 0.14;
  let best = null;
  for (let cols = 1; cols <= n * reps; cols++) {
    if (cols > n && cols % n) continue;                       // a row holds whole words
    const words = Math.max(1, cols / n | 0), lines = Math.ceil(n / cols);
    const rows = cols >= n ? Math.ceil(reps / words) : lines * reps;
    const s = Math.min(area.w / (cols * cw + (words - 1) * GW), area.h / (rows * ch + (rows - 1) * GR));
    if (!best || s > best.s + 0.5) best = { s, cols, words, rows, lines };
  }
  const { s, cols, words, rows, lines } = best;
  const x0 = area.x + (area.w - s * (cols * cw + (words - 1) * GW)) / 2;
  const y0 = area.y + (area.h - s * (rows * ch + (rows - 1) * GR)) / 2;
  for (let k = 0; k < n * reps; k++) {
    const rep = k / n | 0, i = k % n;
    const row = cols >= n ? rep / words | 0 : rep * lines + (i / cols | 0);
    const x = cols >= n ? (rep % words) * (n * cw + GW) + i * cw : (i % cols) * cw;
    out.cells.push({ x: x0 + x * s, y: y0 + (row * (ch + GR) + strip) * s, s, i, rep });
  }
}

function planFree(out, reps) {
  const { area, strip, side } = out, cols = FREE_COLS[reps - 1], gap = strip ? 0.12 : 0;
  let s = area.w / (cols * (1 + side));
  const rows = Math.max(1, Math.round((area.h + gap * s) / (s * (1 + strip + gap))));
  s = Math.min(s, area.h / (rows * (1 + strip) + (rows - 1) * gap));
  const x0 = area.x + (area.w - s * cols * (1 + side)) / 2;
  const y0 = area.y + (area.h - s * (rows * (1 + strip) + (rows - 1) * gap)) / 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    out.cells.push({ x: x0 + c * (1 + side) * s, y: y0 + (r * (1 + strip + gap) + strip) * s, s, i: -1, rep: 0 });
  }
}

/** The largest squares, at most 112 wide, that hold k stroke pictures in a space of w x h. */
function fit(k, w, h, box) {
  let s = Math.min(box, 112), cols = 1;
  for (; s > 12; s -= 1) { cols = Math.floor(w / s); if (cols * Math.floor(h / s) >= k) break; }
  return { s, cols };
}

function planBand(chars, set, count) {
  const n = chars.length, gap = 30, inner = W - 2 * M, top = 20, zy = set.zhuyin ? ZY : 0;
  const textOnly = !set.model && !set.steps;                   // only the reading is shown
  const most = set.steps ? Math.max(1, ...chars.map((c) => count(c) || 0)) : 0;
  const shape = (rows, size) => {
    const per = Math.ceil(n / rows), wide = (inner - (per - 1) * gap) / per;
    const box = textOnly ? (set.zhuyin ? 130 : 0) : set.steps ? size : Math.min(size, wide / (1 + zy));
    const py = set.pinyin ? (textOnly ? 84 : box * PY) : 0, mw = set.model ? box : 0, zw = box * zy;
    const lead = mw + zw + (mw || zw ? 16 : 0), full = set.model ? py : 0;     // beside the model there is room next to the pinyin too
    return { per, wide, box, py, mw, zw, lead, full, h: top + rows * (py + box + 16), rowH: py + box + 16, step: most ? fit(most, wide - lead, box + full, box).s : 0 };
  };
  const rows = set.steps ? (n <= 4 ? 1 : n <= 8 ? 2 : n <= 16 ? 3 : 4) : (n <= 8 ? 1 : 2);
  let q = shape(rows, set.steps && n === 4 ? 150 : [180, 124, 90, 72][rows - 1]);
  if (most && q.step < 44) {                                   // too small to read across a desk: give the strokes another row
    const worth = (x) => Math.min(x.step, 64) - x.h / 25;
    for (const size of [150, 124, 110, 100]) { const x = shape(rows + 1, size); if (x.h <= 410 && worth(x) > worth(q)) q = x; }
  }
  const { per, wide, box, py, mw, zw, lead, full, rowH } = q;
  const blockW = set.steps ? wide : textOnly ? Math.max(zw, Math.min(190, wide)) : mw + zw;
  const x0 = M + (inner - (per * blockW + (per - 1) * gap)) / 2;
  const blocks = chars.map((ch, i) => {
    const x = x0 + (i % per) * (blockW + gap), y = top + (i / per | 0) * rowH;
    const b = { ch, i, x, y, w: blockW, box: null, py: null, zy: null, steps: [] };
    const bx = textOnly ? x + (blockW - zw) / 2 : x;
    if (set.model) b.box = { x: bx, y: y + py, s: box };
    if (py) b.py = { x: textOnly || !set.model ? x + (set.steps ? Math.min(blockW, 200) : blockW) / 2 : bx + mw / 2, y: y + py * 0.5, h: py };
    if (zw) b.zy = { x: bx + mw, y: y + py, w: zw, h: box };
    if (set.steps) {
      const k = count(ch), rh = box + full, { s, cols } = fit(k, blockW - lead, rh, box);
      const used = Math.ceil(k / cols), y1 = y + py - full + (rh - used * s) * (full ? 0.72 : 0.5);
      for (let j = 0; j < k; j++) b.steps.push({ x: bx + lead + (j % cols) * s, y: y1 + (j / cols | 0) * s, s });
    }
    return b;
  });
  return { blocks, h: q.h };
}

/** Ink coordinates: thousandths of a square, or of the board height when a = -1. null = that square is not shown now. */
export function anchor(p, a) {
  if (a < 0) return { x: 0, y: 0, u: 1 };
  const c = p.cells[a];
  return c ? { x: c.x, y: c.y, u: c.s / 1000 } : null;
}

/** The square a stroke that starts at (x, y) belongs to, with a little tolerance; -1 = the board. */
export function cellAt(p, x, y) {
  let best = -1, near = 0.14;
  p.cells.forEach((c, k) => {
    const x1 = c.x + c.s * (1 + p.side), y0 = c.y - c.s * p.strip;
    const d = Math.hypot(Math.max(c.x - x, 0, x - x1), Math.max(y0 - y, 0, y - c.y - c.s)) / c.s;
    if (d < near) { near = d; best = k; }
  });
  return best;
}
