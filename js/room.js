// One class: who is in it, what is on the boards, what has been said. It lives in the teacher's page. Everybody, the teacher's
// own screen included, sends it messages and is told what changed. What comes from other devices is checked here.
import { GRIDS } from './layout.js?v=3';
import { rand } from './net.js?v=3';
import { strokes } from './hanzi.js?v=3';
import * as store from './store.js?v=3';

const MOST = { students: 80, words: 200, pics: 200, strokes: 3000, msgs: 1000, pieces: 40 };
const START = { grid: 'mi', reps: 2, pinyin: false, zhuyin: false, model: true, trace: false, steps: false, std: 'tw', locked: false, chat: true, join: true };
const KEYS = ['name', 'code', 'set', 'words', 'cur', 'prompt', 'stage', 'demo', 'students'];
const LEAVING = ['beforeunload', 'pagehide', 'visibilitychange'];                // perhaps the last chance to save
const J = JSON.stringify;

/** Plain text: no control characters, no half emoji, trimmed, at most n characters. */
export function clean(s, n) {
  if (typeof s !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return Array.from(s.slice(0, n * 8 + 200).replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) => (c.length > 1 ? c : '')).replace(/[\x00-\x08\x0b-\x1f\x7f\u2028\u2029]/g, '').trim()).slice(0, n).join('').trim();
}
const num = (v, low, high, or = 0) => (typeof v === 'number' && v === v ? Math.min(Math.max(v, low), high) : or);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const isId = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);

/** One stroke or stamp from another device, or null. */
function cleanStroke(o, by) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.p) || o.p.length < 3 || o.p.length > 9000 || o.p.length % 3) return null;
  if (!o.p.every((v) => typeof v === 'number' && v > -30000 && v < 30000)) return null;
  const id = clean(String(o.id || ''), 24), k = [0, 1, 2].includes(o.k) ? o.k : 0;
  if (!id) return null;
  const s = { id, by, k, c: /^#[0-9a-fA-F]{6}$/.test(o.c) ? o.c : '#1c2622', z: num(o.z, 1, 600, 40), a: Number.isInteger(o.a) && o.a >= -1 && o.a < 5000 ? o.a : -1, p: o.p.map((v) => Math.round(v * 10) / 10) };
  if (k === 2) { s.x = clean(o.x, 8); s.p = s.p.slice(0, 3); }
  return s;
}
/** A picture as its page describes it: b and s are the numbers of pieces of the large and the small one. */
const cleanPic = (o) => (o && isId(o.id) && [o.w, o.h].every((v) => Number.isInteger(v) && v > 0 && v < 20000) && Number.isInteger(o.b) && o.b >= 0 && o.b <= MOST.pieces && Number.isInteger(o.s) && o.s > 0 && o.s <= MOST.pieces ? { id: o.id, w: o.w, h: o.h, b: o.b, s: o.s } : null);
const isPiece = (pic, size, i, d) => isId(pic) && (size === 'b' || size === 's') && Number.isInteger(i) && i >= 0 && i < MOST.pieces && typeof d === 'string' && d.length <= 100000 && /^[A-Za-z0-9+/=]*$/.test(d);
const cleanReadings = (r, n) => Array.from({ length: n }, (_, i) => { const o = (Array.isArray(r) && r[i]) || {}; return { p: clean(o.p, 12), z: clean(o.z, 8) }; });

/** One device in the class. What it is told in one go travels together. */
class Conn {
  constructor(line) { Object.assign(this, { line, role: null, sid: null, dev: rand(12), q: [], due: false, seen: Date.now(), talk: [], kept: 0 }); }
  /** later: no hurry, it goes along with whatever is said next. */
  push(s, later) {
    this.q.push(s);
    if (later || this.due) return;
    this.due = true;
    if (this.line.kind === 'relay') setTimeout(() => this.flush(), 150); else queueMicrotask(() => this.flush());
  }
  /** With a whole class on one board there is a lot to tell: gather it for a moment. */
  soon(s) { this.q.push(s); if (!this.due) { this.due = true; setTimeout(() => this.flush(), 50); } }
  flush() { this.due = false; if (!this.q.length) return; const s = `[${this.q.join(',')}]`; this.q = []; this.line.send(s); }
  bye(m) { this.push(J(m)); this.flush(); this.over = true; setTimeout(() => this.line.end(), 300); }
}

