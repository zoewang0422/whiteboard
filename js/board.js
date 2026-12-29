// One whiteboard: background, reference strip, handwriting, live strokes and stroke-order demonstrations.
import { W, H, plan, anchor, cellAt } from './layout.js?v=3';
import { loadGlyphs, glyph, strokeCount, fillGlyph, fillStroke, fillPartial, strokeTime } from './glyph.js?v=3';
import { inkPath, box, hits, PEN, STAMP, SIZES, OPEN_SIZES } from './ink.js?v=3';

const DARK = '#1c2622', RED = '#d23c2c', LINE = '#df7466', FAINT = '#efb9b1', TRACE = 'rgba(210, 60, 44, .24)';
export const KAI = 'Iansui, "Kaiti TC", BiauKai, "DFKai-SB", KaiTi, serif';
const NEXT = 130, NEXT_CHAR = 520;              // pauses between strokes / characters in a demonstration, ms
const CLOSEST = 6;                              // how far one can zoom in
const clamp = (v, low, high) => Math.min(Math.max(v, low), high);
const wide = (e) => Math.max(e.width || 0, e.height || 0);
/** Many styluses are nothing but a finger to the tablet. Beside such a thin tip, a hand resting on the glass is much wider. */
const palm = (e, tip) => e.pointerType === 'touch' && wide(e) > 60 && wide(e) > 2.2 * wide(tip);

const FONT = 'https://fonts.googleapis.com/css2?family=Iansui&display=swap';
let sheet = null;
/** The brush-style face comes in many small files; ask for exactly the characters about to be drawn. True when something new arrived. */
export async function loadFont(text) {
  sheet = sheet || new Promise((ok) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT; l.onload = () => ok(true); l.onerror = () => ok(false); document.head.append(l); });
  if (!await sheet || document.fonts.check('40px Iansui', text)) return false;
  return document.fonts.load('40px Iansui', text).then((f) => f.length > 0, () => false);
}

export const splitWord = (t) => Array.from(t || '');

export class Board {
  /**
   * opt.thumb   small read-only picture on a single canvas
   * opt.tool    shared pen settings { mode, c, size, k }
   * opt.can()   may this person write now?      opt.me      author id for new ink
   * opt.commit(op)  local change to store and send     opt.live(msg)  points of an unfinished stroke
   * opt.pointer(e)  may this finger, pen or mouse write?      opt.refused(e)  someone tried to write who may not
   * opt.picture(p)  the photo or file page under the ink, see classroom.js      opt.every()  may the ink of others be erased too?
   * opt.onView(z)   how much the board is enlarged now
   * Without commit a board is only looked at. Every board but the small ones can be enlarged with two fingers.
   */
  constructor(host, opt = {}) {
    this.host = host; this.opt = opt; this.me = opt.me;
    this.items = new Map(); this.lives = new Map();
    this.chars = []; this.word = null; this.set = null; this.plan = null;
    this.past = []; this.future = []; this.k = 0; this.demo = null; this.cur = null; this.erased = null;
    this.view = { z: 1, x: 0, y: 0 }; this.map = this.view; this.fingers = new Map(); this.grip = null; this.penAt = -1e9;
    const make = (cls) => {
      const c = document.createElement('canvas');
      c.className = cls; c.setAttribute('aria-hidden', 'true'); host.append(c);
      return c.getContext('2d');
    };
    if (opt.thumb) this.bg = this.fx = this.ink = this.top = make('all');
    else { this.bg = make('bg'); this.fx = make('fx'); this.ink = make('ink'); this.top = make('top'); }
    this.sizer = new ResizeObserver(() => this.resize());
    this.sizer.observe(host);
    if (!opt.thumb) this.listen();
  }

  destroy() {
    this.gone = true; this.sizer.disconnect(); cancelAnimationFrame(this.raf); clearTimeout(this.rest); clearInterval(this.sweep);
    this.replaying = false; for (const f of [this.play, this.asked, this.moving, this.gliding, this.pulling]) cancelAnimationFrame(f);
    this.host.textContent = '';
  }

  // ------------------------------------------------------------ content

  /** word: { id, t, r } or null for the free page. */
  show(word, set, items) {
    const id = word ? word.id : 'free', fresh = !this.word || this.word.id !== id;
    this.word = word || { id: 'free', t: '', r: [] };
    this.set = this.word.pic ? { ...set, grid: 'blank', trace: false } : { ...set }; this.chars = splitWord(this.word.t);
    const now = JSON.stringify([this.word, this.set]), same = now === this.shown;    // settings objects are shared and change in place
    this.shown = now;
    if (items && items !== this.items) { this.items = items; this.lives.clear(); }
    if (fresh) { this.past = []; this.future = []; this.lives.clear(); this.stopReplay(); this.setDemo(null); this.told(); this.last = null; this.look(1, 0, 0); }
    if (same && !items) return;
    this.layout();
    const text = this.word.t, std = set.std, wait = this.wait = {};
    const read = this.word.r.map((r) => r.p + r.z).join('');
    const still = () => this.wait === wait && !this.gone;
    const load = (tries) => loadGlyphs(this.chars, std).then(() => {
      if (!still()) return;
      this.layout();
      if (this.demo) this.setDemo(this.demo, true);
    }, () => { if (still() && tries) setTimeout(() => { if (still()) load(tries - 1); }, 3000); });      // no network for a moment
    load(20);
    loadFont(text + read + 'pāáǎà').then((fresh) => { if (fresh && still()) this.layout(); });
  }

  layout() {
    const p = this.plan = plan(this.chars, this.set, (ch) => strokeCount(ch, this.set.std));
    const cut = this.opt.thumb && p.band && !p.open ? p.band.h : 0;       // a small picture shows only what the student writes on
    if (cut !== this.cut) {
      this.cut = cut; this.px = 0;
      this.host.style.aspectRatio = `${W} / ${H - cut}`;
      if (this.opt.onRatio) this.opt.onRatio();
      this.resize();
    }
    this.look(this.view.z, this.view.x, this.view.y);                          // the strip may be higher or lower now
    this.draw();
  }

