// Photos, PDF and PowerPoint files become pages for the board: each page one JPEG, large for direct lines and small for relayed ones.
const CMAPS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';               // only for PDF files that did not bring their own fonts
const LONG = 2200, SHORT = 1100, MOST = 1.3e6, PIECE = 90000;                  // pixels on the long side; characters of one page, and of one piece

/** Something to tell the teacher about a file. */
export class Refused extends Error {}
const kind = (f) => (/\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf' : /\.(pptx|ppsx|pptm|ppsm)$/i.test(f.name) ? 'slides' : f.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp|svg)$/i.test(f.name) ? 'photo' : '');
const title = (f) => { const n = f.name.replace(/\.[^.]+$/, '').trim(); return !n || /^(image|img|dsc|dscn|pxl|photo|p?\d+)[\s_\-()\d]*$/i.test(n) ? '' : n; };

function paint(w, h, long, draw) {
  const s = Math.min(1, long / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = 'high';
  if (draw) ctx.drawImage(draw, 0, 0, c.width, c.height);
  return c;
}
const jpeg = (c, q) => c.toDataURL('image/jpeg', q).split(',')[1] || '';
const cut = (s) => { const out = []; for (let i = 0; i < s.length; i += PIECE) out.push(s.slice(i, i + PIECE)); return out; };

/** { w, h, big: [pieces], small: [pieces] } */
function page(src, w, h) {
  let c = paint(w, h, LONG, src), big = jpeg(c, 0.84);
  for (let i = 0; big.length > MOST && i < 5; i++) { if (i) c = paint(c.width, c.height, Math.max(c.width, c.height) * 0.8, c); big = jpeg(c, 0.68); }
  const small = jpeg(paint(w, h, SHORT, src), 0.6);
  if (!big || !small) throw new Refused('這台裝置處理不了這麼大的圖片');
  return { w: c.width, h: c.height, big: cut(big), small: cut(small) };
}

async function photo(f) {
  const url = URL.createObjectURL(f), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    const w = img.naturalWidth || 1500, h = img.naturalHeight || 1000;
    return page(img, w, h);
  } catch (e) {
    if (e instanceof Refused) throw e;
    throw new Refused(/hei[cf]/i.test(f.name + f.type) ? '這個瀏覽器打不開 HEIC 照片，請先轉成 JPG，或改用 iPad、Safari 放進來' : `「${f.name}」打不開，可能不是圖片或檔案壞了`);
  } finally { URL.revokeObjectURL(url); }
}

async function* pdf(f, pick) {
  let lib;
  try { lib = await import('../vendor/pdfjs/pdf.min.mjs'); } catch (e) { throw new Refused('讀 PDF 的工具沒有載入，請確認網路或更新瀏覽器'); }
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = lib.getDocument({ data: await f.arrayBuffer(), cMapUrl: CMAPS + 'cmaps/', cMapPacked: true, standardFontDataUrl: CMAPS + 'standard_fonts/', isEvalSupported: false });
  try {
    let doc;
    try { doc = await task.promise; } catch (e) { throw new Refused(e && e.name === 'PasswordException' ? `「${f.name}」有密碼，請先另存成沒有密碼的 PDF` : `「${f.name}」打不開，檔案可能壞了`); }
    const [from, to] = await pick(doc.numPages);
    for (let n = from; n <= to; n++) {
      const p = await doc.getPage(n), one = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: LONG / Math.max(one.width, one.height) });
      const c = paint(viewport.width, viewport.height, LONG);
      await p.render({ canvasContext: c.getContext('2d'), viewport }).promise;
      p.cleanup();
      yield { ...page(c, c.width, c.height), i: n - from + 1, of: to - from + 1 };
      c.width = c.height = 0;                                                  // tablets have little room for pictures
    }
  } finally { task.destroy(); }
}

/** PowerPoint: drawn in a hidden page of its own, see js/slides.js. */
async function* slides(f, pick) {
  const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Refused(`「${f.name}」有密碼，請先另存成沒有密碼的檔案`);
  const frame = document.createElement('iframe');
  Object.assign(frame, { src: 'slides.html?v=4', title: '投影片', tabIndex: -1 }); frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', width: '1600px', height: '1200px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
  try {
    await new Promise((ok) => { frame.onload = ok; setTimeout(ok, 60000); document.body.append(frame); });
    const open = frame.contentWindow && frame.contentWindow.openSlides;
    if (!open) throw new Refused('讀 PowerPoint 的工具沒有載入，請確認網路或更新瀏覽器');
    let deck;
    try { deck = await open(f); if (!deck.count) throw new Error('no slides'); } catch (e) { console.error(e); throw new Refused(`「${f.name}」打不開，檔案可能壞了。可以先另存成 PDF 再放進來`); }
    const [from, to] = await pick(deck.count);
    for (let n = from; n <= to; n++) {
      const at = { i: n - from + 1, of: to - from + 1, n };
      let p = null;
      try { const c = await deck.draw(n - 1, LONG); p = page(c, c.width, c.height); c.width = c.height = 0; } catch (e) { console.error(e); }
      yield p ? { ...p, ...at } : { ...at, lost: true };
    }
  } finally { frame.remove(); }
}

/** What was chosen, as sets of pages: every PDF or PowerPoint file is a set of its own, photos put in together are one.
 *  pages(pick): pick(how many there are) answers [first, last], counted from 1. */
export function sets(files) {
  const all = [...files], photos = all.filter((f) => kind(f) === 'photo'), out = [];
  if (photos.length) out.push({ name: (photos.length === 1 && title(photos[0])) || '照片', async* pages() { for (let i = 0; i < photos.length; i++) yield { ...await photo(photos[i]), i: i + 1, of: photos.length }; } });
  for (const f of all) { const k = kind(f); if (k === 'pdf' || k === 'slides') out.push({ name: title(f) || (k === 'pdf' ? 'PDF' : '投影片'), pages: (pick) => (k === 'pdf' ? pdf : slides)(f, pick) }); }
  return { sets: out, others: all.filter((f) => !kind(f)).map((f) => f.name) };
}