export class Room {
  // ---------------------------------------------------------------- made, read, kept

  /** From this device or from a backup file; anything that does not make sense is left out. */
  constructor(o) {
    const at = Date.now();
    this.id = isId(o.id) ? o.id : 'r' + rand(8);
    this.name = clean(o.name, 40) || '我的教室';
    this.code = /^[1-9]\d{7}$/.test(o.code) ? o.code : newCode();
    this.key = /^[a-z0-9]{24}$/.test(o.key) ? o.key : rand(24);                 // lets the teacher's other devices in
    this.created = num(o.created, 0, at, at);
    this.set = { ...START };
    this.adjust(o.set);
    this.set.locked = false;
    this.words = [];
    for (const w of list(o.words, MOST.words + MOST.pics)) { const pic = w && cleanPic(w.pic); if (pic) { if (isId(w.id) && isId(w.g) && !this.word(w.id)) this.words.push({ id: w.id, t: '', r: [], name: clean(w.name, 24) || '照片', g: w.g, pic, tog: !!w.tog }); continue; } const t = w && clean(w.t, 24); if (t && isId(w.id) && !this.word(w.id)) this.words.push({ id: w.id, t, r: cleanReadings(w.r, Array.from(t).length) }); }
    this.cur = this.word(o.cur) ? o.cur : 'free';
    this.students = new Map();
    for (const s of list(o.students, MOST.students)) { const name = s && clean(s.name, 24); if (name && isId(s.id) && s.id !== 'T') this.students.set(s.id, { id: s.id, name, c: Number.isInteger(s.c) ? num(s.c, 0, 11) : 0 }); }
    this.msgs = [];
    for (const m of list(o.msgs, MOST.msgs)) {
      const x = m && clean(m.x, 500);
      if (!x || !isId(m.id) || !(m.from === 'T' || isId(m.from)) || !(m.to === 'all' || isId(m.to))) continue;
      const q = { id: m.id, from: m.from, to: m.to, x, ts: num(m.ts, 0, at, at) };
      if (m.w) q.w = clean(m.w, 24);
      if (m.star) q.star = true;
      if (m.fix) q.fix = clean(m.fix, 500);
      this.msgs.push(q);
    }
    this.prompt = { t: clean(o.prompt && o.prompt.t, 200), ts: num(o.prompt && o.prompt.ts, 0, at, 0) };
    this.done = new Map();
    for (const [w, who] of list(o.done, 400).filter(Array.isArray)) if (this.page(w)) this.done.set(w, new Set(list(who, 200).filter((s) => this.students.has(s))));
    this.stage = this.demo = null;
    this.ink = new Map();                                                      // word -> owner -> stroke id -> stroke, for words used lately
    this.used = new Map();
    this.conns = new Set();
    this.taken = new Map();                                                    // device -> number of its last message that has been dealt with
    this.dirty = false; this.dirtyInk = new Set(); this.gone = new Set();      // what has to be saved; words whose ink has to go
    this.pieces = new Map(); this.freshPics = new Map(); this.gonePics = new Set();        // pieces of pictures: used lately, not saved yet; pictures that have to go
    this.work = Promise.resolve();
  }

  record() {
    return { id: this.id, name: this.name, code: this.code, key: this.key, created: this.created, set: this.set, words: this.words, cur: this.cur,
      students: [...this.students.values()], msgs: this.msgs, prompt: this.prompt, done: [...this.done].map(([w, s]) => [w, [...s]]) };
  }

  static async make(name, names) { const r = new Room({ name }); r.addStudents(names); await store.save(r.id, r.record()); return r; }
  static async open(id) { const o = await store.room(id); if (!o || o.deleted) return null; const r = new Room(o); await r.load(r.cur); store.sweep(r.id, new Set(r.words.filter((w) => w.pic).map((w) => w.pic.id))).catch(() => {}); r.timer = setInterval(() => r.tick(), 1000); r.bye = () => r.save(true); for (const e of LEAVING) addEventListener(e, r.bye); return r; }

