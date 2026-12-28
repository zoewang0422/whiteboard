// The student's side: find the class, pick a name, get a board.
import { $, h, fill, icon, toast, ask, keep, banner, awake, spaced, frameStyle } from './ui.js';
import { Classroom } from './classroom.js';
import { Dial } from './net.js';
import { glyphsFrom } from './glyph.js';
import { Board } from './board.js';
import { Tray, Frame, Talk, promptCard, INK } from './parts.js';
import { PEN } from './ink.js';

const app = $('#app');
const WHY = {
  search: '正在找教室…', closed: '還沒連到教室。老師一打開教室，這裡就會自動進去。',
  offline: '現在連不上網路。請檢查 Wi-Fi；學校的網路也可能會擋，可以換手機熱點試試看。連上以後會自動進教室。', blocked: '找到教室了，但是這個網路不讓平板連過去。請告訴老師，換一個網路試試看，例如手機熱點。',
  old: '這個瀏覽器不能進教室。請確認網址是 https 開頭，更新瀏覽器，或換 Chrome 試試看。',
};
const home = () => { history.replaceState(null, '', location.pathname); location.reload(); };

// ================================================================ 進教室

/** code: the class; note: something to tell first; pick: choose a name again, even if this tablet already has one */
export function start(code, note = '', pick = false) {
  history.replaceState(null, '', '#' + code); document.title = '小白板'; banner('');
  const line = new Dial(code), cls = new Classroom(line);
  glyphsFrom((chars, std) => cls.glyphs(chars, std));
  let shown = false, gone = false;
  const search = () => {
    if (shown || gone) return;
    fill(app, h('main.gate', h('h1.kai', '小白板'), h('p.wait', WHY[line.state] || WHY.search), h('p.small', '教室代碼 ', h('b', spaced(code)), h('button.link1', { onclick: () => { gone = true; cls.stop(); home(); } }, '代碼打錯了'))));
  };
  line.onstate = () => { search(); if (shown) banner(line.state === 'up' ? '' : '連線斷了，正在重新連上…'); };
  search();
  cls.on('class', (c) => {
    if (gone) return;
    keep.set('last', { code, name: c.name });
    const me = keep.get('me.' + c.id);
    if (!shown && me && !note && !pick && c.students.some((s) => s.id === me)) { gone = true; enter(c, { sid: me }); return; }
    if (shown) { names(c); return; }
    shown = true; pickName(c);
  });

  const tiles = h('div.pickname');
  const names = (c) => fill(tiles, c.students.map((s) => h('button.tile', { style: frameStyle(s.c), class: s.on ? 'taken' : '', onclick: () => choose(c, s) }, h('span.sheet.kai', { class: /[^\s\u2e80-\uffff]{9}/.test(s.name) ? 'long' : '' }, s.name), h('span.foot', s.on ? '已經在教室裡' : ''))));
  const choose = async (c, s) => { if (s.on && !await ask(`你是${s.name}嗎？`, '這個名字已經在教室裡了。如果是你換了平板，可以繼續。', '是我', false)) return; go(c, { sid: s.id }); };
  const go = (c, who) => { if (gone) return; gone = true; enter(c, who); };

  function pickName(c) {
    document.title = c.name;
    const mine = h('input#name', { maxlength: 24, autocomplete: 'off', placeholder: '我的名字', 'aria-label': '我的名字' });
    names(c);
    fill(app, h('main.gate.names', h('h1.kai', c.name), note ? h('p.err', note) : null,
      c.students.length ? [h('p', '點你的名字，拿自己的小白板'), tiles] : null,
      c.join ? h('form.self', { onsubmit: (e) => { e.preventDefault(); if (mine.value.trim()) go(c, { name: mine.value.trim() }); else mine.focus(); } }, h('label', { for: 'name' }, c.students.length ? '上面沒有我的名字' : '寫下你的名字'), h('div.row', mine, h('button.primary', { type: 'submit' }, '進教室')))
        : c.students.length ? null : h('p', '老師還沒加學生，請等一下再進來。')));
  }

  const enter = (c, who) => { banner(''); lesson(c, cls, line, code); cls.enter({ role: 'S', ...who }); };
}

// ================================================================ 教室裡

