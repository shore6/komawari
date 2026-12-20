/* ================= utilities ================= */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rad = d => d * Math.PI / 180;
const TAU = Math.PI * 2;
let idSeq = 0;
const uid = p => p + (Date.now() % 1e9).toString(36) + (idSeq++).toString(36) + Math.random().toString(36).slice(2, 5);
const round = (v, k = 1) => Math.round(v * k) / k;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const newSeed = () => (Math.random() * 2147483646 + 1) | 0;
const clone = o => JSON.parse(JSON.stringify(o));
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ================= geometry ================= */
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  mul: (a, s) => [a[0] * s, a[1] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1],
  cross: (a, b) => a[0] * b[1] - a[1] * b[0],
  len: a => Math.hypot(a[0], a[1]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  norm: a => { const l = Math.hypot(a[0], a[1]); return l > 1e-12 ? [a[0] / l, a[1] / l] : [0, 0]; },
  rot: (a, r) => { const c = Math.cos(r), s = Math.sin(r); return [a[0] * c - a[1] * s, a[0] * s + a[1] * c]; },
};
function polyArea(pts) { let s = 0; for (let i = 0, n = pts.length; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
function polyBBox(pts) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of pts) { if (p[0] < x1) x1 = p[0]; if (p[0] > x2) x2 = p[0]; if (p[1] < y1) y1 = p[1]; if (p[1] > y2) y2 = p[1]; }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, x1, y1, x2, y2, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
}
function polyCentroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n], f = p[0] * q[1] - q[0] * p[1]; a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f; }
  if (Math.abs(a) < 1e-9) { const b = polyBBox(pts); return [b.cx, b.cy]; }
  return [cx / (3 * a), cy / (3 * a)];
}
function pointInPoly(p, pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
}
function clipHalf(pts, n, c) {
  const out = [], m = pts.length;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % m], da = V.dot(n, a) - c, db = V.dot(n, b) - c;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function cleanPoly(pts) {
  const out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || V.dist(p, q) > 0.01) out.push([p[0], p[1]]); }
  while (out.length > 1 && V.dist(out[0], out[out.length - 1]) <= 0.01) out.pop();
  let i = 0;
  while (out.length > 3 && i < out.length) {
    const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
    const ab = V.sub(b, a), bc = V.sub(c, b), l = V.len(ab) * V.len(bc);
    if (l < 1e-9 || Math.abs(V.cross(ab, bc)) / l < 1e-4) { out.splice(i, 1); i = Math.max(0, i - 1); } else i++;
  }
  return out;
}
function splitPoly(pts, P, d, gap) {
  const n = [-d[1], d[0]], c = V.dot(n, P);
  if (!n[0] && !n[1]) return null;
  const A = cleanPoly(clipHalf(pts, n, c + gap / 2));
  const B = cleanPoly(clipHalf(pts, [-n[0], -n[1]], -(c - gap / 2)));
  if (A.length < 3 || B.length < 3) return null;
  const tot = Math.abs(polyArea(pts)), aa = Math.abs(polyArea(A)), ab = Math.abs(polyArea(B)), min = Math.max(400, tot * 0.012);
  if (aa < min || ab < min) return null;
  return [A, B];
}
function segIntersect(p1, p2, p3, p4) {
  const d1 = V.sub(p2, p1), d2 = V.sub(p4, p3), den = V.cross(d1, d2);
  if (Math.abs(den) < 1e-12) return false;
  const w = V.sub(p3, p1), t = V.cross(w, d2) / den, u = V.cross(w, d1) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
function segTouchesPoly(a, b, pts) {
  if (pointInPoly(a, pts) || pointInPoly(b, pts)) return true;
  for (let i = 0; i < pts.length; i++) if (segIntersect(a, b, pts[i], pts[(i + 1) % pts.length])) return true;
  return false;
}
function lineIntersect(p, r, q, s) { const den = V.cross(r, s); if (Math.abs(den) < 1e-9) return null; const t = V.cross(V.sub(q, p), s) / den; return [p[0] + r[0] * t, p[1] + r[1] * t]; }
function distToSeg(p, a, b) { const ab = V.sub(b, a), t = clamp(V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1), 0, 1); return V.dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]); }
/* Paths are Path2D for canvases; while an SVG is being drawn (renderPageSVG) they are
   SvgPath, which keeps its commands as SVG path data. */
let recordPaths = false;
const newPath = () => (recordPaths ? new SvgPath() : new Path2D());
function polyPath(pts) { const p = newPath(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); return p; }
function validPoly(pts, ref) {
  const a = polyArea(pts);
  if (Math.abs(a) < 400 || (ref && Math.sign(a) !== Math.sign(polyArea(ref)))) return false;
  const n = pts.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segIntersect(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return false;
  }
  return true;
}
function rrect(p, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r);
  p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
  p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
  p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r); p.closePath();
}

/* ================= model ================= */
const PRESETS = [
  { id: 'B5', name: 'B5（182×257mm・マンガ単行本）', w: 1820, h: 2570, mm: [182, 257] },
  { id: 'A5', name: 'A5（148×210mm）', w: 1480, h: 2100, mm: [148, 210] },
  { id: 'A4', name: 'A4（210×297mm）', w: 2100, h: 2970, mm: [210, 297] },
  { id: 'B4', name: 'B4（257×364mm）', w: 2570, h: 3640, mm: [257, 364] },
  { id: 'SQ', name: '正方形 1:1', w: 2000, h: 2000 },
  { id: 'P45', name: 'SNS縦長 4:5', w: 2000, h: 2500 },
  { id: 'P916', name: 'スマホ縦 9:16', w: 1440, h: 2560 },
  { id: 'L169', name: '横長 16:9', w: 2560, h: 1440 },
  { id: 'custom', name: 'カスタム', w: 0, h: 0 },
];
let project = null;
const U = () => Math.min(project.page.w, project.page.h) / 100;
function defaultLayout(w, h) {
  const u = Math.min(w, h) / 100;
  return { mt: Math.round(7 * u), mb: Math.round(7 * u), ml: Math.round(7.5 * u), mr: Math.round(7.5 * u), gx: Math.round(1.5 * u), gy: Math.round(3.2 * u), bw: Math.max(1, Math.round(0.34 * u * 2) / 2), bc: '#111111', dir: 'rtl' };
}
function newProject(presetId, name, custom) {
  const pr = PRESETS.find(p => p.id === presetId && p.w) || PRESETS[0];
  const w = custom ? custom.w : pr.w, h = custom ? custom.h : pr.h;
  return { app: 'komawari', version: 1, name: name || '無題のマンガ', page: { w, h, preset: custom ? 'custom' : pr.id, mm: custom ? null : (pr.mm || null) }, layout: defaultLayout(w, h), pages: [], assets: {}, fonts: [] };
}
function newPage() { return { id: uid('pg'), bg: '#ffffff', tpl: null, panels: [], items: [] }; }
function innerFrame() { const { w, h } = project.page, L = project.layout; return { x: L.ml, y: L.mt, w: Math.max(10, w - L.ml - L.mr), h: Math.max(10, h - L.mt - L.mb) }; }
const rectPts = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
function newPanel(pts) { return { id: uid('pn'), pts, fill: '#ffffff', bw: null, bc: null, img: null }; }
function newPanelImage(assetId) { return { asset: assetId, cx: 0, cy: 0, s: 1, rot: 0, fx: false, fy: false, gray: false, bright: 100, contrast: 100, mode: 'normal', thr: 128, dot: Math.max(3, Math.round(U() * 0.6)) }; }
function baseItem(type, x, y, w, h) { return { id: uid('it'), type, x, y, w, h, rot: 0, clip: null, opacity: 1, hidden: false, locked: false }; }
function makeBubble(x, y, o = {}) {
  const u = U();
  const it = Object.assign(baseItem('bubble', x, y, 22 * u, 30 * u), {
    shape: 'ellipse', text: 'セリフ', font: 'antique', size: Math.round(2.1 * u), bold: false, vertical: true, lh: 1.45, ls: 0, align: 'auto', color: '#111111',
    fill: '#ffffff', stroke: '#111111', sw: Math.max(1, Math.round(0.22 * u * 2) / 2), dash: false, autoFit: true, seed: newSeed(),
    tail: null,
  }, o);
  if (it.autoFit) fitBubble(it);
  it.tail = Object.assign({ on: true, style: 'straight', x: round(it.w * 0.16, 10), y: round(it.h / 2 + 6 * u, 10), w: 0.24, bend: 0.35 }, o.tail || {});
  return it;
}
function makeText(x, y, o = {}) {
  const u = U();
  return Object.assign(baseItem('text', x, y, 0, 0), { text: 'テキスト', font: 'gothic', size: Math.round(2.2 * u), bold: true, vertical: true, lh: 1.4, ls: 0, align: 'auto', color: '#111111', sc: '#ffffff', sw: 0, sc2: '#111111', sw2: 0, bg: '' }, o);
}
function makeSfx(x, y, o = {}) {
  const u = U();
  return makeText(x, y, Object.assign({ text: 'ドンッ', font: 'dela', size: Math.round(8 * u), bold: false, sw: round(0.6 * u, 10), sw2: round(0.26 * u, 10), rot: -8, ls: -0.04 }, o));
}
function makeEffect(kind, box, clip, o = {}) {
  const u = U();
  const it = Object.assign(baseItem('effect', box.cx, box.cy, box.w, box.h), { kind, clip: clip || null, color: '#111111', seed: newSeed() });
  if (kind === 'focus') Object.assign(it, { fx: 0, fy: 0, ir: 0.42, count: 170, thick: round(0.6 * u, 10), jitter: 0.35, bg: '' });
  else if (kind === 'speed') Object.assign(it, { count: 90, thick: round(0.45 * u, 10), lmin: 0.35, lmax: 1, taper: 'one', gapc: 0, bg: '' });
  else if (kind === 'flash') Object.assign(it, { count: 96, ir: 0.4, thick: round(1.1 * u, 10), lmin: 0.45, fill: '#ffffff', sw: round(Math.max(1, 0.16 * u), 10) });
  else if (kind === 'tone') Object.assign(it, { shape: 'rect', pattern: 'dots', pitch: Math.max(3, Math.round(0.8 * u)), dens: 0.25, d2: 0, angle: 45, gang: 90 });
  return Object.assign(it, o);
}
function makeImageItem(assetId, x, y, maxSide) {
  const a = project.assets[assetId], s = Math.min(maxSide / a.w, maxSide / a.h);
  return Object.assign(baseItem('image', x, y, a.w * s, a.h * s), { asset: assetId, keep: true, crop: null, fx: false, fy: false, gray: false, bright: 100, contrast: 100, mode: 'normal', thr: 128, dot: Math.max(3, Math.round(U() * 0.6)) });
}
/* Ids of the images used on the pages (panel images and free images). */
function usedAssetIds() {
  const s = new Set();
  for (const pg of project.pages) { for (const pn of pg.panels) if (pn.img) s.add(pn.img.asset); for (const it of pg.items) if (it.type === 'image') s.add(it.asset); }
  return s;
}
/* Delete every image in the library that no page uses; returns the deleted ids. */
function removeUnusedAssets() {
  const used = usedAssetIds(), ids = Object.keys(project.assets).filter(id => !used.has(id));
  for (const id of ids) delete project.assets[id];
  return ids;
}
/* Trimming of a free image: crop is { x, y, w, h } as fractions (0-1) of the original image,
   or null for the whole image. The item's box (w, h) always shows exactly the cropped part. */