  /** The ink of one word, from the disk the first time it is needed. */
  async load(w) {
    this.used.set(w, Date.now());
    if (this.ink.has(w)) return;
    const pages = new Map((await store.ink(this.id, w)).map(([owner, items]) => [owner, new Map(items.map((i) => [i.id, i]))]));
    if (!this.ink.has(w)) this.ink.set(w, pages);
  }

  /** now: do not wait for the one that is still running. */
  async save(now) {
    if (this.saving && !now) return this.saving;
    const upto = [...this.conns].map((c) => [c, this.taken.get(c.dev) || 0]).filter(([c, n]) => n > c.kept), kept = () => { for (const [c, n] of upto) { c.kept = n; c.push(`{"t":"kept","n":${n}}`, c.line.kind === 'relay'); } };
    if (!(this.dirty || this.dirtyInk.size || this.gone.size || this.freshPics.size || this.gonePics.size)) { kept(); return null; }
    const ink = [...this.dirtyInk], gone = [...this.gone], record = this.dirty ? this.record() : null;
    const pics = [...this.freshPics.values()], away = [...this.gonePics];
    this.dirty = false; this.dirtyInk.clear(); this.gone.clear(); this.freshPics.clear(); this.gonePics.clear();
    const pages = ink.map((k) => k.split(' ')).map(([w, owner]) => { const p = this.ink.get(w) && this.ink.get(w).get(owner); return [w, owner, p && p.size ? [...p.values()] : null]; });
    const run = this.saving = store.save(this.id, record, pages, gone, pics, away).then(() => { this.trouble = false; kept(); }, (e) => {        // full, or not allowed: try again with the next change
      this.dirty = true; for (const k of ink) this.dirtyInk.add(k); for (const w of gone) this.gone.add(w); for (const p of pics) this.freshPics.set(p.slice(0, 3).join(' '), p); for (const p of away) this.gonePics.add(p);
      if (!this.trouble) { this.trouble = true; console.error('存檔失敗', e); if (this.ontrouble) this.ontrouble(); }
    }).then(() => { if (this.saving === run) this.saving = null; });
    return run;
  }

  tick() {
    const now = Date.now();
    this.save();
    for (const c of this.conns) if (c.line.kind !== 'here' && now - c.seen > 25000) c.line.end();               // a tablet that fell asleep never says goodbye
    const busy = new Set([...this.dirtyInk].map((k) => k.split(' ')[0]));
    for (const w of [...this.ink.keys()]) if (w !== this.cur && !busy.has(w) && now - this.used.get(w) > 300000) this.ink.delete(w);
  }

  async close() {
    clearInterval(this.timer); for (const e of LEAVING) removeEventListener(e, this.bye);
    for (const c of this.conns) if (c.line.kind !== 'here') c.bye({ t: 'rest' });
    await this.work; await this.save(); await this.save();
  }

  // ---------------------------------------------------------------- views

  word(id) { return this.words.find((w) => w.id === id); }
  page(id) { return id === 'free' || !!this.word(id); }
  /** Everybody writes on one and the same board, the teacher's. */
  get together() { const w = this.word(this.cur); return !!(w && w.tog); }
  roster(role) {
    const on = new Map([...this.conns].filter((c) => c.role === 'S').map((c) => [c.sid, c.line.kind]));
    return [...this.students.values()].map((s) => { const o = { ...s, on: on.has(s.id) }; if (role === 'T' && on.get(s.id) === 'relay') o.via = 1; return o; });
  }

