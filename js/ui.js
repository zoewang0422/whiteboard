// Small helpers for building the page. Everything people typed goes in as text, never as markup.
import { ICONS } from './icons.js?v=4';

export const $ = (sel, root = document) => root.querySelector(sel);

/** h('button.primary#go', { onclick }, 'text', child, [more]) */
export function h(spec, props, ...kids) {
  if (props instanceof Node || typeof props === 'string' || Array.isArray(props)) { kids.unshift(props); props = null; }
  const [, tag, rest] = /^([a-z0-9]*)(.*)$/i.exec(spec), el = document.createElement(tag || 'div');
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) if (m[1] === '.') el.classList.add(m[2]); else el.id = m[2];
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.classList.add(...v.split(' ').filter(Boolean));
    else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k === 'value' || k === 'disabled' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (tag === 'button' && !el.hasAttribute('type')) el.type = 'button';
  add(el, kids);
  return el;
}

function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k); else el.append(k);
  }
}

// A button that is replaced between touching and letting go never gets its click. So while a finger is down,
// the part of the page it rests on is redrawn only after the tap is over.
let held = null, over = 0;
const late = new Map();
const settle = () => { held = null; const l = [...late]; late.clear(); for (const [el, kids] of l) fill(el, ...kids); };
document.addEventListener('pointerdown', (e) => { clearTimeout(over); held = e.target; }, true);
document.addEventListener('click', () => { clearTimeout(over); held = null; over = setTimeout(settle); }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { clearTimeout(over); over = setTimeout(settle, 350); }, true);

/** For tools that are changed all the time: they answer as soon as they are touched. A pen on glass often slides a little, and that would not count as a click. */
export function quick(el, f) {
  let done = false;
  el.addEventListener('pointerdown', (e) => { if (e.button || el.disabled) return; done = true; addEventListener('pointerup', () => setTimeout(() => { done = false; }, 400), { once: true }); f(e); });
  el.addEventListener('click', (e) => { if (!done) f(e); });                   // from the keyboard, or a screen reader
  return el;
}

/** Replace what is inside el. */
export function fill(el, ...kids) {
  if (held && held !== el && el.contains(held)) { late.set(el, kids); return el; }
  late.delete(el);
  el.textContent = ''; add(el, kids);
  return el;
}

export function svg(markup, box = '0 0 24 24', cls = '') {
  const t = document.createElement('template');
  t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" class="${cls}" aria-hidden="true" focusable="false">${markup}</svg>`;
  return t.content.firstChild;
}
export const icon = (name) => svg(ICONS[name] || '', '0 0 24 24', 'ic');

let toastTimer;
export function toast(text) {
  let t = $('#toast');
  if (!text) { if (t) t.classList.remove('on'); return; }                       // no longer needed
  if (!t) document.body.append(t = h('div#toast', { role: 'status', 'aria-live': 'polite' }));
  t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3600);
}

/** A window over the page. Returns { el, close }. */
export function dialog(title, body, { cls = '', onclose } = {}) {
  const back = document.activeElement;
  const close = () => { if (!wrap.isConnected) return; wrap.remove(); document.removeEventListener('keydown', esc, true); if (back && back.focus) back.focus(); if (onclose) onclose(); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const el = h('section.dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, class: cls },
    h('header', h('h2', title), h('button.plain.close', { 'aria-label': '關閉', onclick: close }, icon('x'))), h('div.body', body));
  const wrap = h('div.veil', { onpointerdown: (e) => { if (e.target === wrap) close(); } }, el);
  document.body.append(wrap);
  document.addEventListener('keydown', esc, true);
  const first = el.querySelector('[autofocus]') || el.querySelector('.body input, .body textarea, .body button') || el.querySelector('button');
  if (first) first.focus({ preventScroll: true });
  return { el, close };
}

export function ask(title, text, yes, danger = true) {
  return new Promise((done) => {
    let answer = false;
    const d = dialog(title, [h('p', text), h('div.row.end',
      h('button', { onclick: () => d.close() }, '取消'),
      h('button', { class: danger ? 'danger' : 'primary', onclick: () => { answer = true; d.close(); } }, yes))], { cls: 'small', onclose: () => done(answer) });
  });
}

/** A little panel next to a button; closes when something else is touched. */
export function pop(button, body, cls = '') {
  const open = $('.pop');
  if (open) { const same = open.owner === button; open.shut(); if (same) return null; }
  const el = h('div.pop', { class: cls }, body), r = button.getBoundingClientRect();
  document.body.append(el);
  const w = el.offsetWidth, t = el.offsetHeight, vw = innerWidth, vh = innerHeight;
  const side = r.left > vw * 0.6 ? r.left - w - 10 : r.right + 10, below = r.width > r.height * 2.2 || side < 6 || side + w > vw - 6;
  el.style.left = Math.max(8, Math.min(vw - w - 8, below ? r.left + r.width / 2 - w / 2 : side)) + 'px';
  el.style.top = Math.max(8, Math.min(vh - t - 8, below ? (r.bottom + t + 16 < vh ? r.bottom + 8 : r.top - t - 8) : r.top + r.height / 2 - t / 2)) + 'px';
  const out = (e) => { if (!el.contains(e.target) && !button.contains(e.target)) el.shut(); };
  const esc = (e) => { if (e.key === 'Escape') el.shut(); };
  el.owner = button;
  el.shut = () => { el.remove(); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc); button.setAttribute('aria-expanded', 'false'); };
  document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc);
  button.setAttribute('aria-expanded', 'true');
  return el;
}