const MIN_CROP = 0.01;
function normCrop(c) {
  if (!c || typeof c !== 'object') return null;
  let x = +c.x, y = +c.y, w = +c.w, h = +c.h;
  if (![x, y, w, h].every(Number.isFinite)) return null;
  x = clamp(x, 0, 1 - MIN_CROP); y = clamp(y, 0, 1 - MIN_CROP);
  w = clamp(w, MIN_CROP, 1 - x); h = clamp(h, MIN_CROP, 1 - y);
  if (x < 1e-6 && y < 1e-6 && w > 1 - 1e-6 && h > 1 - 1e-6) return null;
  return { x: round(x, 1e5), y: round(y, 1e5), w: round(w, 1e5), h: round(h, 1e5) };
}
const cropOf = it => it.crop || { x: 0, y: 0, w: 1, h: 1 };
/* width / height of the visible (cropped) part, in the image's own pixels */
function cropAspect(it) { const a = project.assets[it.asset], c = cropOf(it); return a ? (a.w * c.w) / (a.h * c.h) : it.w / Math.max(1e-6, it.h); }
/* the crop as seen on the page (flips mirror it), and back: both are the same mapping */
function cropView(c, fx, fy) { return { x: fx ? 1 - c.x - c.w : c.x, y: fy ? 1 - c.y - c.h : c.y, w: c.w, h: c.h }; }
/* the whole (uncropped) image in the item's local coordinates */
function cropFrame(it) {
  const v = cropView(cropOf(it), it.fx, it.fy), W = it.w / v.w, H = it.h / v.h;
  return { x1: -it.w / 2 - v.x * W, y1: -it.h / 2 - v.y * H, w: W, h: H };
}
/* Set a new crop while keeping the image where it is on the page: the box shrinks or grows around it. */
function setCrop(it, crop) {
  const F = cropFrame(it), r = rad(it.rot || 0), c = normCrop(crop) || { x: 0, y: 0, w: 1, h: 1 }, v = cropView(c, it.fx, it.fy);
  const w = F.w * v.w, h = F.h * v.h, lc = [F.x1 + F.w * v.x + w / 2, F.y1 + F.h * v.y + h / 2], p = V.add([it.x, it.y], V.rot(lc, r));
  it.x = p[0]; it.y = p[1]; it.w = Math.max(1, w); it.h = Math.max(1, h); it.crop = normCrop(c);
  return it;
}
/* the largest crop of the given aspect (width / height in page terms) centred on the current crop */
function cropToAspect(it, ar) {
  const a = project.assets[it.asset];
  if (!a || !(ar > 0)) return it;
  const c = cropOf(it), F = cropFrame(it);
  // on the page the crop's aspect is (w * F.w) / (h * F.h)
  let w = 1, h = F.w / (F.h * ar);
  if (h > 1) { h = 1; w = ar * F.h / F.w; }
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  return setCrop(it, { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h });
}
function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = +raw.x || 0, y = +raw.y || 0;
  let base;
  if (raw.type === 'bubble') base = makeBubble(x, y, { autoFit: false });
  else if (raw.type === 'text') base = makeText(x, y);
  else if (raw.type === 'effect') { if (!['focus', 'speed', 'flash', 'tone'].includes(raw.kind)) return null; base = makeEffect(raw.kind, { cx: x, cy: y, w: 100, h: 100 }, null); }
  else if (raw.type === 'image') base = Object.assign(baseItem('image', x, y, 100, 100), { asset: null, keep: true, crop: null, fx: false, fy: false, gray: false, bright: 100, contrast: 100, mode: 'normal', thr: 128, dot: 12 });
  else if (raw.type === 'shape') base = makeShape(isShapeKind(raw.shape) ? raw.shape : 'rect', x, y);
  else return null;
  const def = Object.assign({}, base), out = Object.assign(base, raw);
  if (raw.type === 'bubble') out.tail = Object.assign({ on: true, style: 'straight', x: 0, y: 0, w: 0.24, bend: 0.35 }, raw.tail || {});
  if ('text' in def && typeof out.text !== 'string') out.text = String(out.text ?? '');
  for (const k of ['x', 'y', 'w', 'h', 'rot', 'opacity']) if (typeof out[k] !== 'number' || !isFinite(out[k])) out[k] = def[k];
  if (out.type === 'shape' && !normalizeShape(out, def)) return null;
  if (out.type === 'image') out.crop = normCrop(out.crop);
  if (!out.id) out.id = uid('it');
  return out;
}
function normalizeProject(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.pages) || !o.page || !(o.page.w > 0) || !(o.page.h > 0)) return null;
  const P = { app: 'komawari', version: 1, name: typeof o.name === 'string' ? o.name : '無題のマンガ', page: { w: clamp(+o.page.w, 100, 30000), h: clamp(+o.page.h, 100, 30000), preset: String(o.page.preset || 'custom'), mm: Array.isArray(o.page.mm) ? o.page.mm.map(Number) : null }, layout: null, pages: [], assets: {}, fonts: [] };
  project = P;
  P.layout = Object.assign(defaultLayout(P.page.w, P.page.h), o.layout && typeof o.layout === 'object' ? o.layout : {});
  for (const [id, a] of Object.entries(o.assets || {})) if (a && typeof a.src === 'string' && /^data:image\//.test(a.src) && a.w > 0 && a.h > 0) P.assets[id] = { id, name: String(a.name || '画像'), src: a.src, w: +a.w, h: +a.h };
  for (const f of (Array.isArray(o.fonts) ? o.fonts : [])) if (f && typeof f.name === 'string' && typeof f.src === 'string' && /^data:/.test(f.src)) P.fonts.push({ name: f.name, src: f.src });
  for (const pg of o.pages) {
    if (!pg || typeof pg !== 'object') continue;
    const page = { id: typeof pg.id === 'string' ? pg.id : uid('pg'), bg: typeof pg.bg === 'string' ? pg.bg : '#ffffff', tpl: typeof pg.tpl === 'number' ? pg.tpl : null, panels: [], items: [] };
    for (const pn of (Array.isArray(pg.panels) ? pg.panels : [])) {
      if (!pn || !Array.isArray(pn.pts) || pn.pts.length < 3) continue;
      const pts = pn.pts.map(q => [+q[0] || 0, +q[1] || 0]);
      const np = Object.assign(newPanel(pts), pn, { pts });
      if (np.img) np.img = P.assets[np.img.asset] ? Object.assign(newPanelImage(np.img.asset), np.img) : null;
      page.panels.push(np);
    }
    for (const it of (Array.isArray(pg.items) ? pg.items : [])) { const n = normalizeItem(it); if (!n || (n.type === 'image' && !P.assets[n.asset])) continue; page.items.push(n); }
    P.pages.push(page);
  }
  if (!P.pages.length) P.pages.push(newPage());
  return P;
}

/* ================= templates & panel cutting ================= */
const TEMPLATES = [
  { name: '1コマ', alias: 'single', cuts: [] },
  { name: '2段', alias: '2-tier', cuts: [[0, .5, 1, .5]] },
  { name: '3段', alias: '3-tier', cuts: [[0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 2 / 3]] },
  { name: '4コマ', alias: '4koma', cuts: [[0, .25, 1, .25], [0, .5, 1, .5], [0, .75, 1, .75]] },
  { name: '田の字', alias: 'grid-2x2', cuts: [[.5, 0, .5, 1], [0, .5, 1, .5]] },
  { name: '4コマ×2列', alias: '4koma-2col', cuts: [[.5, 0, .5, 1], [0, .25, 1, .25], [0, .5, 1, .5], [0, .75, 1, .75]] },
  { name: '基本5コマ', alias: 'basic-5', cuts: [[0, .3, 1, .3], [0, .64, 1, .64], [.42, .06, .42, .24], [.62, .72, .62, .94]] },
  { name: '基本6コマ', alias: 'basic-6', cuts: [[0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 2 / 3], [.55, .06, .55, .27], [.4, .4, .4, .6], [.6, .73, .6, .94]] },
  { name: '3段 中割り', alias: '3-tier-mid-split', cuts: [[0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 2 / 3], [.5, .4, .5, .6]] },
  { name: '上2＋大ゴマ', alias: '2-over-big', cuts: [[0, .36, 1, .36], [.5, .06, .5, .3]] },
  { name: '大ゴマ＋下2', alias: 'big-over-2', cuts: [[0, .64, 1, .64], [.5, .7, .5, .94]] },
  { name: '縦1＋2', alias: 'tall-1-plus-2', cuts: [[.45, 0, .45, 1], [.7, .5, .9, .5]] },
  { name: '縦3列', alias: '3-columns', cuts: [[1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 2 / 3, 1]] },
  { name: '斜め3段', alias: 'diagonal-3', cuts: [[0, .37, 1, .29], [0, .63, 1, .71]] },
  { name: '斜め5コマ', alias: 'diagonal-5', cuts: [[0, .35, 1, .28], [0, .65, 1, .72], [.58, .06, .5, .24], [.46, .42, .54, .58], [.38, .8, .45, .94]] },
  { name: 'アクション', alias: 'action', cuts: [[0, .45, 1, .25], [.62, .05, .56, .2], [0, .7, 1, .8], [.34, .84, .42, .96]] },
];
function gapFor(d) { const L = project.layout; return Math.abs(d[0]) >= Math.abs(d[1]) ? L.gy : L.gx; }
function splitPanelObj(pn, P, d, gap) {
  const r = splitPoly(pn.pts, P, d, gap);
  if (!r) return null;
  const [A, B] = r, a = Object.assign(clone(pn), { id: uid('pn'), pts: A }), b = Object.assign(clone(pn), { id: uid('pn'), pts: B });
  if (pn.img) { if (Math.abs(polyArea(A)) >= Math.abs(polyArea(B))) b.img = null; else a.img = null; }
  return [a, b];
}
function cutPanelList(panels, a, b) {
  if (V.dist(a, b) < 1e-6) return { panels, count: 0 };
  const d = V.norm(V.sub(b, a)), gap = gapFor(d), out = [];
  let count = 0;
  for (const pn of panels) {
    if (segTouchesPoly(a, b, pn.pts)) { const r = splitPanelObj(pn, a, d, gap); if (r) { out.push(...r); count++; continue; } }
    out.push(pn);
  }
  return { panels: out, count };
}
function cutsPanels(cuts) {
  const F = innerFrame();
  let panels = [newPanel(rectPts(F.x, F.y, F.w, F.h))];
  for (const c of cuts) panels = cutPanelList(panels, [F.x + c[0] * F.w, F.y + c[1] * F.h], [F.x + c[2] * F.w, F.y + c[3] * F.h]).panels;
  return panels;
}
function templatePanels(idx) { return cutsPanels(TEMPLATES[idx].cuts); }
/* rows: [[colWeights...], ...] or [{h, cols}], columns listed in reading order. Returns knife cuts in frame units. */
function rowsToCuts(rows, dir) {
  const R = rows.map(r => Array.isArray(r) ? { h: 1, cols: r } : { h: +(r.h ?? r.height ?? 1) || 1, cols: r.cols || r.columns || [1] });
  const total = R.reduce((a, r) => a + r.h, 0), cuts = [];
  let y = 0;
  const bands = R.map(r => { const y0 = y / total; y += r.h; return [y0, y / total]; });
  bands.forEach(([y0], i) => { if (i) cuts.push([0, y0, 1, y0]); });
  R.forEach((r, i) => {
    const [y0, y1] = bands[i], cols = r.cols.map(c => Math.max(0.01, +c || 1)), tw = cols.reduce((a, c) => a + c, 0);
    let acc = 0;
    for (let k = 0; k < cols.length - 1; k++) { acc += cols[k]; const t = acc / tw, x = dir === 'ltr' ? t : 1 - t; cuts.push([x, y0 + (y1 - y0) * 0.3, x, y0 + (y1 - y0) * 0.7]); }
  });
  return cuts;
}
/* Replace a page's panels; images move over in reading order, effects follow their panel. */
function applyPanels(page, panels) {
  const olds = readingOrder(page.panels), news = readingOrder(panels);
  let k = 0;
  for (const op of olds) { if (!op.img) continue; const np = news[k++]; if (!np) break; np.img = op.img; fitImage(np, 'cover'); }
  const oldIdx = new Map(olds.map((p, i) => [p.id, i]));
  const bw = project.layout.bw;
  for (const it of page.items) {
    if (!it.clip) continue;
    const i = oldIdx.get(it.clip), np = i != null ? news[i] : null;
    if (!np) { it.clip = null; continue; }
    const ob = polyBBox(olds[i].pts), nb = polyBBox(np.pts);
    if (it.type === 'effect' && Math.abs(it.w - ob.w) < ob.w * 0.12 + bw * 3 && Math.abs(it.h - ob.h) < ob.h * 0.12 + bw * 3) { it.x = nb.cx; it.y = nb.cy; it.w = nb.w + bw * 2; it.h = nb.h + bw * 2; }
    it.clip = np.id;
  }
  page.panels = panels;
}
function applyTemplate(page, idx) { applyPanels(page, templatePanels(idx)); page.tpl = idx; }
function readingOrder(panels, dir) {
  dir = dir || project.layout.dir;
  const arr = panels.map(p => ({ p, b: polyBBox(p.pts), c: polyCentroid(p.pts) }));
  arr.sort((u, v) => u.b.y1 - v.b.y1);
  const rows = [];
  for (const it of arr) {
    const row = rows.find(r => Math.min(r.y2, it.b.y2) - Math.max(r.y1, it.b.y1) > 0.5 * Math.min(it.b.h, r.y2 - r.y1));
    if (row) { row.items.push(it); row.y1 = Math.min(row.y1, it.b.y1); row.y2 = Math.max(row.y2, it.b.y2); }
    else rows.push({ y1: it.b.y1, y2: it.b.y2, items: [it] });
  }
  rows.sort((a, b) => a.y1 - b.y1);
  const out = [];
  for (const r of rows) {
    r.items.sort((u, v) => {
      const ox = Math.min(u.b.x2, v.b.x2) - Math.max(u.b.x1, v.b.x1);
      if (ox > 0.5 * Math.min(u.b.w, v.b.w)) return u.c[1] - v.c[1];
      return dir === 'ltr' ? u.c[0] - v.c[0] : v.c[0] - u.c[0];
    });
    out.push(...r.items.map(i => i.p));
  }
  return out;
}
function panelAtPoint(page, p) { for (let i = page.panels.length - 1; i >= 0; i--) if (pointInPoly(p, page.panels[i].pts)) return page.panels[i]; return null; }
function reclip(page) {
  const ids = new Set(page.panels.map(p => p.id));
  for (const it of page.items) {
    if (!it.clip || ids.has(it.clip)) continue;
    let pn = panelAtPoint(page, [it.x, it.y]);
    if (!pn && page.panels.length) { let best = Infinity; for (const q of page.panels) { const d = V.dist(polyCentroid(q.pts), [it.x, it.y]); if (d < best) { best = d; pn = q; } } }
    it.clip = pn ? pn.id : null;
  }
}
/* Change the paper size of every page, scaling panels, images and items to match. */
function resizeProject(w, h, preset) {
  w = clamp(Math.round(w), 200, 20000); h = clamp(Math.round(h), 200, 20000);
  const W = project.page.w, H = project.page.h, pr = PRESETS.find(p => p.id === preset && p.w === w && p.h === h);
  if (w !== W || h !== H) {
    const sx = w / W, sy = h / H, sm = Math.sqrt(sx * sy);
    for (const pg of project.pages) {
      for (const pn of pg.panels) { pn.pts = pn.pts.map(q => [q[0] * sx, q[1] * sy]); if (pn.img) { pn.img.cx *= sx; pn.img.cy *= sy; pn.img.s *= sm; pn.img.dot *= sm; } if (pn.bw) pn.bw *= sm; }
      for (const it of pg.items) {
        it.x *= sx; it.y *= sy;
        if (it.type === 'text') { it.size *= sm; it.sw *= sm; it.sw2 *= sm; }
        else if (it.type === 'bubble') { it.w *= sm; it.h *= sm; it.size *= sm; it.sw *= sm; it.tail.x *= sm; it.tail.y *= sm; }
        else { it.w *= sx; it.h *= sy; for (const k of ['thick', 'pitch', 'sw', 'dot', 'radius']) if (typeof it[k] === 'number') it[k] *= sm; }
      }
    }
    const L = project.layout;
    L.ml = round(L.ml * sx, 10); L.mr = round(L.mr * sx, 10); L.mt = round(L.mt * sy, 10); L.mb = round(L.mb * sy, 10); L.gx = round(L.gx * sx, 10); L.gy = round(L.gy * sy, 10); L.bw = round(L.bw * sm, 10);
  }
  project.page = { w, h, preset: pr ? pr.id : 'custom', mm: pr ? (pr.mm || null) : null };
  layoutCache.clear();
  return project.page;
}
function coverScale(pn, a) { const b = polyBBox(pn.pts); return Math.max(b.w / a.w, b.h / a.h); }
function fitImage(pn, mode) {
  const im = pn.img, a = im && project.assets[im.asset];
  if (!a) return;
  const b = polyBBox(pn.pts);
  im.s = mode === 'contain' ? Math.min(b.w / a.w, b.h / a.h) : Math.max(b.w / a.w, b.h / a.h);
  im.cx = b.cx; im.cy = b.cy; im.rot = 0;
}

