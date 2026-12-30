// What the teacher's page knows about characters: strokes and readings. Students' pages never load this.
import { MORE_STROKES, PINYIN } from './config.js?v=5';
import { toPinyin, toZhuyin } from './zhuyin.js?v=5';
import { isHan } from './glyph.js?v=5';

const file = (name) => new URL('../dict/' + name, import.meta.url);

// ================================================================ strokes

const once = (f) => { let p = null; return () => { p = p || f().catch((e) => { p = null; throw e; }); return p; }; };

// dict/strokes.txt: a table of contents of HEAD bytes, then one line per character. Only the lines needed are fetched, about 1 KB each.
const HEAD = 45056;
const whole = once(async () => { const r = await fetch(file('strokes.txt')); if (!r.ok) throw new Error('strokes ' + r.status); return r.arrayBuffer(); });
let inParts = true;
/** Part of the file, or null when it did not come as asked. GitHub Pages, for one, cuts it out of the compressed file if a browser asks for compression as well. */
async function piece(from, to) {
  const r = await fetch(file('strokes.txt'), { headers: { Range: `bytes=${from}-${to - 1}` }, cache: 'no-store' });
  const b = r.status === 206 && !r.headers.get('content-encoding') ? await r.arrayBuffer() : null;
  return b && b.byteLength === to - from ? b : null;
}
async function part(from, to) {
  let b = inParts ? await piece(from, to).catch(() => null) : null;
  if (!b) { const all = await whole(); inParts = false; b = all.slice(from, to); }                  // then once the whole file; without network this fails too
  return new TextDecoder().decode(b);
}
const index = once(async () => {
  const { chars, sizes } = JSON.parse(await part(0, HEAD)), at = new Map();
  let from = HEAD;
  Array.from(chars).forEach((c, i) => { at.set(c, [from, from + sizes[i]]); from += sizes[i] + 1; });
  return at;
});

