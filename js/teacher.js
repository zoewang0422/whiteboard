// The teacher's side: classes, words, options, everybody's boards.
import { $, h, fill, icon, svg, toast, dialog, ask, pop, keep, banner, awake, spaced, frameStyle } from './ui.js?v=4';
import { Classroom } from './classroom.js?v=4';
import { Room, backup, readBackup } from './room.js?v=4';
import { Hub, Dial, inside } from './net.js?v=4';
import { rand } from './net.js?v=4';
import { sets, Refused } from './photo.js?v=4';
import * as store from './store.js?v=4';
import { strokes, readings, zhuyinOf } from './hanzi.js?v=4';
import { Board, splitWord } from './board.js?v=4';
import { GRIDS } from './layout.js?v=4';
import { glyph, glyphsFrom, strokeCount, isHan } from './glyph.js?v=4';
import { Tray, Frame, Talk, promptCard, INK } from './parts.js?v=4';
import { PEN } from './ink.js?v=4';
import { toPinyin, toZhuyin, tidyPinyin } from './zhuyin.js?v=4';

const app = $('#app');
const site = location.origin + location.pathname.replace(/index\.html$/, '');
const go = (where) => history.replaceState(null, '', where ? '#' + where : location.pathname);
let leave = null;                                   // closes the open class; promises to be done when everything is saved
glyphsFrom(strokes);

const names = (text) => [...new Set(text.split(/[\n,，、;；\t]+/).map((s) => s.trim()).filter(Boolean))];
const day = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const gate = (...kids) => fill(app, h('main.gate', kids));

// ================================================================ 首頁

const WEEK = 7 * 864e5;
export async function home() {
  if (leave) await leave();
  go(''); document.title = '小白板'; banner('');
  let all = [], broken = false;
  try { all = await store.rooms(); } catch (e) { broken = true; console.error(e); }
  for (const r of all) if (r.deleted && Date.now() - r.deleted > 30 * 864e5) store.remove(r.id);
  const rooms = all.filter((r) => !r.deleted).sort((a, b) => b.created - a.created), binned = all.filter((r) => r.deleted && Date.now() - r.deleted <= 30 * 864e5);

  const last = keep.get('last'), code = h('input#code', { inputmode: 'numeric', maxlength: 9, autocomplete: 'off', placeholder: '0000 0000', 'aria-label': '教室代碼' });
  const student = async (c) => (await import('./student.js?v=4')).start(c);
  const enter = () => { const c = code.value.replace(/\D/g, ''); if (/^\d{8}$/.test(c)) student(c); else { code.focus(); if (c) toast('教室代碼是 8 個數字'); } };
  code.addEventListener('input', () => { const c = code.value.replace(/\D/g, '').slice(0, 8); code.value = spaced(c); if (c.length === 8) enter(); });
  const pupil = h('form.card.pupil', { onsubmit: (e) => { e.preventDefault(); enter(); } }, h('h2', '我是學生'), h('label', { for: 'code' }, '輸入老師給你的教室代碼'), code, h('button.primary', { type: 'submit' }, '進教室'),
    last ? h('button.again', { onclick: () => student(last.code) }, '回到上次的「', h('b.kai', last.name), '」') : null);

  const name = h('input#newName', { maxlength: 40, placeholder: '例如：週三初級班', autocomplete: 'off' });
  const list = h('textarea#newNames', { rows: 4, placeholder: '一行一個名字，例如：\n小明\nAnna' });
  const make = async () => { try { const r = await Room.make(name.value, names(list.value)); store.settle(); openClass(r.id, true); } catch (e) { console.error(e); toast('這個瀏覽器現在不能存資料，開不了教室。請換一般視窗，或換 Chrome 再試。'); } };
  const fresh = h('form.card.new', { onsubmit: (e) => { e.preventDefault(); make(); } },
    h('h2', rooms.length ? '開一間新教室' : '我是老師：開一間教室'), h('label', { for: 'newName' }, '教室名稱'), name,
    h('label', { for: 'newNames' }, '學生名單（可以之後再加）'), list, h('button.primary', { type: 'submit' }, '開教室'));

  const card = (r) => h('div.card', h('button.open', { onclick: () => openClass(r.id) },
    h('b.kai', r.name), h('span.words', r.words.length ? [...new Set(r.words.map((w) => w.t || w.name))].slice(-6).join('　') : '還沒有詞彙'),
    h('span.dots', r.students.slice(0, 12).map((s) => h('i', { style: frameStyle(s.c) }))), h('small', `${r.students.length} 位學生　${saved(r) ? `${day(saved(r))} 備份過` : '還沒備份過'}`)),
    h('div.corner', h('button.plain', { 'aria-label': `備份 ${r.name}`, title: '備份：下載一個檔案', onclick: async () => { await download(r.id); home(); } }, icon('download')),
      h('button.plain', { 'aria-label': `刪除 ${r.name}`, title: '刪除教室', onclick: async () => {
        if (await ask(`刪除「${r.name}」？`, '學生的白板和留言會一起刪除。30 天內還可以從首頁下方救回來。', '刪除教室')) { await store.save(r.id, { ...r, deleted: Date.now() }); home(); }
      } }, icon('trash'))));

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { if (file.files[0]) bring(file.files[0]); file.value = ''; } });
  fill(app, h('main.home', { class: rooms.length ? '' : 'first' }, h('h1.kai', '小白板'),
    h('div.cards', rooms.length ? [fresh, rooms.map(card), pupil] : [pupil, fresh]),
    broken ? h('p.warn', '這個瀏覽器不讓網頁存資料，可能是無痕視窗。學生還是可以進教室，但不能在這裡開教室。') : null,
    h('footer.shelf', h('button', { onclick: () => file.click() }, icon('upload'), '還原備份檔'), file, h('button', { onclick: help }, icon('help'), '怎麼用'),
      rooms.length ? h('p', '教室的資料只存在這台裝置的這個瀏覽器裡。換電腦、清除瀏覽資料之前，請先按教室右上角的箭頭備份。', forgets() ? '這個瀏覽器超過一星期沒打開小白板，也可能把資料清掉。' : '') : null,
      binned.map((r) => h('p', `「${r.name}」刪除了，${Math.max(1, Math.ceil(30 - (Date.now() - r.deleted) / 864e5))} 天後會清掉。`, h('button.link1', { onclick: async () => { const { deleted, ...o } = r; await store.save(r.id, o); home(); } }, '救回來'))))));
  const old = rooms.filter((r) => Date.now() - Math.max(saved(r), r.created) > 4 * WEEK);
  if (old.length) toast(`「${old[0].name}」超過一個月沒備份了`);
}
const saved = (r) => keep.get('saved.' + r.id, 0);                              // when it was last backed up, as far as this browser knows
/** Every browser on an iPad, and Safari on a Mac: these clear away what a site has kept when it is not visited for a week. */
const forgets = () => /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) || (/Safari\//.test(navigator.userAgent) && !/Chrom|Edg|Android/.test(navigator.userAgent));

async function download(id) {
  try {
    const { name, text } = await backup(id), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: `小白板 ${name.replace(/[\\/:*?"<>|]/g, ' ')} ${day(Date.now())}.json` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); keep.set('saved.' + id, Date.now());
    toast('備份檔下載好了，請收在安全的地方');
  } catch (e) { console.error(e); toast('備份沒有成功，請再試一次'); }
}