/* ================= fonts ================= */
const FB = ', "Zen Kaku Gothic New", "Noto Sans CJK JP", sans-serif';
const FONTS = [
  { id: 'antique', name: 'アンチック風（かな明朝＋漢字ゴシック）', css: '"KW Antique", "Zen Antique"' + FB },
  { id: 'gothic', name: 'ゴシック', css: '"Yu Gothic", YuGothic, "Hiragino Sans", "Hiragino Kaku Gothic ProN", Meiryo' + FB, normal: 500 },
  { id: 'mincho', name: '明朝', css: '"Yu Mincho", YuMincho, "Hiragino Mincho ProN", "Zen Antique", "Noto Serif CJK JP", serif', normal: 500 },
  { id: 'maru', name: '丸ゴシック（Zen Maru Gothic）', web: 'Zen+Maru+Gothic:wght@500;900', css: '"Zen Maru Gothic"' + FB, normal: 500, bold: 900 },
  { id: 'ud', name: '教科書体（UDデジタル）', css: '"UD Digi Kyokasho NK-R", "UD Digi Kyokasho N-R", "UD デジタル 教科書体 NK-R", "Klee One"' + FB },
  { id: 'klee', name: 'Klee One（えんぴつ手書き）', web: 'Klee+One:wght@400;600', css: '"Klee One"' + FB, bold: 600 },
  { id: 'yusei', name: 'Yusei Magic（マーカー）', web: 'Yusei+Magic', css: '"Yusei Magic"' + FB },
  { id: 'kurenaido', name: 'Zen Kurenaido（筆ペン）', web: 'Zen+Kurenaido', css: '"Zen Kurenaido"' + FB },
  { id: 'hachi', name: 'はちまるポップ', web: 'Hachi+Maru+Pop', css: '"Hachi Maru Pop"' + FB },
  { id: 'kaisei', name: 'Kaisei Decol（装飾明朝）', web: 'Kaisei+Decol:wght@400;700', css: '"Kaisei Decol"' + FB },
  { id: 'dela', name: 'Dela Gothic One（極太・効果音）', css: '"Dela Gothic One"' + FB },
  { id: 'reggae', name: 'Reggae One（効果音）', web: 'Reggae+One', css: '"Reggae One"' + FB },
  { id: 'rocknroll', name: 'RocknRoll One', web: 'RocknRoll+One', css: '"RocknRoll One"' + FB },
  { id: 'rampart', name: 'Rampart One（立体）', web: 'Rampart+One', css: '"Rampart One"' + FB },
  { id: 'potta', name: 'Potta One（筆文字）', web: 'Potta+One', css: '"Potta One"' + FB },
  { id: 'yuji', name: 'Yuji Syuku（毛筆）', web: 'Yuji+Syuku', css: '"Yuji Syuku"' + FB },
  { id: 'mochiy', name: 'Mochiy Pop One（ポップ）', web: 'Mochiy+Pop+One', css: '"Mochiy Pop One"' + FB },
  { id: 'dot', name: 'DotGothic16（ドット）', web: 'DotGothic16', css: '"DotGothic16"' + FB },
];
const FONT_MAP = Object.fromEntries(FONTS.map(f => [f.id, f]));
function fontSpec(id) {
  if (FONT_MAP[id]) return FONT_MAP[id];
  if (typeof id === 'string' && id.startsWith('custom:')) { const n = id.slice(7).replace(/["\\;{}]/g, ''); return { id, css: '"' + n + '"' + FB }; }
  return FONT_MAP.antique;
}
function fontString(it, size) { const f = fontSpec(it.font); const w = it.bold ? (f.bold || 700) : (f.normal || 400); return w + ' ' + Math.max(0.5, size ?? it.size) + 'px ' + f.css; }
function refitAllBubbles() { if (!project) return; for (const pg of project.pages) for (const it of pg.items) if (it.type === 'bubble' && it.autoFit) fitBubble(it); }

/* ================= text layout (縦書き対応) ================= */
const mctx = PLATFORM.createCanvas(8, 8).getContext('2d');
const ROT_CH = new Set([...'ー－—―‐-–～〜~…‥()（）「」『』【】〔〕［］[]｛｝{}〈〉《》＜＞<>＝=：:；;']);
const PUNCT_CH = new Set([...'、。，．,.']);
const SMALL_CH = new Set([...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ']);
const layoutCache = new Map();
/* Per-glyph fonts: where a platform cannot mix faces with @font-face unicode-range
   (Node), PLATFORM.splitFont(it) returns [kanaFace, otherFace] for the アンチック style. */
const KANA_RE = /[\u3000-\u303F\u3041-\u30FF\uFF01\uFF1F\uFF5E]/;
function glyphFont(it, size) {
  const sp = PLATFORM.splitFont && PLATFORM.splitFont(it);
  if (!sp) return null;
  const a = sp[0].w + ' ' + size + 'px ' + sp[0].css, b = sp[1].w + ' ' + size + 'px ' + sp[1].css;
  return ch => KANA_RE.test(ch) ? a : b;
}
function vTokens(line) {
  const out = [], ch = [...line];
  let i = 0;
  while (i < ch.length) {
    const c = ch[i];
    if (/[0-9]/.test(c)) {
      let j = i; while (j < ch.length && /[0-9]/.test(ch[j])) j++;
      const run = ch.slice(i, j).join('');
      if (run.length <= 2) out.push({ t: 'tcy', s: run }); else for (const d of run) out.push({ t: 'up', s: d });
      i = j; continue;
    }
    if (/[!?！？]/.test(c)) {
      let j = i; while (j < ch.length && /[!?！？]/.test(ch[j])) j++;
      const run = ch.slice(i, j).join('').replace(/！/g, '!').replace(/？/g, '?');
      for (let k = 0; k < run.length;) { if (run.length - k >= 2) { out.push({ t: 'tcy', s: run.slice(k, k + 2) }); k += 2; } else { out.push({ t: 'up', s: run[k] === '!' ? '！' : '？' }); k++; } }
      i = j; continue;
    }
    if (c === ' ') out.push({ t: 'sp', s: c, k: 0.5 });
    else if (c === '\u3000') out.push({ t: 'sp', s: c, k: 1 });
    else if (ROT_CH.has(c)) out.push({ t: 'rot', s: c });
    else if (PUNCT_CH.has(c)) out.push({ t: 'punct', s: c });
    else if (SMALL_CH.has(c)) out.push({ t: 'small', s: c });
    else out.push({ t: 'up', s: c });
    i++;
  }
  return out;
}
function layoutV(text, font, size, lh, ls, gf) {
  mctx.font = font;
  const lines = text.split('\n'), pitch = size * lh, gap = size * ls, cols = [];
  let maxH = 0;
  for (const line of lines) {
    let y = 0;
    const glyphs = [];
    for (const tk of vTokens(line)) {
      let adv = size;
      if (tk.t === 'rot') { if (gf) mctx.font = gf(tk.s); adv = Math.max(size * 0.3, mctx.measureText(tk.s).width); }
      else if (tk.t === 'sp') adv = size * tk.k;
      const g = Object.assign({}, tk, { y: y + adv / 2, adv, sx: 1 });
      if (tk.t === 'tcy') { if (gf) mctx.font = gf(tk.s[0]); const w = mctx.measureText(tk.s).width; if (w > size * 0.98) g.sx = size * 0.98 / w; }
      glyphs.push(g); y += adv + gap;
    }
    if (glyphs.length) y -= gap;
    cols.push({ glyphs, h: Math.max(0, y) }); maxH = Math.max(maxH, y);
  }
  const w = cols.length ? (cols.length - 1) * pitch + size : 0;
  cols.forEach((c, i) => { c.x = w - size / 2 - i * pitch; });
  return { vertical: true, w, h: maxH, cols, size };
}
function layoutH(text, font, size, lh, ls, gf) {
  mctx.font = font;
  const lines = text.split('\n'), pitch = size * lh, rows = [];
  let maxW = 0;
  for (const line of lines) {
    const chars = [...line];
    let w;
    if (!ls && !gf) w = mctx.measureText(line).width;
    else { w = 0; for (const c of chars) { if (gf) mctx.font = gf(c); w += mctx.measureText(c).width + size * ls; } if (chars.length) w -= size * ls; }
    rows.push({ s: line, chars, w }); maxW = Math.max(maxW, w);
  }
  const h = rows.length ? (rows.length - 1) * pitch + size : 0;
  rows.forEach((r, i) => { r.y = size / 2 + i * pitch; });
  return { vertical: false, w: maxW, h, rows, size, ls, split: !!gf };
}
function getLayout(it) {
  const key = [it.text, it.font, it.size, it.bold ? 1 : 0, it.vertical ? 1 : 0, it.lh, it.ls].join('\u0001');
  let L = layoutCache.get(key);
  if (!L) {
    PLATFORM.needFont(it);
    const font = fontString(it), txt = String(it.text ?? ''), gf = glyphFont(it, it.size);
    L = it.vertical ? layoutV(txt, font, it.size, it.lh, it.ls, gf) : layoutH(txt, font, it.size, it.lh, it.ls, gf);
    if (layoutCache.size > 1500) layoutCache.clear();
    layoutCache.set(key, L);
  }
  return L;
}
function textBox(it) {
  const L = getLayout(it), pad = (it.sw || 0) + (it.sw2 || 0) + (it.bg ? it.size * 0.45 : 0) + 2;
  return { w: Math.max(L.w, it.size * 0.6) + pad * 2, h: Math.max(L.h, it.size * 0.6) + pad * 2 };
}
function itemSize(it) { return it.type === 'text' ? textBox(it) : { w: it.w, h: it.h }; }
function drawVGlyph(ctx, g, x, y, size, mode) {
  if (g.t === 'sp') return;
  ctx.save(); ctx.translate(x, y);
  if (g.t === 'rot') ctx.rotate(Math.PI / 2);
  else if (g.t === 'punct') ctx.translate(size * 0.52, -size * 0.52);
  else if (g.t === 'small') ctx.translate(size * 0.09, -size * 0.1);
  else if (g.t === 'tcy' && g.sx !== 1) ctx.scale(g.sx, 1);
  if (mode === 'f') ctx.fillText(g.s, 0, 0); else ctx.strokeText(g.s, 0, 0);
  ctx.restore();
}
function drawTextBlock(ctx, it, L) {
  if (!it.text) return;
  PLATFORM.needFont(it);
  ctx.font = fontString(it); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const ox = -L.w / 2, oy = -L.h / 2, size = it.size, al = it.align || 'auto', sw = it.sw || 0, sw2 = it.sw2 || 0, gf = glyphFont(it, size), base = ctx.font;
  let cur = base;
  const setF = ch => { const f = gf(ch); if (f !== cur) { ctx.font = f; cur = f; } };
  const passes = [];
  if (it.type === 'text') { if (sw2 > 0) passes.push(['s', it.sc2 || '#000', 2 * (sw + sw2)]); if (sw > 0) passes.push(['s', it.sc || '#fff', 2 * sw]); }
  passes.push(['f', it.color || '#000']);
  for (const [m, c, w] of passes) {
    if (m === 's') { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; } else ctx.fillStyle = c;
    if (L.vertical) {
      for (const col of L.cols) {
        const yo = al === 'center' ? (L.h - col.h) / 2 : al === 'end' ? L.h - col.h : 0;
        for (const g of col.glyphs) { if (gf && g.t !== 'sp') setF(g.s[0]); drawVGlyph(ctx, g, ox + col.x, oy + yo + g.y, size, m); }
      }
    } else {
      ctx.textAlign = 'left';
      for (const r of L.rows) {
        const xo = al === 'start' ? 0 : al === 'end' ? L.w - r.w : (L.w - r.w) / 2;
        if (!L.ls && !gf) { if (m === 'f') ctx.fillText(r.s, ox + xo, oy + r.y); else ctx.strokeText(r.s, ox + xo, oy + r.y); }
        else { let cx = ox + xo; for (const ch of r.chars) { if (gf) setF(ch); if (m === 'f') ctx.fillText(ch, cx, oy + r.y); else ctx.strokeText(ch, cx, oy + r.y); cx += ctx.measureText(ch).width + size * L.ls; } }
      }
      ctx.textAlign = 'center';
    }
  }
}

/* ================= speech bubbles ================= */
const SHAPES = [['ellipse', '楕円'], ['round', '角丸'], ['rect', 'ナレーション'], ['cloud', 'もこもこ'], ['spike', 'トゲ'], ['burst', '爆発'], ['jagged', 'ギザギザ'], ['wavy', 'ふるえ'], ['urchin', 'ウニ']];
const FIT = { ellipse: 1.3, round: 1.1, rect: 1.0, cloud: 1.45, spike: 1.5, burst: 1.78, jagged: 1.36, wavy: 1.36, urchin: 1.55 };
const ellPerim = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
function ellR(hw, hh, a) { const c = Math.cos(a), s = Math.sin(a); return 1 / Math.sqrt((c * c) / (hw * hw) + (s * s) / (hh * hh)); }
function bubblePath(it) {
  const hw = Math.max(1, it.w / 2), hh = Math.max(1, it.h / 2), p = newPath(), R = mulberry32(it.seed || 7), m = Math.min(hw, hh), per = ellPerim(hw, hh);
  const pt = (a, k) => [Math.cos(a) * hw * k, Math.sin(a) * hh * k];
  switch (it.shape) {
    case 'rect': p.rect(-hw, -hh, hw * 2, hh * 2); break;
    case 'round': rrect(p, -hw, -hh, hw * 2, hh * 2, m * 0.62); break;
    case 'cloud': {
      const n = clamp(Math.round(per / (m * 0.66)), 7, 36), base = [];
      for (let i = 0; i < n; i++) base.push((i + (R() - 0.5) * 0.3) / n * TAU);
      const q0 = pt(base[0], 0.84); p.moveTo(q0[0], q0[1]);
      for (let i = 0; i < n; i++) {
        const a0 = base[i], a1 = i + 1 < n ? base[i + 1] : base[0] + TAU;
        const A = pt(a0, 0.84), B = pt(a1, 0.84), M = pt((a0 + a1) / 2, 0.995 - R() * 0.04);
        p.quadraticCurveTo(2 * M[0] - (A[0] + B[0]) / 2, 2 * M[1] - (A[1] + B[1]) / 2, B[0], B[1]);
      }
      p.closePath(); break;
    }
    case 'spike': case 'burst': case 'urchin': case 'jagged': {
      let n, inK, outK, jit;
      if (it.shape === 'spike') { n = clamp(Math.round(per / (m * 0.36)), 12, 40); inK = 0.8; outK = () => 0.94 + R() * 0.06; jit = 0.25; }
      else if (it.shape === 'burst') { n = 10 + Math.floor(R() * 5); inK = 0.7; outK = () => 0.86 + R() * 0.14; jit = 0.5; }
      else if (it.shape === 'urchin') { n = clamp(Math.round(per / (m * 0.15)), 26, 100); inK = 0.82; outK = () => 0.9 + R() * 0.1; jit = 0.2; }
      else { n = clamp(Math.round(per / (m * 0.2)), 18, 90); inK = 0.9; outK = () => 1; jit = 0; }
      for (let i = 0; i < n * 2; i++) {
        const a = (i + (R() - 0.5) * jit) / (n * 2) * TAU;
        const k = i % 2 === 0 ? outK() : inK * (it.shape === 'burst' ? 0.9 + R() * 0.2 : 1);
        const q = pt(a, k); if (i) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]);
      }
      p.closePath(); break;
    }
    case 'wavy': {
      const waves = clamp(Math.round(per / (m * 0.2)), 14, 90), steps = waves * 10;
      for (let i = 0; i <= steps; i++) { const a = i / steps * TAU, q = pt(a, 0.965 + 0.035 * Math.sin(a * waves)); if (i) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); }
      p.closePath(); break;
    }
    default: p.ellipse(0, 0, hw, hh, 0, 0, TAU);
  }
  return p;
}
function tailGeom(it) {
  const t = it.tail;
  if (!t || !t.on) return null;
  const T = [t.x, t.y], dl = V.len(T);
  if (dl < 1) return null;
  const u = [T[0] / dl, T[1] / dl], r = ellR(Math.max(1, it.w / 2), Math.max(1, it.h / 2), Math.atan2(u[1], u[0]));
  if (dl < r * 0.92) return null;
  return { T, u, v: [-u[1], u[0]], r, dl };
}
function tailPath(it, g) {
  const t = it.tail, p = newPath(), m = Math.min(it.w, it.h) / 2, bw = clamp(t.w, 0.02, 1) * m;
  const B = V.mul(g.u, g.r * 0.62), b1 = V.add(B, V.mul(g.v, bw)), b2 = V.sub(B, V.mul(g.v, bw));
  p.moveTo(b1[0], b1[1]);
  if (t.style === 'curve') {
    const off = (t.bend || 0) * V.dist(B, g.T) * 0.5;
    const c1 = V.add(V.mul(V.add(b1, g.T), 0.5), V.mul(g.v, off)), c2 = V.add(V.mul(V.add(b2, g.T), 0.5), V.mul(g.v, off));
    p.quadraticCurveTo(c1[0], c1[1], g.T[0], g.T[1]); p.quadraticCurveTo(c2[0], c2[1], b2[0], b2[1]);
  } else { p.lineTo(g.T[0], g.T[1]); p.lineTo(b2[0], b2[1]); }
  p.closePath();
  return p;
}
function thoughtDots(it, g) {
  const m = (it.w + it.h) / 4, r0 = m * 0.19, r1 = m * 0.13, r2 = m * 0.085;
  const d0 = g.r + r0 * 1.15, d2 = Math.max(d0, g.dl), d1 = (d0 + d2) / 2;
  return [[...V.mul(g.u, d0), r0], [...V.mul(g.u, d1), r1], [...V.mul(g.u, d2), r2]];
}
function fitBubble(it) {
  const L = getLayout(it), k = FIT[it.shape] || 1.3, pad = it.size * 0.5;
  it.w = round(Math.max(L.w, it.size) * k + pad * 2, 10);
  it.h = round(Math.max(L.h, it.size) * k + pad * 2, 10);
}

/* ================= shapes (図形) =================
   A shape item is drawn in its own box (x, y = centre, w × h, rotated by rot).
   rect / ellipse / polygon / star are defined by the box; a 'path' keeps its rings
   normalised to the box (-0.5…0.5), so resizing the box scales the outline. */
const SHAPE_KINDS = [['rect', '四角形'], ['ellipse', '楕円'], ['polygon', '多角形'], ['star', '星'], ['path', '自由形']];
const COMBINE_MODES = [['union', '合体'], ['subtract', '型抜き'], ['intersect', '交差'], ['exclude', '中マド'], ['fragment', '分割']];
const TONE_PATTERNS = ['dots', 'grad', 'lines', 'cross'];
const isShapeKind = k => SHAPE_KINDS.some(s => s[0] === k);
function regularPts(kind, sides, inner) {
  const n = clamp(Math.round(+sides) || 3, 3, 64), star = kind === 'star', m = star ? n * 2 : n, k = clamp(+inner || 0.45, 0.05, 1), out = [];
  for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + i * TAU / m, r = star && i % 2 ? k : 1; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return out;
}
function fitPts(pts, w, h) { const b = polyBBox(pts), sx = w / (b.w || 1), sy = h / (b.h || 1); return pts.map(p => [(p[0] - b.cx) * sx, (p[1] - b.cy) * sy]); }
/* width / height of the undistorted shape (regular polygons and stars are not square) */
function shapeAspect(it) { if (it.shape !== 'polygon' && it.shape !== 'star') return 1; const b = polyBBox(regularPts(it.shape, it.sides, it.inner)); return b.w / b.h; }
function makeShape(kind, x, y, o = {}) {
  const u = U();
  if (!isShapeKind(kind)) kind = 'rect';
  const it = Object.assign(baseItem('shape', x, y, 20 * u, 20 * u), {
    shape: kind, radius: 0, sides: kind === 'star' ? 5 : 6, inner: 0.45, rings: null,
    fill: '#ffffff', pattern: 'solid', pitch: Math.max(3, Math.round(0.8 * u)), dens: 0.25, d2: 0, angle: 45, gang: 90,
    stroke: '#111111', sw: Math.max(1, Math.round(0.25 * u * 2) / 2), line: 'solid', join: 'miter', salign: 'center',
  });
  if (kind === 'rect') { it.w = 26 * u; it.h = 18 * u; }
  Object.assign(it, o, { shape: kind });
  if ((kind === 'polygon' || kind === 'star') && o.w == null && o.h == null) { const ar = Math.sqrt(shapeAspect(it)); it.w = round(20 * u * ar, 10); it.h = round(20 * u / ar, 10); }
  return it;
}
/* a 'path' shape from rings in page coordinates (polygons drawn by clicking, CLI points) */
function makePathShape(rings, o = {}) {
  const b = polyBBox(rings.flat()), w = Math.max(1, b.w), h = Math.max(1, b.h);
  const it = makeShape('path', b.cx, b.cy, Object.assign({}, o, { w, h }));
  it.rings = rings.map(r => r.map(q => [round((q[0] - b.cx) / w, 1e6), round((q[1] - b.cy) / h, 1e6)]));
  return it;
}
/* set a path's outline from rings in the item's local pixels (relative to its current centre and rotation) */
function setPathRings(it, rings) {
  const b = polyBBox(rings.flat()), w = Math.max(1, b.w), h = Math.max(1, b.h), c = V.add([it.x, it.y], V.rot([b.cx, b.cy], rad(it.rot || 0)));
  it.shape = 'path'; it.x = c[0]; it.y = c[1]; it.w = w; it.h = h;
  it.rings = rings.map(r => r.map(q => [round((q[0] - b.cx) / w, 1e6), round((q[1] - b.cy) / h, 1e6)]));
  return it;
}
function normalizeShape(out, def) {
  if (!isShapeKind(out.shape)) out.shape = 'rect';
  if (out.shape === 'path') {
    const rings = (Array.isArray(out.rings) ? out.rings : []).map(r => (Array.isArray(r) ? r : []).filter(q => Array.isArray(q) && q.length >= 2).map(q => [+q[0] || 0, +q[1] || 0])).filter(r => r.length >= 3);
    if (!rings.length) return false;
    out.rings = rings;
  } else out.rings = null;
  for (const k of ['w', 'h']) if (!(out[k] > 0)) out[k] = def[k];
  for (const k of ['sw', 'radius', 'sides', 'inner', 'pitch', 'dens', 'd2', 'angle', 'gang']) if (typeof out[k] !== 'number' || !isFinite(out[k])) out[k] = def[k];
  for (const k of ['fill', 'stroke']) if (typeof out[k] !== 'string') out[k] = out[k] == null ? '' : def[k];
  return true;
}
/* number of segments that keeps a circular arc within tol of the true curve */
function arcSteps(r, ang, tol) { const t = clamp(tol / Math.max(r, 1e-6), 1e-9, 0.99); return clamp(Math.ceil(Math.abs(ang) / (2 * Math.acos(1 - t))), 2, 720); }
/* the outline as polygons in local pixels (curves flattened to within tol px) */
function shapeRings(it, tol = 0.25) {
  const hw = Math.max(0.5, (+it.w || 0) / 2), hh = Math.max(0.5, (+it.h || 0) / 2);
  if (it.shape === 'path') return (Array.isArray(it.rings) ? it.rings : []).map(r => r.map(q => [q[0] * hw * 2, q[1] * hh * 2]));
  if (it.shape === 'ellipse') {
    const n = Math.max(8, arcSteps(Math.max(hw, hh), TAU, tol)), pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU; pts.push([Math.cos(a) * hw, Math.sin(a) * hh]); }
    return [pts];
  }
  if (it.shape === 'polygon' || it.shape === 'star') return [fitPts(regularPts(it.shape, it.sides, it.inner), hw * 2, hh * 2)];
  const r = clamp(+it.radius || 0, 0, Math.min(hw, hh));
  if (r <= 0.01) return [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]];
  const n = arcSteps(r, Math.PI / 2, tol), pts = [];
  const corner = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  corner(hw - r, -hh + r, -Math.PI / 2); corner(hw - r, hh - r, 0); corner(-hw + r, hh - r, Math.PI / 2); corner(-hw + r, -hh + r, Math.PI);
  return [pts];
}
/* append the outline to a Path2D in local pixels (ellipses and rounded corners stay true curves) */
function traceShape(p, it) {
  const hw = Math.max(0.5, (+it.w || 0) / 2), hh = Math.max(0.5, (+it.h || 0) / 2);
  if (it.shape === 'ellipse') { p.moveTo(hw, 0); p.ellipse(0, 0, hw, hh, 0, 0, TAU); p.closePath(); return p; }
  if (it.shape === 'rect') { const r = clamp(+it.radius || 0, 0, Math.min(hw, hh)); if (r > 0.01) rrect(p, -hw, -hh, hw * 2, hh * 2, r); else p.rect(-hw, -hh, hw * 2, hh * 2); return p; }
  for (const ring of shapeRings(it)) { if (ring.length < 2) continue; ring.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); }
  return p;
}
/* convert rect / ellipse / polygon / star into an editable 'path' with the same look */
function shapeToPath(it, tol = 0.35) {
  if (it.shape === 'path') return it;
  const w = Math.max(1, it.w), h = Math.max(1, it.h);
  it.rings = shapeRings(it, tol).map(r => r.map(q => [round(q[0] / w, 1e6), round(q[1] / h, 1e6)]));
  it.w = w; it.h = h; it.shape = 'path'; it.radius = 0;
  return it;
}
function windingOf(p, pts) {
  let w = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], s = (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
    if (a[1] <= p[1]) { if (b[1] > p[1] && s > 0) w++; } else if (b[1] <= p[1] && s < 0) w--;
  }
  return w;
}
/* is the local point l on the shape (inside it or on its line, within tol px)? */
function shapeHit(it, l, tol = 0) {
  const sw = +it.sw > 0 && it.stroke && it.stroke !== 'none' ? +it.sw : 0, lim = (it.salign === 'outside' ? sw : it.salign === 'inside' ? 0 : sw / 2) + tol;
  if (Math.abs(l[0]) > it.w / 2 + lim || Math.abs(l[1]) > it.h / 2 + lim) return false;
  const rings = shapeRings(it, 0.5);
  if (rings.reduce((w, r) => w + windingOf(l, r), 0)) return true;
  for (const r of rings) for (let i = 0; i < r.length; i++) if (distToSeg(l, r[i], r[(i + 1) % r.length]) <= lim) return true;
  return false;
}
function shapeName(it) {
  if (it.shape === 'rect') return it.radius > 0 ? '角丸四角形' : '四角形';
  if (it.shape === 'polygon') return it.sides === 3 ? '三角形' : Math.round(it.sides) + '角形';
  return (SHAPE_KINDS.find(s => s[0] === it.shape) || SHAPE_KINDS[0])[1];
}

