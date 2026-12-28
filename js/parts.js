// Pieces both the teacher's and the students' pages use: pen tray, board frame, message panel.
import { h, fill, icon, svg, pop, toast, ask, keep, FRAMES } from './ui.js';
import { W, H } from './layout.js';
import { PEN, BRUSH } from './ink.js';

export const INK = { black: '#1c2622', blue: '#1f5fbf', green: '#1b8a4b', purple: '#7a3fb0', red: '#d23c2c' };
const INK_NAME = { '#1c2622': '黑筆', '#1f5fbf': '藍筆', '#1b8a4b': '綠筆', '#7a3fb0': '紫筆', '#d23c2c': '紅筆' };

const marker = (c) => svg(`<path d="M0 5h36v14H0z" fill="#f7f9f7"/><path d="M0 14h36v5H0z" fill="#cbd5cf"/>
  <rect x="33" y="3.5" width="27" height="17" rx="4.5" fill="${c}"/><path d="M33 15.5h27v.5a4.5 4.5 0 0 1-4.5 4.5h-18A4.5 4.5 0 0 1 33 16z" fill="#000" opacity=".22"/>
  <rect x="37" y="5.5" width="19" height="2.6" rx="1.3" fill="#fff" opacity=".45"/>`, '0 0 64 24', 'marker');
const rubber = () => svg(`<rect x="4" y="3" width="44" height="11" rx="3" fill="#e9eeeb"/><path d="M4 9h44v2a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#c3cec8"/>
  <path d="M6 14h40v5a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="#56677a"/><path d="M6 18h40v1a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="#3e4c5b"/>`, '0 0 52 24', 'rubber');
const wave = (width, brush) => svg(brush
  ? '<path d="M4 17C10 5 16 4 21 11s10 8 23-4c-9 14-19 16-25 9S9 9 4 17z" fill="currentColor"/>'
  : `<path d="M5 16C11 5 17 5 22 11s11 7 20-4" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round"/>`, '0 0 48 22', 'wave');

/**
 * The pens. tool is shared with the board; board() gives the board they act on.
 * Once a stylus has touched this device, fingers and palms no longer draw unless the hand button is on.
 */
export function Tray(tool, colours, board, { clearText }) {
  const el = h('aside.tray', { 'aria-label': '筆和工具' }), pens = h('div.pens', { role: 'group', 'aria-label': '筆' });
  const touch = { pen: keep.get('stylus', false), finger: keep.get('finger', false), at: 0, told: 0 };
  const redraw = () => {
    fill(pens, colours.map((c) => h('button.pen', { 'aria-label': INK_NAME[c], title: INK_NAME[c], 'aria-pressed': String(tool.mode === 'pen' && tool.c === c),
      onclick: () => { tool.mode = 'pen'; tool.c = c; redraw(); } }, marker(c))));
    er.setAttribute('aria-pressed', String(tool.mode === 'erase'));
    fill(nib, wave([2.5, 4.5, 7][tool.size], tool.k === BRUSH), h('span', tool.k === BRUSH ? '毛筆' : ['細', '中', '粗'][tool.size]));
    hand.hidden = !touch.pen;
    hand.setAttribute('aria-pressed', String(touch.finger));
  };
  const nib = h('button.tool', { title: '筆觸', 'aria-label': '筆觸：粗細和筆的種類', 'aria-haspopup': 'true', onclick: () => {
    const body = h('div.nibs'), show = () => fill(body,
      h('div.seg.light', [[PEN, '簽字筆'], [BRUSH, '毛筆']].map(([k, t]) => h('button', { 'aria-pressed': String(tool.k === k), onclick: () => { tool.k = k; save(); show(); } }, t))),
      h('div.sizes', [0, 1, 2].map((s) => h('button', { 'aria-pressed': String(tool.size === s), onclick: () => { tool.size = s; save(); show(); } }, wave([2.5, 4.5, 7][s], false), h('span', ['細', '中', '粗'][s])))));
    const save = () => { tool.mode = 'pen'; keep.set('nib', [tool.k, tool.size]); redraw(); };
    show(); pop(nib, body);
  } });
  const er = h('button.tool', { title: '擦掉整筆', 'aria-label': '板擦，碰到哪一筆就擦掉哪一筆', onclick: () => { tool.mode = tool.mode === 'erase' ? 'pen' : 'erase'; redraw(); } }, rubber(), h('span', '板擦'));
  const undo = h('button.tool.half', { title: '上一步', 'aria-label': '上一步', disabled: true, onclick: () => board().undo() }, icon('undo'));
  const redo = h('button.tool.half', { title: '下一步', 'aria-label': '下一步', disabled: true, onclick: () => board().redo() }, icon('redo'));
  const clear = h('button.tool', { title: clearText, onclick: () => board().clearMine() }, icon('trash'), h('span', '全擦'));
  const hand = h('button.tool', { title: '手指也能寫', onclick: () => {
    touch.finger = !touch.finger; keep.set('finger', touch.finger); redraw();
    toast(touch.finger ? '手指和觸控筆都能寫' : '只有觸控筆能寫，手掌放在螢幕上也沒關係');
  } }, icon('hand'), h('span', '手指'));
  const swap = h('button.tool.quiet', { title: '工具換到另一邊', 'aria-label': '工具換到另一邊（左手寫字用）', onclick: () => {
    const v = !document.body.classList.contains('lefty'); document.body.classList.toggle('lefty', v); keep.set('lefty', v);
  } }, icon('swap'));
  document.body.classList.toggle('lefty', keep.get('lefty', false));
  el.append(pens, nib, er, h('div.pair', undo, redo), clear, hand, swap);
  const nibs = keep.get('nib'); if (Array.isArray(nibs)) { tool.k = nibs[0] ? BRUSH : PEN; tool.size = [0, 1, 2].includes(nibs[1]) ? nibs[1] : 1; }
  redraw();
  return {
    el, redraw,
    history(u, r) { undo.disabled = !u; redo.disabled = !r; },
    /** For Board opt.pointer: may this touch draw? */
    pointer(e) {
      if (e.pointerType === 'pen') { touch.at = Date.now(); if (!touch.pen) { touch.pen = true; keep.set('stylus', true); redraw(); } return true; }
      if (e.pointerType !== 'touch' || !touch.pen || touch.finger) return true;
      if (Date.now() - touch.at > 9000 && Date.now() - touch.told > 20000) { touch.told = Date.now(); toast('現在只收觸控筆。想用手指寫，請按「手指」。'); }
      return false;
    },
  };
}