async function bring(f) {
  const b = f.size < 3e8 ? readBackup(await f.text()) : null;
  if (!b) { toast('這個檔案不是小白板的備份檔'); return; }
  const have = await store.room(b.room.id);
  if (have && !have.deleted && !await ask(`用備份取代「${have.name}」？`, '這台裝置上已經有這間教室。還原後，現在的詞彙、字跡和留言都會換成備份檔裡的內容。', '用備份取代')) return;
  try { await store.restore(b.room, b.ink, b.pics); toast(`「${b.room.name}」還原好了`); } catch (e) { console.error(e); toast('還原沒有成功，可能是空間不夠'); }
  home();
}

function help() {
  const q = (title, ...text) => h('section', h('h3', title), text.map((t) => h('p', t)));
  dialog('怎麼用', h('div.help',
    q('上課', '開教室，按右上角「加入教室」，讓學生用平板掃 QR code，點自己的名字。這個頁面就是教室：上課時請讓它開著，關掉的話學生會先停在原地，等你再打開。',
      '輸入詞彙按「寫上白板」，全班的小白板會一起換到這個詞。右邊的按鈕決定白板上顯示什麼：拼音、注音、範字、描紅、筆順、板底。'),
    q('照片和檔案', '按「照片、檔案」選照片、PDF 或 PowerPoint（pptx），也可以直接拖進來，或複製圖片後貼上。全班的小白板會一起出現同一張，每個人在自己的那一份上寫，你在「全班白板」看得到大家寫的。',
      '想讓大家寫在同一張上，按右邊的「寫同一張」。有很多頁的話，按上面的箭頭換頁，全班會跟著換。',
      'PowerPoint 會變成一張一張的圖片：動畫不會動，原本點了才出現的答案也會直接看到，隱藏的投影片不會放上去。樣子跟原本差太多的話，另存成 PDF 再放進來最準。Word 請先另存成 PDF。'),
    q('寫字', '筆、顏色、粗細都是點一下就換好。兩指撥開可以放大，兩指一起移動可以換位置；也可以按「＋」直接放大到一格，寫完按「下一格」。上面的拼音和筆順會留在原位。',
      '用觸控筆寫過以後，手指就不會留下筆跡，只用來移動和放大白板。想用手指寫，按「手指寫」。',
      '學生的畫面上面有「我的／並排／老師」，可以把你的白板放在旁邊一起看，或放到最大。'),
    q('用平板寫、用電腦投影', '電腦開教室接投影機，再按右上角「⋯」裡的「用我的平板開老師畫面」，掃 QR code，就能在平板上寫，投影同步出現。'),
    q('看學生寫', '按「全班白板」一次看所有人，點一塊放大，可以批改、蓋章、重播筆順，或給全班看。'),
    q('平板進不來', '先確認平板能上網。顯示「轉接」表示這個網路不讓裝置直接連線，筆跡會慢一點但可以用；想要更順，讓電腦和平板連同一個手機熱點。',
      '瀏覽器如果問要不要允許連到區域網路上的裝置，請按允許。'),
    q('資料在哪裡', '詞彙、字跡、留言都存在開教室的這台裝置裡，沒有放在網路上。記得偶爾備份。')), { cls: 'wide' });
}

// ================================================================ 打開教室

/** Only one tab may run a class, two would overwrite each other. An open one saves and lets go; lost() is called there. */
function claim(id, lost) {
  if (!navigator.locks || !window.BroadcastChannel) return Promise.resolve(() => {});
  const name = 'xiaobaiban ' + id, ch = new BroadcastChannel(name);
  let free = null, mine = false;
  const held = new Promise((ok) => { free = ok; });
  return new Promise((ok) => {
    const got = () => { mine = true; ch.onmessage = lost; ok(() => { ch.close(); free(); }); return held; }, late = new AbortController(), t = setTimeout(() => late.abort(), 5000);
    ch.postMessage('here too');
    navigator.locks.request(name, { signal: late.signal }, () => { clearTimeout(t); return got(); })
      .catch(() => { if (mine) lost(); else navigator.locks.request(name, { steal: true }, got).catch(lost); });
  });
}

/** Open a class on this device: this page becomes its centre. */
async function openClass(id, invite) {
  if (leave) await leave();
  go('@' + id); gate(h('p.wait', '正在打開教室…'));
  const free = await claim(id, async () => { if (leave) await leave(); go(''); gate(h('p', '這間教室在另一個分頁打開了，這裡先停下來。'), h('button.primary', { onclick: () => openClass(id) }, '改在這裡開')); });
  let room = null;
  try { room = await Room.open(id); } catch (e) { console.error(e); }
  if (!room) { free(); toast('打不開這間教室'); home(); return; }
  const [mine, theirs] = inside(), hub = new Hub(room.code, (line) => room.join(line), () => cls.emit('net'));
  room.join(theirs);
  room.ontrouble = () => toast('這台裝置存不了資料，可能是空間不夠。請先備份，再清出一些空間。');
  const cls = new Classroom(mine, { role: 'T' });
  const all = room.words.slice(-40).flatMap((w) => splitWord(w.t));            // ready before they are needed, should the network fail during class
  strokes(all, room.set.std).catch(() => {});
  classPage(cls, { hub, room, invite, end: async () => { hub.stop(); await room.close(); free(); } });
}

/** The teacher's own tablet: the same page, but the class runs on the computer. */
export function tablet(code, key) {
  const line = new Dial(code), cls = new Classroom(line, { role: 'T', key });
  classPage(cls, { line, end: async () => {} });
}

/** where: a class to open again after the page was reloaded */
export function start(where) { if (where) openClass(where); else home(); }

// ================================================================ 教室