/* ---------- boolean operations (合体・型抜き・交差・中マド・分割) ----------
   Every outline is snapped to a 1/256 px grid and handled in integers, so the
   orientation tests are exact. Edges are split where they cross or touch, each
   piece is classified by the winding numbers on its two sides, and the pieces
   that separate inside from outside are linked back into rings (the result's
   inside always on the left, so holes come out reversed). */
const BOOL_GRID = 256;
const ptEq = (p, q) => p[0] === q[0] && p[1] === q[1];
const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function strictlyOn(a, b, p) { return !ptEq(p, a) && !ptEq(p, b) && Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]); }
function splitSegs(segs) {
  for (let pass = 0; pass < 8; pass++) {
    const n = segs.length, cuts = new Array(n), box = new Array(n), idx = new Array(n);
    for (let i = 0; i < n; i++) { const s = segs[i]; box[i] = [Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])]; idx[i] = i; }
    idx.sort((i, j) => box[i][0] - box[j][0]);
    let any = false;
    const cut = (i, p) => { (cuts[i] || (cuts[i] = [])).push(p); any = true; };
    for (let ii = 0; ii < n; ii++) {
      const i = idx[ii], bi = box[i], a = segs[i].a, b = segs[i].b;
      for (let jj = ii + 1; jj < n; jj++) {
        const j = idx[jj], bj = box[j];
        if (bj[0] > bi[2]) break;
        if (bj[1] > bi[3] || bj[3] < bi[1]) continue;
        const c = segs[j].a, d = segs[j].b, o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
        if (o1 && o2 && o3 && o4) {
          if ((o1 > 0) === (o2 > 0) || (o3 > 0) === (o4 > 0)) continue;
          const t = o3 / (o3 - o4), p = [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];
          if (!ptEq(p, a) && !ptEq(p, b)) cut(i, p);
          if (!ptEq(p, c) && !ptEq(p, d)) cut(j, p);
          continue;
        }
        if (!o1 && strictlyOn(a, b, c)) cut(i, c);
        if (!o2 && strictlyOn(a, b, d)) cut(i, d);
        if (!o3 && strictlyOn(c, d, a)) cut(j, a);
        if (!o4 && strictlyOn(c, d, b)) cut(j, b);
      }
    }
    if (!any) break;
    const next = [];
    for (let i = 0; i < n; i++) {
      const s = segs[i], c = cuts[i];
      if (!c) { next.push(s); continue; }
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], t = p => (p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy;
      c.sort((p, q) => t(p) - t(q));
      let prev = s.a;
      for (const p of c) { if (ptEq(p, prev) || ptEq(p, s.b)) continue; next.push({ a: prev, b: p, k: s.k }); prev = p; }
      next.push({ a: prev, b: s.b, k: s.k });
    }
    segs = next;
  }
  return segs;
}
/* which of two outgoing edges comes first when turning clockwise from the direction (rx, ry) */
function cwHalf(rx, ry, vx, vy) { const c = rx * vy - ry * vx; return c < 0 ? 0 : c > 0 ? 2 : rx * vx + ry * vy < 0 ? 1 : 3; }
function cwBefore(rx, ry, e1, e2) {
  const ax = e1.b[0] - e1.a[0], ay = e1.b[1] - e1.a[1], bx = e2.b[0] - e2.a[0], by = e2.b[1] - e2.a[1], h1 = cwHalf(rx, ry, ax, ay), h2 = cwHalf(rx, ry, bx, by);
  return h1 !== h2 ? h1 < h2 : ax * by - ay * bx < 0;
}
/* link directed boundary edges (inside on the left) into closed rings, hugging each face */
function linkRings(edges) {
  const from = new Map(), key = p => p[0] + ',' + p[1];
  edges.forEach((e, i) => { const k = key(e.a), l = from.get(k); if (l) l.push(i); else from.set(k, [i]); });
  const used = new Uint8Array(edges.length), rings = [];
  for (let s = 0; s < edges.length; s++) {
    if (used[s]) continue;
    const ring = [];
    for (let e = s, guard = 0; guard <= edges.length; guard++) {
      used[e] = 1;
      const E = edges[e], rx = E.a[0] - E.b[0], ry = E.a[1] - E.b[1];
      ring.push(E.a);
      let best = -1;
      for (const c of from.get(key(E.b)) || []) if ((!used[c] || c === s) && (best < 0 || cwBefore(rx, ry, edges[c], edges[best]))) best = c;
      if (best < 0 || best === s) break;
      e = best;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}
function simplifyRing(r) {
  let pts = r;
  for (let changed = true; changed && pts.length >= 3;) {
    changed = false;
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = out.length ? out[out.length - 1] : pts[pts.length - 1], b = pts[i], c = pts[(i + 1) % pts.length];
      if (orient(a, b, c) === 0) changed = true; else out.push(b);
    }
    pts = out;
  }
  return pts;
}
/* operands: [{ rings: [[[x, y], …], …] }] in one frame (back to front). Returns
   [{ rings, src }]: one region for union / subtract / intersect / exclude, or one
   per overlap pattern for fragment (src = index of the front-most operand covering it). */
function boolOp(operands, mode) {
  const N = operands.length, S = BOOL_GRID;
  let segs = [];
  operands.forEach((op, k) => {
    for (const ring of op.rings || []) {
      const pts = [];
      for (const q of ring) {
        const x = Math.round(q[0] * S), y = Math.round(q[1] * S), l = pts[pts.length - 1];
        if (Number.isFinite(x) && Number.isFinite(y) && (!l || l[0] !== x || l[1] !== y)) pts.push([x, y]);
      }
      while (pts.length > 1 && ptEq(pts[0], pts[pts.length - 1])) pts.pop();
      if (pts.length >= 3) for (let i = 0; i < pts.length; i++) segs.push({ a: pts[i], b: pts[(i + 1) % pts.length], k });
    }
  });
  segs = splitSegs(segs);
  // merge coincident pieces; c[k] = how many times operand k runs along it (signed by direction)
  const groups = new Map(), G = [];
  for (const s of segs) {
    if (ptEq(s.a, s.b)) continue;
    const fwd = s.a[0] < s.b[0] || (s.a[0] === s.b[0] && s.a[1] < s.b[1]), p = fwd ? s.a : s.b, q = fwd ? s.b : s.a, key = p[0] + ',' + p[1] + ';' + q[0] + ',' + q[1];
    let g = groups.get(key);
    if (!g) { g = { a: p, b: q, c: new Int32Array(N) }; groups.set(key, g); G.push(g); }
    g.c[s.k] += fwd ? 1 : -1;
  }
  const label = mode === 'fragment' ? f => (f.includes(true) ? f.map(v => (v ? '1' : '0')).join('') : '')
    : mode === 'intersect' ? f => (f.every(Boolean) ? '1' : '')
    : mode === 'subtract' ? f => (f[0] && !f.slice(1).some(Boolean) ? '1' : '')
    : mode === 'exclude' ? f => (f.filter(Boolean).length % 2 ? '1' : '')
    : f => (f.some(Boolean) ? '1' : '');
  const lists = Array.from({ length: N }, () => []);
  G.forEach((g, i) => { for (let k = 0; k < N; k++) if (g.c[k]) lists[k].push(i); });
  const regions = new Map(), push = (lab, a, b) => { let l = regions.get(lab); if (!l) regions.set(lab, l = []); l.push({ a, b }); };
  G.forEach((g, gi) => {
    // winding numbers just beside the midpoint: a ray towards +x (towards +y for horizontal pieces)
    const mx = g.a[0] + g.b[0], my = g.a[1] + g.b[1], dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], probeLeft = dy !== 0 ? dy < 0 : dx > 0, L = [], R = [];
    for (let k = 0; k < N; k++) {
      let w = 0;
      for (const hi of lists[k]) {
        if (hi === gi) continue;
        const h = G[hi], ax = h.a[0], ay = h.a[1], bx = h.b[0], by = h.b[1], s = (bx - ax) * (my - 2 * ay) - (mx - 2 * ax) * (by - ay);
        if (2 * ay <= my) { if (2 * by > my && s > 0) w += h.c[k]; } else if (2 * by <= my && s < 0) w -= h.c[k];
      }
      L.push((probeLeft ? w : w + g.c[k]) !== 0); R.push((probeLeft ? w - g.c[k] : w) !== 0);
    }
    const ll = label(L), lr = label(R);
    if (ll === lr) return;
    if (ll) push(ll, g.a, g.b);
    if (lr) push(lr, g.b, g.a);
  });
  const out = [];
  for (const [lab, edges] of regions) {
    const rings = linkRings(edges).map(simplifyRing).filter(r => r.length >= 3).map(r => r.map(p => [p[0] / S, p[1] / S])).filter(r => Math.abs(polyArea(r)) > 1e-4);
    if (rings.length) out.push({ rings, src: mode === 'fragment' ? lab.lastIndexOf('1') : 0 });
  }
  return out.sort((a, b) => a.src - b.src);
}
/* split rings into connected pieces: each outer ring with the holes inside it */
function ringPieces(rings) {
  const outers = [], holes = [];
  for (const r of rings) (polyArea(r) > 0 ? outers : holes).push(r);
  if (!outers.length) return rings.length ? [rings] : [];
  const P = outers.map(o => ({ rings: [o], area: polyArea(o) }));
  for (const h of holes) {
    const a = h[0], b = h[1], len = V.dist(a, b) || 1, t = Math.min(1e-3, len * 0.01);
    const m = [(a[0] + b[0]) / 2 + (b[1] - a[1]) / len * t, (a[1] + b[1]) / 2 - (b[0] - a[0]) / len * t];
    let best = null;
    for (const p of P) if ((!best || p.area < best.area) && pointInPoly(m, p.rings[0])) best = p;
    (best || P[0]).rings.push(h);
  }
  return P.map(p => p.rings);
}
/* outline in page pixels, optionally in a frame rotated by -fr radians */
function shapeWorldRings(it, tol, fr = 0) {
  const r = rad(it.rot || 0);
  return shapeRings(it, tol).map(ring => ring.map(q => { const p = V.add(V.rot(q, r), [it.x, it.y]); return fr ? V.rot(p, -fr) : p; }));
}
function shapeFromRings(rings, src, fr, rotDeg) {
  const b = polyBBox(rings.flat()), w = Math.max(1, b.w), h = Math.max(1, b.h), c = fr ? V.rot([b.cx, b.cy], fr) : [b.cx, b.cy];
  const it = Object.assign(clone(src), { id: uid('it'), shape: 'path', x: c[0], y: c[1], w, h, rot: rotDeg, radius: 0 });
  it.rings = rings.map(r => r.map(q => [round((q[0] - b.cx) / w, 1e6), round((q[1] - b.cy) / h, 1e6)]));
  return it;
}
/* Combine shape items on a page. The result keeps the look of the back-most shape
   (fragment: of the front-most shape over each piece) and takes its place in the
   stacking order. Returns the new items, [] when nothing is left, null when there
   are too few shapes. */
