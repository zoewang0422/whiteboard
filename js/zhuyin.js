// 漢語拼音 <-> 注音
const INI = { b: 'ㄅ', p: 'ㄆ', m: 'ㄇ', f: 'ㄈ', d: 'ㄉ', t: 'ㄊ', n: 'ㄋ', l: 'ㄌ', g: 'ㄍ', k: 'ㄎ', h: 'ㄏ', j: 'ㄐ', q: 'ㄑ', x: 'ㄒ',
  zh: 'ㄓ', ch: 'ㄔ', sh: 'ㄕ', r: 'ㄖ', z: 'ㄗ', c: 'ㄘ', s: 'ㄙ' };
const FIN = { a: 'ㄚ', o: 'ㄛ', e: 'ㄜ', 'ê': 'ㄝ', ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ', an: 'ㄢ', en: 'ㄣ', ang: 'ㄤ', eng: 'ㄥ', er: 'ㄦ',
  i: 'ㄧ', ia: 'ㄧㄚ', io: 'ㄧㄛ', ie: 'ㄧㄝ', iai: 'ㄧㄞ', iao: 'ㄧㄠ', iu: 'ㄧㄡ', ian: 'ㄧㄢ', in: 'ㄧㄣ', iang: 'ㄧㄤ', ing: 'ㄧㄥ', iong: 'ㄩㄥ',
  u: 'ㄨ', ua: 'ㄨㄚ', uo: 'ㄨㄛ', uai: 'ㄨㄞ', ui: 'ㄨㄟ', uan: 'ㄨㄢ', un: 'ㄨㄣ', uang: 'ㄨㄤ', ong: 'ㄨㄥ',
  'ü': 'ㄩ', 'üe': 'ㄩㄝ', 'üan': 'ㄩㄢ', 'ün': 'ㄩㄣ' };
const ZERO = { yi: 'i', ya: 'ia', yo: 'io', ye: 'ie', yai: 'iai', yao: 'iao', you: 'iu', yan: 'ian', yin: 'in', yang: 'iang', ying: 'ing', yong: 'iong',
  wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'ui', wan: 'uan', wen: 'un', wang: 'uang', weng: 'ong', yu: 'ü', yue: 'üe', yuan: 'üan', yun: 'ün' };
const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ', 'ê': 'ê̄ếê̌ề' };
const TONE = ['', '', 'ˊ', 'ˇ', 'ˋ', '˙'];
const inv = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a]));
const INI_BACK = inv(INI), FIN_BACK = inv(FIN), ZERO_BACK = inv(ZERO);

/** "péng", "peng2", "PENG 2", "lü4", "lv4" -> { s: 'peng', t: 2 } */
export function parsePinyin(text) {
  let t = 0, s = '';
  for (const c of String(text || '').trim().toLowerCase().normalize('NFC')) {
    let hit = false;
    for (const [v, marks] of Object.entries(MARKS)) {
      const i = v === 'ê' ? -1 : marks.indexOf(c);
      if (i >= 0) { s += v; t = i + 1; hit = true; break; }
    }
    if (hit) continue;
    if (/[1-5]/.test(c)) t = +c;
    else if (c === '0') t = 5;
    else if (c === 'v') s += 'ü';
    else if (/[a-züê]/.test(c)) s += c;
  }
  return { s: s.replace('u:', 'ü'), t: t || 5 };
}

/** { s: 'peng', t: 2 } -> "péng" */
export function markPinyin(s, t) {
  if (t < 1 || t > 4) return s;
  let i = s.search(/[ae]/);
  if (i < 0) i = s.indexOf('ou');
  if (i < 0) for (let j = s.length - 1; j >= 0; j--) if (MARKS[s[j]]) { i = j; break; }
  return i < 0 || s[i] === 'ê' ? s : s.slice(0, i) + MARKS[s[i]][t - 1] + s.slice(i + 1);
}

/** Tidy whatever the teacher typed: "peng2" becomes "péng". Unknown text is kept as typed. */
export function tidyPinyin(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const { s, t } = parsePinyin(raw);
  return toZhuyin(raw) ? markPinyin(s, t) : raw;
}

export function toZhuyin(text) {
  let { s, t } = parsePinyin(text);
  if (!s) return '';
  if (s === 'r') return 'ㄦ';
  let out = null;
  if (ZERO[s]) out = FIN[ZERO[s]];
  else if (FIN[s] && !/^[iuü]/.test(s)) out = FIN[s];
  else {
    const m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])(.+)$/.exec(s);
    if (!m) return '';
    let [, a, b] = m;
    if (/^[jqx]$/.test(a) && b[0] === 'u') b = 'ü' + b.slice(1);
    if (b === 'ue' && /^[nl]$/.test(a)) b = 'üe';
    if (b === 'i' && /^(zh|ch|sh|r|z|c|s)$/.test(a)) out = INI[a];
    else if (FIN[b]) out = INI[a] + FIN[b];
  }
  return out ? out + TONE[t] : '';
}

export function toPinyin(zy) {
  const z = String(zy || '').trim();
  if (!z) return '';
  if (z === 'ㄦ') return 'r';                                   // 這兒 zhèr: 兒 only colours the syllable before it
  let t = 1, body = z;
  const k = TONE.indexOf(z.slice(-1));
  if (k > 1) { t = k; body = z.slice(0, -1); }
  if (body[0] === '˙') { t = 5; body = body.slice(1); }
  const a = INI_BACK[body[0]], rest = a ? body.slice(1) : body;
  let s;
  if (a && !rest) s = /^(zh|ch|sh|r|z|c|s)$/.test(a) ? a + 'i' : a;
  else {
    const f = FIN_BACK[rest];
    if (!f) return '';
    if (!a) s = ZERO_BACK[f] || f;
    else if (/^[jqx]$/.test(a)) s = a + f.replace('ü', 'u');
    else s = a + f;
  }
  return markPinyin(s, t);
}