  view(keys, role) {
    const p = {};
    for (const k of keys) p[k] = k === 'students' ? this.roster(role) : k === 'words' && role === 'S' ? this.words.filter((w) => w.id === this.cur) : this[k];
    if ('cur' in p || 'words' in p) {
      const w = this.word(this.cur), plain = this.words.filter((x) => !x.pic), set = w && w.pic ? this.words.filter((x) => x.g === w.g) : [];
      p.wi = plain.indexOf(w); p.wn = plain.length; p.pi = set.indexOf(w); p.pn = set.length;
      p.ahead = set[p.pi + 1] ? set[p.pi + 1].pic : null;                      // tablets fetch the next page beforehand
    }
    return p;
  }

  sheet(w) { if (!this.ink.has(w)) this.ink.set(w, new Map()); return this.ink.get(w); }
  /** A student gets the teacher's board, their own, and the one shown to everybody. */
  pagesFor(c) {
    const owners = new Set(c.role === 'T' ? ['T', ...this.students.keys()] : ['T', c.sid, ...(this.stage && this.stage.k === 'S' ? [this.stage.id] : [])]), ink = this.sheet(this.cur), out = {};
    for (const o of owners) out[o] = ink.has(o) ? [...ink.get(o).values()] : [];
    return out;
  }
  doneFor(c) { const d = [...(this.done.get(this.cur) || [])]; return c.role === 'T' ? d : d.filter((s) => s === c.sid); }
  first(c) {
    const msgs = c.role === 'T' ? this.msgs : this.msgs.filter((m) => m.to === 'all' || m.to === c.sid || m.from === c.sid);
    return { t: 'init', n: this.taken.get(c.dev) || 0, role: c.role, me: c.sid, id: this.id, key: c.role === 'T' ? this.key : undefined, room: this.view(KEYS, c.role), w: this.cur, b: this.pagesFor(c), done: this.doneFor(c), msgs: msgs.slice(-400) };
  }

  // ---------------------------------------------------------------- telling

  /** to: nothing = everyone, 'T' = teachers, a student's id = that student and the teachers */
  tell(m, to) { const s = J(m); for (const c of this.conns) if (c.role && (!to || c.role === 'T' || c.sid === to)) c.push(s); }
  push(...keys) { this.dirty = true; this.show(...keys); }
  show(...keys) {
    for (const role of ['T', 'S']) { let s = null; for (const c of this.conns) if (c.role === role) { s = s || J({ t: 'room', p: this.view(keys, role) }); c.push(s); } }
    if (keys.some((k) => k === 'students' || k === 'set' || k === 'name')) this.showDoor();
  }
  /** The class moved to another page, or its content was replaced: settings and ink in one message. */
  pushPage(...keys) { this.dirty = true; for (const c of this.conns) if (c.role) c.push(J({ t: 'page', p: this.view(keys, c.role), w: this.cur, b: this.pagesFor(c), done: this.doneFor(c) })); }
  sees(c, owner) { return c.role === 'T' || (c.role && (owner === 'T' || c.sid === owner || (this.stage && this.stage.id === owner))); }
  /** Devices that have not picked a name yet see the list of names. */
  showDoor(only) {
    let s = null;
    for (const c of only ? [only] : this.conns) if (c.looking) { s = s || J({ t: 'class', id: this.id, name: this.name, join: this.set.join, students: this.roster('S') }); c.push(s); }
  }

  // ---------------------------------------------------------------- devices come and go

  join(line) {
    const c = new Conn(line);
    line.ontext = (s) => this.hear(c, s);
    line.onend = () => this.leave(c);
    this.conns.add(c);
  }

  leave(c) { c.over = true; if (this.conns.delete(c) && c.role === 'S') this.show('students'); }

  /** Messages are handled one after another, also when one of them has to wait for the disk. */
  hear(c, s) {
    c.seen = Date.now();
    let m;
    try { m = JSON.parse(s); } catch (e) { return; }
    for (const x of Array.isArray(m) ? m : [m]) if (x && typeof x === 'object') this.work = this.work.then(() => (c.over ? null : this.one(c, x))).catch((e) => console.error('訊息處理錯誤', x.t, e));   // one bad message must not end the lesson
  }