function combineShapes(page, list, mode) {
  if (!COMBINE_MODES.some(m => m[0] === mode)) mode = 'union';
  const items = [...new Set(list)].filter(it => it && it.type === 'shape' && page.items.includes(it)).sort((a, b) => page.items.indexOf(a) - page.items.indexOf(b));
  if (items.length < (mode === 'fragment' ? 1 : 2)) return null;
  const r0 = items[0].rot || 0, same = items.every(it => Math.abs((((it.rot || 0) - r0) % 360 + 540) % 360 - 180) < 0.01), fr = same ? rad(r0) : 0;
  const regions = boolOp(items.map(it => ({ rings: shapeWorldRings(it, 0.05, fr) })), mode);
  const pieces = mode === 'fragment' ? regions.flatMap(r => ringPieces(r.rings).map(rings => ({ rings, src: r.src }))) : regions;
  if (!pieces.length) return [];
  const out = pieces.map(p => shapeFromRings(p.rings, items[p.src], fr, same ? r0 : 0)), at = page.items.indexOf(items[0]);
  page.items = page.items.filter(it => !items.includes(it));
  page.items.splice(at, 0, ...out);
  return out;
}
/* how many separate pieces a shape has (outer rings) */
function shapePieceCount(it) { return it.shape === 'path' ? shapeRings(it).filter(r => polyArea(r) > 0).length || 1 : 1; }