/** The coloured plastic frame around a board, sized to the space it is given. */
export function Frame(area, { foot, style, cls = '' }) {
  const sheet = h('div.sheet'), el = h('div.frame', { class: cls, style }, sheet, foot);
  area.append(el);
  const fit = () => {
    const w = area.clientWidth - 24, t = area.clientHeight - 24, f = foot ? foot.offsetHeight : 0, edge = 20;
    if (w > 40 && t > 40) el.style.width = Math.floor(Math.max(160, Math.min(w, (t - f - edge) * W / H + edge))) + 'px';
  };
  const ro = new ResizeObserver(fit); ro.observe(area); fit();
  return { el, sheet, fit, remove() { ro.disconnect(); el.remove(); } };
}

const clock = (ts) => { const d = new Date(ts); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * Messages. to(): 'all', 'T' (a student writing to the teacher) or a student id (the teacher writing to that student).
 * tabs: optional element placed above the list.
 */
export function Talk(cls, { to, tabs, prompt }) {
  const list = h('ol.msgs', { 'aria-live': 'polite' }), card = h('div.prompt');
  const box = h('textarea', { rows: 1, maxlength: 500, 'aria-label': '留言', enterkeyhint: 'send' });
  const go = h('button.primary', { 'aria-label': '送出', onclick: () => post() }, icon('send'));
  const form = h('div.write', box, go), shut = h('p.shut', '老師先把留言關起來了');
  const el = h('div.talk', tabs, prompt ? card : null, list, form, shut);
  const teacher = () => cls.role === 'T', here = (m) => (to() === 'all' ? m.to === 'all' : to() === 'T' ? m.to !== 'all' : m.to === to() || (m.from === to() && m.to !== 'all'));
  const grow = () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight + 2, 132) + 'px'; };
  const post = () => { const t = box.value.trim(); if (!t) { box.focus(); return; } cls.say(to(), t); if (!cls.up) toast('現在沒有連線，連上後會自動送出'); box.value = ''; grow(); box.focus(); };
  box.addEventListener('input', grow);
  // Enter while picking a character in the input method must not send (Safari reports it as key code 229).
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); post(); } });

  const fixer = (m, li) => {
    const t = h('textarea', { rows: 2, maxlength: 500, 'aria-label': '訂正' }); t.value = m.fix || m.x;
    const ok = () => { const v = t.value.trim(); cls.sure({ t: 'msg', op: 'fix', id: m.id, x: v === m.x ? '' : v }); draw(true); };
    li.append(h('div.fixer', t, h('div.row.end', h('button', { onclick: () => draw(true) }, '取消'), h('button.primary', { onclick: ok }, '送出訂正'))));
    li.querySelector('.acts').remove(); t.focus();
  };
  const row = (m) => {
    const s = m.from === 'T' ? null : cls.student(m.from), mine = m.from === cls.me;
    const li = h('li', { class: `${mine ? 'mine' : ''} ${m.from === 'T' ? 'teacher' : ''}` },
      h('div.who', h('i', { style: { background: s ? FRAMES[s.c] : m.from === 'T' ? INK.red : '#9aa' } }), m.from === 'T' ? '老師' : s ? s.name : '（已離開）', h('time', clock(m.ts)), m.star ? h('span.star', { title: '老師給的星星' }, icon('star')) : null),
      h('p', m.x), m.fix ? h('p.fix', h('b', '訂正'), m.fix) : null);
    if (teacher()) {
      li.append(h('div.acts',
        m.from !== 'T' ? h('button.plain', { 'aria-pressed': String(!!m.star), 'aria-label': '給星星', title: '給星星', onclick: () => cls.sure({ t: 'msg', op: 'star', id: m.id, v: !m.star }) }, icon('star')) : null,
        m.from !== 'T' ? h('button.plain', { 'aria-label': '訂正', title: '訂正', onclick: () => fixer(m, li) }, icon('edit')) : null,
        h('button.plain', { 'aria-label': '刪除這則留言', title: '刪除', onclick: async () => { if (await ask('刪除這則留言？', `「${m.x.slice(0, 40)}」`, '刪除')) cls.sure({ t: 'msg', op: 'del', id: m.id }); } }, icon('trash'))));
    }
    return li;
  };
  const draw = (force) => {
    if (!force && list.querySelector('.fixer')) return;            // do not close a correction being typed
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80, some = cls.msgs.filter(here);
    fill(list, some.length ? some.map(row) : h('li.none', to() === 'all' ? '還沒有人留言。用這個詞打一個句子吧！' : teacher() ? '在這裡打字，只有這位學生看得到。' : '在這裡打字，只有老師看得到。'));
    if (near || force) list.scrollTop = list.scrollHeight;
    const open = teacher() || cls.room.set.chat;
    form.hidden = !open; shut.hidden = open;
    box.placeholder = to() === 'all' ? '打字留言給全班' : teacher() ? `留言給${(cls.student(to()) || {}).name || '學生'}` : '打字給老師';
    if (prompt) prompt(card);
  };
  return { el, draw, focus: () => box.focus() };
}