  async one(c, m) {
    if (m.t === 'hb') { c.push('{"t":"hb"}'); return; }
    if (!c.role) { if (m.t === 'hello') this.hello(c, m); else if (m.t === 'look') { c.looking = true; this.showDoor(c); } return; }
    if (m.t === 'pic') { this.piece(c, m); return; }
    if (m.t === 'glyph') { this.glyphs(c, m); return; }                        // may take a while: the others do not wait for it
    if (m.t === 'ink') await this.onInk(c, m);
    else if (m.t === 'live') this.onLive(c, m);
    else if (m.t === 'msg') this.onMsg(c, m);
    else if (m.t === 'done' && c.role === 'S') this.onDone(c, m);
    else if (c.role === 'T' && typeof m.t === 'string' && Object.prototype.hasOwnProperty.call(TEACHER, m.t)) await TEACHER[m.t].call(this, m);
    if (Number.isInteger(m.n)) { this.taken.set(c.dev, m.n); c.push(`{"t":"ack","n":${m.n}}`); }            // save() says when it is on the disk as well
  }

  hello(c, m) {
    if (m.role === 'T') {
      if (c.line.kind !== 'here' && m.key !== this.key) { c.bye({ t: 'no', why: 'key' }); return; }
      c.role = c.sid = 'T';
    } else {
      let sid = this.students.has(m.sid) ? m.sid : null;
      if (!sid) {
        const name = clean(m.name, 24), same = [...this.students.values()].find((s) => s.name === name);
        const why = !name ? 'student' : same || this.set.join ? '' : 'closed';
        if (why) { c.bye({ t: 'no', why }); return; }
        sid = same ? same.id : this.addStudent(name);
        if (!sid) { c.bye({ t: 'no', why: 'full' }); return; }
      }
      c.role = 'S'; c.sid = sid;
    }
    c.looking = false; c.dev = clean(m.dev, 20) || c.dev;
    for (const old of this.conns) if (old !== c && old.dev === c.dev) { this.conns.delete(old); old.over = true; old.line.end(); }      // the same page over a line that has gone dead
    c.push(J(this.first(c)));
    if (c.role === 'S') this.show('students');
  }

  /** Students' pages ask for the strokes of the words on the board; the teacher's page has them already. */
  async glyphs(c, m) {
    const std = m.std === 'cn' ? 'cn' : 'tw', chars = [...new Set(Array.from(clean(m.c, 60)))].filter((x) => this.words.some((w) => w.t.includes(x)));
    let g = null;
    try { g = await strokes(chars, std); } catch (e) { /* no network just now: they ask again */ }
    c.push(J({ t: 'glyph', n: Number.isInteger(m.n) ? m.n : 0, g }));
  }

  /** Devices ask for a picture piece by piece, so ink keeps flowing in between and a lost line costs little. */
  async piece(c, m) {
    const key = [m.id, m.k, m.i].join(' ');
    let d = null;
    if (isPiece(m.id, m.k, m.i, '') && this.words.some((w) => w.pic && w.pic.id === m.id)) {
      const fresh = this.freshPics.get(key);
      d = this.pieces.get(key) || (fresh && fresh[3]) || null;
      if (!d) try { d = await store.piece(this.id, m.id, m.k, m.i) || null; } catch (e) { console.error(e); }
      if (d) this.remember(key, d);
    }
    c.push(J({ t: 'pic', id: m.id, k: m.k, i: m.i, d }));
  }
  remember(key, d) { this.pieces.delete(key); this.pieces.set(key, d); if (this.pieces.size > 120) this.pieces.delete(this.pieces.keys().next().value); }

  // ---------------------------------------------------------------- everybody

