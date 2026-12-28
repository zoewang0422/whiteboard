// Handwriting: turning recorded points into the shape of a pen or brush stroke.
import getStroke from '../vendor/perfect-freehand.js';

export const PEN = 0, BRUSH = 1, STAMP = 2;
export const SIZES = [26, 40, 62];             // thousandths of a square
export const OPEN_SIZES = [7, 12, 20];         // thousandths of the board height, when there are no squares

const STYLE = {
  [PEN]: { size: 1, thinning: 0.32, smoothing: 0.55, streamline: 0.32 },
  [BRUSH]: { size: 1.75, thinning: 0.72, smoothing: 0.6, streamline: 0.38 },
};

/** item.p = [x, y, pressure 0..100, ...]; the shape is cached on the item because ink never changes. */
export function inkPath(item, points = item.p.length / 3, done = true) {
  const whole = done && points >= item.p.length / 3;
  if (whole && item.path) return item.path;
  const pts = [];
  for (let i = 0; i < points; i++) pts.push([item.p[i * 3], item.p[i * 3 + 1], item.p[i * 3 + 2] / 100]);
  const st = STYLE[item.k] || STYLE[PEN], size = item.z * st.size;
  const poly = getStroke(pts, {
    size, thinning: st.thinning, smoothing: st.smoothing, streamline: st.streamline,
    simulatePressure: !!item.s, last: true,
    start: { cap: true, taper: 0 }, end: { cap: true, taper: item.k === BRUSH && done ? size * 0.9 : 0 },
  });
  const path = new Path2D();
  if (poly.length > 2) {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(poly[poly.length - 1], poly[0]);
    path.moveTo(m[0], m[1]);
    for (let i = 0; i < poly.length; i++) {
      m = mid(poly[i], poly[(i + 1) % poly.length]);
      path.quadraticCurveTo(poly[i][0], poly[i][1], m[0], m[1]);
    }
    path.closePath();
  } else if (pts.length) {
    path.arc(pts[0][0], pts[0][1], size / 2, 0, 7);
  }
  if (whole) item.path = path;
  return path;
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
