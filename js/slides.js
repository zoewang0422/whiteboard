// PowerPoint slides become pictures. This runs in a page of its own (slides.html, a hidden frame), away from the styles of the board.
// The library lays a slide out as HTML; the browser then says where every box and letter went, and they are painted on a canvas.
import * as lib from '../vendor/pptx/pptx-renderer.mjs';

const KAI = /標楷|标楷|楷体|楷體|dfkai|biaukai|kaiti|kaiu|stkai/i, MING = /明體|明体|宋体|宋體|pmingliu|mingliu|simsun|songti|ming/i;
const HAN = '"PingFang TC", "Microsoft JhengHei", "Noto Sans TC", "Noto Sans CJK TC", sans-serif';
const FONTS = { maxFaces: 64, maxInputBytesPerFace: 4e7, maxDecompressedBytesPerFace: 8e7, maxTotalDecompressedBytes: 2e8, maxProcessingMs: 20000 };
const LIMITS = { maxEntries: 8000, maxEntryUncompressedBytes: 1.5e8, maxTotalUncompressedBytes: 6e8, maxMediaBytes: 5e8, maxConcurrency: 6 };
window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 0);   // hidden pages get no frames, and the library fits its text in one
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), wait(ms)]);

// ---- 標楷體: the device's own, or 芫荽 where there is none. (The copy inside a file is skipped: browsers draw its strokes in the wrong places.)
let kai;
const findKai = () => (kai ||= (async () => {
  const own = new FontFace('Slide Kai', ['BiauKaiTC', 'BiauKaiTC-Regular', '標楷體-繁', 'BiauKai', 'DFKaiShu-SB-Estd-BF', 'DFKai-SB', '標楷體', 'Kaiti TC', 'STKaitiTC-Regular'].map((n) => `local("${n}")`).join(', '));
  try { await own.load(); document.fonts.add(own); return '"Slide Kai"'; } catch (e) { /* none here */ }
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'https://fonts.googleapis.com/css2?family=Iansui&display=swap';
  await within(new Promise((r) => { link.onload = link.onerror = r; document.head.append(link); }), 5000);
  return 'Iansui, KaiTi';
})());

async function fonts(root) {
  const mine = await findKai(), need = new Map();
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const f = el.style && el.style.fontFamily;
    if (!f) continue;
    const parts = f.split(',').map((s) => s.trim()).filter((s) => !/^(sans-serif|serif)$/.test(s)), at = parts.findIndex((s) => KAI.test(s) && !/__pptx/.test(s));
    if (at >= 0) parts[at] = mine;
    if (parts.some((s) => MING.test(s))) parts.push('"Songti TC"', 'PMingLiU', '"Noto Serif TC"', 'serif');
    el.style.fontFamily = parts.join(', ') + ', ' + HAN;
    if (at >= 0) need.set(el.style.fontFamily, (need.get(el.style.fontFamily) || '') + el.textContent);
  }
  root.style.fontFamily ||= HAN;
  if (!/Iansui/.test(mine)) return;
  await within(Promise.all([...need.values()].map((t) => document.fonts.load('20px Iansui', [...new Set(t)].join('') || '字'))), 8000);
}

// ---- pictures
const shown = async (src) => { const i = new Image(); i.src = src; try { await i.decode(); } catch (e) { if (!i.naturalWidth) return null; } return i; };
async function asData(url, cache) {
  if (!cache.has(url)) cache.set(url, (async () => {
    const blob = await (await fetch(url)).blob();
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
  })().catch(() => ''));
  return cache.get(url);
}

/** One drawn shape as a picture, with room around it for thick lines and shadows. */
async function shape(el, box, scale, cache) {
  const copy = el.cloneNode(true), vb = el.viewBox.baseVal, has = vb && vb.width > 0 && vb.height > 0;
  const kx = has ? vb.width / (box.width || 1) : 1, ky = has ? vb.height / (box.height || 1) : 1;
  let x0 = has ? vb.x : 0, y0 = has ? vb.y : 0, x1 = x0 + box.width * kx, y1 = y0 + box.height * ky;
  const left = x0, top = y0;
  if (getComputedStyle(el).overflowX === 'visible') {
    try { const b = el.getBBox(); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); } catch (e) { /* not drawn */ }
    let edge = 6;
    for (const p of el.querySelectorAll('[stroke-width]')) edge = Math.max(edge, 4 * (parseFloat(p.getAttribute('stroke-width')) || 0));
    if (el.querySelector('filter')) edge += 40;
    x0 -= edge * kx; x1 += edge * kx; y0 -= edge * ky; y1 += edge * ky;
  }
  const out = { x: box.left + (x0 - left) / kx, y: box.top + (y0 - top) / ky, w: (x1 - x0) / kx, h: (y1 - y0) / ky };
  if (!(out.w > 0 && out.h > 0)) return null;
  const s = Math.min(scale, 3000 / Math.max(out.w, out.h));
  copy.removeAttribute('style'); copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  if (Math.abs(kx - ky) > 0.001) copy.setAttribute('preserveAspectRatio', 'none');
  copy.setAttribute('width', out.w * s); copy.setAttribute('height', out.h * s);
  let inside = false;
  for (const i of copy.querySelectorAll('image')) {
    const src = i.getAttribute('href') || i.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    if (!src) continue;
    inside = true; i.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
    i.setAttribute('href', src.startsWith('data:') ? src : await asData(src, cache));
  }
  out.img = await shown('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)));
  if (inside && out.img && /AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent)) await wait(120);      // Safari says ready before the photo inside is
  return out.img ? out : null;
}

