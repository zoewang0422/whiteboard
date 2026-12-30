// How devices reach each other. The teacher's page is the centre; every tablet has its own direct line to it (WebRTC).
// To set up a line, both sides send one sealed letter through public meeting points. What people write does not pass
// through those, unless a network forbids direct lines: then the sealed text is relayed there too.
import { MEET, ICE } from './config.js?v=4';

const enc = new TextEncoder(), dec = new TextDecoder();
const PIECE = 16000, MOST = 4e6;                    // bytes in one piece of a long text; the longest text accepted
const LETTER = 1, FRAME = 2;                        // first byte of everything that goes through a meeting point
const none = () => {};

/** n characters nobody can guess, safe in addresses and easy to read. */
export const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

// ================================================================ sealing

/** What the class code opens: a name for the meeting points that gives nothing away, and the key that seals letters. */
async function door(code) {
  const site = location.host + location.pathname.replace(/[^/]*$/, '');
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('xiaobaiban 1 ' + site), iterations: 300000 }, base, 512));
  return { room: Array.from(bits.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join(''), key: await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
const seal = async (key, bytes) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes))); };
const unseal = async (key, bytes) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12)));
const letter = async (key, o) => join([LETTER], await seal(key, enc.encode(JSON.stringify(o))));
const read = async (key, bytes) => { try { return JSON.parse(dec.decode(await unseal(key, bytes.subarray(1)))); } catch (e) { return null; } };   // not for us

/** A key only the two ends of one line know, even if somebody learns the class code later. */
const pair = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
const half = async (keys) => b64(await crypto.subtle.exportKey('raw', keys.publicKey));
const shared = async (keys, other) => crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', un64(other), { name: 'ECDH', namedCurve: 'P-256' }, false, []) },
  keys.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

// ================================================================ meeting points