/* ================= images ================= */
const lumCache = new Map();
const procCache = new Map();
function getLum(id) {
  let L = lumCache.get(id);
  if (L) return L;
  const img = PLATFORM.image(id), a = project.assets[id];
  if (!img || !a) return null;
  const sc = Math.min(1, 1000 / Math.max(a.w, a.h)), w = Math.max(1, Math.round(a.w * sc)), h = Math.max(1, Math.round(a.h * sc));
  const c = PLATFORM.createCanvas(w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, g = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 299 + d[j + 1] * 587 + d[j + 2] * 114) / 1000;
  L = { w, h, g }; lumCache.set(id, L);
  return L;
}
function procSource(id, im) {
  const key = [id, im.mode, im.gray ? 1 : 0, im.bright, im.contrast, im.thr].join('|');
  let c = procCache.get(key);
  if (c) return c;
  const img = PLATFORM.image(id), a = project.assets[id];
  if (!img || !a) return null;
  const sc = Math.min(1, 2400 / Math.max(a.w, a.h)), w = Math.max(1, Math.round(a.w * sc)), h = Math.max(1, Math.round(a.h * sc));
  c = PLATFORM.createCanvas(w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  const data = x.getImageData(0, 0, w, h);
  adjustPixels(data.data, im);
  x.putImageData(data, 0, 0);
  if (procCache.size > 12) procCache.delete(procCache.keys().next().value);
  procCache.set(key, c);
  return c;
}
/* the image adjustments on RGBA pixels: 2-tone, and grayscale / brightness / contrast where a canvas has no CSS filter */
function adjustPixels(d, im) {
  const B = (im.bright ?? 100) / 100, C = (im.contrast ?? 100) / 100, mono = im.mode === 'mono', gray = im.gray || mono, thr = im.thr ?? 128;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (gray) { const l = r * 0.299 + g * 0.587 + b * 0.114; r = g = b = l; }
    r = (r * B - 128) * C + 128; g = (g * B - 128) * C + 128; b = (b * B - 128) * C + 128;
    if (mono) { const v = (r * 0.299 + g * 0.587 + b * 0.114) >= thr ? 255 : 0; r = g = b = v; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
}
const cssFilter = im => 'grayscale(' + (im.gray ? 1 : 0) + ') brightness(' + im.bright + '%) contrast(' + im.contrast + '%)';
function pickSource(id, im, ctx) {
  if (ctx.isSVG) return svgImageSource(id, im);
  const img = PLATFORM.image(id);
  if (im.mode === 'mono') return procSource(id, im) || img;
  if (im.gray || im.bright !== 100 || im.contrast !== 100) {
    if (PLATFORM.supportsFilter) { ctx.filter = cssFilter(im); return img; }
    return procSource(id, im) || img;
  }
  return img;
}
function drawHalftone(ctx, id, x1, y1, x2, y2, map, im) {
  const L = getLum(id), a = project.assets[id];
  if (!L || !a) return;
  const cell = Math.max(2, im.dot || 12), B = (im.bright ?? 100) / 100, C = (im.contrast ?? 100) / 100;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, R = Math.hypot(x2 - x1, y2 - y1) / 2 + cell, n = Math.ceil(R / cell), k = Math.SQRT1_2;
  const kx = L.w / a.w, ky = L.h / a.h;
  ctx.save(); ctx.fillStyle = '#000'; ctx.beginPath();
  let cnt = 0;
  for (let j = -n; j <= n && cnt < 300000; j++) for (let i = -n; i <= n; i++) {
    const u = i * cell, v = j * cell, x = cx + (u - v) * k, y = cy + (u + v) * k;
    if (x < x1 - cell || x > x2 + cell || y < y1 - cell || y > y2 + cell) continue;
    const q = map(x, y);
    if (q[0] < 0 || q[1] < 0 || q[0] >= a.w || q[1] >= a.h) continue;
    let val = L.g[Math.min(L.h - 1, (q[1] * ky) | 0) * L.w + Math.min(L.w - 1, (q[0] * kx) | 0)] / 255;
    val = (val * B - 0.5) * C + 0.5;
    const dk = 1 - clamp(val, 0, 1);
    if (dk < 0.02) continue;
    const r = cell * Math.sqrt(dk / Math.PI) * 1.08;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); cnt++;
  }
  ctx.fill(); ctx.restore();
}

/* ================= rendering ================= */
function renderPage(ctx, page, o = {}) {
  const W = project.page.w, H = project.page.h, L = project.layout;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (!o.transparent) { ctx.fillStyle = page.bg || '#ffffff'; ctx.fillRect(0, 0, W, H); }
  const ids = new Set(page.panels.map(p => p.id)), byPanel = new Map();
  for (const it of page.items) if (!it.hidden && it.clip && ids.has(it.clip)) { let a = byPanel.get(it.clip); if (!a) byPanel.set(it.clip, a = []); a.push(it); }
  for (const pn of page.panels) {
    const path = polyPath(pn.pts);
    ctx.save();
    if (ctx.svgGroup) ctx.svgGroup(pn.id, 'panel');
    ctx.clip(path);
    if (pn.fill && pn.fill !== 'none') { ctx.fillStyle = pn.fill; ctx.fill(path); }
    if (pn.img) drawPanelImage(ctx, pn);
    const list = byPanel.get(pn.id);
    if (list) for (const it of list) drawItem(ctx, it);
    else if (o.panelHint && !pn.img) o.panelHint(ctx, pn);
    ctx.restore();
  }
  ctx.save();
  if (ctx.svgGroup) ctx.svgGroup('frames', 'frames');
  for (const pn of page.panels) {
    const bw = pn.bw == null ? L.bw : pn.bw;
    if (bw > 0) { ctx.lineWidth = bw; ctx.strokeStyle = pn.bc || L.bc; ctx.lineJoin = 'miter'; ctx.miterLimit = 12; ctx.stroke(polyPath(pn.pts)); }
  }
  ctx.restore();
  for (const it of page.items) if (!it.hidden && !(it.clip && ids.has(it.clip))) drawItem(ctx, it);
  ctx.restore();
}
function drawPanelImage(ctx, pn) {
  const im = pn.img, a = project.assets[im.asset];
  if (!a) return;
  if (!PLATFORM.image(im.asset)) { PLATFORM.missingImage(im.asset); return; }
  if (im.mode === 'halftone') {
    const b = polyBBox(pn.pts), r = rad(im.rot || 0);
    const map = (x, y) => { const q = V.rot([x - im.cx, y - im.cy], -r); let u = q[0] / im.s, v = q[1] / im.s; if (im.fx) u = -u; if (im.fy) v = -v; return [u + a.w / 2, v + a.h / 2]; };
    drawHalftone(ctx, im.asset, b.x1, b.y1, b.x2, b.y2, map, im);
    return;
  }
  ctx.save();
  ctx.translate(im.cx, im.cy); ctx.rotate(rad(im.rot || 0)); ctx.scale(im.s * (im.fx ? -1 : 1), im.s * (im.fy ? -1 : 1));
  const src = pickSource(im.asset, im, ctx);
  if (src) ctx.drawImage(src, -a.w / 2, -a.h / 2, a.w, a.h);
  ctx.restore();
}
function drawItem(ctx, it) {
  ctx.save();
  if (ctx.svgGroup) ctx.svgGroup(it.id, it.type === 'effect' ? it.kind : it.type);
  ctx.globalAlpha *= clamp(it.opacity ?? 1, 0, 1);
  ctx.translate(it.x, it.y);
  if (it.rot) ctx.rotate(rad(it.rot));
  try {
    if (it.type === 'bubble') drawBubble(ctx, it);
    else if (it.type === 'text') drawTextItem(ctx, it);
    else if (it.type === 'effect') drawEffect(ctx, it);
    else if (it.type === 'image') drawImageItem(ctx, it);
    else if (it.type === 'shape') drawShape(ctx, it);
  } catch (err) { console.error(err); }
  ctx.restore();
}
function drawShape(ctx, it) {
  const path = traceShape(newPath(), it), hw = Math.max(0.5, it.w / 2), hh = Math.max(0.5, it.h / 2);
  if (it.fill && it.fill !== 'none') {
    if (!TONE_PATTERNS.includes(it.pattern)) { ctx.fillStyle = it.fill; ctx.fill(path); }
    else { ctx.save(); ctx.clip(path); tonePattern(ctx, it, hw, hh, it.fill); ctx.restore(); }
  }
  const sw = +it.sw || 0;
  if (!(sw > 0) || !it.stroke || it.stroke === 'none') return;
  const al = it.salign === 'inside' || it.salign === 'outside' ? it.salign : 'center', lw = al === 'center' ? sw : sw * 2;
  ctx.save();
  ctx.strokeStyle = it.stroke; ctx.lineWidth = lw; ctx.miterLimit = 10;
  ctx.lineJoin = it.join === 'round' || it.join === 'bevel' ? it.join : 'miter';
  ctx.lineCap = it.line === 'dotted' || it.join === 'round' ? 'round' : 'butt';
  if (it.line === 'dashed') ctx.setLineDash([sw * 3, sw * 2]);
  else if (it.line === 'dotted') ctx.setLineDash([0.001, lw * 2]);
  if (al === 'inside') ctx.clip(path);
  else if (al === 'outside') { const R = Math.hypot(hw, hh) * 2 + lw * 2 + 10, inv = newPath(); inv.rect(-R, -R, R * 2, R * 2); traceShape(inv, it); ctx.clip(inv, 'evenodd'); }
  ctx.stroke(path);
  ctx.restore();
}
function drawBubble(ctx, it) {
  const body = bubblePath(it), g = tailGeom(it);
  const tail = g && it.tail.style !== 'thought' ? tailPath(it, g) : null;
  const dots = g && it.tail.style === 'thought' ? thoughtDots(it, g) : null;
  const sharp = ['rect', 'spike', 'burst', 'jagged', 'urchin'].includes(it.shape);
  if (it.sw > 0) {
    ctx.strokeStyle = it.stroke; ctx.lineWidth = it.sw * 2;
    if (it.dash) ctx.setLineDash([it.sw * 4, it.sw * 3]);
    ctx.lineJoin = sharp ? 'miter' : 'round'; ctx.miterLimit = 8; ctx.stroke(body);
    if (tail) { ctx.lineJoin = 'miter'; ctx.miterLimit = 6; ctx.stroke(tail); }
    ctx.setLineDash([]);
  }
  ctx.fillStyle = it.fill; ctx.fill(body);
  if (tail) ctx.fill(tail);
  if (dots) {
    const ang = Math.atan2(g.u[1], g.u[0]);
    for (const [x, y, r] of dots) {
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.8, ang, 0, TAU);
      ctx.fillStyle = it.fill; ctx.fill();
      if (it.sw > 0) { ctx.lineWidth = it.sw; ctx.strokeStyle = it.stroke; ctx.stroke(); }
    }
  }
  if (it.text) drawTextBlock(ctx, it, getLayout(it));
}
function drawTextItem(ctx, it) {
  const L = getLayout(it);
  if (it.bg) { const b = textBox(it); ctx.fillStyle = it.bg; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); }
  drawTextBlock(ctx, it, L);
}
function drawImageItem(ctx, it) {
  const a = project.assets[it.asset], hw = it.w / 2, hh = it.h / 2;
  if (!a) return;
  if (!PLATFORM.image(it.asset)) { PLATFORM.missingImage(it.asset); return; }
  const c = cropOf(it);
  if (it.mode === 'halftone') {
    const map = (x, y) => { let u = x / it.w + 0.5, v = y / it.h + 0.5; if (it.fx) u = 1 - u; if (it.fy) v = 1 - v; return [(c.x + u * c.w) * a.w, (c.y + v * c.h) * a.h]; };
    drawHalftone(ctx, it.asset, -hw, -hh, hw, hh, map, it);
    return;
  }
  ctx.save(); ctx.scale(it.fx ? -1 : 1, it.fy ? -1 : 1);
  const src = pickSource(it.asset, it, ctx);
  if (src) {
    if (!it.crop) ctx.drawImage(src, -hw, -hh, it.w, it.h);
    else {
      // the source may be a downscaled processed copy, so crop in its own pixels
      const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
      ctx.drawImage(src, c.x * sw, c.y * sh, Math.max(1e-3, c.w * sw), Math.max(1e-3, c.h * sh), -hw, -hh, it.w, it.h);
    }
  }
  ctx.restore();
}
function drawEffect(ctx, it) {
  if (it.kind === 'focus') drawFocus(ctx, it);
  else if (it.kind === 'speed') drawSpeed(ctx, it);
  else if (it.kind === 'flash') drawFlash(ctx, it);
  else if (it.kind === 'tone') drawTone(ctx, it);
}
function drawFocus(ctx, it) {
  const hw = it.w / 2, hh = it.h / 2, R = mulberry32(it.seed || 1);
  const C = [clamp(it.fx || 0, -1.5, 1.5) * hw, clamp(it.fy || 0, -1.5, 1.5) * hh];
  const far = Math.max(V.dist([-hw, -hh], C), V.dist([hw, -hh], C), V.dist([hw, hh], C), V.dist([-hw, hh], C)) * 1.02;
  const irx = it.ir * hw, iry = it.ir * hh, n = clamp(it.count | 0, 1, 3000);
  ctx.save(); ctx.beginPath(); ctx.rect(-hw, -hh, it.w, it.h); ctx.clip();
  if (it.bg) { ctx.fillStyle = it.bg; ctx.fillRect(-hw, -hh, it.w, it.h); }
  ctx.fillStyle = it.color; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i + R() * 0.95) / n * TAU, c = Math.cos(a), s = Math.sin(a), j = 1 + it.jitter * (R() * 1.5 - 0.25), wr = R();
    const ix = C[0] + c * irx * j, iy = C[1] + s * iry * j, ox = C[0] + c * far, oy = C[1] + s * far;
    const dx = ox - ix, dy = oy - iy, dl = Math.hypot(dx, dy);
    if (dl < 1) continue;
    const w = it.thick * (0.3 + wr * 1.4) * 0.5, nx = -dy / dl * w, ny = dx / dl * w;
    ctx.moveTo(ix, iy); ctx.lineTo(ox + nx, oy + ny); ctx.lineTo(ox - nx, oy - ny); ctx.closePath();
  }
  ctx.fill(); ctx.restore();
}
function drawSpeed(ctx, it) {
  const hw = it.w / 2, hh = it.h / 2, R = mulberry32(it.seed || 1), n = clamp(it.count | 0, 1, 3000);
  const lmin = clamp(Math.min(it.lmin, it.lmax), 0.02, 1.2), lmax = clamp(Math.max(it.lmin, it.lmax), 0.02, 1.2);
  ctx.save(); ctx.beginPath(); ctx.rect(-hw, -hh, it.w, it.h); ctx.clip();
  if (it.bg) { ctx.fillStyle = it.bg; ctx.fillRect(-hw, -hh, it.w, it.h); }
  ctx.fillStyle = it.color; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const y = -hh + R() * it.h, len = it.w * (lmin + R() * (lmax - lmin)), x0 = -hw - it.w * 0.05 + R() * Math.max(1, it.w * 1.1 - len), w = it.thick * (0.25 + R() * 1.1);
    if (it.gapc > 0 && Math.abs(y) < it.gapc * hh) continue;
    if (it.taper === 'both') { ctx.moveTo(x0, y); ctx.lineTo(x0 + len / 2, y - w / 2); ctx.lineTo(x0 + len, y); ctx.lineTo(x0 + len / 2, y + w / 2); }
    else { ctx.moveTo(x0, y - w / 2); ctx.lineTo(x0 + len, y); ctx.lineTo(x0, y + w / 2); }
    ctx.closePath();
  }
  ctx.fill(); ctx.restore();
}
function drawFlash(ctx, it) {
  const hw = it.w / 2, hh = it.h / 2, R = mulberry32(it.seed || 1), n = clamp(it.count | 0, 3, 1500);
  const irx = Math.max(1, it.ir * hw), iry = Math.max(1, it.ir * hh), sp = newPath();
  for (let i = 0; i < n; i++) {
    const a = (i + R() * 0.8) / n * TAU, c = Math.cos(a), s = Math.sin(a), L = it.lmin + R() * (1 - it.lmin);
    const P0 = [c * irx * 0.86, s * iry * 0.86], tip = [c * (irx + (hw - irx) * L), s * (iry + (hh - iry) * L)];
    const d = V.norm(V.sub(tip, P0)), w = it.thick * (0.45 + R() * 0.9) / 2;
    sp.moveTo(P0[0] - d[1] * w, P0[1] + d[0] * w); sp.lineTo(tip[0], tip[1]); sp.lineTo(P0[0] + d[1] * w, P0[1] - d[0] * w); sp.closePath();
  }
  ctx.save(); ctx.lineJoin = 'miter'; ctx.miterLimit = 10;
  if (it.sw > 0) { ctx.strokeStyle = it.color; ctx.lineWidth = it.sw * 2; ctx.stroke(sp); }
  ctx.fillStyle = it.fill || '#fff'; ctx.fill(sp);
  ctx.beginPath(); ctx.ellipse(0, 0, irx, iry, 0, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawTone(ctx, it) {
  const hw = it.w / 2, hh = it.h / 2, clipP = newPath();
  if (it.shape === 'ellipse') clipP.ellipse(0, 0, Math.max(1, hw), Math.max(1, hh), 0, 0, TAU); else clipP.rect(-hw, -hh, it.w, it.h);
  ctx.save(); ctx.clip(clipP);
  if (it.pattern === 'solid') { ctx.fillStyle = it.color; ctx.fill(clipP); } else tonePattern(ctx, it, hw, hh, it.color);
  ctx.restore();
}
/* screentone over the box ±hw × ±hh (the caller sets the clip): dots / grad / lines / cross */
function tonePattern(ctx, it, hw, hh, color) {
  ctx.fillStyle = color; ctx.strokeStyle = color;
  const s = Math.max(1.5, +it.pitch || 0), Rr = Math.hypot(hw, hh) + s, n = Math.ceil(Rr / s), a = rad(it.angle || 0), ca = Math.cos(a), sa = Math.sin(a);
  if (it.pattern === 'lines' || it.pattern === 'cross') {
    ctx.lineWidth = Math.max(0.2, s * clamp(it.dens, 0.02, 1)); ctx.beginPath();
    for (const d of it.pattern === 'cross' ? [a, a + Math.PI / 2] : [a]) {
      const c = Math.cos(d), sn = Math.sin(d);
      for (let i = -n; i <= n; i++) { const o = i * s, px = -sn * o, py = c * o; ctx.moveTo(px - c * Rr, py - sn * Rr); ctx.lineTo(px + c * Rr, py + sn * Rr); }
    }
    ctx.stroke(); return;
  }
  const ga = rad(it.gang || 0), gx = Math.cos(ga), gy = Math.sin(ga), ext = Math.abs(gx) * hw + Math.abs(gy) * hh || 1;
  ctx.beginPath();
  let cnt = 0;
  for (let j = -n; j <= n && cnt < 400000; j++) for (let i = -n; i <= n; i++) {
    const u = i * s, v = j * s, x = u * ca - v * sa, y = u * sa + v * ca;
    if (x < -hw - s || x > hw + s || y < -hh - s || y > hh + s) continue;
    let d = it.dens;
    if (it.pattern === 'grad') d = lerp(it.dens, it.d2, clamp(((x * gx + y * gy) / ext + 1) / 2, 0, 1));
    if (d <= 0.003) continue;
    const r = s * Math.sqrt(Math.min(d, 1) / Math.PI);
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); cnt++;
  }
  ctx.fill();
}

/* ================= SVG export =================
   SvgContext takes the same Canvas 2D calls that renderPage makes and writes them out
   as SVG elements, so an SVG is drawn by exactly the same code as a PNG. Every element
   carries its whole transform (there are no transformed groups), so clip paths are all
   in page coordinates; a clip opens a <g clip-path> that ends at the matching restore(). */
const sn = v => { const r = Math.round(v * 100) / 100; return r === 0 ? '0' : String(r); };
const snp = (v, k = 1e5) => { const r = Math.round(v * k) / k; return r === 0 ? '0' : String(r); };
const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ''); // characters XML does not allow
const IDENT = [1, 0, 0, 1, 0, 0];
const matMul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function svgTransform(m) {
  if (m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1) return m[4] || m[5] ? ' transform="translate(' + sn(m[4]) + ' ' + sn(m[5]) + ')"' : '';
  return ' transform="matrix(' + snp(m[0]) + ' ' + snp(m[1]) + ' ' + snp(m[2]) + ' ' + snp(m[3]) + ' ' + snp(m[4], 1e3) + ' ' + snp(m[5], 1e3) + ')"';
}
/* A CSS colour as the canvas reads it ('#rrggbb' or 'rgba(r, g, b, a)'), or null when the canvas would ignore it. */
const colorCache = new Map();
function cssColor(v) {
  if (typeof v !== 'string') return null;
  let c = colorCache.get(v);
  if (c !== undefined) return c;
  mctx.fillStyle = '#000000'; mctx.fillStyle = v; const a = mctx.fillStyle;
  mctx.fillStyle = '#ffffff'; mctx.fillStyle = v; const b = mctx.fillStyle;
  c = a === b && typeof a === 'string' ? a : null;
  if (colorCache.size > 500) colorCache.clear();
  colorCache.set(v, c);
  return c;
}
/* fill="…" / stroke="…" with its opacity, or null when fully transparent */
function svgPaint(kind, c) {
  let hex = c, a = 1;
  const m = /^rgba?\(([^)]*)\)$/.exec(c);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    hex = '#' + p.slice(0, 3).map(v => clamp(Math.round(v) || 0, 0, 255).toString(16).padStart(2, '0')).join('');
    if (p.length > 3) a = clamp(p[3], 0, 1);
  }
  if (!(a > 0)) return null;
  return ' ' + kind + '="' + xmlEsc(hex) + '"' + (a < 1 ? ' ' + kind + '-opacity="' + snp(a, 1e3) + '"' : '');
}
/* weight, style, size and family list from a canvas font string ("700 21px "Yu Gothic", sans-serif") */
const fontParseCache = new Map();
function parseFont(f) {
  let r = fontParseCache.get(f);
  if (r) return r;
  const m = /^\s*(.*?)\s*([\d.]+)px(?:\s*\/\s*\S+)?\s+(.+?)\s*$/.exec(f) || [null, '', '10', 'sans-serif'];
  r = { weight: 400, style: '', size: +m[2], family: m[3] };
  for (const t of m[1].split(/\s+/)) { if (/^\d{3}$/.test(t)) r.weight = +t; else if (t === 'bold') r.weight = 700; else if (t === 'italic' || t === 'oblique') r.style = t; }
  if (fontParseCache.size > 500) fontParseCache.clear();
  fontParseCache.set(f, r);
  return r;
}
/* How far below a canvas text baseline the alphabetic baseline lies (null when this platform cannot measure it) */
const baselineCache = new Map();
function baselineShift(font, base) {
  if (base === 'alphabetic') return 0;
  const key = font + '\u0001' + base;
  if (baselineCache.has(key)) return baselineCache.get(key);
  const keep = mctx.textBaseline;
  mctx.font = font;
  mctx.textBaseline = 'alphabetic'; const a = mctx.measureText('M').actualBoundingBoxAscent;
  mctx.textBaseline = base; const b = mctx.measureText('M').actualBoundingBoxAscent;
  mctx.textBaseline = keep;
  const v = Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
  if (baselineCache.size > 500) baselineCache.clear();
  baselineCache.set(key, v);
  return v;
}
const SVG_BASELINE = { middle: 'central', top: 'text-before-edge', hanging: 'hanging', bottom: 'text-after-edge', ideographic: 'ideographic' };
/* "KW Antique" is the web app's own @font-face (kana from a mincho, the rest from a gothic, by
   unicode-range). Other programs do not know it, so SVG text names those fonts instead, per run. */