/** Remembered on this device only. Works without storage too. */
export const keep = {
  get(k, or = null) { try { const v = localStorage.getItem('xbb.' + k); return v == null ? or : JSON.parse(v); } catch (e) { return or; } },
  set(k, v) { try { if (v == null) localStorage.removeItem('xbb.' + k); else localStorage.setItem('xbb.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};

/** Keep the app inside the part of the screen the on-screen keyboard leaves free. */
export function followKeyboard(app) {
  const vv = window.visualViewport;
  if (!vv) return;
  let was = false;
  const go = () => {
    const covered = window.innerHeight - vv.height > 120 && Math.abs(vv.scale - 1) < 0.02;
    const at = document.activeElement || document.body, mark = (name, on) => app.classList.toggle(name, covered && !!on);
    app.style.height = covered ? vv.height + 'px' : '';
    app.style.transform = covered && vv.offsetTop ? `translateY(${vv.offsetTop}px)` : '';
    const root = document.documentElement.style;             // windows (.veil) sit outside #app
    root.setProperty('--vh', covered ? vv.height + 'px' : ''); root.setProperty('--vt', covered ? vv.offsetTop + 'px' : '');
    mark('typing', at.closest('.side')); mark('asking', at.closest('.prompt')); mark('fixing', at.closest('.fixer'));
    mark('short', vv.height < 430); mark('tiny', vv.height < 230);
    if (!covered) { if (was) window.scrollTo(0, 0); was = false; return; }            // iPads can leave the page shifted after typing
    was = true;
    if (at.matches('input, textarea')) (at.closest('.fixer, .prompt, .self') || at).scrollIntoView({ block: 'nearest' });
    window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', go); vv.addEventListener('scroll', go);
  document.addEventListener('focusin', go);
}

/** A strip under the top bar about something that is wrong right now; no text takes it away. */
export function banner(text) {
  let b = $('#banner');
  if (!b) { if (!text) return; document.body.append(b = h('div#banner', { role: 'status', 'aria-live': 'polite' })); }
  if (b.textContent !== text) b.textContent = text || '';
  b.classList.toggle('on', !!text);
}

/** Keep the screen on while the class is active. After ten quiet minutes the device may go dark again. */
let lamp = null, seen = 0;
export function awake() {
  seen = Date.now();
  if (lamp || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  lamp = {};
  navigator.wakeLock.request('screen').then((l) => { lamp = l; l.addEventListener('release', () => { lamp = null; }); }, () => { lamp = null; });
}
setInterval(() => { if (lamp && lamp.release && Date.now() - seen > 600000) lamp.release(); }, 30000);

/** The class code as people read it aloud: 4821 7733 */
export const spaced = (code) => code.replace(/(\d{4})(?=\d)/, '$1 ');

export const FRAMES = ['#e4573d', '#f0932b', '#f2c230', '#9ccb4f', '#35b377', '#2bb3b1', '#4aa8e8', '#5b7ee0', '#9a74d6', '#e67fb8', '#a98260', '#93a1ab'];
export const DARK_ON = new Set([1, 2, 3, 6, 9]);          // frame colours that need dark lettering
export const frameStyle = (c) => ({ '--c': FRAMES[c % 12], '--on': DARK_ON.has(c % 12) ? '#1c2622' : '#fff' });