  async onInk(c, m) {
    const by = c.role === 'S' ? c.sid : 'T', w = m.w, shared = this.word(w) && this.word(w).tog, owner = c.role === 'S' && !(m.b === 'T' && shared) ? c.sid : m.b;
    if (c.role === 'S' && m.b === 'T' && !shared) return;                      // the board has just stopped being everybody's
    if ((owner !== 'T' && !this.students.has(owner)) || !this.page(w)) return;
    await this.load(w);
    const pages = this.sheet(w), page = pages.get(owner) || new Map(), out = { t: 'ink', b: owner, w, op: m.op };
    if (m.op === 'add') {
      out.i = list(m.i, 200).map((o) => cleanStroke(o, by)).filter((i) => {
        const old = i && page.get(i.id);
        if (!i || (old ? old.by !== by : page.size >= MOST.strokes)) return false;
        page.set(i.id, i); return true;
      });
    } else if (m.op === 'del') {
      out.ids = list(m.ids, 5000).filter((id) => { const i = typeof id === 'string' && page.get(id); return i && (by === 'T' || i.by === by) && page.delete(id); });
    } else if (m.op === 'wipe' && c.role === 'T') page.clear();
    else return;
    pages.set(owner, page); this.dirtyInk.add(`${w} ${owner}`);
    if (w === this.cur) { const s = J(out); for (const x of this.conns) if (this.sees(x, owner)) x.push(s); }
  }

  /** A stroke still being drawn: passed on, never kept, and left out for devices that can hardly keep up. */
  onLive(c, m) {
    const shared = c.role === 'S' && m.b === 'T';
    if (shared && !this.together) return;
    const owner = c.role === 'S' && !shared ? c.sid : m.b;
    if (m.w !== this.cur || !Array.isArray(m.p) || m.p.length > 3000 || (owner !== 'T' && !this.students.has(owner))) return;
    const s = J({ t: 'live', b: owner, w: this.cur, id: clean(String(m.id || ''), 24), o: num(m.o, 0, 30000), p: m.p.map((v) => num(v, -30000, 30000)), c: clean(m.c, 7), z: num(m.z, 1, 600, 30), a: num(m.a, -1, 5000, -1), k: m.k ? 1 : 0, by: c.sid });
    for (const x of this.conns) if (x !== c && !x.line.slow && this.sees(x, owner)) { if (this.together) x.soon(s); else x.push(s); }
  }

  onDone(c, m) {
    const w = this.page(m.w) ? m.w : this.cur, d = this.done.get(w) || new Set();
    if (m.v) d.add(c.sid); else d.delete(c.sid);
    this.done.set(w, d); this.dirty = true;
    if (w === this.cur) this.tell({ t: 'done', id: c.sid, v: d.has(c.sid) }, c.sid);
  }

  onMsg(c, m) {
    let q;
    if (m.op === 'add') {
      const x = clean(m.x, 500), now = Date.now(), id = isId(m.id) ? m.id.slice(0, 24) : 'm' + rand(8);
      let to = m.to;
      if (c.role === 'S') {
        c.talk = c.talk.filter((t) => now - t < 10000);
        if (!this.set.chat || c.talk.length >= 20) return;
        c.talk.push(now); to = to === 'T' ? c.sid : 'all';
      } else if (to !== 'all' && !this.students.has(to)) return;
      if (!x || this.msgs.slice(-200).some((o) => o.id === id)) return;       // sent twice after a dropped connection
      q = { id, from: c.sid, to, x, ts: now };
      const w = this.word(this.cur);
      if (w) q.w = w.t || w.name;
      this.msgs.push(q);
      if (this.msgs.length > MOST.msgs) this.msgs.shift();
    } else {
      q = this.msgs.find((o) => o.id === m.id);
      if (!q || c.role !== 'T') return;
      if (m.op === 'del') { this.msgs.splice(this.msgs.indexOf(q), 1); this.dirty = true; this.tell({ t: 'msg', del: q.id }); return; }
      if (m.op === 'star') q.star = !!m.v; else if (m.op === 'fix') q.fix = clean(m.x, 500); else return;
    }
    this.dirty = true;
    this.tell({ t: 'msg', m: q }, q.to === 'all' ? null : q.to);
  }

  // ---------------------------------------------------------------- the teacher

  adjust(p) {
    for (const [k, v] of Object.entries(p && typeof p === 'object' ? p : {})) {
      if (k === 'grid' ? GRIDS.some((g) => g[0] === v) : k === 'std' ? v === 'tw' || v === 'cn' : k in START && typeof START[k] === 'boolean' && typeof v === 'boolean') this.set[k] = v;
      else if (k === 'reps' && Number.isInteger(v)) this.set.reps = num(v, 1, 6);
    }
  }

