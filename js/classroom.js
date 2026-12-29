// The class as this device knows it, kept in step with the teacher's page over a line (see net.js).
// Changes are shown at once, sent, and kept until the teacher's page has saved them, so a break on either side loses nothing.
import { rand } from './net.js?v=3';

const DEVICE = rand(12);                            // this page, so that a new line can replace a dead one

export class Classroom {
  /** hello: who we are, or nothing yet; then the class only shows its name and its students (event 'class'). */
  constructor(line, hello = null) {
    Object.assign(this, { line, hello, fns: {}, room: null, role: null, me: null, w: 'free', pages: new Map(), msgs: [], done: new Set(), unsent: new Map(), heeded: 0, asks: new Map(), pics: new Map(), asked: null, n: 0, up: false, stopped: false, heard: Date.now() });
    line.onup = () => this.greet();
    line.ondown = line.onend = () => this.lost();
    line.ontext = (s) => { this.heard = Date.now(); let list; try { list = JSON.parse(s); } catch (e) { return; } for (const m of list) this.take(m); };
    if (line.again) {                                                          // a line to another device
      line.ondoubt = () => this.pulse(true);
      this.beat = setInterval(() => this.pulse(), 5000);
      this.awake = (e) => { if (e && e.persisted) line.again(); else if (document.visibilityState === 'visible') this.pulse(true); };
      document.addEventListener('visibilitychange', this.awake); addEventListener('online', this.awake); addEventListener('pageshow', this.awake);
      this.bye = () => line.hang(); addEventListener('pagehide', this.bye);                                     // so the teacher sees at once that this tablet has left
    } else this.greet();
  }

  on(name, fn) { (this.fns[name] = this.fns[name] || []).push(fn); return this; }
  emit(name, ...a) { for (const f of this.fns[name] || []) f(...a); }

  // ------------------------------------------------------------ connection

  greet() { this.heard = Date.now(); this.raw(this.hello ? { t: 'hello', dev: DEVICE, ...this.hello, sid: this.me || this.hello.sid } : { t: 'look' }); }
  enter(who) { this.hello = who; this.greet(); }
  lost() { if (this.up) { this.up = false; this.emit('link', false); } }

  /** Is the other side still there? now: this tablet has just been woken up, so do not wait to find out. What comes in then may be old; only an answer counts. */
  pulse(now) {
    if (this.stopped || !this.line.line) return;
    const quiet = Date.now() - this.heard;
    if (quiet > 16000) { this.line.again(); return; }
    if (now || quiet > 4000) this.raw({ t: 'hb' });
    if (now) { clearTimeout(this.probe); const line = this.line.line; this.probe = setTimeout(() => { if (line === this.line.line) this.line.again(); }, 2500); }
  }

  stop() {
    this.stopped = true; this.up = false; clearInterval(this.beat); clearTimeout(this.probe);
    if (this.awake) { document.removeEventListener('visibilitychange', this.awake); removeEventListener('online', this.awake); removeEventListener('pageshow', this.awake); removeEventListener('pagehide', this.bye); }
    if (this.line.stop) this.line.stop(); else this.line.end();
  }

  raw(m) { this.line.send(JSON.stringify(m)); }
  /** Fire and forget. */
  send(m) { if (this.up) this.raw(m); }
  /** Kept until it is saved. heeded: up to which number the class has taken them in. */
  sure(m) { m.n = ++this.n; this.unsent.set(m.n, m); this.send(m); }
  /** Stroke data from the teacher's page, for glyph.js. */
  glyphs(chars, std) {
    return new Promise((ok, no) => { const m = { t: 'glyph', std, c: chars.join(''), n: ++this.n }; this.asks.set(m.n, { m, ok, no }); this.send(m); });
  }

  /** Until the class has taken in message n. False when this page has left the class meanwhile. */
  async taken(n) { while (!this.stopped && this.heeded < n) await new Promise((ok) => setTimeout(ok, 30)); return !this.stopped; }

  // ------------------------------------------------------------ pictures

  /** p: the picture of a page. { img, part, bad }: img as soon as it is here, until then part says how much of it is (0 to 1). */
  picture(p) {
    let x = this.pics.get(p.id);
    if (x) return x;
    x = { id: p.id, all: p, img: null, bad: false, part: 0 };
    this.begin(x); this.pics.set(p.id, x);
    const now = this.word && this.word.pic ? this.word.pic.id : '';
    for (const [id, o] of this.pics) if (this.pics.size > 8 && o.img && id !== now && id !== p.id) this.pics.delete(id);
    this.fetch();
    return x;
  }
  /** Relayed lines are slow: they get the small one. */
  begin(x) { x.k = x.all.b && this.line.kind !== 'relay' ? 'b' : 's'; x.n = x.all[x.k]; x.got = []; x.part = 0; }
  /** One piece at a time, of the picture wanted last. */
  fetch() {
    if (this.asked || !this.up) return;
    const x = [...this.pics.values()].filter((o) => !o.bad && o.got && !o.wait).pop();
    if (x) { this.asked = x; this.raw({ t: 'pic', id: x.id, k: x.k, i: x.got.length }); }
  }
  gotPiece(m) {
    const x = this.asked;
    if (!x || x.id !== m.id || x.k !== m.k || x.got.length !== m.i) return;
    this.asked = null;
    if (!m.d) { x.wait = true; setTimeout(() => { x.wait = false; this.fetch(); }, 3000); this.fetch(); return; }       // not to be had just now
    x.got.push(m.d); x.part = x.got.length / x.n;
    if (x.got.length === x.n) {
      const img = new Image(), done = () => { this.emit('picture', x.id); this.ahead(); };
      img.onload = () => { x.img = img; done(); }; img.onerror = () => { x.bad = true; done(); };
      img.src = 'data:image/jpeg;base64,' + x.got.join(''); x.got = null;
    } else this.emit('picture', x.id);
    this.fetch();
  }
  /** The next page of the same file, once this one is here. */
  ahead() { const w = this.room && this.word, x = w && w.pic && this.picture(w.pic); if (x && x.img && this.room.ahead) this.picture(this.room.ahead); }

