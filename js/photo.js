// Photos and PDF files become pages for the board: each page one JPEG, large for direct lines and small for relayed ones.
const CMAPS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';               // only for PDF files that did not bring their own fonts
const LONG = 2200, SHORT = 1100, MOST = 1.3e6, PIECE = 90000;                  // pixels on the long side; characters of one page, and of one piece
const PDF_PAGES = 60;

/** Something to tell the teacher about a file. */
export class Refused extends Error {}
const kind = (f) => (/\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf' : f.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp|svg)$/i.test(f.name) ? 'photo' : '');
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

async function* pdf(f) {
  let lib;
  try { lib = await import('../vendor/pdfjs/pdf.min.mjs'); } catch (e) { throw new Refused('讀 PDF 的工具沒有載入，請確認網路或更新瀏覽器'); }
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = lib.getDocument({ data: await f.arrayBuffer(), cMapUrl: CMAPS + 'cmaps/', cMapPacked: true, standardFontDataUrl: CMAPS + 'standard_fonts/', isEvalSupported: false });
  try {
    let doc;
    try { doc = await task.promise; } catch (e) { throw new Refused(e && e.name === 'PasswordException' ? `「${f.name}」有密碼，請先另存成沒有密碼的 PDF` : `「${f.name}」打不開，檔案可能壞了`); }
    const of = Math.min(doc.numPages, PDF_PAGES);
    for (let i = 1; i <= of; i++) {
      const p = await doc.getPage(i), one = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: LONG / Math.max(one.width, one.height) });
      const c = paint(viewport.width, viewport.height, LONG);
      await p.render({ canvasContext: c.getContext('2d'), viewport }).promise;
      p.cleanup();
      yield { ...page(c, c.width, c.height), i, of, left: doc.numPages - of };
      c.width = c.height = 0;                                                  // tablets have little room for pictures
    }
  } finally { task.destroy(); }
}

/** What was chosen, as sets of pages: every PDF is a set of its own, photos put in together are one. */
export function sets(files) {
  const all = [...files], photos = all.filter((f) => kind(f) === 'photo'), out = [];
  if (photos.length) out.push({ name: (photos.length === 1 && title(photos[0])) || '照片', async* pages() { for (let i = 0; i < photos.length; i++) yield { ...await photo(photos[i]), i: i + 1, of: photos.length, left: 0 }; } });
  for (const f of all) if (kind(f) === 'pdf') out.push({ name: title(f) || 'PDF', pages: () => pdf(f) });
  return { sets: out, others: all.filter((f) => !kind(f)).map((f) => f.name) };
}