  /** Takes pages out, with everything written on them. */
  async drop(ids) {
    const i = this.words.findIndex((w) => ids.has(w.id)), here = ids.has(this.cur);
    if (i < 0) return;
    for (const w of this.words) if (ids.has(w.id)) {
      this.ink.delete(w.id); this.done.delete(w.id); this.gone.add(w.id);
      if (w.pic) this.forget(w.pic.id);
      for (const k of [...this.dirtyInk]) if (k.startsWith(w.id + ' ')) this.dirtyInk.delete(k);
    }
    this.words = this.words.filter((w) => !ids.has(w.id));
    if (!here) { this.push('words'); return; }
    const next = this.words[Math.min(i, this.words.length - 1)];
    this.cur = next ? next.id : 'free'; this.demo = null;
    await this.load(this.cur);
    this.pushPage('words', 'cur', 'demo');
  }
  forget(pic) { this.gonePics.add(pic); for (const m of [this.pieces, this.freshPics]) for (const k of [...m.keys()]) if (k.startsWith(pic + ' ')) m.delete(k); }

  addStudent(name) {
    name = clean(name, 24);
    if (!name || this.students.size >= MOST.students) return null;
    const used = [...this.students.values()].map((s) => s.c), times = (c) => used.filter((x) => x === c).length, id = 's' + rand(8);
    let c = 0;
    for (let i = 1; i < 12; i++) if (times(i) < times(c)) c = i;               // the frame colour fewest others have
    this.students.set(id, { id, name, c }); this.dirty = true;
    return id;
  }
  addStudents(names) { const have = new Set([...this.students.values()].map((s) => s.name)); for (const x of list(names, MOST.students)) { const n = clean(x, 24); if (n && !have.has(n) && this.addStudent(n)) have.add(n); } }
}