/** The class question at the top of the messages. The teacher edits it; students see it. */
export function promptCard(cls) {
  let editing = false;
  const show = (card) => {
    const p = cls.room.prompt, teacher = cls.role === 'T';
    if (editing) return;
    card.hidden = !teacher && !p.t;
    if (!teacher) { fill(card, h('b', '題目'), h('p', p.t)); return; }
    const said = new Set(cls.msgs.filter((m) => m.to === 'all' && m.from !== 'T' && m.ts >= p.ts).map((m) => m.from)).size;
    fill(card, p.t
      ? [h('b', '題目'), h('p', p.t), h('small', `${said}／${cls.room.students.length} 人回答了`), h('button.plain', { 'aria-label': '換題目', title: '換題目', onclick: () => edit(card) }, icon('edit'))]
      : h('button.ghost', { onclick: () => edit(card) }, icon('plus'), '出一個題目讓學生打字'));
  };
  const edit = (card) => {
    editing = true;
    const w = cls.word, t = h('textarea', { rows: 2, maxlength: 200, 'aria-label': '題目' });
    t.value = cls.room.prompt.t || (w ? `請用「${w.t}」打一個句子。` : '');
    const end = (v) => { editing = false; if (v != null) cls.sure({ t: 'prompt', x: v }); show(card); };
    fill(card, h('b', '題目'), t, h('div.row.end', cls.room.prompt.t ? h('button', { onclick: () => end('') }, '拿掉題目') : null, h('button', { onclick: () => end(null) }, '取消'), h('button.primary', { onclick: () => end(t.value.trim()) }, '出題')));
    t.focus();
  };
  return show;
}