const text = (s) => { const b = enc.encode(s); return join([b.length >> 8, b.length & 255], b); };
const packet = (head, ...parts) => { const body = join(...parts), len = []; let n = body.length; do { len.push(n % 128 | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return join([head], len, body); };

/** One meeting point, speaking just enough MQTT 3.1.1: open some boxes, get what is put in them, put something in a box. */
class Post {
  constructor(url, boxes, got, change) {
    Object.assign(this, { url, boxes, got, change, up: false, tries: 0, rest: [] });
    this.beat = setInterval(() => { if (this.up) this.put(new Uint8Array([0xc0, 0])); }, 45000);
    this.open();
  }

  open() {
    clearTimeout(this.timer);
    const old = this.ws;
    if (old) { this.ws = null; old.close(); }
    let ws = null;
    const over = () => {                                                       // comes back by itself after a break
      if (ws !== this.ws || this.stopped) return;
      this.ws = null; clearTimeout(this.timer);
      if (ws) ws.close();
      this.timer = setTimeout(() => this.open(), Math.min(20000, 700 * 2 ** this.tries++));
      if (this.up) { this.up = false; this.change(this); }
    };
    try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { over(); return; }
    this.ws = ws; this.rest = []; ws.binaryType = 'arraybuffer';
    this.timer = setTimeout(over, 12000);                                      // networks that block it often just stay silent
    ws.onclose = ws.onerror = over;
    ws.onopen = () => ws.send(packet(0x10, [0, 4, 77, 81, 84, 84, 4, 2, 0, 120], text('xbb' + rand(16))));
    ws.onmessage = (e) => { if (ws === this.ws) this.take(new Uint8Array(e.data), over); };
  }

  take(b, over) {
    if (this.rest.length) b = join(this.rest, b);
    while (b.length > 1) {
      let len = 0, i = 1, k = 1, v = 128;
      while (v & 128 && i < b.length) { v = b[i++]; len += (v & 127) * k; k *= 128; }
      if (v & 128 || b.length < i + len) break;
      const type = b[0] >> 4, body = b.slice(i, i + len);
      b = b.subarray(i + len);
      if (type === 2) { if (body[1]) { over(); return; } this.put(packet(0x82, [0, 1], ...this.boxes.map((x) => join(text('xbb1/' + x), [0])))); }
      else if (type === 9) { clearTimeout(this.timer); this.up = true; this.tries = 0; this.change(this); }
      else if (type === 3) this.got(body.slice(2 + (body[0] << 8 | body[1])), this);
    }
    this.rest = b.slice();
  }

  put(bytes) { try { this.ws.send(bytes); } catch (e) { /* closing */ } }
  send(box, bytes) { if (this.up) this.put(packet(0x30, text('xbb1/' + box), bytes)); }
  stop() { this.stopped = true; this.up = false; clearTimeout(this.timer); clearInterval(this.beat); if (this.ws) { this.ws.onclose = this.ws.onerror = null; this.ws.close(); } }
}

// ================================================================ lines: text both ways, in order

class Line {
  constructor(kind) { this.kind = kind; this.ontext = this.onend = none; this.parts = []; this.size = 0; }
  /** Long texts travel in pieces; the first byte of a piece says whether it is the last one. */
  cut(s, piece, put) { const b = enc.encode(s); let i = 0; do { put(join([i + piece >= b.length ? 1 : 0], b.subarray(i, i + piece))); i += piece; } while (i < b.length); }
  piece(b) {
    this.parts.push(b.subarray(1)); this.size += b.length;
    if (this.size > MOST) { this.end(); return; }
    if (b[0]) { const all = this.parts.length > 1 ? join(...this.parts) : this.parts[0]; this.parts = []; this.size = 0; this.ontext(dec.decode(all)); }
  }
  end() { if (this.over) return; this.over = true; this.close(); this.onend(); }
}

class Direct extends Line {
  constructor(pc, dc) {
    super('direct');
    this.pc = pc; this.dc = dc; dc.binaryType = 'arraybuffer';
    dc.onmessage = (e) => { if (!this.over && e.data.byteLength) this.piece(new Uint8Array(e.data)); };
    dc.onclose = () => this.end();
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.end(); };
  }
  /** Too much waiting to be sent: strokes still being drawn can be left out. A line that is stuck is given up. */
  get slow() { return this.dc.bufferedAmount > 2e5; }
  send(s) { if (this.over) return; try { if (this.dc.bufferedAmount > 8e6) throw new Error('stuck'); this.cut(s, PIECE, (p) => this.dc.send(p)); } catch (e) { this.end(); } }
  close() { const { pc, dc } = this; dc.close(); setTimeout(() => pc.close(), 1500); }                                                     // lets the last words out
}

/** Through a meeting point, when a network allows no direct line. Pieces are numbered: if one is missing, the line is over. */
class Relay extends Line {
  constructor(post, box, id, key) { super('relay'); Object.assign(this, { post, box, id: enc.encode(id), key, out: 0, next: 0, work: Promise.resolve(), slow: true }); }
  then(f) { this.work = this.work.then(() => (this.over ? null : f())).catch(() => this.end()); }
  send(s) {
    if (!this.over) this.cut(s, 48000, (p) => this.then(async () => { const n = this.out++; this.post.send(this.box, join([FRAME], this.id, await seal(this.key, join([n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], p)))); }));
  }
  take(b) {
    this.then(async () => {
      const p = await unseal(this.key, b), n = (p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]) >>> 0;
      if (n < this.next) return;                                               // delivered twice
      if (n > this.next) throw new Error('gap');
      this.next++; this.piece(p.subarray(4));
    });
  }
  close() { /* the meeting point stays */ }
}

/** All the addresses a device can be reached at. Servers that do not answer are not waited for. */
const gathered = (pc) => new Promise((ok) => {
  if (pc.iceGatheringState === 'complete') { ok(); return; }
  const t = setTimeout(ok, 1500);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
  pc.addEventListener('icecandidate', (e) => { if (e.candidate && / srflx /.test(e.candidate.candidate)) setTimeout(ok, 200); });
});

// ================================================================ the teacher's end

export class Hub {
  /** online(line): a tablet has connected. change(): `up` (can be found) or `twin` (the class is open somewhere else too) is different now. */
  constructor(code, online, change = none) {
    Object.assign(this, { online, change, posts: [], calls: new Map(), id: rand(10), twin: 0, said: 0 });
    this.start(code).catch((e) => { this.broken = e; change(); });
    this.sweep = setInterval(() => this.tidy(), 5000);
    this.back = () => { for (const p of this.posts) if (!p.up) { p.tries = 0; p.open(); } };
    addEventListener('online', this.back);
  }

  async start(code) {
    this.keys = await pair(); this.half = await half(this.keys);
    this.door = await door(code);
    if (this.stopped) return;
    this.posts = MEET.map((url) => new Post(url, [this.door.room, this.door.room + '-all'], (b, p) => this.mail(b, p), (p) => { this.change(); if (p.up) this.here(p); }));
  }

  get up() { return this.posts.some((p) => p.up); }

  /** Tablets already waiting outside come in at once. Another page with the same class open hears it too: the two would split the class. */
  async here(p) { p.send(this.door.room + '-all', await letter(this.door.key, { k: 'hub', id: this.id })); }