const SVG_ANTIQUE = [
  '"Yu Mincho", YuMincho, "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP"',
  '"Yu Gothic", YuGothic, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", "Noto Sans JP"',
];
/* [{ family, weight, text }]: the runs of a string with the fonts to name for them */
function svgFontRuns(f, t) {
  const m = /^\s*(["']?)KW Antique\1\s*(?:,\s*(.*))?$/.exec(f.family);
  if (!m) return [{ family: f.family, weight: f.weight, text: t }];
  const rest = m[2] ? ', ' + m[2] : '', bold = f.weight >= 600, runs = [];
  for (const ch of t) {
    const k = KANA_RE.test(ch) ? 0 : 1, last = runs[runs.length - 1];
    if (last && last.k === k) last.text += ch;
    else runs.push({ k, family: SVG_ANTIQUE[k] + rest, weight: k ? (bold ? 900 : 700) : (bold ? 800 : 600), text: ch });
  }
  return runs;
}
/* a font-family attribute: the platform may put the installed font first; quotes become ' where possible */
function svgFamily(css) {
  if (PLATFORM.svgFamily) css = PLATFORM.svgFamily(css) || css;
  const seen = new Set(), list = [];
  for (const m of css.matchAll(/\s*("[^"]*"|'[^']*'|[^,]+?)\s*(?:,|$)/g)) {
    const name = m[1].replace(/^["']|["']$/g, '').toLowerCase();
    if (m[1] && !seen.has(name)) { seen.add(name); list.push(m[1]); }
  }
  css = list.join(', ');
  return xmlEsc(css.includes("'") ? css : css.replace(/"/g, "'"));
}

/* A path that keeps its commands as SVG path data (the Path2D calls the core uses). */
class SvgPath {
  constructor() { this.d = []; this.open = false; this.x = 0; this.y = 0; this.x0 = 0; this.y0 = 0; }
  toString() { return this.d.join(''); }
  moveTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.d.push('M' + sn(x) + ' ' + sn(y)); this.x = this.x0 = x; this.y = this.y0 = y; this.open = true;
  }
  lineTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!this.open) { this.moveTo(x, y); return; }
    this.d.push('L' + sn(x) + ' ' + sn(y)); this.x = x; this.y = y;
  }
  closePath() { if (!this.open) return; this.d.push('Z'); this.x = this.x0; this.y = this.y0; }
  quadraticCurveTo(cx, cy, x, y) {
    if (!this.open) this.moveTo(cx, cy);
    this.d.push('Q' + sn(cx) + ' ' + sn(cy) + ' ' + sn(x) + ' ' + sn(y)); this.x = x; this.y = y;
  }
  bezierCurveTo(ax, ay, bx, by, x, y) {
    if (!this.open) this.moveTo(ax, ay);
    this.d.push('C' + sn(ax) + ' ' + sn(ay) + ' ' + sn(bx) + ' ' + sn(by) + ' ' + sn(x) + ' ' + sn(y)); this.x = x; this.y = y;
  }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc(x, y, r, a0, a1, ccw) { this.ellipse(x, y, r, r, 0, a0, a1, ccw); }
  ellipse(x, y, rx, ry, rot, a0, a1, ccw) {
    let sw;
    if (!ccw && a1 - a0 >= TAU) sw = TAU;
    else if (ccw && a0 - a1 >= TAU) sw = -TAU;
    else { sw = ((a1 - a0) % TAU + TAU) % TAU; if (ccw && sw) sw -= TAU; }
    const cr = Math.cos(rot), sr = Math.sin(rot), at = t => { const c = Math.cos(t) * rx, s = Math.sin(t) * ry; return [x + c * cr - s * sr, y + c * sr + s * cr]; };
    const p0 = at(a0);
    if (!this.open) this.moveTo(p0[0], p0[1]);
    else if (Math.abs(p0[0] - this.x) > 1e-6 || Math.abs(p0[1] - this.y) > 1e-6) this.lineTo(p0[0], p0[1]);
    if (!sw || !(rx > 0) || !(ry > 0)) return;
    // A whole turn is two half turns, with the radii written a little short: SVG viewers stretch
    // radii that are too small to reach the end points so that they fit exactly, while a rounded
    // radius that is a little long would flatten the curve. Other arcs go in quarter turns at most.
    // End points are relative (short numbers: tones and halftones are many small circles).
    const full = Math.abs(sw) >= TAU - 1e-9, n = full ? 2 : Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 2) - 1e-9));
    let ex = rx, ey = ry;
    if (full) { const fx = Math.floor((rx - 0.01) * 100 + 1e-6) / 100, fy = Math.floor((ry - 0.01) * 100 + 1e-6) / 100; if (fx > 0 && fy > 0) { ex = fx; ey = fy; } }
    const head = 'a' + sn(ex) + ' ' + sn(ey) + ' ' + snp(rot * 180 / Math.PI, 1e3) + ' 0 ' + (sw > 0 ? 1 : 0) + ' ';
    for (let i = 1; i <= n; i++) { const p = at(a0 + sw * i / n); this.d.push(head + sn(p[0] - this.x) + ' ' + sn(p[1] - this.y)); this.x = p[0]; this.y = p[1]; }
  }
  arcTo(x1, y1, x2, y2, r) {
    if (!this.open) this.moveTo(x1, y1);
    const ax = this.x - x1, ay = this.y - y1, bx = x2 - x1, by = y2 - y1, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), cr = ax * by - ay * bx;
    if (!(r > 0) || la < 1e-9 || lb < 1e-9 || Math.abs(cr) < 1e-9 * la * lb) { this.lineTo(x1, y1); return; }
    const cos = (ax * bx + ay * by) / (la * lb), d = r * Math.sqrt((1 + cos) / (1 - cos));
    const t1 = [x1 + ax / la * d, y1 + ay / la * d], t2 = [x1 + bx / lb * d, y1 + by / lb * d];
    if (Math.abs(t1[0] - this.x) > 1e-6 || Math.abs(t1[1] - this.y) > 1e-6) this.lineTo(t1[0], t1[1]);
    this.d.push('A' + sn(r) + ' ' + sn(r) + ' 0 0 ' + (cr < 0 ? 1 : 0) + ' ' + sn(t2[0]) + ' ' + sn(t2[1])); this.x = t2[0]; this.y = t2[1];
  }
}

/* The subset of CanvasRenderingContext2D that the core draws with, writing SVG. */
class SvgContext {
  constructor(w, h) {
    this.isSVG = true;
    this.width = w; this.height = h;
    this.root = { open: '', kids: [] };
    this.defs = []; this.seq = 0; this.ids = new Set(); this.imageIds = new Map();
    this.s = { m: IDENT, fill: '#000000', stroke: '#000000', lw: 1, join: 'miter', cap: 'butt', miter: 10, dash: [], dashOff: 0, alpha: 1, font: '10px sans-serif', align: 'start', base: 'alphabetic', node: this.root };
    this.stack = []; this.path = new SvgPath(); this.pathM = null;
    this.imageSmoothingEnabled = true; this.imageSmoothingQuality = 'low'; this.filter = 'none';
  }
  get fillStyle() { return this.s.fill; }
  set fillStyle(v) { const c = cssColor(v); if (c) this.s.fill = c; }
  get strokeStyle() { return this.s.stroke; }
  set strokeStyle(v) { const c = cssColor(v); if (c) this.s.stroke = c; }
  get lineWidth() { return this.s.lw; }
  set lineWidth(v) { v = +v; if (v > 0 && Number.isFinite(v)) this.s.lw = v; }
  get lineJoin() { return this.s.join; }
  set lineJoin(v) { if (v === 'miter' || v === 'round' || v === 'bevel') this.s.join = v; }
  get lineCap() { return this.s.cap; }
  set lineCap(v) { if (v === 'butt' || v === 'round' || v === 'square') this.s.cap = v; }
  get miterLimit() { return this.s.miter; }
  set miterLimit(v) { v = +v; if (v > 0 && Number.isFinite(v)) this.s.miter = v; }
  get lineDashOffset() { return this.s.dashOff; }
  set lineDashOffset(v) { v = +v; if (Number.isFinite(v)) this.s.dashOff = v; }
  get globalAlpha() { return this.s.alpha; }
  set globalAlpha(v) { v = +v; if (v >= 0 && v <= 1) this.s.alpha = v; }
  get font() { return this.s.font; }
  set font(v) { if (typeof v === 'string' && v) this.s.font = v; }
  get textAlign() { return this.s.align; }
  set textAlign(v) { this.s.align = v; }
  get textBaseline() { return this.s.base; }
  set textBaseline(v) { this.s.base = v; }
  setLineDash(a) {
    if (!Array.isArray(a) || a.some(v => !(v >= 0) || !Number.isFinite(v))) return;
    this.s.dash = a.length % 2 ? [...a, ...a] : [...a];
  }
  getLineDash() { return [...this.s.dash]; }