// ---- painting
const px = (v) => parseFloat(v) || 0;
const clear = (c) => !c || c === 'transparent' || /rgba\([^)]*, 0\)$/.test(c);
const letters = (() => { const s = globalThis.Intl && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null; return (t) => (s ? [...s.segment(t)].map((x) => x.segment) : Array.from(t)); })();
const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uff60\u{20000}-\u{3ffff}]/u;

function gradient(ctx, css, r) {
  const m = /linear-gradient\((.*)\)$/.exec(css);
  if (!m) return null;
  const parts = m[1].match(/(?:[^,(]|\([^)]*\))+/g).map((s) => s.trim()), a = /deg$/.test(parts[0]) ? px(parts.shift()) : 180, t = (a * Math.PI) / 180;
  const l = Math.abs(r.width * Math.sin(t)) + Math.abs(r.height * Math.cos(t)), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const g = ctx.createLinearGradient(x - Math.sin(t) * l / 2, y + Math.cos(t) * l / 2, x + Math.sin(t) * l / 2, y - Math.cos(t) * l / 2);
  try { parts.forEach((p, i) => { const c = /^(.*?\)|\S+)(?:\s+([\d.]+)%)?$/.exec(p); g.addColorStop(Math.min(1, Math.max(0, c[2] === undefined ? i / Math.max(1, parts.length - 1) : c[2] / 100)), c[1]); }); } catch (e) { return null; }
  return g;
}

function shadow(ctx, css) {                                                    // "rgba(…) 1px 2px 3px"; canvas shadows do not grow with the drawing
  const c = /(rgba?\([^)]*\)|#\w+)/.exec(css), n = css.replace(c ? c[0] : '', '').match(/-?[\d.]+px/g);
  if (!c || !n || n.length < 2) return;
  const m = ctx.getTransform(), k = Math.hypot(m.a, m.b);
  ctx.shadowColor = c[0]; ctx.shadowOffsetX = px(n[0]) * k; ctx.shadowOffsetY = px(n[1]) * k; ctx.shadowBlur = px(n[2]) * k;
}