  async mail(b, post) {
    if (b[0] === FRAME) { const c = this.calls.get(dec.decode(b.subarray(1, 9))); if (c) this.frame(c, b.slice(9), post); return; }
    const m = b[0] === LETTER && await read(this.door.key, b);
    if (!m || this.stopped) return;
    if (m.k === 'offer') this.answer(m, post);
    else if (m.k === 'hub' && m.id !== this.id) { const fresh = !this.twin; this.twin = Date.now(); if (fresh) { this.here(post); this.change(); } }
  }

  async answer({ c, box, sdp, pub }, post) {
    if (![c, box, sdp, pub].every((s) => typeof s === 'string') || !/^[a-z0-9]{8}$/.test(c) || !/^[a-z0-9]{8,40}$/.test(box) || sdp.length > 2e4) return;
    const old = this.calls.get(c);
    if (old) { old.posts.add(post); if (old.letter) post.send(box, old.letter); return; }         // the same letter by another way
    if (this.calls.size > 200) return;
    const pc = new RTCPeerConnection({ iceServers: ICE }), call = { id: c, box, pub, pc, posts: new Set([post]), at: Date.now(), line: null, relay: null };
    this.calls.set(c, call);
    pc.ondatachannel = (e) => {
      const dc = e.channel, open = () => { if (call.line || this.stopped) return; call.line = new Direct(pc, dc); this.online(call.line); };
      if (dc.readyState === 'open') open(); else dc.onopen = open;
    };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      call.letter = await letter(this.door.key, { k: 'answer', c, id: this.id, sdp: pc.localDescription.sdp, pub: this.half });
      for (const p of call.posts) p.send(box, call.letter);
    } catch (e) { pc.close(); this.calls.delete(c); }
  }

  frame(call, b, post) {
    call.at = Date.now();
    call.work = (call.work || Promise.resolve()).then(async () => {
      if (!call.relay || call.relay.over) {
        const line = call.relay = new Relay(post, call.box, call.id, await shared(this.keys, call.pub));
        line.ontext = (s) => { if (s === '') { line.send(''); this.online(line); } };
      }
      call.relay.take(b);
    }).catch(none);
  }

  tidy() {
    const now = Date.now();
    if (this.twin && now - this.twin > 75000) { this.twin = 0; this.change(); }
    if (now - this.said > 30000 && this.door) { this.said = now; for (const p of this.posts) this.here(p); }
    for (const [id, c] of this.calls) {
      if (c.relay && !c.relay.over && !c.relay.post.up) c.relay.end();
      if ((c.line && !c.line.over) || (c.relay && !c.relay.over) || now - c.at < 40000) continue;
      c.pc.close(); this.calls.delete(id);
    }
  }

  /** The class may still have something to say to everybody, so the lines go a moment later. */
  stop() {
    this.stopped = true; clearInterval(this.sweep); removeEventListener('online', this.back);
    setTimeout(() => {
      for (const c of this.calls.values()) { if (c.line) c.line.end(); else c.pc.close(); if (c.relay) c.relay.end(); }
      for (const p of this.posts) p.stop();
    }, 500);
  }
}

// ================================================================ a tablet's end

/**
 * Keeps a line to the teacher's page and finds a new one when it breaks.
 * onup(), ontext(s), ondown(); ondoubt(): the teacher's page may have been opened anew, better ask; onstate(s): 'search', 'closed' (the class is not open now), 'offline', 'blocked', 'old' (this browser cannot do it), 'up'
 */
export class Dial {
  constructor(code) {
    Object.assign(this, { onup: none, ontext: none, ondown: none, ondoubt: none, onstate: none, state: 'search', box: rand(20), line: null, call: null, posts: null, since: Date.now() });
    this.timer = setInterval(() => this.tick(), 400);
    door(code).then((d) => { this.door = d; this.again(); }).catch((e) => { console.error(e); clearInterval(this.timer); this.tell('old'); });
  }

  get kind() { return this.line ? this.line.kind : ''; }
  send(s) { if (this.line) this.line.send(s); }
  tell(s) { if (s !== this.state) { this.state = s; this.onstate(s); } }

  /** Forget the line there is and look for a new one. */
  again() {
    const old = this.line;
    this.line = null; this.since = Date.now();
    if (old) { old.onend = none; old.end(); this.ondown(); }
    if (this.door && !this.stopped) this.ring();
  }