  // ------------------------------------------------------------ messages

  take(m) {
    if (m.t === 'ack') this.heeded = m.n;
    else if (m.t === 'kept') { for (const n of [...this.unsent.keys()]) if (n <= m.n) this.unsent.delete(n); }
    else if (m.t === 'hb') clearTimeout(this.probe);
    else if (m.t === 'init') {
      this.heeded = m.n;                                                       // 0 when the teacher's page has been opened anew
      this.role = m.role; this.me = m.me; this.id = m.id; this.key = m.key; this.room = m.room; this.msgs = m.msgs;
      this.turn(m);
      this.up = true;
      for (const u of this.unsent.values()) if (u.n > this.heeded) this.raw(u);
      for (const a of this.asks.values()) this.raw(a.m);
      this.asked = null; for (const x of this.pics.values()) if (x.got && x.k === 'b' && this.line.kind === 'relay') this.begin(x);
      this.emit('init'); this.emit('page'); this.emit('link', true); this.ahead(); this.fetch();
    } else if (m.t === 'class') this.emit('class', m);
    else if (m.t === 'room') { Object.assign(this.room, m.p); this.emit('room', m.p); if (m.p.words) this.ahead(); }
    else if (m.t === 'page') { const same = m.w === this.w; Object.assign(this.room, m.p); this.turn(m); this.emit('page', same); this.ahead(); }
    else if (m.t === 'pic') this.gotPiece(m);
    else if (m.t === 'ink') { if (m.w === this.w) this.apply(m.b, m, true); }
    else if (m.t === 'live') { if (m.w === this.w) this.emit('live', m.b, m); }
    else if (m.t === 'glyph') { const a = this.asks.get(m.n); if (a) { this.asks.delete(m.n); if (m.g) a.ok(m.g); else a.no(new Error('no strokes just now')); } }
    else if (m.t === 'done') { if (m.v) this.done.add(m.id); else this.done.delete(m.id); this.emit('done'); }
    else if (m.t === 'msg') {
      if (m.del) this.msgs = this.msgs.filter((x) => x.id !== m.del);
      else {
        const i = this.msgs.findIndex((x) => x.id === m.m.id);
        if (i >= 0) this.msgs[i] = m.m; else this.msgs.push(m.m);
        if (i < 0) this.emit('news', m.m);
      }
      this.emit('msgs');
    } else if (m.t === 'rest') { this.emit('rest'); this.line.again(); }         // the class has closed; look out for it to open again
    else if (m.t === 'no' || m.t === 'gone') { this.stop(); this.emit(m.t, m.why); }
  }

  /** New page: take the class's ink, then put back what it does not know about yet. */
  turn(m) {
    this.w = m.w; this.done = new Set(m.done);
    this.pages = new Map(Object.entries(m.b).map(([o, items]) => [o, new Map(items.map((i) => [i.id, i]))]));
    for (const u of this.unsent.values()) if (u.t === 'ink' && u.w === this.w && u.n > this.heeded) this.change(this.page(u.b), u);
  }

  page(owner) { if (!this.pages.has(owner)) this.pages.set(owner, new Map()); return this.pages.get(owner); }
  get word() { return this.room.words.find((w) => w.id === this.w) || null; }
  student(id) { return this.room.students.find((s) => s.id === id); }

  change(page, op, told) {
    const waiting = (kind, id) => { for (const u of this.unsent.values()) if (u.t === 'ink' && u.n > this.heeded && u.op === kind && (kind === 'add' ? u.i.some((i) => i.id === id) : u.ids.includes(id))) return true; return false; };
    const added = [];
    if (op.op === 'wipe') page.clear();
    else if (op.op === 'del') for (const id of op.ids) { if (!(told && waiting('add', id))) page.delete(id); }
    else for (const i of op.i) if (!page.has(i.id) && !(told && waiting('del', i.id))) { page.set(i.id, i); added.push(i); }
    return added;
  }

  apply(owner, op, told) {
    const page = this.page(owner), size = page.size, added = this.change(page, op, told);
    if (op.op !== 'add' || added.length) if (op.op !== 'del' || page.size !== size) this.emit('ink', owner, op.op, added);
  }

  // ------------------------------------------------------------ what people do

  /** op: { op: 'add', i: [...] } | { op: 'del', ids } | { op: 'wipe' } */
  ink(owner, op) {
    this.apply(owner, op);
    const m = { t: 'ink', b: owner, w: this.w, op: op.op };
    if (op.i) m.i = op.i.map(({ path, box, ...i }) => i);                      // not what board.js has worked out from it
    if (op.ids) m.ids = op.ids;
    this.sure(m);
  }

  /** A stroke still being drawn; not worth sending through a meeting point. */
  live(owner, m) { if (this.line.kind !== 'relay') this.send({ t: 'live', b: owner, w: this.w, ...m }); }
  say(to, x) { this.sure({ t: 'msg', op: 'add', to, x, id: 'm' + rand(12) }); }
  finish(v) { if (v) this.done.add(this.me); else this.done.delete(this.me); this.sure({ t: 'done', w: this.w, v }); this.emit('done'); }
  set(p) { Object.assign(this.room.set, p); this.sure({ t: 'set', p }); this.emit('room', { set: this.room.set }); }
}