function text(ctx, node, line) {
  const el = node.parentElement, cs = getComputedStyle(el), range = document.createRange(), size = px(cs.fontSize), down = /^vertical|^sideways/.test(cs.writingMode);
  if (!size || cs.visibility === 'hidden') return;
  let fill = cs.webkitTextFillColor || cs.color;
  if (clear(fill)) { const g = /(rgba?\([^)]*\))/.exec(cs.backgroundImage); if (!g || !/text/.test(cs.webkitBackgroundClip || cs.backgroundClip || '')) return; fill = g[1]; }
  ctx.save();
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`; ctx.fillStyle = fill; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.direction = 'ltr';
  if (cs.textShadow !== 'none') shadow(ctx, cs.textShadow);
  const stroke = px(cs.webkitTextStrokeWidth), spaced = px(cs.letterSpacing) !== 0, up = cs.textTransform === 'uppercase';
  const m = ctx.measureText('國'), asc = m.fontBoundingBoxAscent || size * 0.88, desc = m.fontBoundingBoxDescent || size * 0.2;
  if (stroke) { ctx.lineWidth = stroke; ctx.lineJoin = 'round'; ctx.strokeStyle = cs.webkitTextStrokeColor; }
  const put = (t, x, y) => { if (stroke) ctx.strokeText(t, x, y); ctx.fillText(t, x, y); };
  const runs = []; let at = 0, run = null;
  for (const ch of letters(node.data)) {
    range.setStart(node, at); range.setEnd(node, at += ch.length);
    const all = range.getClientRects(), r = all[all.length - 1];
    if (!r || !r.width || !r.height || /^[\n\r\t]$/.test(ch)) { run = null; continue; }
    if (down) {
      const x = r.left + r.width / 2, y = r.top + r.height / 2, t = up ? ch.toUpperCase() : ch, w = ctx.measureText(t).width;
      if (CJK.test(ch)) put(t, x - w / 2, y + size * 0.38); else { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 2); put(t, -w / 2, size * 0.35); ctx.restore(); }
      continue;
    }
    if (run && Math.abs(run.top - r.top) < 1 && Math.abs(run.right - r.left) < 0.6) { run.right = r.right; run.all.push([ch, r.left]); } else runs.push(run = { top: r.top, h: r.height, left: r.left, right: r.right, all: [[ch, r.left]] });
  }
  for (const r of runs) {
    const y = r.top + (r.h - asc - desc) / 2 + asc, t = r.all.map((c) => c[0]).join(''), whole = up ? t.toUpperCase() : t;
    if (!spaced && Math.abs(ctx.measureText(whole).width - (r.right - r.left)) < 1) put(whole, r.left, y);
    else for (const [ch, x] of r.all) put(up ? ch.toUpperCase() : ch, x, y);
    ctx.shadowColor = 'transparent';
    for (const dy of [/underline/.test(line) && 0.12, /line-through/.test(line) && -0.3]) if (dy) ctx.fillRect(r.left, y + dy * size, r.right - r.left, Math.max(1, size / 16));
    if (cs.textShadow !== 'none') shadow(ctx, cs.textShadow);
  }
  ctx.restore();
}

function borders(ctx, cs, r, cell) {
  const w = ['Top', 'Right', 'Bottom', 'Left'].map((s) => (/none|hidden/.test(cs[`border${s}Style`]) ? 0 : px(cs[`border${s}Width`])));
  if (!w.some(Boolean)) return;
  const e = (i) => (cell ? 0 : w[i] / 2), L = r.left + e(3), T = r.top + e(0), R = r.right - e(1), B = r.bottom - e(2);
  [['Top', L, T, R, T], ['Right', R, T, R, B], ['Bottom', L, B, R, B], ['Left', L, T, L, B]].forEach(([s, a, b, c, d], i) => {
    const colour = cs[`border${s}Color`], style = cs[`border${s}Style`];
    if (!w[i] || clear(colour)) return;
    ctx.beginPath(); ctx.lineWidth = w[i]; ctx.strokeStyle = colour; ctx.lineCap = 'square';
    if (style === 'dashed') { ctx.setLineDash([w[i] * 3, w[i] * 3]); ctx.lineCap = 'butt'; } else if (style === 'dotted') { ctx.setLineDash([w[i], w[i]]); ctx.lineCap = 'butt'; } else ctx.setLineDash([]);
    ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
  });
  ctx.setLineDash([]);
}

async function backdrop(ctx, cs, r) {
  if (/text/.test(cs.webkitBackgroundClip || cs.backgroundClip || '')) return;
  if (!clear(cs.backgroundColor)) { ctx.fillStyle = cs.backgroundColor; ctx.fillRect(r.left, r.top, r.width, r.height); }
  const bg = cs.backgroundImage;
  if (!bg || bg === 'none') return;
  const url = /url\("?([^")]+)"?\)/.exec(bg);
  if (!url) {
    const g = gradient(ctx, bg, r) || (/(rgba?\([^)]*\))/.exec(bg) || [])[1];
    if (g) { ctx.fillStyle = g; ctx.fillRect(r.left, r.top, r.width, r.height); }
    return;
  }
  const img = await shown(url[1]);
  if (!img) return;
  const iw = img.naturalWidth || r.width, ih = img.naturalHeight || r.height, size = cs.backgroundSize;
  ctx.save(); ctx.beginPath(); ctx.rect(r.left, r.top, r.width, r.height); ctx.clip();
  if (size === 'auto' && /^repeat/.test(cs.backgroundRepeat)) { ctx.translate(r.left, r.top); ctx.fillStyle = ctx.createPattern(img, 'repeat'); ctx.fillRect(0, 0, r.width, r.height); } else {
    let w = r.width, h = r.height;
    if (/cover|contain/.test(size)) { const k = Math[size === 'cover' ? 'max' : 'min'](w / iw, h / ih); w = iw * k; h = ih * k; }
    ctx.drawImage(img, r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h);
  }
  ctx.restore();
}

async function paint(ctx, el, turns, cache, scale, line = '') {
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  if (cs.display === 'none' || cs.opacity === '0') return;
  ctx.save();
  ctx.globalAlpha *= Number(cs.opacity);
  const turn = turns.get(el);
  if (turn) {
    const [ox, oy] = turn.origin.split(' ').map(px), m = turn.m;
    ctx.translate(r.left + ox, r.top + oy); ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f); ctx.translate(-r.left - ox, -r.top - oy);
  }
  const drop = /drop-shadow\((.*)\)$/.exec(cs.filter);
  if (drop) shadow(ctx, drop[1]);
  const hidden = cs.visibility === 'hidden';
  if (!hidden && el.localName !== 'svg') { await backdrop(ctx, cs, r); borders(ctx, cs, r, el.localName === 'td' || el.localName === 'th'); }
  if (/hidden|clip/.test(cs.overflowX) || /hidden|clip/.test(cs.overflowY)) {
    const far = 1e5, x = cs.overflowX === 'visible' ? far : 0, y = cs.overflowY === 'visible' ? far : 0;
    ctx.beginPath(); ctx.rect(r.left - x, r.top - y, r.width + 2 * x, r.height + 2 * y); ctx.clip();
  }
  line += ' ' + (cs.textDecorationLine || '');
  if (el.localName === 'svg') { const s = hidden ? null : await shape(el, r, scale, cache); if (s) ctx.drawImage(s.img, s.x, s.y, s.w, s.h); }
  else if (el.localName === 'img') { const i = el.src && !hidden && await shown(el.src); if (i && r.width && r.height) ctx.drawImage(i, r.left, r.top, r.width, r.height); }
  else if (el.localName === 'canvas') { if (el.width && el.height && r.width) ctx.drawImage(el, r.left, r.top, r.width, r.height); }
  else for (const k of [...el.childNodes]) { if (k.nodeType === 3) { if (k.data) text(ctx, k, line); } else if (k.nodeType === 1 && !/^(audio|video|script|style)$/.test(k.localName)) await paint(ctx, k, turns, cache, scale, line); }
  ctx.restore();
}

/** Only "shrink text on overflow" makes text smaller in PowerPoint. The library also shrinks boxes that grow with their text, and boxes with no setting. */
const asWritten = (xml) => xml.replace(/<p:sp[ >][\s\S]*?<\/p:sp>/g, (sp) => (/<p:ph[ />]/.test(sp) ? sp : sp.replace(/<a:bodyPr([^>]*?)(?:\/>|>([\s\S]*?)<\/a:bodyPr>)/, (all, at, inner = '') => {
  const grows = /<a:spAutoFit\s*(?:\/>|>\s*<\/a:spAutoFit>)/;
  if (/wrap="none"/.test(at) || (/Autofit/.test(inner)) || (!grows.test(inner) && /wrap="square"/.test(at))) return all;
  return `<a:bodyPr${at}><a:noAutofit/>${inner.replace(grows, '')}</a:bodyPr>`;
})));

/** A file, opened: how many slides will show, their size, and a way to draw one of them (counted from 0). */
window.openSlides = async (file) => {
  const bytes = await new Response(file).arrayBuffer(), deck = lib.buildPresentation(await lib.parseZipLazyMedia(bytes, LIMITS), { lazySlides: true });
  const slides = deck.slides.filter((s) => !s.hidden), cache = new Map();
  for (const s of slides) if (s.sourceXml) s.sourceXml = asWritten(s.sourceXml);
  deck.embeddedFonts = (deck.embeddedFonts || []).filter((f) => !KAI.test(f.family) || /moe/i.test(f.family));
  for (const k of [...(deck.embeddedFontFamilies || new Map()).keys()]) if (KAI.test(k) && !/moe/i.test(k)) deck.embeddedFontFamilies.delete(k);
  return {
    count: slides.length, w: deck.width, h: deck.height,
    async draw(i, long) {
      const h = lib.renderSlide(deck, slides[i], { externalMedia: 'block', embeddedFontLimits: FONTS, onNodeError: (id, e) => console.warn('slide', i + 1, e), pdfjs: false });
      try {
        const root = h.element;
        root.style.lineHeight ||= 'normal';
        root.style.setProperty('text-spacing-trim', 'space-all');              // browsers squeeze （ and ） together; PowerPoint does not, and neither can the canvas
        document.body.replaceChildren(root);
        await fonts(root); await within(h.ready, 15000); await within(document.fonts.ready, 5000);
        await wait(60);                                                        // the text is fitted once more after its fonts are in
        if (root.querySelector('canvas')) await wait(400);                     // charts are drawn a moment later
        const turns = new Map();
        for (const el of [root, ...root.querySelectorAll('*')]) if (el.style && !el.ownerSVGElement) { const cs = getComputedStyle(el); if (cs.transform !== 'none') turns.set(el, { m: new DOMMatrix(cs.transform), origin: cs.transformOrigin }); }
        for (const el of turns.keys()) el.style.transform = 'none';
        const box = root.getBoundingClientRect(), scale = long / Math.max(deck.width, deck.height), c = document.createElement('canvas');
        c.width = Math.round(deck.width * scale); c.height = Math.round(deck.height * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = 'high';
        ctx.scale(scale, scale); ctx.translate(-box.left, -box.top);
        await paint(ctx, root, turns, cache, scale);
        return c;
      } finally { h.dispose(); document.body.replaceChildren(); cache.clear(); }
    },
  };
};
window.dispatchEvent(new Event('slides-ready'));