  ring() {
    if (this.call) this.call.pc.close();
    const have = this.posts || [];                                             // after a relayed line only the one that carried it is left
    this.posts = MEET.map((url) => have.find((p) => p.url === url) || new Post(url, [this.box, this.door.room + '-all'], (b, p) => this.mail(b, p), (p) => { if (p.up) this.knock(p); }));
    const pc = new RTCPeerConnection({ iceServers: ICE }), dc = pc.createDataChannel('board'), call = this.call = { id: rand(8), pc, at: Date.now(), sent: 0, answered: 0, via: new Set() };
    dc.onopen = () => { if (call === this.call && !this.stopped) this.take(new Direct(pc, dc)); else pc.close(); };
    (async () => {
      call.keys = await pair();
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      call.letter = await letter(this.door.key, { k: 'offer', c: call.id, box: this.box, sdp: pc.localDescription.sdp, pub: await half(call.keys) });
      if (call === this.call) this.knock();
    })().catch(none);                                                          // tick() starts over
  }

  knock(only) {
    const c = this.call;
    if (!c || !c.letter || c.answered || this.line || !this.posts) return;
    c.sent = Date.now();
    for (const p of only ? [only] : this.posts) p.send(this.door.room, c.letter);
  }

  async mail(b, post) {
    const c = this.call;
    if (!c) return;
    if (b[0] === FRAME) { if (c.relay && dec.decode(b.subarray(1, 9)) === c.id) c.relay.take(b.slice(9)); return; }
    const m = await read(this.door.key, b);
    if (!m || c !== this.call || this.stopped) return;
    if (m.k === 'hub' && this.line && m.id !== c.hub) this.ondoubt();
    if (m.k === 'hub' && !c.answered) setTimeout(() => { if (c === this.call && !c.answered) { if (Date.now() - c.at > 10000) this.ring(); else this.knock(); } }, Math.random() * 600);
    if (m.k !== 'answer' || m.c !== c.id) return;
    c.via.add(post);
    if (c.answered) return;
    c.answered = Date.now(); c.pub = m.pub; c.hub = m.id;
    await c.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(none);
  }

  async relay(c) {
    const post = [...c.via].find((p) => p.up);
    if (!post) return;
    c.asked = true;
    const line = c.relay = new Relay(post, this.door.room, c.id, await shared(c.keys, c.pub));
    line.ontext = (s) => { if (s === '' && c === this.call && !this.line) this.take(line); };
    line.send('');
  }

  take(line) {
    const old = this.line;                                                     // relayed so far, and now there is a direct line after all
    if (old) { old.onend = none; old.end(); }
    this.line = line; this.far = line.kind === 'relay';
    line.ontext = (s) => { if (line === this.line) this.ontext(s); };
    line.onend = () => { if (line === this.line) this.again(); };
    for (const p of this.posts || []) if (p !== line.post) p.stop();
    this.posts = line.post ? [line.post] : null;
    this.tell('up'); this.onup();
  }

  tick() {
    const c = this.call, now = Date.now();
    if (this.stopped || !c) return;
    if (this.line) { if (this.line.post && !this.line.post.up) this.again(); return; }
    const waiting = now - this.since, patient = waiting > 60000;               // the teacher's page calls out when it opens, no need to hurry
    if (!c.answered) {
      if (now - c.at > (patient ? 60000 : 14000)) this.ring();                 // addresses go stale
      else if (c.letter && now - c.sent > (patient ? 20000 : 2500)) this.knock();
    } else {
      if (!c.asked && now - c.answered > (this.far ? 1000 : 5000)) this.relay(c).catch(none);                   // last time only the relay worked
      if (now - c.answered > 18000) this.ring();
    }
    if (c.answered) this.tell(now - c.answered > 12000 ? 'blocked' : 'search');
    else if (waiting > 6000) this.tell((this.posts || []).some((p) => p.up) ? 'closed' : 'offline');
    else this.tell('search');
  }

  /** The page is being closed, or put aside; again() brings it back. */
  hang() {
    for (const p of this.posts || []) p.stop();
    if (this.line) { this.line.onend = none; this.line.end(); }
    if (this.call) this.call.pc.close();
    this.line = this.call = this.posts = null;
  }
  stop() { this.stopped = true; clearInterval(this.timer); this.hang(); }
}

/** Both ends of a line inside one page: the teacher's own screen talks to the class the same way tablets do. */
export function inside() {
  const make = () => { const l = new Line('here'); l.close = none; return l; }, a = make(), b = make();
  const tie = (x, y) => { x.send = (s) => queueMicrotask(() => { if (!y.over) y.ontext(s); }); };
  tie(a, b); tie(b, a);
  return [a, b];
}