function lesson(c, cls, line, code) {
  const roomy = innerWidth >= 1180;
  const st = { teacher: roomy, chat: roomy, tab: 'all', unread: { all: 0, T: 0 } };
  let board = null, frame = null, shown = '', peek = null, built = false, resting = false;
  fill(app, h('main.gate', h('p.wait', '正在進教室…')));

  const tool = { mode: 'pen', c: INK.black, size: 1, k: PEN };
  const tray = Tray(tool, [INK.black, INK.blue, INK.green, INK.purple], () => board, { clearText: '擦掉我寫的' });
  const head = h('header.bar'), area = h('section.area'), side = h('aside.side'), main = h('div.main', tray.el, area, side);
  const me = () => cls.student(cls.me) || { name: '', c: 0 };
  /** Whose board fills the screen: mine, or the one the teacher is showing to everybody. */
  const onStage = () => { const g = cls.room.stage; return g && !(g.k === 'S' && g.id === cls.me) ? (g.k === 'T' ? 'T' : g.id) : null; };
  const canWrite = () => !onStage() && !cls.room.set.locked;

  function drawHead() {
    const r = cls.room, done = cls.done.has(cls.me), unread = st.unread.all + st.unread.T;
    fill(head,
      h('button.me', { style: frameStyle(me().c), title: '換名字', onclick: async () => { if (await ask('要換名字嗎？', `現在的名字是「${me().name}」。你寫的字會留在這個名字的白板上。`, '換名字', false)) { keep.set('me.' + c.id, null); out(); start(code, '', true); } } }, h('b.kai', me().name)),
      h('span.where', h('b', r.name), r.wi >= 0 ? h('small', `第 ${r.wi + 1} 個詞，共 ${r.wn} 個`) : h('small', '自由書寫')),
      h('span.gap'),
      h('button.act', { 'aria-pressed': String(st.teacher), title: '看老師的白板', onclick: () => { st.teacher = !st.teacher; drawSide(); drawHead(); } }, icon('eye'), h('span', '老師的白板')),
      h('button.act', { 'aria-pressed': String(st.chat), title: '留言', onclick: () => { st.chat = !st.chat; drawSide(); drawHead(); } }, icon('chat'), h('span', '留言'), unread ? h('i.badge', String(unread)) : null),
      h('button.act.ready', { 'aria-pressed': String(done), onclick: () => cls.finish(!done) }, icon('check'), h('span', '寫好了')));
  }

  function drawArea() {
    const staged = onStage(), owner = staged || cls.me, what = owner + (staged ? '*' : '');
    if (shown !== what) {
      shown = what;
      if (board) board.destroy();
      if (frame) frame.remove();
      const s = owner === 'T' ? null : cls.student(owner);
      frame = Frame(area, { cls: s ? '' : 'metal', style: s ? frameStyle(s.c) : null, foot: h('div.foot', h('b.kai', s ? s.name : '老師')) });
      board = new Board(frame.sheet, staged ? { me: cls.me } : { me: cls.me, tool, pace: 110, can: canWrite, pointer: tray.pointer, onHistory: tray.history,
        commit: (op) => { cls.ink(cls.me, op); }, live: (m) => cls.live(cls.me, m),
        refused: () => { if (cls.room.set.locked) toast('老師說先停筆'); } });
      tray.history(false, false);
      board.show(cls.word, cls.room.set, cls.page(owner));
      if (cls.room.demo) board.setDemo(cls.room.demo, true);
    }
    tray.el.classList.toggle('rest', !canWrite());
    drawChip();
  }

  let chip = null;
  function drawChip() {
    if (chip) chip.remove();                                    // nothing to press in it, so it may simply be replaced
    const g = cls.room.stage, s = g && g.k === 'S' && cls.student(g.id);
    const text = g ? (g.k === 'T' ? '一起看老師的白板' : g.id === cls.me ? '全班正在看你的白板' : `一起看${s ? s.name : '同學'}的白板`) : cls.room.set.locked ? '先停筆，聽老師說' : '';
    chip = text ? h('div.chip', text) : null;
    if (chip) area.append(chip);
  }

  // ---- side panel: the teacher's board, and messages
  const mini = h('div.mini'), tabs = h('div.seg.light');
  const talk = Talk(cls, { to: () => st.tab, tabs, prompt: (card) => { if (st.tab === 'all') show(card); else card.hidden = true; } });
  const show = promptCard(cls);
  function drawSide() {
    const t = st.teacher && onStage() !== 'T';
    side.hidden = !t && !st.chat; app.classList.toggle('sided', !side.hidden);
    mini.hidden = !t; talk.el.hidden = !st.chat;
    side.classList.toggle('both', t && st.chat);
    if (t && !peek) {
      const f = Frame(mini, { cls: 'metal', foot: h('div.foot', h('b.kai', '老師')) });
      const b = new Board(f.sheet, {});
      b.show(cls.word, cls.room.set, cls.page('T'));
      if (cls.room.demo) b.setDemo(cls.room.demo, true);
      peek = { f, b };
    } else if (!t && peek) { peek.b.destroy(); peek.f.remove(); peek = null; }
    if (st.chat) { st.unread[st.tab] = 0; drawTabs(); talk.draw(true); }
  }
  function drawTabs() {
    const b = (k, t) => h('button', { 'aria-pressed': String(st.tab === k), onclick: () => { st.tab = k; drawSide(); drawHead(); } }, t, st.unread[k] ? h('i.badge', String(st.unread[k])) : null);
    fill(tabs, b('all', '全班留言'), b('T', '只給老師'));
  }
  const out = () => { cls.stop(); banner(''); if (board) board.destroy(); if (frame) frame.remove(); if (peek) { peek.b.destroy(); peek.f.remove(); } app.className = ''; };
  const boards = (f) => { if (board) f(board, onStage() || cls.me); if (peek) f(peek.b, 'T'); };

  cls.on('init', () => {
    keep.set('me.' + c.id, cls.me); document.title = `${me().name}｜${cls.room.name}`;
    if (!built) { built = true; app.classList.add('kid'); fill(app, head, main); side.append(mini, talk.el); }
    drawHead(); drawArea(); drawSide();
  });
  cls.on('page', (same) => {
    if (!built) return;
    drawHead(); drawArea();
    boards((b, o) => { b.show(cls.word, cls.room.set, cls.page(o)); if (same !== true) b.setDemo(cls.room.demo, true); });
    drawSide();
  });
  cls.on('room', (p) => {
    if (!built) return;
    if (p.set || p.words) boards((b) => b.show(cls.word, cls.room.set));
    if ('demo' in p) boards((b) => b.setDemo(p.demo));
    if (p.students) { const s = me(); if (frame && !onStage()) { for (const [k, v] of Object.entries(frameStyle(s.c))) frame.el.style.setProperty(k, v); $('.foot b', frame.el).textContent = s.name; } }
    if (p.set || p.prompt || p.students) if (st.chat) talk.draw();
    drawHead(); drawArea();
  });
  cls.on('ink', (o, op, added) => boards((b, x) => { if (x === o) b.changed(op, added); }));
  cls.on('live', (o, m) => boards((b, x) => { if (x === o) b.live(m); }));
  cls.on('done', drawHead);
  cls.on('news', (m) => {
    const k = m.to === 'all' ? 'all' : 'T';
    if (m.from === cls.me || (st.chat && st.tab === k)) return;
    st.unread[k]++; drawHead(); if (st.chat) drawTabs();
    if (k === 'T') toast('老師給你一則留言');
  });
  cls.on('msgs', () => { if (st.chat) talk.draw(); });
  const link = () => {
    if (!built) return;
    if (cls.up) resting = false;
    banner(cls.up ? '' : resting && line.state !== 'offline' ? '老師把教室關起來了。再打開的時候，這裡會自動連上。' : ['offline', 'blocked', 'old'].includes(line.state) ? WHY[line.state] : '連線斷了，正在重新連上。寫的字會先留在這裡。');
  };
  line.onstate = link; cls.on('link', link); cls.on('rest', () => { resting = true; });
  for (const e of ['init', 'page', 'room', 'live', 'ink', 'msgs']) cls.on(e, awake);
  cls.on('gone', () => { out(); keep.set('me.' + c.id, null); start(code, '老師把這個名字移出教室了。請重新選名字。'); });
  cls.on('no', (why) => { out(); keep.set('me.' + c.id, null); start(code, { closed: '老師只讓名單上的人進來，請點你的名字。', full: '教室滿了，請告訴老師。' }[why] || '請再選一次名字。'); });
}
