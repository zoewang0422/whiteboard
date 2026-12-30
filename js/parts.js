// Pieces both the teacher's and the students' pages use: pen tray, board frame, message panel.
import { h, fill, icon, svg, quick, toast, ask, keep, FRAMES } from './ui.js?v=4';
import { W, H } from './layout.js?v=4';
import { PEN, BRUSH } from './ink.js?v=4';

export const INK = { black: '#1c2622', blue: '#1f5fbf', green: '#1b8a4b', purple: '#7a3fb0', red: '#d23c2c' };
const INK_NAME = { '#1c2622': '黑色', '#1f5fbf': '藍色', '#1b8a4b': '綠色', '#7a3fb0': '紫色', '#d23c2c': '紅色' };

const MARKER = `<path d="M0 5h36v14H0z" fill="#f7f9f7"/><path d="M0 14h36v5H0z" fill="#cbd5cf"/><rect class="dyed" x="33" y="3.5" width="27" height="17" rx="4.5"/>
  <path d="M33 15.5h27v.5a4.5 4.5 0 0 1-4.5 4.5h-18A4.5 4.5 0 0 1 33 16z" fill="#000" opacity=".22"/><rect x="37" y="5.5" width="19" height="2.6" rx="1.3" fill="#fff" opacity=".45"/>`;
const BRUSH_PEN = `<path d="M0 7h33v10H0z" fill="#e0b87a"/><path d="M0 13.4h33V17H0z" fill="#b98a4c"/><path d="M33 5.6h6.5v12.8H33z" fill="#5a3b25"/>
  <path class="dyed" d="M39.500 6.400C47 3.500 54 6.200 63 12.400c-9 5-16 7.600-23.500 5.200z"/><path d="M41 7.800c5-1.500 9-.4 14 2.600" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round" opacity=".4"/>`;
const RUBBER = `<path d="M8 3h46a4 4 0 0 1 4 4v6H4V7a4 4 0 0 1 4-4z" fill="#e9eeeb"/><path d="M4 10h54v3H4z" fill="#c3cec8"/><path d="M4 13h54v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#56677a"/><path d="M4 17a4 4 0 0 0 4 4h46a4 4 0 0 0 4-4z" fill="#3e4c5b"/>`;

/**
 * The pens. tool is shared with the board; board() gives the board they act on. Everything is there to be touched once.
 * Once a stylus has touched this device, fingers and palms no longer draw unless the hand button is on; they move the board instead.
 */
export function Tray(tool, colours, board, { clearText }) {
  const touch = { pen: keep.get('stylus', false), finger: keep.get('finger', false), told: 0 };
  const b = (spec, label, f, ...kids) => quick(h('button' + spec, { 'aria-label': label, title: label }, ...kids), f);
  const pick = (change) => () => { Object.assign(tool, change); keep.set('nib', [tool.k, tool.size]); redraw(); };
  const pen = (cls, text, pic, f) => b('.pen.' + cls, text, f, svg(pic, '0 0 64 24', 'lying'), h('span', text));
  const marker = pen('p0', '簽字筆', MARKER, pick({ mode: 'pen', k: PEN })), brush = pen('p1', '毛筆', BRUSH_PEN, pick({ mode: 'pen', k: BRUSH }));
  const er = pen('er', '板擦', RUBBER, () => pick({ mode: tool.mode === 'erase' ? 'pen' : 'erase' })()); er.title = '擦掉整筆';
  const dyes = colours.map((c) => [c, b('.dye', INK_NAME[c], pick({ mode: 'pen', c }), h('i', { style: { '--c': c } }))]);
  const nibs = [0, 1, 2].map((s) => b('.nib.n' + s, ['細', '中', '粗'][s], pick({ mode: 'pen', size: s }), h('i')));
  const undo = b('.tool.half', '上一步', () => board().undo(), icon('undo')), redo = b('.tool.half', '下一步', () => board().redo(), icon('redo'));
  const far = b('.tool.half', '縮小', () => board().zoom(-1), icon('minus')), near = b('.tool.half', '放大來寫', () => board().zoom(1), icon('plus'));
  const all = b('.tool.half.zoom', '看整塊白板', () => board().zoom(0)), next = b('.tool.half.zoom', '下一格', () => board().next(), '下一格');
  const clear = h('button.tool', { title: clearText, onclick: () => board().clearMine() }, icon('trash'), h('span', '全擦'));
  const hand = h('button.tool', { title: '手指也能寫', onclick: () => {
    touch.finger = !touch.finger; keep.set('finger', touch.finger); redraw();
    toast(touch.finger ? '手指和觸控筆都能寫' : '只有觸控筆能寫，手指用來移動和放大白板');
  } }, icon('hand'), h('span', '手指寫'));
  const swap = h('button.tool.quiet', { title: '工具換到另一邊', 'aria-label': '工具換到另一邊（左手寫字用）', onclick: () => {
    const v = !document.body.classList.contains('lefty'); document.body.classList.toggle('lefty', v); keep.set('lefty', v);
  } }, icon('swap'));
  const el = h('aside.tray', { 'aria-label': '筆和工具' }, h('div.pens', marker, brush, er), h('div.dyes', dyes.map((d) => d[1])), h('div.nibs', nibs), h('div.pair', undo, redo), h('div.view', h('div.pair', far, near), h('div.pair', all, next)), h('div.pair', clear, hand), swap);
  const on = (x, v) => x.setAttribute('aria-pressed', String(v));
  /** Only marks what is chosen; nothing is replaced, so no touch is ever lost. */
  function redraw() {
    const p = tool.mode === 'pen';
    el.style.setProperty('--dye', tool.c);
    on(marker, p && tool.k === PEN); on(brush, p && tool.k === BRUSH); on(er, !p);
    for (const [c, x] of dyes) on(x, tool.c === c);
    nibs.forEach((x, s) => on(x, tool.size === s));
    hand.hidden = !touch.pen; on(hand, touch.finger);
  }
  const view = (z) => { all.textContent = Math.round(z * 100) + '%'; far.disabled = all.disabled = next.disabled = z <= 1; near.disabled = z >= 6; };
  const history = (u, r) => { undo.disabled = !u; redo.disabled = !r; };
  document.body.classList.toggle('lefty', keep.get('lefty', false));
  const last = keep.get('nib'); if (Array.isArray(last)) { tool.k = last[0] ? BRUSH : PEN; tool.size = [0, 1, 2].includes(last[1]) ? last[1] : 1; }
  redraw(); view(1); history(false, false);
  return {
    el, redraw, history, view,
    /** For Board opt.pointer: may this touch write? */
    pointer(e) {
      if (e.pointerType === 'pen' && !touch.pen) { touch.pen = true; keep.set('stylus', true); redraw(); }
      return e.pointerType !== 'touch' || !touch.pen || touch.finger;
    },
    /** A finger tried to write although only the stylus may. */
    onlyPen() { if (Date.now() - touch.told > 15000) { touch.told = Date.now(); toast('現在只收觸控筆。想用手指寫，請按「手指寫」。'); } },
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
    t.value = cls.room.prompt.t || (w && w.t ? `請用「${w.t}」打一個句子。` : '');
    const end = (v) => { editing = false; if (v != null) cls.sure({ t: 'prompt', x: v }); show(card); };
    fill(card, h('b', '題目'), t, h('div.row.end', cls.room.prompt.t ? h('button', { onclick: () => end('') }, '拿掉題目') : null, h('button', { onclick: () => end(null) }, '取消'), h('button.primary', { onclick: () => end(t.value.trim()) }, '出題')));
    t.focus();
  };
  return show;
}