  get ratio() { return W / (H - (this.cut || 0)); }

  resize() {
    const w = this.host.clientWidth;
    if (!w) return;
    const px = Math.round(w * Math.min(window.devicePixelRatio || 1, this.opt.thumb ? 2 : 2.5)), py = Math.round(px / this.ratio);
    if (px === this.px) return;
    this.px = px; this.k = px / W;
    for (const c of new Set([this.bg, this.fx, this.ink, this.top])) { c.canvas.width = px; c.canvas.height = py; }
    this.look(this.view.z, this.view.x, this.view.y);
    this.draw();
  }

  /** The shared store changed the ink; draw only what is new when possible. */
  changed(op, added) {
    if (!this.plan || !this.k) return;
    if (op === 'add') {
      for (const i of added) this.lives.delete(i.id);
      if (this.replaying) return;
      this.onto(this.ink, (ctx, z, seen) => { for (const i of added) this.item(ctx, i, seen); }, { wipe: false });
      if (!this.opt.thumb) this.paintTop();
    } else if (this.opt.thumb) this.draw();
    else if (!this.replaying) this.drawInk();
  }

  // ------------------------------------------------------------ drawing

  /** How much of the board's height the strip with the model characters takes. It stays in place, only what is below it grows. */
  get pin() { return this.view.z > 1 && this.plan && this.plan.band ? Math.round(this.plan.band.h * this.k) / this.k : 0; }

  /** Calls draw(ctx, z, seen) in board units: once, or when enlarged once for the strip and once for the rest. seen: the part in sight. below: leave the strip alone. */
  onto(ctx, draw, { wipe = true, below = false } = {}) {
    const { z, x, y } = this.view, pin = this.pin, cut = this.cut || 0, parts = [[pin, H, z, x, y]];
    if (pin && !below) parts.push([0, pin, 1, 0, 0]);
    for (const [top, end, Z, X, Y] of parts) {
      ctx.save();
      ctx.setTransform(this.k, 0, 0, this.k, 0, -cut * this.k);
      if (z > 1) { ctx.beginPath(); ctx.rect(0, top, W, end - top); ctx.clip(); }
      if (wipe) ctx.clearRect(0, top, W, end - top + 1);
      ctx.transform(Z, 0, 0, Z, X, Y);
      draw(ctx, Z, [-X / Z, (top - Y) / Z, (W - X) / Z, (end - Y) / Z]);
      ctx.restore();
    }
  }

  draw(below = false) {
    if (!this.plan || !this.k) return;
    this.drawBg(below);
    this.drawInk(below);
    if (!this.opt.thumb) { this.paintFx(); this.paintTop(); }
  }

  drawInk(below) {
    this.onto(this.ink, (ctx, z, seen) => { for (const i of this.items.values()) this.item(ctx, i, seen); }, { wipe: !this.opt.thumb, below });
  }

  item(ctx, i, seen) {
    const t = anchor(this.plan, i.a);
    if (!t) return;
    if (seen && this.view.z > 1) { const b = box(i); if (t.x + b[2] * t.u < seen[0] || t.y + b[3] * t.u < seen[1] || t.x + b[0] * t.u > seen[2] || t.y + b[1] * t.u > seen[3]) return; }
    ctx.save();
    ctx.translate(t.x, t.y); ctx.scale(t.u, t.u);
    if (i.k === STAMP) drawStamp(ctx, i);
    else { ctx.fillStyle = i.c; ctx.fill(inkPath(i)); }
    ctx.restore();
  }

  drawBg(below) {
    const p = this.plan, set = this.set;
    this.onto(this.bg, (ctx, z, seen) => {
      const hair = 1 / (this.k * z), wOut = Math.max(2.6 / Math.sqrt(z), hair * 1.1), wIn = Math.max(1.6 / Math.sqrt(z), hair * 0.9);
      ctx.fillStyle = '#fff'; ctx.fillRect(seen[0] - 1, seen[1] - 1, seen[2] - seen[0] + 2, seen[3] - seen[1] + 2);
      if (this.word.pic) this.drawPicture(ctx);
      const cells = z > 1 || this.pin ? p.cells.filter((c) => c.x < seen[2] && c.y - c.s * p.strip < seen[3] && c.x + c.s * (1 + p.side) > seen[0] && c.y + c.s > seen[1]) : p.cells;
      if (set.grid !== 'lines') for (const c of cells) square(ctx, c, set.grid, p, wOut, wIn);
      if (p.lines.length) {
        ctx.strokeStyle = LINE; ctx.lineWidth = wOut; ctx.beginPath();
        for (const y of p.lines) { ctx.moveTo(p.area.x, y); ctx.lineTo(p.area.x + p.area.w, y); }
        ctx.stroke();
      }
      for (const c of cells) {
        if (c.i < 0) continue;
        if (set.trace) this.char(ctx, c.i, c.x, c.y, c.s, TRACE);
        if (p.band) continue;
        const r = this.word.r[c.i] || {};
        if (set.pinyin) label(ctx, r.p, c.x + c.s / 2, c.y - c.s * p.strip / 2, c.s * p.strip * 0.82, c.s * (1 + p.side));
        if (set.zhuyin) zhuyin(ctx, r.z, c.x + c.s, c.y, c.s * p.side, c.s);
      }
      if (p.band && !this.cut && z === 1) this.drawBand(ctx, p.band, wOut, wIn);
    }, { below });
  }

  /** Where the photo or the page of a file lies: as large as it can be, in the middle. */
  get spot() { const q = this.word && this.word.pic; if (!q) return null; const s = Math.min(W / q.w, H / q.h); return { x: (W - q.w * s) / 2, y: (H - q.h * s) / 2, w: q.w * s, h: q.h * s }; }