async function own(ch) { const at = (await index()).get(ch); return at ? part(at[0], at[1]) : null; }
async function other(ch) {
  const r = await fetch(`${MORE_STROKES}${encodeURIComponent(ch)}.json`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('more strokes ' + r.status);
  const { strokes, medians } = await r.json();
  return ' ' + JSON.stringify({ src: 'mmh', s: strokes.map((s, i) => [s, medians[i]]) });
}

const lines = new Map();
/** { character: line } as in dict/strokes.txt, null where nobody has strokes. std: 'tw' or 'cn', the standard to look in first. */
export async function strokes(chars, std) {
  const out = {};
  await Promise.all([...new Set(chars)].map(async (c) => {
    const k = std + c;
    if (!lines.has(k)) lines.set(k, isHan(c) ? (std === 'cn' ? (await other(c)) || (await own(c)) : (await own(c)) || (await other(c))) : null);
    out[c] = lines.get(k);
  }));
  return out;
}

// ================================================================ readings

const TONES = { 'ˊ': 2, 'ˇ': 3, 'ˋ': 4, '˙': 5 };
const tone = (z) => TONES[z.slice(-1)] || 1;
const set = (s) => new Set(s.split(' '));
const each = (s) => new Set(s);
const SURNAME = { 曾: 'ㄗㄥ', 任: 'ㄖㄣˊ', 單: 'ㄕㄢˋ', 解: 'ㄒㄧㄝˋ', 查: 'ㄓㄚ', 仇: 'ㄑㄧㄡˊ', 區: 'ㄡ', 華: 'ㄏㄨㄚˋ', 朴: 'ㄆㄧㄠˊ' };
const TITLE = set('先生 小姐 老師 太太 女士 同學 醫生 經理');
const DIGITS = each('第十百千零〇初二三四五六七八九');
const COUNTS = each('一二兩三四五六七八九十百千萬幾這那哪每半多整');
const FINAL = { 啊: 'ㄚ˙', 呀: 'ㄧㄚ˙', 哇: 'ㄨㄚ˙', 囉: 'ㄌㄨㄛ˙' };
const MUST = set('我 你 您 他 她 它 我們 你們 他們 她們 大家 誰 就 還 都 也 又 總 必 非 可 一定 今天 明天 現在');
const POINT = each('這那每有另同任下上哪某前後只就又再此');
const PLAIN = each('一二三四五六七八九十月日號');       // 一 keeps its own tone before these

/** dict/words.txt: first a number, then every character with its readings, an empty line, then words: how common, and the reading where it is not the usual one. */
const dict = once(async () => {
  const r = await fetch(file('words.txt'));
  if (!r.ok) throw new Error('words ' + r.status);
  const all = (await r.text()).split('\n'), one = new Map(), words = new Map();
  let i = 1;
  for (; all[i]; i++) { const c = String.fromCodePoint(all[i].codePointAt(0)); one.set(c, all[i].slice(c.length).split(' ')); }
  for (i++; i < all.length; i++) { const m = /^([^\d\t]+)(\d*)\t?(.*)$/.exec(all[i]); if (m) words.set(m[1], [+m[2], m[3]]); }
  return { total: +all[0], one, words };
});

/** [readings, how common] of a word. The dictionaries write 臺 where people type 台. */
function look(d, w) {
  for (const v of w.length > 1 && w.includes('台') ? [w, w.replace(/台/g, '臺')] : [w]) {
    const hit = d.words.get(v);
    if (hit) return [hit[1] ? hit[1].split('|').map((r) => r.split(' ')) : [Array.from(v, (c) => (d.one.get(c) || ['?'])[0])], hit[0]];
  }
  return null;
}

/** Reading of a one-character word whose sound depends on where it stands, or null. before: the word in front. */
function alone(t, k, before) {
  const c = t[k], prev = t[k - 1] || '', two = (i) => (i < 0 ? '' : (t[i] || '') + (t[i + 1] || ''));
  if (FINAL[c] && k) return FINAL[c];                                                              // 好啊
  if (c === '地' && k > 1 && (before.length > 1 || t[k - 2] === prev || '很更最太'.includes(t[k - 2]) || two(k - 4) === two(k - 2))) return 'ㄉㄜ˙';     // 高興地、慢慢地、很快地、一步一步地
  if (SURNAME[c] && TITLE.has(two(k + 1))) return SURNAME[c];                                      // 曾老師
  if (c === '得' && (k || k < t.length - 1)) return !k || MUST.has(before) ? 'ㄉㄟˇ' : 'ㄉㄜ˙';       // 你得去、寫得很好
  if (c === '了' && k > 1 && (prev === '不' || prev === '得')) return 'ㄌㄧㄠˇ';                      // 吃不了
  if (c === '著' && k > 1 && (prev === '不' || prev === '得')) return 'ㄓㄠˊ';                        // 睡不著
  if (c === '個' && COUNTS.has(prev)) return 'ㄍㄜ˙';
  return null;
}

/** [{ z: zhuyin or null, alt: […] }] for each character, choosing by the likeliest way to split the text into words. */
export async function zhuyinOf(text) {
  const d = await dict(), t = Array.from(text), n = t.length, cut = (i, j) => t.slice(i, j).join('');
  const best = [[0, 0, null]], whole = n > 1 ? look(d, text) : null;
  for (let i = 0; i < n; i++) {
    for (let size = 1; size <= Math.min(8, n - i); size++) {
      if (size > 1 && i && ((t[i] === '個' && COUNTS.has(t[i - 1])) || (t[i] === '一' && DIGITS.has(t[i - 1])))) break;     // 三百個｜人, not 三百｜個人; 十一｜點, not 十｜一點
      const hit = look(d, cut(i, i + size));
      if (!hit && size > 1) continue;
      const cost = best[i][0] + (hit ? -Math.log((hit[1] + 0.5) / d.total) : 25);
      if (!best[i + size] || cost < best[i + size][0]) best[i + size] = [cost, i, hit && hit[0]];
    }
  }
  const parts = whole ? [[0, n, whole[0]]] : [];
  for (let j = whole ? 0 : n; j > 0;) { const [, i, r] = best[j]; parts.unshift([i, j, r]); j = i; }
  const out = [];
  parts.forEach(([i, j, found], q) => {
    const before = q ? cut(parts[q - 1][0], i) : '';
    if (cut(i, j) === '穿著' && t[j] && !'打很得是也，。！？、'.includes(t[j])) found = [['ㄔㄨㄢ', 'ㄓㄜ˙'], ...(found || [])];      // 穿著裙子, but 穿著很整齊
    for (let k = i; k < j; k++) {
      const fit = j - i === 1 ? alone(t, k, before) : null, alt = [...(fit ? [fit] : []), ...(found || []).map((v) => v[k - i]), ...(d.one.get(t[k]) || [])];
      // does this word end in 一 or 不 said with the tone the next word calls for? 就不｜去, 另一｜個
      const bends = j - i === 1 || t[j - 1] === '不' || (t[j - 1] === '一' && POINT.has(t[j - 2]));
      out.push({ z: found ? alt[0] : null, alt: [...new Set(alt)], solo: k === j - 1 && bends });
    }
  });
  for (let k = 0; k < n - 1; k++) {                                                                  // 一 and 不 standing alone change their tone before the next word
    const a = out[k], b = out[k + 1];
    if (!a.solo || !a.z || !b.z || (t[k] !== '一' && t[k] !== '不')) continue;
    let s = tone(b.z);
    if (s === 5) s = b.alt.map(tone).find((x) => x !== 5) || 1;                                      // 一個: 個 is a fourth tone underneath
    if (t[k] === '不' && s === 4) a.z = 'ㄅㄨˊ';
    if (t[k] === '一' && !(k && DIGITS.has(t[k - 1])) && !PLAIN.has(t[k + 1])) a.z = s === 4 ? 'ㄧˊ' : 'ㄧˋ';
  }
  return out.map(({ z, alt }) => ({ z, alt: z && !alt.includes(z) ? [z, ...alt] : alt }));
}

const mainland = once(() => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = PINYIN.src; s.integrity = PINYIN.integrity; s.crossOrigin = 'anonymous';
  s.onload = () => ok(window.pinyinPro); s.onerror = () => { s.remove(); no(new Error('pinyin-pro')); };
  document.head.append(s);
}));

/** [{ p: pinyin, z: zhuyin }] for each character. Taiwan readings from the Ministry's dictionaries; what they lack, and the mainland standard, from pinyin-pro. */
export async function readings(text, std) {
  const chars = Array.from(text);
  let out = chars.map(() => ({ p: '', z: '' }));
  if (std === 'tw') out = (await zhuyinOf(text)).map((r) => ({ z: r.z || '', p: toPinyin(r.z) }));
  if (chars.some((c, i) => isHan(c) && !out[i].p && !/[\u3105-\u312f]/.test(c))) {
    const cn = (await mainland()).pinyin(text, { type: 'array', toneType: 'symbol' });
    out.forEach((o, i) => { if (!o.p && isHan(chars[i]) && cn[i] && cn[i] !== chars[i]) { o.p = cn[i]; o.z = toZhuyin(cn[i]); } });
  }
  return out;
}