function classPage(cls, { hub, room, line, invite, end }) {
  const st = { view: 'board', zoom: null, panel: innerWidth >= 1280 ? 'chat' : null, tab: 'all', to: null, unread: { all: 0 }, bare: false };
  let frame = null, board = null, built = false, joining = null;               // joining: redraws the open window for joining
  const tiles = new Map();
  if (line) gate(h('h1.kai', '小白板'), h('p.wait', '正在找教室…'));

  // ---- fixed parts
  const own = { mode: 'pen', c: INK.black, size: 1, k: PEN }, mark = { mode: 'pen', c: INK.red, size: 1, k: PEN };
  const colours = [INK.black, INK.blue, INK.red, INK.green];
  const trayOwn = Tray(own, colours, () => board, { clearText: '擦掉我寫的' }), trayMark = Tray(mark, [INK.red, INK.blue, INK.green, INK.black], () => board, { clearText: '擦掉我的批改' });
  const head = h('header.bar'), words = h('div.words'), area = h('section.area'), opts = h('aside.opts', { 'aria-label': '白板選項' }), side = h('aside.side'), main = h('div.main', trayOwn.el, trayMark.el, area, opts, side);
  const exit = h('button.unbare', { onclick: () => bare(false) }, icon('min'), '顯示工具');
  const bare = (v) => { st.bare = v; app.classList.toggle('bare', v); };

  const picture = (p) => cls.picture(p);
  const word = () => cls.word, set = () => cls.room.set;
  const flip = (k) => cls.set({ [k]: !set()[k] });

  // ---- top bar
  function drawHead() {
    const r = cls.room, on = r.students.filter((s) => s.on).length, unread = Object.values(st.unread).reduce((a, b) => a + b, 0);
    const b = (ic, text, props, count, extra) => h('button.act', { title: text, ...props }, icon(ic), h('span', text, count ? h('b', count) : null), extra);
    fill(head,
      h('button.plain', { 'aria-label': '回教室列表', title: '回教室列表', onclick: home }, icon('back')),
      h('h1.kai', r.name),
      h('div.seg', { role: 'group', 'aria-label': '畫面' },
        h('button', { 'aria-pressed': String(st.view === 'board'), onclick: () => turn('board') }, '我的白板'),
        h('button', { 'aria-pressed': String(st.view !== 'board'), onclick: () => turn('wall') }, '全班白板')),
      h('span.gap'),
      b(r.set.locked ? 'lock' : 'unlock', r.set.locked ? '停筆中' : '停筆', { class: 'live', 'aria-pressed': String(r.set.locked), onclick: () => { flip('locked'); toast(set().locked ? '全班先停筆' : '可以繼續寫了'); } }),
      b('eye', '請看老師', { class: 'live', 'aria-pressed': String(!!r.stage && r.stage.k === 'T'), onclick: () => stage(r.stage && r.stage.k === 'T' ? null : { k: 'T' }) }),
      b('users', '學生', { 'aria-pressed': String(st.panel === 'people'), onclick: () => panel('people') }, `${on}/${r.students.length}`),
      b('chat', '留言', { 'aria-pressed': String(st.panel === 'chat'), onclick: () => panel('chat') }, '', unread ? h('i.badge', { 'aria-label': `${unread} 則新留言` }, String(unread)) : null),
      b('qr', '加入教室', { class: 'primary', onclick: joinWindow }),
      h('button.plain', { 'aria-label': '更多', title: '更多', 'aria-haspopup': 'true', onclick: (e) => more(e.currentTarget) }, icon('more')));
  }

  const stage = (v) => { cls.room.stage = v; cls.sure({ t: 'stage', v }); drawHead(); drawChip(); if (v) toast(v.k === 'T' ? '學生的平板現在都顯示你的白板' : `全班正在看${cls.student(v.id).name}的白板`); };

  // ---- words, or the demonstration controls
  const input = h('input#word', { placeholder: '輸入詞彙，如：朋友', 'aria-label': '輸入詞彙', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'done' });
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const list = input.value.split(/[\s,，、;；/]+/).map((s) => splitWord(s.trim()).slice(0, 24).join('')).filter(Boolean);
    if (!list.length) return;
    input.value = '';
    if (matchMedia('(pointer: coarse)').matches) input.blur();          // put the tablet's keyboard away to show the board
    try { cls.sure({ t: 'word.add', i: await Promise.all(list.map(async (t) => ({ t, r: await readings(t, set().std) }))) }); } catch (err) { console.error(err); input.value = list.join(' '); toast('現在查不到讀音，請確認網路，再按一次'); }
    if (st.view !== 'board' && !st.zoom) drawArea();
  } }, input, h('button.primary', { type: 'submit' }, '寫上白板'));
  const tabs = h('div.tabs', { role: 'group', 'aria-label': '詞彙' });
  const demoBar = h('div.demo');
  const chooser = h('input', { type: 'file', accept: 'image/*,application/pdf,.pdf,.pptx,.ppsx,.pptm,application/vnd.openxmlformats-officedocument.presentationml.presentation', multiple: true, hidden: true, onchange: () => { putIn([...chooser.files]); chooser.value = ''; } });
  const put = h('button.act.put', { title: '放照片、PDF 或 PowerPoint，讓全班在上面寫', onclick: () => chooser.click() }, icon('image'), h('span', '照片、檔案'));
  words.append(form, put, chooser, tabs, demoBar);

  // ---- photos and files
  let putting = false;
  const pagesOf = (g) => cls.room.words.filter((w) => w.pic && w.g === g);
  /** A long file: which pages? Answers [first, last]; nothing chosen gives an empty range. */
  function which(name, n, room) {
    if (room < 1) throw new Refused('一間教室最多放 200 頁照片和檔案，請先刪掉一些');
    if (n <= 20 && n <= room) return [1, n];
    return new Promise((done) => {
      let answer = [1, 0];
      const field = (id, value) => h('input', { id, type: 'number', inputmode: 'numeric', min: 1, max: n, value });
      const a = field('pageFrom', 1), b = field('pageTo', Math.min(n, room)), why = h('p.err', { role: 'alert' });
      const go = (e) => {
        e.preventDefault();
        const x = Math.round(Number(a.value)), y = Math.round(Number(b.value));
        if (!(x >= 1 && y >= x && y <= n)) { why.textContent = `請填 1 到 ${n}，前面的數字不能比後面大`; return; }
        if (y - x + 1 > room) { why.textContent = `這間教室只剩 ${room} 頁的空間，請少選一些`; return; }
        answer = [x, y]; d.close();
      };
      const d = dialog('要放哪幾頁？', h('form', { onsubmit: go }, h('p', `「${name}」一共有 ${n} 頁。只放今天要用的，會快很多。`),
        h('div.range', h('label', { for: 'pageFrom' }, '從第'), a, h('label', { for: 'pageTo' }, '頁到第'), b, h('span', '頁')), why,
        h('div.row.end', h('button', { type: 'button', onclick: () => d.close() }, '取消'), h('button.primary', { type: 'submit' }, '放上白板'))), { cls: 'small', onclose: () => done(answer) });
    });
  }
  async function putIn(files) {
    if (!files.length || !built) return;
    if (putting) { toast('上一個檔案還在放，請等它放好'); return; }
    const { sets: list, others } = sets(files);
    if (!list.length) { toast(/\.(ppt|pps)$/i.test(others[0]) ? '這是舊版的 PowerPoint 檔，請先另存成 pptx 或 PDF，再放進來' : /\.(docx?|odt|odp|pages|key)$/i.test(others[0]) ? 'Word、Keynote 這類檔案請先另存成 PDF，再放進來' : '這種檔案放不上白板，請用照片、PDF 或 PowerPoint'); return; }
    putting = true; put.disabled = true;
    let first = true, note = others.length ? `有 ${others.length} 個檔案不是照片、PDF 或 PowerPoint，沒有放上去` : '';
    try {
      for (const s of list) {
        const g = 'g' + rand(10);
        toast(`正在準備「${s.name}」…`);
        const lost = [];
        let came = 0;
        for await (const p of s.pages((n) => which(s.name, n, 200 - cls.room.words.filter((w) => w.pic).length))) {
          if (p.lost) { lost.push(p.n); note = `「${s.name}」第 ${lost.join('、')} 張放不上去，其他的都放好了`; continue; }
          const pic = { id: 'i' + rand(14), w: p.w, h: p.h, b: cls.line.kind === 'relay' ? 0 : p.big.length, s: p.small.length };
          if (came++ && !pagesOf(g).length) break;                            // taken away again while it was still coming in
          if (cls.room.words.filter((w) => w.pic).length >= 200) throw new Refused('一間教室最多放 200 頁照片和檔案，請先刪掉一些');
          for (const [k, all] of [['b', pic.b ? p.big : []], ['s', p.small]]) all.forEach((d, i) => cls.sure({ t: 'pic.add', id: pic.id, k, i, d }));
          cls.sure({ t: 'doc.add', g, name: s.name, pic, go: first });
          if (first) { first = false; if (st.view !== 'board') turn('board'); }
          if (!await cls.taken(cls.n)) return;
          if (p.of > 1 && p.i < p.of) toast(`「${s.name}」放好 ${p.i}／${p.of} 頁`);
        }
      }
      toast(note || (first ? '沒有放上去' : '放好了，全班都可以在上面寫'));
    } catch (e) { if (!(e instanceof Refused)) console.error(e); toast(e instanceof Refused ? e.message : '這個檔案沒有放成功，請再試一次'); }
    finally { putting = false; put.disabled = false; }
  }
  const seen = new Map();                                                      // file -> the page last looked at
  const openPage = (w) => { if (w && w.id !== cls.w) cls.sure({ t: 'cur', w: w.id }); };
  const leaf = (d) => { const w = word(), all = w && w.pic ? pagesOf(w.g) : []; openPage(all[all.findIndex((x) => x.id === cls.w) + d]); };
  function fileTab(g) {
    const all = pagesOf(g), i = all.findIndex((x) => x.id === cls.w), w = all[0], name = [icon('image'), h('span', w.name)];
    if (i < 0) return h('button.tab.file', { 'aria-pressed': 'false', onclick: () => openPage(all.find((x) => x.id === seen.get(g)) || w) }, name);
    seen.set(g, cls.w);
    return h('span.current', h('button.tab.file', { 'aria-pressed': 'true' }, name),
      all.length > 1 ? [h('button.plain', { 'aria-label': '上一頁', title: '上一頁', disabled: !i, onclick: () => leaf(-1) }, icon('left')), h('b.leaf', `${i + 1}／${all.length}`), h('button.plain', { 'aria-label': '下一頁', title: '下一頁', disabled: i === all.length - 1, onclick: () => leaf(1) }, icon('right'))] : null,
      h('button.plain', { 'aria-label': `修改「${w.name}」`, title: '改名字、刪除', onclick: () => editFile(all[i], all) }, icon('edit')));
  }
  function editFile(w, all) {
    const name = h('input#docName', { value: w.name, maxlength: 24 });
    const gone = async (what, m) => { if (await ask(what, '全班在上面寫的字也會一起刪除。', '刪除')) { cls.sure(m); d.close(); } };
    const d = dialog('照片和檔案', [h('div.settings', h('label', { for: 'docName' }, '名字'), name), h('div.row.wrap',
      h('button.danger.ghost', { onclick: () => gone(`刪除「${w.name}」${all.length > 1 ? `全部 ${all.length} 頁` : ''}？`, { t: 'doc.del', g: w.g }) }, icon('trash'), all.length > 1 ? '全部刪除' : '刪除'),
      all.length > 1 ? h('button.danger.ghost', { onclick: () => gone('刪除這一頁？', { t: 'word.del', id: w.id }) }, '只刪這一頁') : null,
      h('span.gap'), h('button', { onclick: () => d.close() }, '取消'), h('button.primary', { onclick: () => { if (name.value.trim() && name.value !== w.name) cls.sure({ t: 'doc.name', g: w.g, x: name.value }); d.close(); } }, '存起來'))]);
  }
  const carries = (e) => built && e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  let dragged = 0;
  const over = (e) => { if (!carries(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; app.classList.add('dropping'); clearTimeout(dragged); dragged = setTimeout(() => app.classList.remove('dropping'), 300); };
  const drop = (e) => { if (!carries(e)) return; e.preventDefault(); app.classList.remove('dropping'); if (!$('.veil')) putIn([...e.dataTransfer.files]); };
  const paste = (e) => { const f = e.clipboardData ? [...e.clipboardData.files] : []; if (f.length && !e.clipboardData.getData('text/plain') && !$('.veil')) { e.preventDefault(); putIn(f); } };
  addEventListener('dragover', over); addEventListener('drop', drop); addEventListener('paste', paste);

  function drawWords() {
    const w = cls.room.words, cur = cls.w, d = cls.room.demo;
    form.hidden = put.hidden = tabs.hidden = !!d; demoBar.hidden = !d;
    if (d) { drawDemo(); return; }
    const tab = (id, text) => h('button.tab', { 'aria-pressed': String(id === cur), class: id === 'free' ? '' : 'kai', onclick: () => { if (id !== cls.w) cls.sure({ t: 'cur', w: id }); } }, text);
    const files = new Set();
    fill(tabs, tab('free', '自由書寫'), w.map((x) => x.pic ? (files.has(x.g) ? null : (files.add(x.g), fileTab(x.g))) : x.id === cur
      ? h('span.current', tab(x.id, x.t), h('button.plain', { 'aria-label': `修改「${x.t}」的讀音`, title: '改讀音、刪除', onclick: () => editWord(x) }, icon('edit')))
      : tab(x.id, x.t)));
    const on = $('.current', tabs); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  const demo = (v) => { cls.room.demo = v; cls.sure({ t: 'demo', v }); };
  function startDemo() {
    if (cls.room.demo) { demo(null); return; }
    const chars = word() ? splitWord(word().t) : [], i = chars.findIndex((c) => strokeCount(c, set().std));
    if (i < 0) { toast(word() ? '這個詞沒有筆順資料' : '先輸入一個詞彙，才能示範筆順'); if (!word()) input.focus(); return; }
    if (st.view !== 'board') turn('board');
    demo({ i, k: 0, a: 'show' });
  }
  /** Where the demonstration stands. The stroke being drawn already counts, so tapping quickly moves on. */
  function demoAt() {
    const d = cls.room.demo, chars = splitWord(word() ? word().t : ''), have = (i) => strokeCount(chars[i], set().std);
    let p = board && board.pos;
    if (!p) { const i = d.a === 'word' ? chars.reduce((a, c, j) => (have(j) ? j : a), 0) : d.i; p = { i, k: d.a === 'play' || d.a === 'word' ? have(i) : d.k }; }
    const k = d.a === 'step' && d.i === p.i ? Math.max(p.k, d.k) : p.k;
    return { i: p.i, k, n: have(p.i), later: chars.findIndex((c, i) => i > p.i && have(i)), chars, have };
  }
  function drawDemo() {
    const p = demoAt(), act = (f) => () => { if (cls.room.demo) f(demoAt()); };
    fill(demoBar,
      h('b', '示範筆順'),
      h('div.steps', h('div.seg.kai', p.chars.map((c, i) => h('button', { 'aria-pressed': String(i === p.i), disabled: !p.have(i), onclick: () => demo({ i, k: 0, a: 'show' }) }, c))),
        h('button.act', { disabled: p.k < 1, onclick: act((q) => { if (q.k > 0) demo({ i: q.i, k: q.k - 1, a: 'show' }); }) }, icon('prev'), h('span', '上一筆')),
        h('button.act.primary', { disabled: p.k >= p.n && p.later < 0, onclick: act((q) => { if (q.k < q.n) demo({ i: q.i, k: q.k + 1, a: 'step' }); else if (q.later >= 0) demo({ i: q.later, k: 1, a: 'step' }); }) }, icon('next'), h('span', '下一筆')),
        h('button.act', { onclick: act((q) => demo({ i: q.i, k: q.k >= q.n ? 0 : q.k, a: 'play' })) }, icon('play'), h('span', '播放這個字')),
        p.chars.length > 1 ? h('button.act', { onclick: () => demo({ i: 0, k: 0, a: 'word' }) }, icon('play'), h('span', '播放整個詞')) : null,
        h('span.count', `${p.k}／${p.n} 筆`)),
      h('button.act', { onclick: () => demo(null) }, icon('x'), h('span', '結束示範')));
  }

  function editWord(w) {
    const chars = splitWord(w.t), r = w.r.map((x) => ({ ...x })), std = set().std;
    const rows = h('div.edits');
    const d = dialog('改讀音', [rows, h('div.row', h('button.danger.ghost', { onclick: async () => {
      if (await ask(`拿掉「${w.t}」？`, '全班在這個詞上寫的字也會一起刪除。', '刪除詞彙')) { cls.sure({ t: 'word.del', id: w.id }); d.close(); }
    } }, icon('trash'), '刪除這個詞'), h('span.gap'), h('button', { onclick: () => d.close() }, '取消'), h('button.primary', { onclick: () => { cls.sure({ t: 'word.upd', id: w.id, r }); d.close(); } }, '存起來'))]);
    const src = { ani: '', mmh: std === 'tw' ? '這個字沒有教育部筆順，用的是大陸筆順' : '', moe: std === 'cn' ? '這個字用的是臺灣教育部筆順' : '' };
    zhuyinOf(w.t).catch(() => []).then((alts) => {
      chars.forEach((c, i) => {
        const p = h('input', { value: r[i].p, 'aria-label': `「${c}」的拼音`, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
        const z = h('input', { value: r[i].z, 'aria-label': `「${c}」的注音`, autocomplete: 'off' });
        p.addEventListener('change', () => { r[i].p = p.value = tidyPinyin(p.value); r[i].z = z.value = toZhuyin(p.value) || z.value; });
        z.addEventListener('change', () => { r[i].z = z.value.trim(); if (toPinyin(z.value)) r[i].p = p.value = toPinyin(z.value); });
        const more = ((alts[i] || {}).alt || []).map((a) => [toPinyin(a), a]).filter((a) => a[0]);
        const g = glyph(c, std);
        rows.append(h('div.edit', h('b.kai', c), h('label', '拼音', p), h('label', '注音', z),
          h('div.alts', more.length > 1 ? more.map(([a, b]) => h('button', { onclick: () => { r[i] = { p: a, z: b }; p.value = a; z.value = b; } }, a)) : null),
          !g && isHan(c) ? h('small', '這個字沒有筆順資料') : g && src[g.src] ? h('small', src[g.src]) : null));
      });
    });
    rows.append(h('p.hint', '拼音可以打成 peng2，會自動變成 péng。'));
  }

  // ---- options on the right
  const TOGGLES = [['pinyin', '拼音', 'pīn'], ['zhuyin', '注音', 'ㄅ'], ['model', '範字', '字'], ['trace', '描紅', '字'], ['steps', '筆順', ['一', 'ナ', '大']]];
  function drawOpts() {
    if (st.zoom) { drawZoomOpts(); return; }
    const s = set(), locked = !word();
    if (word() && word().pic) {
      const w = word(), all = pagesOf(w.g), i = all.indexOf(w);
      fill(opts,
        h('button.opt', { 'aria-pressed': String(!!w.tog), title: w.tog ? '全班正寫在同一張上，按一下改回各寫各的' : '現在各寫各的，按一下讓全班寫在同一張上', onclick: () => { cls.sure({ t: 'doc.tog', g: w.g, v: !w.tog }); if (!w.tog && st.view !== 'board') turn('board'); toast(w.tog ? '改成每個人寫自己的一份' : '全班現在寫在同一張上'); } }, h('i', icon('users')), h('span', '寫同一張')),
        all.length > 1 ? h('div.pair', h('button.opt.half', { 'aria-label': '上一頁', title: '上一頁', disabled: !i, onclick: () => leaf(-1) }, icon('left')), h('button.opt.half', { 'aria-label': '下一頁', title: '下一頁', disabled: i === all.length - 1, onclick: () => leaf(1) }, icon('right'))) : null,
        w.tog ? h('button.opt', { title: '擦掉這一張上大家寫的字', onclick: async () => { if (await ask('擦掉這一張上全部的字？', '全班和你寫的都會擦掉，照片會留著。', '全部擦掉')) cls.ink('T', { op: 'wipe' }); } }, h('i', icon('trash')), h('span', '清空')) : null);
      return;
    }
    fill(opts,
      TOGGLES.map(([k, t, ex]) => h('button.opt', { class: 'o-' + k, 'aria-pressed': String(s[k]), title: `${t}：${s[k] ? '開' : '關'}`, onclick: () => { flip(k); if (locked && !cls.room.words.length) { toast('先輸入一個詞彙，白板上才看得到'); input.focus(); } } },
        h('i.kai', Array.isArray(ex) ? ex.map((e) => h('u', e)) : ex), h('span', t))),
      h('button.opt', { 'aria-pressed': String(!!cls.room.demo), title: '一筆一筆示範', onclick: startDemo }, h('i', icon('play')), h('span', '示範')),
      h('button.opt', { 'aria-haspopup': 'true', title: '選板底', onclick: (e) => grids(e.currentTarget) }, h('i', gridIcon(s.grid)), h('span', '板底')));
  }

  const gridIcon = (g) => {
    const L = { blank: '', mi: 'M3 24h42M24 3v42M3 3l42 42M45 3L3 45', tian: 'M3 24h42M24 3v42', jiu: 'M3 17h42M3 31h42M17 3v42M31 3v42', hui: 'M13 10h22v28H13z', pinyin: 'M3 7h42M3 11h42M3 31h42M24 15v30', zhuyin: '', lines: '' }[g];
    const out = { lines: 'M3 13h42M3 27h42M3 41h42', pinyin: 'M3 3h42v42H3zM3 15h42', zhuyin: 'M3 3h42v42H3zM33 3v42' }[g] || 'M3 3h42v42H3z';
    return svg(`<rect x="1" y="1" width="46" height="46" rx="3" fill="#fff"/><path d="${L}" stroke="#e79a90" stroke-width="1.4" stroke-dasharray="3 2.4" fill="none"/><path d="${out}" stroke="${g === 'blank' ? '#c5cfca' : '#d8584a'}" stroke-width="2" fill="none"/>`, '0 0 48 48', 'gi');
  };
  function grids(btn) {
    const body = h('div.grids');
    const show = () => {
      const s = set(), reps = (v) => { cls.set({ reps: Math.max(1, Math.min(6, s.reps + v)) }); show(); };
      fill(body, h('div.pick', GRIDS.map(([k, t]) => h('button', { 'aria-pressed': String(s.grid === k), onclick: () => { cls.set({ grid: k }); show(); } }, gridIcon(k), h('span', t)))),
        h('div.step', h('span', word() ? '每個詞寫幾次' : '格子大小'), h('button', { 'aria-label': '少一點、大一點', disabled: s.reps <= 1, onclick: () => reps(-1) }, icon('minus')),
          h('b', word() ? `${s.reps} 次` : ['最大', '大', '中', '小', '較小', '最小'][s.reps - 1]), h('button', { 'aria-label': '多一點、小一點', disabled: s.reps >= 6, onclick: () => reps(1) }, icon('plus'))));
    };
    show(); pop(btn, body);
  }

  const STAMPS = ['很棒', '讚', '加油', '再寫一次'];
  function drawZoomOpts() {
    const s = cls.student(st.zoom), staged = cls.room.stage && cls.room.stage.id === st.zoom;
    const list = cls.room.students, i = list.findIndex((x) => x.id === st.zoom), to = (d) => zoom(list[(i + d + list.length) % list.length].id);
    fill(opts,
      h('div.pair', h('button.opt.half', { 'aria-label': '上一位學生', title: '上一位', onclick: () => to(-1) }, icon('left')), h('button.opt.half', { 'aria-label': '下一位學生', title: '下一位', onclick: () => to(1) }, icon('right'))),
      h('button.opt', { title: '照順序重播這位學生怎麼寫', onclick: () => { if (!board.replay(st.zoom)) toast(`${s.name}還沒有寫字`); } }, h('i', icon('replay')), h('span', '重播')),
      h('button.opt', { 'aria-pressed': String(!!staged), title: '讓全班一起看這塊白板', onclick: () => { stage(staged ? null : { k: 'S', id: st.zoom }); drawOpts(); } }, h('i', icon('show')), h('span', '給全班看')),
      h('div.stamps', STAMPS.map((t) => h('button.stamp.kai', { class: t.length > 3 ? 'long' : '', title: `蓋「${t}」`, onclick: () => board.stamp(t) }, t))),
      h('button.opt', { title: '擦掉這塊白板上的全部', onclick: async () => { if (await ask(`清空${s.name}的白板？`, '學生寫的字和你的批改都會擦掉。', '清空')) cls.ink(st.zoom, { op: 'wipe' }); } }, h('i', icon('trash')), h('span', '清空')));
  }

  // ---- the middle
  function turn(view) { st.view = view; st.zoom = null; drawAll(); }
  function zoom(id) { st.view = 'wall'; st.zoom = id; if (st.unread[id]) st.unread[id] = 0; drawAll(); }

  function drawArea() {
    for (const t of tiles.values()) t.board.destroy();
    tiles.clear();
    if (board) { board.destroy(); board = null; }
    if (frame) { frame.remove(); frame = null; }
    area.textContent = '';
    const wall = st.view === 'wall' && !st.zoom;
    trayOwn.el.hidden = st.view !== 'board'; trayMark.el.hidden = !st.zoom;
    app.classList.toggle('walled', wall);
    if (wall) { drawWall(); drawChip(); return; }
    const owner = st.zoom || 'T', s = st.zoom && cls.student(st.zoom), tray = st.zoom ? trayMark : trayOwn;
    frame = Frame(area, { cls: s ? '' : 'metal', style: s ? frameStyle(s.c) : null, foot: s ? h('div.foot', h('button.plain', { onclick: () => turn('wall') }, icon('left'), '全班'), h('b.kai', s.name), h('span.flags')) : null });
    board = new Board(frame.sheet, { me: 'T', picture, every: () => owner === 'T' && !!word() && word().tog, tool: st.zoom ? mark : own, pace: 40, can: () => true, pointer: tray.pointer, refused: tray.onlyPen, onHistory: tray.history, onView: tray.view,
      commit: (op) => cls.ink(owner, op), live: (m) => cls.live(owner, m), onDemo: () => { if (cls.room.demo) drawDemo(); } });
    tray.history(false, false); tray.view(1);
    board.show(word(), set(), cls.page(owner));
    if (cls.room.demo) board.setDemo(cls.room.demo, true);
    drawFlags(); drawChip();
  }

  let chip = null;
  function drawChip() {
    const g = cls.room.stage, s = g && g.k === 'S' && cls.student(g.id), text = s ? `全班正在看${s.name}的白板` : '';
    if (chip && chip.isConnected && chip.dataset.text === text) return;
    if (chip) chip.remove();
    chip = text ? h('div.chip', { 'data-text': text }, h('span', text), h('button', { onclick: () => { stage(null); drawOpts(); } }, '結束')) : null;
    if (chip) area.append(chip);
  }

  // ---- everybody's boards on the blackboard
  let wall = null, spreading = 0;
  function drawWall() {
    const list = cls.room.students;
    if (!wall || !wall.isConnected) {
      wall = h('div.wall'); area.append(h('div.wallbar', h('p'), h('button', { onclick: async () => {
        if (await ask('清空全班的白板？', word() ? `大家在「${word().t || word().name}」寫的字和批改都會擦掉。` : '大家在自由書寫頁寫的字和批改都會擦掉。', '清空全班')) cls.sure({ t: 'wipe.all' });
      } }, icon('trash'), '清空全班')), wall);
    }
    if (!list.length) { fill(wall, h('div.empty', h('p', '教室裡還沒有學生。'), h('button.primary', { onclick: joinWindow }, '讓學生掃 QR code 加入'), h('button', { onclick: () => panel('people', true) }, '先打好名單'))); return; }
    if ($('.empty', wall)) wall.textContent = '';
    for (const [id, t] of tiles) if (!list.some((s) => s.id === id)) { t.board.destroy(); t.el.remove(); tiles.delete(id); }
    for (const s of list) {
      let t = tiles.get(s.id);
      if (!t) {
        const sheet = h('span.sheet'), name = h('b.kai'), flags = h('span.flags'), el = h('button.tile', { onclick: () => zoom(s.id) }, h('i.magnet'), sheet, h('span.foot', name, flags));
        t = { el, name, flags, board: new Board(sheet, { thumb: true, picture, onRatio: () => { cancelAnimationFrame(spreading); spreading = requestAnimationFrame(spread); } }) };
        tiles.set(s.id, t); wall.append(el);
        t.board.show(word(), set(), cls.page(s.id));
      }
      for (const [k, v] of Object.entries(frameStyle(s.c))) t.el.style.setProperty(k, v);
      t.name.textContent = s.name; t.el.classList.toggle('off', !s.on);
    }
    spread(); drawFlags();
  }

  /** Biggest boards that still all fit; with a large class the wall scrolls instead of shrinking them to stamps. */
  function spread() {
    if (!wall || !wall.isConnected || !tiles.size) return;
    const n = tiles.size, gap = 20, w = wall.clientWidth - 8, t = wall.clientHeight - 24, foot = 34, edge = 14, ratio = tiles.values().next().value.board.ratio;
    let best = 0;
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c); best = Math.max(best, Math.min((w - gap * (c - 1)) / c, ((t - gap * (r - 1)) / r - foot - edge) * ratio + edge)); }
    const least = Math.min(w, w < 520 ? 150 : 190);
    if (best < least) { const c = Math.max(1, Math.floor((w + gap) / (least + gap))); best = (w - gap * (c - 1)) / c; }
    wall.style.setProperty('--w', Math.floor(Math.min(best, 640)) + 'px');
  }
  const sizer = new ResizeObserver(spread); sizer.observe(area);

  function drawFlags() {
    const n = cls.room.students.length;
    const bar = $('.wallbar p', area); if (bar) fill(bar, h('b', `${cls.done.size}／${n}`), ' 人寫好了', word() && word().tog ? '　全班正寫在同一張上，請看「我的白板」' : '');
    const flags = (id) => { const s = cls.student(id); return [st.unread[id] ? h('i.badge', { title: '有悄悄話' }, String(st.unread[id])) : null, cls.done.has(id) ? h('em.ok', icon('check'), '寫好了') : s && !s.on ? h('em', '未連線') : null]; };
    for (const [id, t] of tiles) fill(t.flags, flags(id));
    if (st.zoom && frame) fill($('.flags', frame.el), flags(st.zoom));
  }

  // ---- side panel
  function panel(name, force) { st.panel = st.panel === name && !force ? null : name; drawSide(); drawHead(); }
  const scope = () => st.zoom || (st.tab === 'one' && st.to) || 'all';
  const talkTabs = h('div.seg.light');
  const talk = Talk(cls, { to: scope, tabs: talkTabs, prompt: (card) => { if (scope() === 'all') ask4(card); else card.hidden = true; } });
  const ask4 = promptCard(cls);
  let shown = null;

  function drawTalkTabs() {
    if (st.zoom) { fill(talkTabs, h('button', { 'aria-pressed': 'true' }, `給${cls.student(st.zoom).name}的話`)); return; }
    const one = Object.entries(st.unread).reduce((a, [k, v]) => a + (k === 'all' ? 0 : v), 0);
    fill(talkTabs, h('button', { 'aria-pressed': String(st.tab === 'all'), onclick: () => { st.tab = 'all'; drawSide(); drawHead(); } }, '全班留言'),
      h('button', { 'aria-pressed': String(st.tab === 'one'), onclick: () => { st.tab = 'one'; st.to = null; drawSide(); drawHead(); } }, h('span', st.tab === 'one' && st.to ? `悄悄話：${(cls.student(st.to) || {}).name || ''}` : '悄悄話'), one ? h('i.badge', String(one)) : null));
  }

  function drawSide() {
    side.hidden = !st.panel; app.classList.toggle('sided', !!st.panel);
    const what = st.panel === 'chat' ? (scope() === 'all' && st.tab === 'one' && !st.zoom ? 'pick' : 'talk') : st.panel;
    const top = (t) => h('div.top', h('h2', t), h('button.plain.close', { 'aria-label': '收起來', onclick: () => panel(st.panel) }, icon('x')));
    if (what !== shown || what === 'pick') {
      shown = what;
      if (what === 'talk') talk.el.prepend(talkTabs);             // the list of students borrows the tabs
      if (what === 'talk') fill(side, h('div.top', h('h2', '留言'), h('label.switch', h('input', { type: 'checkbox', checked: set().chat, onchange: (e) => cls.set({ chat: e.target.checked }) }), '開放學生留言'), h('button.plain.close', { 'aria-label': '收起來', onclick: () => panel('chat') }, icon('x'))), talk.el);
      if (what === 'pick') {
        const last = (id) => cls.msgs.filter((m) => m.to !== 'all' && (m.to === id || m.from === id)).pop();
        const list = cls.room.students.map((s) => [s, last(s.id)]).sort((a, b) => (b[1] ? b[1].ts : 0) - (a[1] ? a[1].ts : 0));
        fill(side, top('留言'), h('div.talk', talkTabs, h('ul.pick1', list.map(([s, m]) => h('li', h('button', { onclick: () => { st.to = s.id; drawSide(); drawHead(); } }, h('i', { style: frameStyle(s.c) }), h('b', s.name), h('span', m ? m.x : '還沒有悄悄話'), st.unread[s.id] ? h('i.badge', String(st.unread[s.id])) : null))))));
      }
      if (what === 'people') drawPeople();
    } else if (what === 'people') drawPeople();
    if (st.panel === 'chat') { drawTalkTabs(); if (what === 'talk') { st.unread[scope()] = 0; talk.draw(true); } }
  }

  const more1 = h('textarea#addNames', { rows: 3, placeholder: '一行一個名字', 'aria-label': '要加入的學生' });
  function drawPeople() {
    const row = (s) => {
      const name = h('input', { value: s.name, maxlength: 24, 'aria-label': `${s.name}的名字`, onchange: () => cls.sure({ t: 'student.upd', id: s.id, name: name.value }) });
      return h('li', { class: s.on ? 'on' : '' }, h('i', { style: frameStyle(s.c) }), name, h('small', s.via ? { title: '這台平板不能直接連到你，由中繼站轉送，筆跡會慢一點' } : null, s.on ? (s.via ? '在線上・轉接' : '在線上') : '未連線'),
        h('button.plain', { 'aria-label': `把${s.name}移出教室`, title: '移出教室', onclick: async () => { if (await ask(`把${s.name}移出教室？`, '這位學生的白板和悄悄話會一起刪除。', '移出教室')) cls.sure({ t: 'student.del', id: s.id }); } }, icon('x')));
    };
    if (side.contains(document.activeElement) && document.activeElement.matches('.roster input')) return;     // do not disturb a name being edited
    fill(side, h('div.top', h('h2', '學生名單'), h('button.plain.close', { 'aria-label': '收起來', onclick: () => panel('people') }, icon('x'))),
      h('div.people', h('div.adder', more1, h('button.primary', { onclick: () => { const l = names(more1.value); if (!l.length) { more1.focus(); return; } cls.sure({ t: 'student.add', names: l }); more1.value = ''; toast(`加了 ${l.length} 位學生，每人一塊小白板`); } }, icon('plus'), '加入名單')),
        h('ul.roster', cls.room.students.length ? cls.room.students.map(row) : h('li.none', '還沒有學生。打好名字按「加入名單」，或讓學生掃 QR code 自己加入。')),
        h('label.switch', h('input', { type: 'checkbox', checked: set().join, onchange: (e) => cls.set({ join: e.target.checked }) }), '名單上沒有的人也能自己加入')));
  }

  // ---- windows
  const qr = async (text) => {
    if (!window.qrcode) await new Promise((ok, no) => document.head.append(h('script', { src: new URL('../vendor/qrcode.js', import.meta.url).href, onload: ok, onerror: no })));
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return svg(`<rect width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#12241d"/>`, `0 0 ${n + 4} ${n + 4}`, 'qr');
  };
  const local = /^(localhost|127\.|\[::1\])/.test(location.host) ? h('p.warn', '現在開的是這台電腦自己的網址，別的裝置打不開。把專案發佈到 GitHub Pages，從那裡的網址開教室，學生才進得來。') : null;

  async function joinWindow() {
    const link = site + '#' + cls.room.code, code = await qr(link), who = h('div.who'), sign = h('p.sign');
    const draw = () => {
      const on = cls.room.students.filter((s) => s.on).length, up = hub ? hub.up : cls.up;
      sign.className = 'sign' + (up ? ' up' : ''); sign.textContent = up ? '教室開著，學生可以進來了。上課時請讓這個頁面開著。' : '正在連上網路，學生暫時還進不來…';
      fill(who, h('b', `${on} 位在教室裡`), h('div', cls.room.students.map((s) => h('span', { class: s.on ? 'in' : '', style: frameStyle(s.c) }, s.name))));
    };
    const copy = async () => { try { await navigator.clipboard.writeText(link); toast('網址複製好了'); } catch (e) { getSelection().selectAllChildren($('.link code', body)); toast('請按 ⌘C 複製'); } };
    const body = h('div.join', local, h('div.show', code, h('div.how',
      h('ol', h('li', '用平板的相機掃 QR code'), h('li', '點自己的名字，拿到自己的小白板')),
      h('div.link', h('code', link.replace('https://', '')), h('button', { onclick: copy }, icon('copy'), '複製')),
      h('p.code', '教室代碼 ', h('b', spaced(cls.room.code))),
      h('p.hint', '不能掃的話，打開上面的網址，再輸入代碼。平板和這台電腦連同一個 Wi-Fi 會最順；學生在家裡也可以用同一個連結進來。'), sign)), who);
    draw();
    dialog(`加入「${cls.room.name}」`, body, { cls: 'wide', onclose: () => { joining = null; } });
    joining = draw;
  }

  async function tabletWindow() {
    const code = await qr(`${site}#${cls.room.code}.${cls.key}`);
    dialog('老師的平板', h('div.join', local && local.cloneNode(true), h('div.show', code, h('div.how', h('p', '用你的平板掃這個 QR code，就能在平板上寫字、看全班，電腦可以同時投影。電腦上的這個頁面要開著。'), h('p.warn', '這個 QR code 能操作整間教室，不要投影出來給學生掃。')))), { cls: 'wide' });
  }

  function more(btn) {
    const item = (ic, t, f) => h('button', { onclick: () => { const p = $('.pop'); if (p) p.shut(); f(); } }, icon(ic), t);
    pop(btn, h('div.menu', item('tablet', '用我的平板開老師畫面', tabletWindow), item('max', '投影：只留白板', () => bare(true)), item('edit', '教室設定', settings),
      room ? item('download', '備份這間教室', async () => { await room.save(); await room.save(); download(room.id); }) : null, item('help', '怎麼用', help)));
  }

  function settings() {
    const name = h('input#clsName', { value: cls.room.name, maxlength: 40 });
    const body = h('div.settings'), show = () => fill(body,
      h('label', { for: 'clsName' }, '教室名稱'), name,
      h('span.label', '筆順和讀音照哪裡的標準'),
      h('div.seg.light', [['tw', '臺灣'], ['cn', '中國大陸']].map(([k, t]) => h('button', { 'aria-pressed': String(set().std === k), onclick: async () => {
        if (set().std === k) return;
        cls.set({ std: k }); show();
        if (cls.room.words.some((x) => x.t) && await ask('已經輸入的詞彙也換讀音嗎？', `會照${t}的讀音重新標一次，你自己改過的讀音也會被蓋掉。`, '重新標讀音', false)) for (const w of cls.room.words.filter((x) => x.t)) cls.sure({ t: 'word.upd', id: w.id, r: await readings(w.t, k) });
      } }, t))),
      h('p.hint', '臺灣：教育部標準筆順，少數字沒有資料時用大陸筆順，改讀音的視窗會註明。'),
      h('div.credits', h('b', '資料來源'),
        h('p', '臺灣筆順：中華民國教育部《國字標準字體筆順學習網》stroke-order.learningweb.moe.edu.tw，創用 CC 姓名標示－非商業性－禁止改作 3.0 臺灣。'),
        h('p', '臺灣讀音：中華民國教育部（Ministry of Education, R.O.C.）。《國語辭典簡編本》（版本編號：2014_20260929）網址：http://dict.concised.moe.edu.tw/；《重編國語辭典修訂本》（版本編號：2015_20260929）網址：http://dict.revised.moe.edu.tw/，創用 CC 姓名標示－禁止改作 3.0 臺灣。辭典沒有的詞、「一」「不」變調和少數輕聲由這個程式判斷，不是教育部的資料，請老師看過再教。'),
        h('p', '大陸筆順和臺灣沒有的字：Make Me a Hanzi、AnimCJK（Arphic Public License）。大陸讀音：pinyin-pro。詞庫參考：小麥注音。字型：芫荽。圖示：Lucide。完整授權文字在專案的「授權」資料夾。')));
    show();
    const d = dialog('教室設定', [body, h('div.row.end', h('button.primary', { onclick: () => { if (name.value.trim() && name.value !== cls.room.name) cls.sure({ t: 'name', x: name.value }); d.close(); } }, '好'))]);
  }

  // ---- keeping up with the class
  function drawAll() { drawHead(); drawWords(); drawOpts(); drawArea(); drawSide(); }
  const boards = (f) => { if (board) f(board, st.zoom || 'T'); for (const [sid, t] of tiles) f(t.board, sid); };

  cls.on('init', () => {
    document.title = `${cls.room.name}｜老師`;
    if (st.zoom && !cls.student(st.zoom)) st.zoom = null;
    if (!built) { built = true; fill(app, head, words, main, exit); if (invite) joinWindow(); }
    drawAll();
  });
  cls.on('page', (same) => { if (!built) return; drawHead(); drawWords(); drawOpts(); boards((b, o) => b.show(word(), set(), cls.page(o))); if (same !== true && board) board.setDemo(cls.room.demo, true); drawFlags(); drawChip(); });
  cls.on('room', (p) => {
    if (!built) return;
    if (p.set || p.words) { boards((b) => b.show(word(), set())); drawOpts(); }
    if ('demo' in p) { const d = p.demo; if (board) board.setDemo(d); drawOpts(); }
    if (p.words || 'demo' in p) drawWords();
    if (p.students) {
      if (st.zoom && !cls.student(st.zoom)) { turn('wall'); return; }
      if (st.view === 'wall' && !st.zoom) drawWall(); else drawFlags();
      if (st.panel === 'people' || (st.panel === 'chat' && shown === 'pick')) drawSide();
      if (joining) joining();
    }
    if (p.prompt || p.set || p.students) if (st.panel === 'chat' && shown === 'talk') talk.draw();
    drawHead(); drawChip();
  });
  cls.on('ink', (o, op, added) => boards((b, sid) => { if (sid === o) b.changed(op, added); }));
  cls.on('live', (o, m) => boards((b, sid) => { if (sid === o) b.live(m); }));
  cls.on('picture', (id) => boards((b) => { if (b.word && b.word.pic && b.word.pic.id === id) b.draw(); }));
  cls.on('done', () => drawFlags());
  cls.on('news', (m) => {
    const box = m.to === 'all' ? 'all' : m.from;
    if (m.from !== 'T' && !(st.panel === 'chat' && shown === 'talk' && scope() === box)) { st.unread[box] = (st.unread[box] || 0) + 1; drawHead(); drawFlags(); if (st.panel === 'chat') { drawTalkTabs(); if (shown === 'pick') drawSide(); } }
  });
  cls.on('msgs', () => { if (st.panel === 'chat' && shown === 'talk') talk.draw(); });
  // ---- the connection
  let since = Date.now();
  const net = () => {
    if (joining) joining();
    if (hub) {
      if (hub.up) since = Date.now();
      banner(hub.twin ? '這間教室在另一台裝置上也開著，學生會分在兩邊。請只留一個。' : hub.broken ? '這個瀏覽器不能連線，學生進不來。請確認網址是 https 開頭，更新瀏覽器，或換 Chrome 試試看。' : !hub.up && Date.now() - since > 8000 ? '現在連不上網路，學生暫時進不來，已經在教室裡的不受影響。請檢查網路；學校的網路也可能會擋，可以換手機熱點試試看。' : '');
      if (cls.room && cls.room.students.some((s) => s.on)) awake();
      return;
    }
    const why = { closed: '電腦上的教室沒有開著。一打開，這裡就會自動連上。', offline: '現在連不上網路。請檢查 Wi-Fi；學校的網路也可能會擋，可以換手機熱點試試看。', blocked: '找到教室了，但這個網路不讓平板連過去。請換一個網路，例如手機熱點。', old: '這個瀏覽器不能連線。請確認網址是 https 開頭，更新瀏覽器，或換 Chrome 試試看。' }[line.state];
    if (built) banner(cls.up ? '' : why || '連線斷了，正在重新連上。寫的字會先留在這裡。');
    else gate(h('h1.kai', '小白板'), h('p.wait', why || '正在找教室…'), h('button', { onclick: home }, '回首頁'));
  };
  const clock = setInterval(net, 4000);
  cls.on('net', net); cls.on('link', net);
  if (line) line.onstate = net;
  for (const e of ['page', 'live', 'ink', 'msgs']) cls.on(e, awake);
  cls.on('no', async () => { await leave(); go(''); gate(h('p', '這個 QR code 不能開老師畫面了。請在電腦的教室裡，從「⋯」裡再掃一次。'), h('button.primary', { onclick: home }, '回首頁')); });
  cls.on('rest', net);
  const stay = (e) => { if (hub && cls.room && cls.room.students.some((s) => s.on)) { e.preventDefault(); e.returnValue = ''; } };      // closing this page closes the class for everybody
  addEventListener('beforeunload', stay);

  const keys = (e) => {
    if (e.target.closest('input, textarea') || !board || $('.veil')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) board.redo(); else board.undo(); }
    if (e.key === 'Escape' && st.bare) bare(false);
  };
  document.addEventListener('keydown', keys);
  leave = async () => { leave = null; clearInterval(clock); sizer.disconnect(); document.removeEventListener('keydown', keys); removeEventListener('beforeunload', stay); removeEventListener('dragover', over); removeEventListener('drop', drop); removeEventListener('paste', paste); const v = $('.veil'); if (v) v.remove(); banner(''); cls.stop(); boards((b) => b.destroy()); app.className = ''; await end(); };
}