  drawPicture(ctx) {
    const s = this.spot, p = this.opt.picture && this.opt.picture(this.word.pic);
    if (!p) return;
    if (s.w < W - 1 || s.h < H - 1) { ctx.fillStyle = '#eef3f0'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.fillRect(s.x, s.y, s.w, s.h); }        // the space beside it can be written on too
    if (p.img) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(p.img, s.x, s.y, s.w, s.h); return; }
    ctx.fillStyle = '#5a6b63'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `46px ${KAI}`;
    ctx.fillText(p.bad ? '這張圖片打不開' : `圖片正在送過來… ${Math.round(p.part * 100)}%`, W / 2, H / 2);
  }

  drawBand(ctx, band, wOut, wIn) {
    const set = this.set;
    ctx.fillStyle = '#eef3f0'; ctx.fillRect(0, 0, W, band.h);
    ctx.fillStyle = '#cfdad4'; ctx.fillRect(0, band.h - 2, W, 2);
    for (const b of band.blocks) {
      const r = this.word.r[b.i] || {};
      if (b.py) label(ctx, r.p, b.py.x, b.py.y, b.py.h * 0.86, b.w);
      if (b.zy) zhuyin(ctx, r.z, b.zy.x, b.zy.y, b.zy.w, b.zy.h);
      if (b.box) {
        ctx.fillStyle = '#fff'; ctx.fillRect(b.box.x, b.box.y, b.box.s, b.box.s);
        square(ctx, b.box, set.grid === 'mi' || set.grid === 'jiu' || set.grid === 'hui' ? set.grid : 'tian', { strip: 0, side: 0 }, wOut * 0.8, wIn * 0.8);
        this.char(ctx, b.i, b.box.x, b.box.y, b.box.s, DARK);
      }
      const g = b.steps.length && glyph(b.ch, set.std);
      if (g) b.steps.forEach((q, j) => {
        const s = q.s * 0.92, x = q.x + q.s * 0.04, y = q.y + q.s * 0.04;
        ctx.fillStyle = '#fff'; ctx.fillRect(x, y, s, s);
        ctx.strokeStyle = '#d3ddd8'; ctx.lineWidth = Math.max(1.2, wIn * 0.6); ctx.strokeRect(x, y, s, s);
        fillGlyph(ctx, g, x, y, s, '#3c4a44', j);
        fillStroke(ctx, g, j, x, y, s, RED);
      });
    }
  }

  /** A character from its strokes, or from the font when there is no stroke data (punctuation, letters). */
  char(ctx, i, x, y, s, color) {
    const ch = this.chars[i], g = glyph(ch, this.set.std);
    if (g) return fillGlyph(ctx, g, x, y, s, color);
    ctx.fillStyle = color; ctx.font = `${s * 0.78}px ${KAI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    return ctx.fillText(ch, x + s / 2, y + s * 0.53);
  }

  // ------------------------------------------------------------ stroke-order demonstration

  /** d: { i, k, a } from the class, or null. skip = jump straight to its end (joined late, or resized). */
  setDemo(d, skip = false) {
    cancelAnimationFrame(this.raf); clearTimeout(this.rest); this.raf = 0;
    this.demo = d; this.pos = null; this.toldPos = '';
    if (this.opt.thumb) return;
    if (!d || !this.plan) { this.paintFx(); return; }
    const n = (i) => strokeCount(this.chars[i], this.set.std), todo = [];
    if (d.a === 'step') todo.push([d.i, d.k - 1]);
    if (d.a === 'play') for (let j = d.k; j < n(d.i); j++) todo.push([d.i, j]);
    if (d.a === 'word') this.chars.forEach((c, i) => { for (let j = 0; j < n(i); j++) todo.push([i, j]); });
    this.pos = d.a === 'word' ? { i: todo.length ? todo[0][0] : 0, k: 0 } : { i: d.i, k: d.a === 'step' ? d.k - 1 : d.k };
    this.run(todo, skip, false);
  }

  /** Someone tapped a model character: play it in the strip on this screen only. */
  solo(i) {
    if (this.demo) return;
    const n = strokeCount(this.chars[i], this.set.std);
    if (!n) return;
    cancelAnimationFrame(this.raf); clearTimeout(this.rest);
    this.pos = { i, k: 0 };
    this.run(Array.from({ length: n }, (_, j) => [i, j]), false, true);
  }

  run(todo, skip, solo) {
    this.isSolo = solo;
    if (skip && todo.length) { const [i, j] = todo[todo.length - 1]; this.pos = { i, k: j + 1 }; todo = []; }
    let at = 0, t0 = 0;
    const tell = () => { const s = `${this.pos.i} ${this.pos.k}`; if (this.opt.onDemo && s !== this.toldPos) { this.toldPos = s; this.opt.onDemo(); } };
    const tick = (now) => {
      if (!t0) t0 = now;
      let part = 0;
      if (at < todo.length) {
        const [i, j] = todo[at], g = glyph(this.chars[i], this.set.std), len = strokeTime(g, j);
        part = Math.min(1, (now - t0) / len);
        this.pos = { i, k: j + (part >= 1 ? 1 : 0) };
        const last = todo[at + 1] && todo[at + 1][0] !== i;
        if (now - t0 > len + (last ? NEXT_CHAR : NEXT)) { at++; t0 = now; }
      }
      this.paintFx(part < 1 ? part : 0);
      if (at < todo.length) this.raf = requestAnimationFrame(tick);
      else if (solo) this.rest = setTimeout(() => { this.pos = null; this.isSolo = false; this.paintFx(); }, 700);
      if (!solo) tell();
    };
    if (todo.length) this.raf = requestAnimationFrame(tick);
    else { this.paintFx(); if (!solo) tell(); }
  }

  paintFx(part = 0) {
    if (this.opt.thumb || !this.k) return;
    this.onto(this.fx, (ctx) => this.demonstrate(ctx, part));
  }

  demonstrate(ctx, part) {
    const pos = this.pos, p = this.plan;
    if (!pos || !p) return;
    const g = glyph(this.chars[pos.i], this.set.std);
    if (!g) return;
    const paint = (r, ghost, done, now) => {
      if (ghost) fillGlyph(ctx, g, r.x, r.y, r.s, ghost);
      for (let j = 0; j < pos.k - (part ? 0 : 1); j++) fillStroke(ctx, g, j, r.x, r.y, r.s, done);
      if (part) fillPartial(ctx, g, pos.k, part, r.x, r.y, r.s, now);
      else if (pos.k > 0) fillStroke(ctx, g, pos.k - 1, r.x, r.y, r.s, pos.k === g.n && this.isSolo ? done : now);
    };
    const b = p.band && p.band.blocks[pos.i];
    if (b && b.box) {
      const q = b.box, m = 5;
      ctx.fillStyle = '#fff'; ctx.fillRect(q.x + m, q.y + m, q.s - 2 * m, q.s - 2 * m);
      paint(q, '#dfe5e2', DARK, RED);
    }
    if (this.isSolo) return;
    const big = p.cells.filter((c) => c.rep === 0 && c.i === pos.i);
    if (!big.length) { const s = p.area.h * 0.94; big.push({ x: (W - s) / 2, y: p.area.y + (p.area.h - s) / 2, s }); }
    for (const c of big) paint(c, null, 'rgba(36, 88, 140, .34)', 'rgba(210, 60, 44, .72)');
  }

  // ------------------------------------------------------------ watching someone write

  live(m) {
    if (!this.plan || !this.k || !Array.isArray(m.p)) return;
    let l = this.lives.get(m.id);
    if (!l) {
      if (m.o !== 0) return;
      l = { id: m.id, by: m.by, c: m.c, z: +m.z || 30, a: m.a | 0, k: m.k ? 1 : 0, p: [] };
      this.lives.set(m.id, l);
    }
    if (m.o !== l.p.length) return;
    const from = l.p.length;
    for (const v of m.p) l.p.push(+v || 0);
    l.t = performance.now();
    if (this.opt.thumb) this.sketch(l, from);
    else this.soon();
    if (!this.sweep) this.sweep = setInterval(() => this.forget(), 3000);
  }

  /** A stroke whose end never arrived (tablet lost its connection) is taken away again. */
  forget() {
    let any = false;
    for (const [id, l] of this.lives) if (performance.now() - l.t > 6000) { this.lives.delete(id); any = true; }
    if (any) { if (this.opt.thumb) this.draw(); else this.paintTop(); }
    if (!this.lives.size) { clearInterval(this.sweep); this.sweep = 0; }
  }

  sketch(l, from) {
    const t = anchor(this.plan, l.a);
    if (!t) return;
    this.onto(this.ink, (ctx) => {
      ctx.translate(t.x, t.y); ctx.scale(t.u, t.u);
      ctx.strokeStyle = l.c; ctx.lineWidth = l.z * 0.8; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      const s = Math.max(0, from - 3);
      ctx.moveTo(l.p[s], l.p[s + 1]);
      for (let i = s + 3; i < l.p.length; i += 3) ctx.lineTo(l.p[i], l.p[i + 1]);
      ctx.stroke();
    }, { wipe: false });
  }

  /** Paint what is being written: at once, but only once for every picture the screen shows. */
  soon() {
    if (this.asked) { this.more = true; return; }
    this.paintTop();
    this.asked = requestAnimationFrame(() => { this.asked = 0; if (this.more) { this.more = false; this.soon(); } });
  }

  paintTop() {
    if (this.opt.thumb || !this.k || this.replaying) return;
    this.onto(this.top, (ctx) => {
      for (const l of [...this.lives.values(), this.cur]) {
        const t = l && l.p.length && anchor(this.plan, l.a);
        if (!t) continue;
        ctx.save(); ctx.translate(t.x, t.y); ctx.scale(t.u, t.u);
        ctx.fillStyle = l.c; ctx.fill(inkPath({ p: l.p, z: l.z, k: l.k })); ctx.restore();
      }
      if (this.rubber) {
        ctx.strokeStyle = '#6b7d75'; ctx.fillStyle = 'rgba(120, 140, 132, .16)'; ctx.lineWidth = 2 / this.map.z;
        ctx.beginPath(); ctx.arc(this.rubber[0], this.rubber[1], this.reach(), 0, 7); ctx.fill(); ctx.stroke();
      }
    });
  }

  // ------------------------------------------------------------ looking closer

  /** Shows the board z times as large, moved by x, y. The view never leaves the board. */
  look(z, x, y) {
    if (this.replaying) this.stopReplay();
    z = clamp(z, 1, CLOSEST); if (z < 1.03) z = 1;
    const old = this.view, top = z > 1 && this.plan && this.plan.band && this.k ? Math.round(this.plan.band.h * this.k) / this.k : 0;
    this.view = { z, x: clamp(x, W - z * W, 0), y: clamp(y, H - z * H, top - z * top) };
    if (old.z === z && old.x === this.view.x && old.y === this.view.y) return;
    if (this.opt.onView) this.opt.onView(z);
    const whole = old.z === 1 || z === 1;
    this.whole = this.whole || whole;
    if (!this.moving) this.moving = requestAnimationFrame(() => { this.moving = 0; const all = this.whole; this.whole = false; this.draw(!all); });
  }

  /** Zoom while the place at (u, v), as shares of the board on the screen, stays where it is. */
  zoomAt(z, u, v) {
    const o = this.view; z = clamp(z, 1, CLOSEST);
    this.look(z, u * W - z * (u * W - o.x) / o.z, v * H - z * (v * H - o.y) / o.z);
  }

  /** Moves smoothly until (x, y) of the board is in the middle, z times as large. */
  glide(z, x, y) {
    const from = this.view, top = this.plan && this.plan.band ? this.plan.band.h : 0, mid = [W / 2, (top + H) / 2], to = [x, y], here = [(mid[0] - from.x) / from.z, (mid[1] - from.y) / from.z], t0 = performance.now();
    const step = (now) => {
      const e = 1 - (1 - clamp((now - t0) / 180, 0, 1)) ** 3, q = from.z + (z - from.z) * e, c = here.map((v, i) => v + (to[i] - v) * e);
      this.look(q, mid[0] - q * c[0], mid[1] - q * c[1]); this.gliding = e < 1 ? requestAnimationFrame(step) : 0;
    };
    cancelAnimationFrame(this.gliding); this.gliding = requestAnimationFrame(step);
    this.goal = { z, x, y };
  }

  /** The square being written in: the one in the middle when enlarged, otherwise where something was written last, or the first one. */
  square() {
    const c = this.plan ? this.plan.cells : [], g = this.gliding && this.goal, v = this.view, top = this.plan && this.plan.band ? this.plan.band.h : 0;
    const [x, y] = g ? [g.x, g.y] : v.z > 1 ? [(W / 2 - v.x) / v.z, ((top + H) / 2 - v.y) / v.z] : this.last || [0, 0];
    let best = 0, near = 1e9;
    c.forEach((q, i) => { const d = Math.hypot(q.x + q.s / 2 - x, q.y + q.s / 2 - y); if (d < near) { near = d; best = i; } });
    return best;
  }

  /** For buttons. n: 1 closer (first until one square fills the board), -1 away, 0 the whole board */
  zoom(n) {
    const v = this.gliding ? this.goal : this.view, p = this.plan, top = p && p.band ? p.band.h : 0;
    if (!p || !n) { this.glide(1, W / 2, H / 2); return; }
    if (n > 0 && v.z === 1 && this.spot) { this.toPart(0); return; }
    if (n > 0 && v.z === 1 && p.cells.length) { this.toSquare(this.square()); return; }
    const z = clamp(v.z * (n > 0 ? 1.5 : 1 / 1.5), 1, CLOSEST);
    this.glide(z < 1.1 ? 1 : z, ...(this.gliding ? [v.x, v.y] : n > 0 && v.z === 1 && this.last ? this.last : [(W / 2 - v.x) / v.z, ((top + H) / 2 - v.y) / v.z]));
  }

  toSquare(i) {
    const p = this.plan, c = p.cells[i], top = p.band ? p.band.h : 0, wide = c.s * (1 + p.side), tall = c.s * (1 + p.strip);
    this.glide(clamp(Math.min((H - top) / tall, W / wide) * 0.95, 1, CLOSEST), c.x + wide / 2, c.y - c.s * p.strip / 2 + c.s / 2);
  }
  /** A page is read from top to bottom: as wide as the board, one part after the other. */
  toPart(top) { const s = this.spot, z = clamp(W / s.w * 0.98, 1.5, 3.2); this.glide(z, clamp(s.x + s.w / 2, W / z / 2, W - W / z / 2), top + H / z / 2); }
  /** On to the next square, or back to the first after the last. */
  next() {
    if (this.spot) { const v = this.gliding ? this.goal : { z: this.view.z, y: (H / 2 - this.view.y) / this.view.z }, tall = H / v.z, y = v.y + tall / 2; this.glide(v.z, v.x || (W / 2 - this.view.x) / v.z, y > H - 8 ? tall / 2 : Math.min(y + tall * 0.4, H - tall / 2)); return; }
    if (this.plan && this.plan.cells.length) this.toSquare((this.square() + 1) % this.plan.cells.length);
  }

  /** Two fingers enlarge and move the board; one finger that may not write moves it. */
  grab(id, e) {
    this.several = this.fingers.size > 0;
    this.fingers.set(id, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    try { this.top.canvas.setPointerCapture(id); } catch (err) { /* already released */ }
    this.hold();
  }

  hold() {
    const f = [...this.fingers.values()].slice(0, 2), r = this.rect = this.top.canvas.getBoundingClientRect();
    cancelAnimationFrame(this.gliding);
    this.grip = f.length ? { view: this.view, u: f.reduce((a, q) => a + q.x, 0) / f.length, v: f.reduce((a, q) => a + q.y, 0) / f.length, far: f.length > 1 ? Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) : 0, r, on: this.grip ? this.grip.on : false } : null;
  }

  /** Once for every picture, because two fingers report their places one after the other. */
  drag() {
    this.pulling = 0; if (!this.fingers.size) return;
    const g = this.grip, f = [...this.fingers.values()].slice(0, 2), u = f.reduce((a, q) => a + q.x, 0) / f.length, v = f.reduce((a, q) => a + q.y, 0) / f.length, far = f.length > 1 ? Math.hypot(f[0].x - f[1].x, f[0].y - f[1].y) : 0;
    if (!g.on) { if (Math.hypot(u - g.u, v - g.v) < 8 && Math.abs(far - g.far) < 8) return; g.on = true; }       // a resting hand trembles
    const z = clamp(g.far > 20 ? g.view.z * far / g.far : g.view.z, 1, CLOSEST), sx = W / g.r.width, sy = H / g.r.height;
    this.look(z, (u - g.r.left) * sx - z * ((g.u - g.r.left) * sx - g.view.x) / g.view.z, (v - g.r.top) * sy - z * ((g.v - g.r.top) * sy - g.view.y) / g.view.z);
  }

  // ------------------------------------------------------------ writing

  reach() { return Math.max(16, 11 * W / (this.host.clientWidth || W)) / this.map.z; }

  /** Where things are on the screen, measured afresh whenever a pen comes down; a stroke keeps to it until its end. */
  aim(e) { const r = this.rect = this.top.canvas.getBoundingClientRect(); this.map = (e.clientY - r.top) / r.height * H < this.pin ? { z: 1, x: 0, y: 0 } : this.view; }

  at(e) {
    const r = this.rect, m = this.map;
    return [((e.clientX - r.left) / r.width * W - m.x) / m.z, ((e.clientY - r.top) / r.height * H - m.y) / m.z];
  }

  listen() {
    const el = this.top.canvas, stop = (e) => e.preventDefault(), share = (e) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    // iPadOS "Scribble" swallows Pencil strokes unless touch events are refused here.
    for (const t of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(t, stop, { passive: false });
    for (const t of ['contextmenu', 'selectstart', 'dragstart']) el.addEventListener(t, stop);
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e, false));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('pointerleave', () => { if (this.pid == null && this.rubber) { this.rubber = null; this.paintTop(); } });
    el.addEventListener('wheel', (e) => {                                      // a mouse wheel moves, a pinch on a trackpad arrives as Ctrl and wheel
      if (this.pid != null || (!e.ctrlKey && this.view.z === 1)) return;
      e.preventDefault(); const r = el.getBoundingClientRect(), v = this.view, line = e.deltaMode ? 20 : 1;
      if (e.ctrlKey) this.zoomAt(v.z * Math.exp(clamp(-e.deltaY * line, -60, 60) * 0.012), ...share(e)); else this.look(v.z, v.x - e.deltaX * line * W / r.width, v.y - e.deltaY * line * H / r.height);
    }, { passive: false });
    let z0 = 1;                                                                // the same pinch in Safari on a Mac
    el.addEventListener('gesturestart', (e) => { e.preventDefault(); z0 = this.view.z; });
    el.addEventListener('gesturechange', (e) => { e.preventDefault(); if (!this.fingers.size && this.pid == null) this.zoomAt(z0 * e.scale, ...share(e)); });
  }

  down(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pen = e.pointerType === 'pen', touch = e.pointerType === 'touch';
    const may = !!this.opt.commit && (!this.opt.pointer || this.opt.pointer(e)) && this.opt.can() && !!this.plan && !this.replaying;
    if (pen) { this.fingers.clear(); this.grip = null; this.penAt = e.timeStamp; }                  // from now on fingers are the hand that holds it
    if (touch && (e.timeStamp - this.penAt < 500 || wide(e) > 120)) return;
    if (this.pid != null) {
      if ((pen && this.ptype === 'touch') || (touch && palm(this.now, e))) this.drop();                 // the palm landed first: forget it
      else if (touch && palm(e, this.now)) return;
      else if (touch && this.ptype === 'touch' && (e.timeStamp - this.began < 300 || this.travel < 14)) {                    // two fingers: the first one had not really begun to write
        const id = this.pid, first = this.now;
        this.drop(); this.grab(id, first); this.grab(e.pointerId, e); return;
      } else return;
    }
    if (this.fingers.size || !may) { this.grab(e.pointerId, e); return; }
    e.preventDefault();
    this.pid = e.pointerId; this.ptype = e.pointerType; this.aim(e); this.began = e.timeStamp; this.now = e;
    try { this.top.canvas.setPointerCapture(e.pointerId); } catch (err) { /* already released */ }
    const tool = this.opt.tool, [x, y] = this.at(e);
    this.travel = 0; this.from = [e.clientX, e.clientY];
    if (tool.mode === 'erase' || (pen && e.buttons & 34)) { this.erased = []; this.rubber = [x, y]; this.rub(x, y, x, y); return; }        // also with the button or the other end of a pen
    const a = cellAt(this.plan, x, y), t = anchor(this.plan, a);
    const cell = this.plan.cells[Math.max(a, 0)], sizes = a >= 0 ? SIZES : this.plan.open || !cell ? OPEN_SIZES : SIZES.map((v) => v * cell.s / 1000);
    this.cur = { id: uid(), by: this.me, c: tool.c, z: Math.round(sizes[tool.size] * 10) / 10, a, k: tool.k ? 1 : 0, p: [] };
    this.t = t; this.sent = 0; this.sentAt = 0; this.pace = sizes[1]; this.felt = false; this.f = 0.42; this.when = e.timeStamp;
    this.point(e);
    this.soon();
  }

  /** The pressure where the pen can feel it. Elsewhere a brush gets thinner the faster it goes, and a pen stays as it is. */
  press(e, far) {
    if (e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5) { this.felt = true; this.f = 1.2 * Math.pow(e.pressure, 0.75) - 0.15; }
    else if (!this.felt && !this.cur.k) this.f = 0.5;
    else if (!this.felt) {
      const ms = clamp(e.timeStamp - this.when, 1, 60), slow = 1 / (1 + (far / ms / this.pace / 0.045) ** 1.5);
      this.f += (0.2 + 0.66 * slow - this.f) * Math.min(1, ms / 50);
    }
    this.when = e.timeStamp;
    return this.f;
  }

  /** last: the pen is being lifted and presses no more, so the line keeps its width. */
  point(e, last) {
    const [x, y] = this.at(e), c = this.cur, t = this.t, n = c.p.length, r1 = (v) => Math.round(v * 10) / 10;
    const px = r1((x - t.x) / t.u), py = r1((y - t.y) / t.u), far = n ? Math.hypot(px - c.p[n - 3], py - c.p[n - 2]) : 0;
    if (n && far * t.u * this.map.z * this.rect.width / W < 0.7) return;
    if (n < 8900) c.p.push(px, py, Math.round((last ? this.f : this.press(e, far)) * 100));
  }

  /** A brush that is lifted while it is still moving leaves a pointed end. */
  sweepOut(p) {
    const long = this.pace * 2.8 * clamp((0.62 - this.f) / 0.25, 0, 1);
    for (let i = p.length - 3, d = 0; i > 0 && d < long; i -= 3) { p[i + 2] = Math.round(-17 + (p[i + 2] + 17) * d / long); d += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]); }
  }

  move(e) {
    if (e.pointerType === 'pen' && e.buttons) this.penAt = e.timeStamp;
    const f = this.fingers.get(e.pointerId);
    if (f) { f.x = e.clientX; f.y = e.clientY; e.preventDefault(); if (!this.pulling) this.pulling = requestAnimationFrame(() => this.drag()); return; }
    if (e.pointerId !== this.pid) {
      if (this.pid == null && e.pointerType === 'mouse' && this.opt.commit && this.opt.tool.mode === 'erase' && this.opt.can()) { this.aim(e); this.rubber = this.at(e); this.soon(); }
      return;
    }
    e.preventDefault();
    this.now = e; this.travel = Math.max(this.travel, Math.hypot(e.clientX - this.from[0], e.clientY - this.from[1]));
    if (this.erased) {
      const [x, y] = this.at(e), [ox, oy] = this.rubber;
      this.rubber = [x, y]; this.rub(ox, oy, x, y);
      return;
    }
    if (!this.cur) return;
    const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [], end = all[all.length - 1];
    const fits = end && Math.hypot(end.clientX - e.clientX, end.clientY - e.clientY) < 30;       // should a browser give these in other coordinates, do without
    for (const q of fits ? all : [e]) this.point(q);
    this.soon();
    this.stream();
  }

  stream() {
    const now = performance.now(), c = this.cur;
    if (!this.opt.live || now - this.sentAt < (this.opt.pace || 60) || c.p.length <= this.sent) return;
    const m = { id: c.id, o: this.sent, p: c.p.slice(this.sent), c: c.c, z: c.z, a: c.a, k: c.k };
    this.sent = c.p.length; this.sentAt = now;
    this.opt.live(m);
  }

  up(e, cancelled) {
    if (e.pointerType === 'pen') this.penAt = e.timeStamp;
    const f = this.fingers.get(e.pointerId);
    if (f) {
      if (this.pulling) { cancelAnimationFrame(this.pulling); this.drag(); }
      const alone = this.fingers.size === 1 && !this.several && !(this.grip && this.grip.on && this.view.z > 1), far = Math.hypot(e.clientX - f.x0, e.clientY - f.y0);
      this.fingers.delete(e.pointerId); this.hold();
      if (!alone || cancelled || this.replaying) return;
      this.aim(e); const m = far < 8 && this.plan && this.modelAt(e);
      if (m) this.solo(m.i); else if (far > 30 && this.opt.refused) this.opt.refused(e);          // tried to write
      return;
    }
    if (e.pointerId !== this.pid) return;
    const touch = this.ptype === 'touch';
    if (this.erased) {
      const del = this.erased;
      this.erased = null; this.pid = null; this.rubber = null;
      if (del.length) this.record([], del);
      this.paintTop();
      return;
    }
    const c = this.cur;
    if (!c) { this.pid = null; return; }
    if (!cancelled) this.point(e, true);
    this.cur = null; this.pid = null;
    const tapped = this.travel < 7 && this.modelAt(e);
    if ((cancelled && touch) || tapped) {
      this.paintTop();
      if (tapped && !cancelled) this.solo(tapped.i);
      return;
    }
    if (c.k && !this.felt) this.sweepOut(c.p);
    const mid = Math.floor(c.p.length / 6) * 3; this.last = [this.t.x + c.p[mid] * this.t.u, this.t.y + c.p[mid + 1] * this.t.u];
    this.record([c], []);
    this.opt.commit({ op: 'add', i: [c] });
  }

  modelAt(e) {
    const [x, y] = this.at(e), b = this.plan.band;
    return b && b.blocks.find((q) => q.box && x > q.box.x && x < q.box.x + q.box.s && y > q.box.y && y < q.box.y + q.box.s);
  }

  drop() { this.cur = null; this.erased = null; this.rubber = null; this.pid = null; this.paintTop(); }

  rub(x0, y0, x1, y1) {
    const r = this.reach(), steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / r)), ids = [];
    for (const i of this.items.values()) {
      if (i.by !== this.me && !(this.opt.every && this.opt.every())) continue;
      const t = anchor(this.plan, i.a);
      if (!t) continue;
      for (let s = 0; s <= steps; s++) {
        const x = x0 + (x1 - x0) * s / steps, y = y0 + (y1 - y0) * s / steps;
        if (hits(i, (x - t.x) / t.u, (y - t.y) / t.u, r / t.u)) { ids.push(i.id); this.erased.push(i); break; }
      }
    }
    if (ids.length) this.opt.commit({ op: 'del', ids });
    this.soon();
  }

  // ------------------------------------------------------------ undo

  told() { if (this.opt.onHistory) this.opt.onHistory(this.past.length > 0, this.future.length > 0); }
  record(add, del) { this.past.push({ add, del }); if (this.past.length > 200) this.past.shift(); this.future = []; this.told(); }
  apply(add, del) {
    if (del.length) this.opt.commit({ op: 'del', ids: del.map((i) => i.id) });
    if (add.length) this.opt.commit({ op: 'add', i: add });
    this.told();
  }

  undo() { const s = this.past.pop(); if (s) { this.future.push(s); this.apply(s.del, s.add); } }
  redo() { const s = this.future.pop(); if (s) { this.past.push(s); this.apply(s.add, s.del); } }

  clearMine() {
    const mine = [...this.items.values()].filter((i) => i.by === this.me);
    if (!mine.length) return;
    this.record([], mine);
    this.apply([], mine);
  }

  stamp(text) {
    const n = [...this.items.values()].filter((i) => i.k === STAMP).length;
    const i = { id: uid(), by: this.me, k: STAMP, c: RED, z: 1, a: -1, x: text, p: [1500 - 130 - (n % 6) * 190, 1000 - 130, 190] };
    this.record([i], []);
    this.opt.commit({ op: 'add', i: [i] });
  }

  // ------------------------------------------------------------ replaying how it was written

  replay(who, done) {
    this.stopReplay();
    const list = [...this.items.values()].filter((i) => i.k !== STAMP && i.by === who && anchor(this.plan, i.a));
    if (!list.length) return false;
    this.replaying = true;
    this.onto(this.ink, () => {}); this.onto(this.top, () => {});
    let at = 0, t0 = 0;
    const tick = (now) => {
      if (!this.replaying) return;
      if (!t0) t0 = now;
      const i = list[at], n = i.p.length / 3, t = anchor(this.plan, i.a);
      let len = 0;
      for (let j = 3; j < i.p.length; j += 3) len += Math.hypot(i.p[j] - i.p[j - 3], i.p[j + 1] - i.p[j - 2]);
      const ms = 200 + 620 * Math.min(1.6, len * t.u / (this.plan.cells[0] ? this.plan.cells[0].s : 400));
      const f = Math.min(1, (now - t0) / ms);
      if (f >= 1) this.onto(this.ink, (ctx) => this.item(ctx, i), { wipe: false });
      this.onto(this.top, (ctx) => { if (f < 1 && now >= t0) { ctx.translate(t.x, t.y); ctx.scale(t.u, t.u); ctx.fillStyle = RED; ctx.fill(inkPath(i, Math.max(1, Math.ceil(n * f)))); } });
      if (f >= 1) { at++; t0 = now + 110; }
      if (at < list.length) this.play = requestAnimationFrame(tick);
      else { this.stopReplay(); if (done) done(); }
    };
    this.play = requestAnimationFrame(tick);
    return true;
  }

  stopReplay() {
    if (!this.replaying) return;
    cancelAnimationFrame(this.play);
    this.replaying = false;
    this.drawInk(); this.paintTop();
  }
}

export const uid = () => Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 8);

// ---------------------------------------------------------------- pieces of the background

function square(ctx, c, grid, p, wOut, wIn) {
  const { x, y, s } = c, line = (...q) => { for (let i = 0; i < q.length; i += 4) { ctx.moveTo(q[i], q[i + 1]); ctx.lineTo(q[i + 2], q[i + 3]); } };
  if (grid === 'blank') return;
  const h = s / 2, t = s / 3;
  ctx.strokeStyle = FAINT; ctx.lineWidth = wIn; ctx.setLineDash([s * 0.03, s * 0.022]); ctx.beginPath();
  if (grid === 'mi' || grid === 'tian' || grid === 'pinyin') line(x + h, y, x + h, y + s, x, y + h, x + s, y + h);
  if (grid === 'mi') line(x, y, x + s, y + s, x + s, y, x, y + s);
  if (grid === 'jiu') line(x + t, y, x + t, y + s, x + 2 * t, y, x + 2 * t, y + s, x, y + t, x + s, y + t, x, y + 2 * t, x + s, y + 2 * t);
  if (grid === 'hui') ctx.rect(x + s * 0.22, y + s * 0.16, s * 0.56, s * 0.68);
  ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = LINE; ctx.lineWidth = wOut; ctx.strokeRect(x, y, s, s);
  if (grid === 'pinyin') {                                    // four lines, three spaces
    const d = s * p.strip / 3;
    ctx.strokeRect(x, y - 3 * d, s, 3 * d);
    ctx.strokeStyle = FAINT; ctx.lineWidth = wIn * 1.2; ctx.beginPath(); line(x, y - 2 * d, x + s, y - 2 * d, x, y - d, x + s, y - d); ctx.stroke();
  }
  if (grid === 'zhuyin') ctx.strokeRect(x + s, y, s * p.side, s);
}

function label(ctx, text, x, y, size, max) {
  if (!text) return;
  ctx.fillStyle = DARK; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = `${size}px ${KAI}`;
  const w = ctx.measureText(text).width;
  if (w > max * 0.98) ctx.font = `${size * max * 0.98 / w}px ${KAI}`;
  ctx.fillText(text, x, y + size * 0.27);
}

/** Zhuyin stands upright beside the character; the tone sits at its right shoulder, the light tone on top. */
function zhuyin(ctx, z, x, y, w, h) {
  if (!z) return;
  const tone = /[ˊˇˋ˙]$/.test(z) ? z.slice(-1) : '', body = Array.from(tone ? z.slice(0, -1) : z);
  const s = Math.min(w * 0.6, h * 0.29), x0 = x + w * 0.07 + s / 2, top = y + (h - body.length * s) / 2;
  ctx.fillStyle = DARK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${s}px ${KAI}`;
  body.forEach((c, i) => ctx.fillText(c, x0, top + (i + 0.5) * s));
  if (tone === '˙') { ctx.beginPath(); ctx.arc(x0, top - s * 0.12, s * 0.09, 0, 7); ctx.fill(); }
  else if (tone) {
    const cx = x0 + s * 0.72, cy = top + (body.length - 0.72) * s, d = s * 0.17;
    ctx.strokeStyle = DARK; ctx.lineWidth = s * 0.085; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    if (tone === 'ˊ') { ctx.moveTo(cx - d, cy + d); ctx.lineTo(cx + d, cy - d); }
    if (tone === 'ˋ') { ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d); }
    if (tone === 'ˇ') { ctx.moveTo(cx - d, cy - d * 0.6); ctx.lineTo(cx, cy + d * 0.6); ctx.lineTo(cx + d, cy - d * 0.6); }
    ctx.stroke();
  }
}

function drawStamp(ctx, i) {
  const s = i.p[2], t = i.x || '好', chars = Array.from(t);
  ctx.save(); ctx.translate(i.p[0], i.p[1]); ctx.rotate(-0.12);
  ctx.strokeStyle = ctx.fillStyle = 'rgba(210, 60, 44, .9)';
  ctx.lineWidth = s * 0.045; ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, 7); ctx.stroke();
  ctx.lineWidth = s * 0.016; ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, 7); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const rows = chars.length > 2 ? [chars.slice(0, 2).join(''), chars.slice(2).join('')] : [t], f = s * (rows.length > 1 ? 0.29 : chars.length > 1 ? 0.33 : 0.5);
  ctx.font = `${f}px ${KAI}`;
  rows.forEach((r, j) => ctx.fillText(r, 0, (j - (rows.length - 1) / 2) * f * 1.06 + f * 0.05));
  ctx.restore();
}