/** What only the teacher may ask for. `this` is the room. */
const TEACHER = {
  set(m) { this.adjust(m.p); this.push('set'); },
  name(m) { this.name = clean(m.x, 40) || this.name; this.push('name'); },
  async 'word.add'(m) {
    let first = null;
    for (const o of list(m.i, 60)) {
      const t = o && typeof o.t === 'string' ? clean(o.t.replace(/\s+/g, ''), 24) : '';
      if (!t || this.words.filter((x) => !x.pic).length >= MOST.words) continue;
      const w = { id: 'w' + rand(8), t, r: cleanReadings(o.r, Array.from(t).length) };
      this.words.push(w); this.ink.set(w.id, new Map()); this.used.set(w.id, Date.now()); first = first || w.id;
    }
    if (first) { this.cur = first; this.demo = null; this.pushPage('words', 'cur', 'demo'); }
  },
  'word.upd'(m) { const w = this.word(m.id); if (w) { w.r = cleanReadings(m.r, Array.from(w.t).length); this.push('words'); } },
  async 'word.del'(m) { await this.drop(new Set([m.id])); },
  /** A piece of a picture that will become a page. */
  'pic.add'(m) { if (isPiece(m.id, m.k, m.i, m.d) && m.d) { const key = `${m.id} ${m.k} ${m.i}`; this.freshPics.set(key, [m.id, m.k, m.i, m.d]); this.remember(key, m.d); } },
  /** The page itself, once all its pieces are here. go: turn to it. */
  'doc.add'(m) {
    const pic = cleanPic(m.pic);
    if (!pic || !isId(m.g) || this.words.some((w) => w.pic && w.pic.id === pic.id)) return;
    if (this.words.filter((w) => w.pic).length >= MOST.pics) { this.forget(pic.id); return; }
    const of = this.words.filter((x) => x.g === m.g), w = { id: 'p' + rand(8), t: '', r: [], name: (of[0] && of[0].name) || clean(m.name, 24) || '照片', g: m.g, pic, tog: !!(of[0] && of[0].tog) };
    this.words.push(w); this.ink.set(w.id, new Map()); this.used.set(w.id, Date.now());
    if (m.go) { this.cur = w.id; this.demo = null; this.pushPage('words', 'cur', 'demo'); } else this.push('words');
  },
  'doc.name'(m) { const name = clean(m.x, 24); if (name) { for (const w of this.words) if (w.pic && w.g === m.g) w.name = name; this.push('words'); } },
  /** tog: one board for everybody, or one each. Nothing written is lost, it is only out of sight. */
  'doc.tog'(m) { let here = false; for (const w of this.words) if (w.pic && w.g === m.g) { w.tog = !!m.v; here = here || w.id === this.cur; } if (here) this.pushPage('words'); else this.push('words'); },
  async 'doc.del'(m) { await this.drop(new Set(this.words.filter((w) => w.pic && w.g === m.g).map((w) => w.id))); },
  async cur(m) { if (m.w === this.cur || !this.page(m.w)) return; await this.load(m.w); this.cur = m.w; this.demo = null; this.pushPage('words', 'cur', 'demo'); },
  'student.add'(m) { this.addStudents(m.names); this.push('students'); },
  'student.upd'(m) { const s = this.students.get(m.id); if (s) { s.name = clean(m.name, 24) || s.name; this.push('students'); } },
  'student.del'(m) {
    const id = m.id;
    if (!this.students.delete(id)) return;
    for (const w of ['free', ...this.words.map((x) => x.id)]) { const p = this.ink.get(w); if (p) p.delete(id); this.dirtyInk.add(`${w} ${id}`); }
    for (const d of this.done.values()) d.delete(id);
    this.msgs = this.msgs.filter((q) => q.to !== id);
    if (this.stage && this.stage.id === id) this.stage = null;
    for (const c of [...this.conns]) if (c.sid === id) { this.conns.delete(c); c.bye({ t: 'gone' }); }
    this.push('students', 'stage');
  },
  stage({ v }) { this.stage = v && v.k === 'S' && this.students.has(v.id) ? { k: 'S', id: v.id } : v && v.k === 'T' ? { k: 'T' } : null; this.pushPage('stage'); },
  demo({ v }) { this.demo = v && ['step', 'show', 'play', 'word'].includes(v.a) && Number.isInteger(v.i) && Number.isInteger(v.k) ? { i: v.i, k: v.k, a: v.a, n: rand(6) } : null; this.push('demo'); },
  prompt(m) { this.prompt = { t: clean(m.x, 200), ts: Date.now() }; this.push('prompt'); },
  'wipe.all'() { for (const [owner, p] of this.sheet(this.cur)) if (owner !== 'T' && p.size) { p.clear(); this.dirtyInk.add(`${this.cur} ${owner}`); } this.done.delete(this.cur); this.pushPage(); },
};

/** Eight digits: easy to type, and too many to try. */
function newCode() { const n = crypto.getRandomValues(new Uint32Array(1))[0]; return String(10000000 + n % 90000000); }

// ================================================================ backup files

export async function backup(id) {
  const room = await store.room(id);
  return { name: room.name, text: J({ app: 'xiaobaiban', v: 1, room, ink: await store.ink(id), pics: await store.pieces(id) }) };
}

/** { room, ink, pics } ready to be stored, or null when the file is not a backup of this program. */
export function readBackup(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.app !== 'xiaobaiban' || !o.room || typeof o.room !== 'object') return null;
  const r = new Room(o.room), ink = [];
  for (const p of list(o.ink, 50000)) {
    const [w, owner, items] = Array.isArray(p) ? p : [];
    if (!r.page(w) || !(owner === 'T' || r.students.has(owner))) continue;
    const good = new Map(list(items, MOST.strokes).map((i) => cleanStroke(i, i && i.by === 'T' ? 'T' : owner)).filter(Boolean).map((i) => [i.id, i]));
    if (good.size) ink.push([w, owner, [...good.values()]]);
  }
  const used = new Set(r.words.filter((w) => w.pic).map((w) => w.pic.id)), pics = list(o.pics, 20000).filter((p) => Array.isArray(p) && isPiece(...p) && used.has(p[0]));
  return { room: r.record(), ink, pics };
}