  save() { this.stack.push(Object.assign({}, this.s)); }
  restore() { if (this.stack.length) this.s = this.stack.pop(); }
  translate(x, y) { this.s.m = matMul(this.s.m, [1, 0, 0, 1, x, y]); }
  rotate(r) { const c = Math.cos(r), s = Math.sin(r); this.s.m = matMul(this.s.m, [c, s, -s, c, 0, 0]); }
  scale(x, y) { this.s.m = matMul(this.s.m, [x, 0, 0, y, 0, 0]); }
  transform(a, b, c, d, e, f) { this.s.m = matMul(this.s.m, [a, b, c, d, e, f]); }
  setTransform(a, b, c, d, e, f) { this.s.m = a && typeof a === 'object' ? [a.a, a.b, a.c, a.d, a.e, a.f] : a === undefined ? IDENT : [a, b, c, d, e, f]; }
  resetTransform() { this.s.m = IDENT; }
  getTransform() { const m = this.s.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; }

  beginPath() { this.path = new SvgPath(); this.pathM = null; }
  _p() { if (!this.pathM) this.pathM = this.s.m; return this.path; }
  moveTo(x, y) { this._p().moveTo(x, y); }
  lineTo(x, y) { this._p().lineTo(x, y); }
  closePath() { this._p().closePath(); }
  quadraticCurveTo(a, b, c, d) { this._p().quadraticCurveTo(a, b, c, d); }
  bezierCurveTo(a, b, c, d, e, f) { this._p().bezierCurveTo(a, b, c, d, e, f); }
  rect(x, y, w, h) { this._p().rect(x, y, w, h); }
  arc(x, y, r, a0, a1, ccw) { this._p().arc(x, y, r, a0, a1, ccw); }
  ellipse(x, y, rx, ry, rot, a0, a1, ccw) { this._p().ellipse(x, y, rx, ry, rot, a0, a1, ccw); }
  arcTo(x1, y1, x2, y2, r) { this._p().arcTo(x1, y1, x2, y2, r); }
  // fill(path?, rule?) / stroke(path?) / clip(path?, rule?): a path given here is in the current transform,
  // the current path in the transform it was started in (as on a canvas)
  _args(a, b) { return a instanceof SvgPath ? [a, b, this.s.m] : [this.path, a, this.pathM || this.s.m]; }

  _id(p) { return 'kw-' + p + (++this.seq); }
  _emit(el) { this.s.node.kids.push(el); }
  _open(tag) { const g = { open: tag, kids: [] }; this.s.node.kids.push(g); this.s.node = g; }
  _alpha() { return this.s.alpha < 1 ? ' opacity="' + snp(this.s.alpha, 1e3) + '"' : ''; }
  _strokeAttrs() {
    const s = this.s;
    return ' stroke-width="' + snp(s.lw, 1e3) + '"' + (s.join !== 'miter' ? ' stroke-linejoin="' + s.join + '"' : ' stroke-miterlimit="' + snp(s.miter, 1e3) + '"') +
      (s.cap !== 'butt' ? ' stroke-linecap="' + s.cap + '"' : '') +
      (s.dash.length && s.dash.some(v => v > 0) ? ' stroke-dasharray="' + s.dash.map(v => snp(v, 1e4)).join(' ') + '"' + (s.dashOff ? ' stroke-dashoffset="' + snp(s.dashOff, 1e3) + '"' : '') : '');
  }
  /* open a group named after a panel or an item; it ends at the matching restore() */
  svgGroup(id, kind) {
    let a = '';
    if (typeof id === 'string' && /^[A-Za-z_][\w.-]*$/.test(id) && !id.startsWith('kw-') && !this.ids.has(id)) { this.ids.add(id); a = ' id="' + id + '"'; }
    this._open('<g' + a + (kind ? ' class="' + xmlEsc(kind) + '"' : '') + '>');
  }
  fill(a, b) {
    const [p, rule, m] = this._args(a, b), paint = svgPaint('fill', this.s.fill);
    if (!p.d.length || !paint) return;
    this._emit('<path d="' + p + '"' + paint + (rule === 'evenodd' ? ' fill-rule="evenodd"' : '') + this._alpha() + svgTransform(m) + '/>');
  }
  stroke(a) {
    const [p, , m] = this._args(a), paint = svgPaint('stroke', this.s.stroke);
    if (!p.d.length || !paint) return;
    this._emit('<path d="' + p + '" fill="none"' + paint + this._strokeAttrs() + this._alpha() + svgTransform(m) + '/>');
  }
  clip(a, b) {
    const [p, rule, m] = this._args(a, b), id = this._id('c');
    this.defs.push('<clipPath id="' + id + '" clipPathUnits="userSpaceOnUse"><path d="' + (p.d.length ? p : 'M0 0') + '"' + (rule === 'evenodd' ? ' clip-rule="evenodd"' : '') + svgTransform(m) + '/></clipPath>');
    this._open('<g clip-path="url(#' + id + ')">');
  }
  fillRect(x, y, w, h) { const p = new SvgPath(); p.rect(x, y, w, h); this.fill(p); }
  strokeRect(x, y, w, h) { const p = new SvgPath(); p.rect(x, y, w, h); this.stroke(p); }
  clearRect() {}
  measureText(t) { mctx.font = this.s.font; return mctx.measureText(t); }
  fillText(t, x, y) { this._text(t, x, y, true); }
  strokeText(t, x, y) { this._text(t, x, y, false); }
  _text(t, x, y, fill) {
    t = String(t ?? '');
    const paint = svgPaint(fill ? 'fill' : 'stroke', fill ? this.s.fill : this.s.stroke);
    if (!t || !paint || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const f = parseFont(this.s.font), al = this.s.align, shift = baselineShift(this.s.font, this.s.base), runs = svgFontRuns(f, t);
    const fontAttrs = r => ' font-family="' + svgFamily(r.family) + '"' + (r.weight !== 400 ? ' font-weight="' + r.weight + '"' : '');
    let a = ' x="' + sn(x) + '" y="' + sn(y + (shift || 0)) + '"';
    if (shift == null && SVG_BASELINE[this.s.base]) a += ' dominant-baseline="' + SVG_BASELINE[this.s.base] + '"';
    if (runs.length === 1) a += fontAttrs(runs[0]);
    a += ' font-size="' + snp(f.size, 1e3) + '"' + (f.style ? ' font-style="' + f.style + '"' : '');
    if (al === 'center') a += ' text-anchor="middle"'; else if (al === 'right' || al === 'end') a += ' text-anchor="end"';
    a += fill ? paint : ' fill="none"' + paint + this._strokeAttrs();
    if (/^\s|\s$|\s\s/.test(t)) a += ' xml:space="preserve"';
    const body = runs.length === 1 ? xmlEsc(t) : runs.map(r => '<tspan' + fontAttrs(r) + '>' + xmlEsc(r.text) + '</tspan>').join('');
    this._emit('<text' + a + this._alpha() + svgTransform(this.s.m) + '>' + body + '</text>');
  }
  /* img: a source from svgImageSource, a canvas, or an image element with a data: URL */
  drawImage(img, ...a) {
    let href = null, iw = 0, ih = 0;
    if (img && img.svgHref) { href = img.svgHref; iw = img.width; ih = img.height; }
    else if (img && typeof img.toDataURL === 'function') { href = img.toDataURL('image/png'); iw = img.width; ih = img.height; }
    else if (img && typeof img.src === 'string') { href = img.src; iw = img.naturalWidth || img.width; ih = img.naturalHeight || img.height; }
    if (!href || !(iw > 0) || !(ih > 0)) return;
    let sx = 0, sy = 0, sw = iw, sh = ih, dx, dy, dw, dh;
    if (a.length >= 8) [sx, sy, sw, sh, dx, dy, dw, dh] = a;
    else if (a.length >= 4) [dx, dy, dw, dh] = a;
    else { [dx, dy] = a; dw = iw; dh = ih; }
    if (![sx, sy, sw, sh, dx, dy, dw, dh].every(Number.isFinite) || !dw || !dh || !sw || !sh) return;
    let id = this.imageIds.get(href);
    if (!id) {
      id = this._id('img'); this.imageIds.set(href, id);
      this.defs.push('<image id="' + id + '" width="' + iw + '" height="' + ih + '" preserveAspectRatio="none" xlink:href="' + xmlEsc(href) + '"/>');
    }
    const kx = dw / sw, ky = dh / sh, use = '<use xlink:href="#' + id + '"' + this._alpha() + svgTransform(matMul(this.s.m, [kx, 0, 0, ky, dx - sx * kx, dy - sy * ky])) + '/>';
    if (sx <= 0 && sy <= 0 && sx + sw >= iw && sy + sh >= ih) { this._emit(use); return; }
    const p = new SvgPath(), cid = this._id('c');
    p.rect(dx, dy, dw, dh);
    this.defs.push('<clipPath id="' + cid + '" clipPathUnits="userSpaceOnUse"><path d="' + p + '"' + svgTransform(this.s.m) + '/></clipPath>');
    this._emit('<g clip-path="url(#' + cid + ')">' + use + '</g>');
  }

  /* the finished document; o: { width, height (attribute values), title, css } */
  toSVG(o = {}) {
    const body = [], ser = n => {
      for (const k of n.kids) {
        if (typeof k === 'string') { body.push(k); continue; }
        const at = body.length; body.push(k.open);
        ser(k);
        if (body.length === at + 1) body.length = at; else body.push('</g>');
      }
    };
    ser(this.root);
    const W = sn(this.width), H = sn(this.height);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="' + xmlEsc(o.width ?? W) + '" height="' + xmlEsc(o.height ?? H) + '" viewBox="0 0 ' + W + ' ' + H + '">\n' +
      (o.title ? '<title>' + xmlEsc(o.title) + '</title>\n' : '') +
      (o.css ? '<style type="text/css"><![CDATA[\n' + o.css.replace(/\]\]>/g, '') + '\n]]></style>\n' : '') +
      (this.defs.length ? '<defs>\n' + this.defs.join('\n') + '\n</defs>\n' : '') +
      body.join('\n') + '\n</svg>\n';
  }
}

/* Images for the SVG: the original file when it is shown as is, otherwise a copy with
   grayscale / brightness / contrast / 2-tone applied, at the image's full size. */
const svgImgCache = new Map();
function svgImageSource(id, im) {
  const a = project.assets[id], img = PLATFORM.image(id);
  if (!a || !img) return null;
  const mono = im.mode === 'mono';
  if (!mono && !im.gray && (im.bright ?? 100) === 100 && (im.contrast ?? 100) === 100) return { svgHref: a.src, width: a.w, height: a.h };
  const key = [id, a.w, a.h, mono ? 1 : 0, im.gray ? 1 : 0, im.bright, im.contrast, mono ? im.thr : ''].join('|');
  let r = svgImgCache.get(key);
  if (r) return r;
  // the same steps as on the canvas: a CSS filter where the platform has one, else the pixel maths
  const c = PLATFORM.createCanvas(a.w, a.h), x = c.getContext('2d', { willReadFrequently: true });
  if (!mono && PLATFORM.supportsFilter) { x.filter = cssFilter(im); x.drawImage(img, 0, 0, a.w, a.h); x.filter = 'none'; }
  else {
    x.drawImage(img, 0, 0, a.w, a.h);
    const data = x.getImageData(0, 0, a.w, a.h);
    adjustPixels(data.data, im);
    x.putImageData(data, 0, 0);
  }
  const jpeg = !mono && /^data:image\/jpeg/i.test(a.src);
  r = { svgHref: c.toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.92), width: a.w, height: a.h };
  if (svgImgCache.size > 8) svgImgCache.delete(svgImgCache.keys().next().value);
  svgImgCache.set(key, r);
  return r;
}
/* Font rules for an SVG page: the fonts embedded in the project and the Google Fonts
   the app uses (browsers that open the SVG load them). */
function svgFontCSS(page) {
  const ids = new Set();
  for (const it of page.items) if (!it.hidden && (it.type === 'bubble' || it.type === 'text') && it.text) ids.add(it.font);
  if (!ids.size) return '';
  const fams = new Set(['Zen+Kaku+Gothic+New:wght@400;500;700']), faces = [];
  for (const id of ids) {
    const f = fontSpec(id);
    if (f.web) fams.add(f.web);
    if (f.id === 'dela') fams.add('Dela+Gothic+One');
    if (f.id === 'antique') fams.add('Zen+Antique');
    if (typeof f.id === 'string' && f.id.startsWith('custom:')) {
      const name = f.id.slice(7).replace(/["\\;{}]/g, ''), pf = project.fonts.find(x => x.name.replace(/["\\;{}]/g, '') === name);
      if (pf) faces.push('@font-face{font-family:"' + name + '";src:url(' + pf.src + ')}');
    }
  }
  return ['@import url("https://fonts.googleapis.com/css2?family=' + [...fams].join('&family=') + '&display=swap");', ...faces].join('\n');
}
/* One page as an SVG document (a string). o: { transparent, width, height, title, overlay(ctx) }.
   width / height are the size attributes; by default the paper's size in mm, or the page's px. */
function renderPageSVG(page, o = {}) {
  const W = project.page.w, H = project.page.h, mm = project.page.mm, ctx = new SvgContext(W, H);
  recordPaths = true;
  try {
    renderPage(ctx, page, { transparent: !!o.transparent });
    if (o.overlay) o.overlay(ctx);
  } finally { recordPaths = false; }
  const size = o.width && o.height ? [o.width, o.height] : mm ? [mm[0] + 'mm', mm[1] + 'mm'] : [W, H];
  return ctx.toSVG({ width: size[0], height: size[1], title: o.title, css: svgFontCSS(page) });
}
