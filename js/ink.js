// Handwriting: turning recorded points into the shape of a pen or brush stroke.

export const PEN = 0, BRUSH = 1, STAMP = 2;
export const SIZES = [26, 40, 62];             // thousandths of a square
export const OPEN_SIZES = [7, 12, 20];         // thousandths of the board height, when there are no squares

const STYLE = { [PEN]: [1, 0.32], [BRUSH]: [1.75, 0.72] };             // how wide, and how much of that comes from pressing

/** item.p = [x, y, pressure 0..100, ...]; the shape is kept on the item because ink never changes. */
export function inkPath(item, points = item.p.length / 3) {
  const whole = points >= item.p.length / 3;
  if (whole && item.path) return item.path;
  const [wide, press] = STYLE[item.k] || STYLE[PEN], path = outline(item.p, points, item.z * wide, press);
  if (whole) item.path = path;
  return path;
}

/**
 * A smooth line through the points, as wide as the pen was pressed. It begins and ends exactly where the pen did, also
 * while it is still being written. Made of strips and circles that all run the same way round, so overlaps leave no holes.
 */
function outline(p, n, size, press) {
  const path = new Path2D(), x = [], y = [], r = [], s = [];                    // s: x, y, radius of many places along the line
  const wide = (i) => size * Math.max(0.01, 0.5 - press * (0.5 - p[Math.max(0, Math.min(n - 1, i)) * 3 + 2] / 100));
  for (let i = 0; i < n; i++) {
    const a = i * 3, within = i > 0 && i < n - 1;
    x.push(within ? (p[a - 3] + 2 * p[a] + p[a + 3]) / 4 : p[a]); y.push(within ? (p[a - 2] + 2 * p[a + 1] + p[a + 4]) / 4 : p[a + 1]);
    r.push((wide(i - 2) + 2 * wide(i - 1) + 3 * wide(i) + 2 * wide(i + 1) + wide(i + 2)) / 9);
  }
  const place = (a, b, c) => { const l = s.length; if (!l || Math.hypot(a - s[l - 3], b - s[l - 2]) > size * 0.01) s.push(a, b, c); };
  const dot = (a, b, c) => { path.moveTo(a + c, b); path.arc(a, b, c, 0, 2 * Math.PI); };
  if (n) place(x[0], y[0], r[0]);
  for (let i = 1; i < n - 1; i++) {                                             // from the middle of one piece to the middle of the next
    const ax = (x[i - 1] + x[i]) / 2, ay = (y[i - 1] + y[i]) / 2, ar = (r[i - 1] + r[i]) / 2, bx = (x[i] + x[i + 1]) / 2, by = (y[i] + y[i + 1]) / 2, br = (r[i] + r[i + 1]) / 2;
    const m = Math.min(12, Math.ceil((Math.hypot(ax - x[i], ay - y[i]) + Math.hypot(bx - x[i], by - y[i])) / (size * 0.18)) || 1);
    for (let j = i === 1 ? 0 : 1; j <= m; j++) { const t = j / m, A = (1 - t) * (1 - t), B = 2 * t * (1 - t), C = t * t; place(A * ax + B * x[i] + C * bx, A * ay + B * y[i] + C * by, A * ar + B * r[i] + C * br); }
  }
  if (n > 1) place(x[n - 1], y[n - 1], r[n - 1]);
  const m = s.length / 3;
  let L = [], R = [];
  const side = (dx, dy, a, b, c) => { L.push(a + dy * c, b - dx * c); R.push(a - dy * c, b + dx * c); };
  const strip = () => {
    const run = (q, first) => { if (first) path.moveTo(q[0], q[1]); else path.lineTo(q[0], q[1]); for (let i = 2; i < q.length - 2; i += 2) path.quadraticCurveTo(q[i], q[i + 1], (q[i] + q[i + 2]) / 2, (q[i + 1] + q[i + 3]) / 2); path.lineTo(q[q.length - 2], q[q.length - 1]); };
    const back = []; for (let i = R.length - 2; i >= 0; i -= 2) back.push(R[i], R[i + 1]);
    run(L, true); run(back); path.closePath(); L = []; R = [];
  };
  let dx = 0, dy = 0;                                                           // the way the line was going
  for (let j = 0; j < m; j++) {
    const a = s[j * 3], b = s[j * 3 + 1], c = s[j * 3 + 2];
    if (!j || j === m - 1) dot(a, b, c);
    if (m < 2) break;
    let ex = dx, ey = dy, far = 0;
    if (j < m - 1) { ex = s[j * 3 + 3] - a; ey = s[j * 3 + 4] - b; far = Math.hypot(ex, ey); ex /= far; ey /= far; }
    if (!j) { dx = ex; dy = ey; }
    if (dx * ex + dy * ey < 0.7) { side(dx, dy, a, b, c); strip(); dot(a, b, c); side(ex, ey, a, b, c); }                       // a corner
    else { const k = Math.hypot(dx + ex, dy + ey); side((dx + ex) / k, (dy + ey) / k, a, b, c); if (Math.abs(dx * ey - dy * ex) * c > far * 0.7) dot(a, b, c); }      // a tight bend
    dx = ex; dy = ey;
  }
  if (L.length) strip();
  return path;
}

/** The part of the board a stroke covers, in its own units: left, top, right, bottom. */
export function box(item) {
  if (item.box) return item.box;
  const p = item.p, w = item.k === STAMP ? p[2] / 2 : item.z, b = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i < p.length; i += 3) { b[0] = Math.min(b[0], p[i] - w); b[1] = Math.min(b[1], p[i + 1] - w); b[2] = Math.max(b[2], p[i] + w); b[3] = Math.max(b[3], p[i + 1] + w); }
  item.box = b;
  return b;
}

/** Is a point (same units as the item) within r of the stroke? */
export function hits(item, x, y, r) {
  const p = item.p, lim = r + item.z / 2;
  if (item.k === STAMP) return Math.hypot(p[0] - x, p[1] - y) < p[2] * 0.6 + r;
  if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) < lim;
  for (let i = 3; i < p.length; i += 3) {
    const ax = p[i - 3], ay = p[i - 2], dx = p[i] - ax, dy = p[i + 1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < lim) return true;
  }
  return false;
}
