'use strict';
// npm test: SVG export. The pictures themselves are drawn by the same code as the PNG,
// so this checks the document: structure, references, names, colours, text and options.
const path = require('path');
const E = require('../lib/engine');
const OPS = require('../lib/ops');
const createCore = require('../lib/core.cjs');
const { K } = E;
let failed = 0;
const check = (cond, msg) => { if (!cond) { failed++; console.error('NG:', msg); } else console.log('ok:', msg); };
const count = (s, re) => (s.match(re) || []).length;

// every <g>, <text>, <clipPath> closed, every #reference defined, no bad numbers
function wellFormed(svg) {
  const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const refs = [...svg.matchAll(/url\(#([^)]+)\)|xlink:href="#([^"]+)"/g)].map(m => m[1] || m[2]);
  return svg.startsWith('<?xml') && count(svg, /<svg[ >]/g) === 1 && svg.trimEnd().endsWith('</svg>') &&
    count(svg, /<g[ >]/g) === count(svg, /<\/g>/g) && count(svg, /<text[ >]/g) === count(svg, /<\/text>/g) &&
    count(svg, /<tspan[ >]/g) === count(svg, /<\/tspan>/g) && count(svg, /<clipPath /g) === count(svg, /<\/clipPath>/g) &&
    refs.length > 0 && refs.every(r => ids.has(r)) && !/NaN|undefined|Infinity/.test(svg.replace(/xlink:href="data:[^"]*"/g, ''));
}

(async () => {
  const demo = path.join(__dirname, '..', 'examples', 'demo');
  E.newProject({ size: 'B5', title: 'SVGテスト' });
  K.project.pages.push(K.newPage());
  await OPS.runOps([
    { op: 'layout', page: 1, template: 'basic-5' },
    { op: 'image', page: 1, panel: 1, src: 'sky.jpg' },
    { op: 'image', page: 1, panel: 2, src: 'sky.jpg', gray: true },
    { op: 'image', page: 1, panel: 3, src: 'hills.jpg', mode: 'halftone' },
    { op: 'image', page: 1, src: 'chara.png', id: 'pic', at: [0.5, 0.5], width: 0.2, crop: [0.1, 0.1, 0.9, 0.9] },
    { op: 'bubble', page: 1, panel: 1, id: 'b1', text: 'こんにちは', shape: 'round' },
    { op: 'bubble', page: 1, panel: 4, id: 'b2', text: 'A<B&C', vertical: false, shape: 'cloud', font: 'gothic' },
    { op: 'sfx', page: 1, panel: 5, id: 's1', text: 'ドン' },
    { op: 'effect', page: 1, panel: 4, kind: 'focus', id: 'f1' },
    { op: 'shape', page: 1, panel: 5, shape: 'ellipse', id: 'el1', size: 0.3, line: 'dashed' },
  ], { baseDir: demo });
  const page = K.project.pages[0];
  const [r] = await E.renderPages([0], { format: 'svg' }), svg = r.buffer.toString('utf8');
  check(r.format === 'svg' && r.unit === 'mm' && r.width === 182 && wellFormed(svg), 'SVGとして閉じた文書になり、参照（クリップ・画像）はすべて定義されている');
  check(svg.includes('width="182mm" height="257mm" viewBox="0 0 1820 2570"'), '大きさは用紙の実寸（mm）、座標はページのpx');
  check(/<g id="b1" class="bubble">/.test(svg) && /<g id="s1" class="text">/.test(svg) && /<g id="f1" class="focus">/.test(svg) && /<g id="el1" class="shape">/.test(svg) && /<g id="pic" class="image">/.test(svg) && /<g id="frames" class="frames">/.test(svg), 'アイテムとコマ枠は id 付きのグループになる');
  check(count(svg, /<image id=/g) === 3, '同じ画像は1回だけ埋め込まれる（sky.jpg・グレーにした sky.jpg・chara.png）');
  check(/<g clip-path="url\(#kw-c\d+\)"><use xlink:href="#kw-img\d+"/.test(svg), 'トリミングした画像は切り抜き付きで入る');
  check(svg.includes('>A&lt;B&amp;C</text>'), 'セリフの記号はエスケープされる');
  check(/<text [^>]*font-family="[^"]+"[^>]*>こ<\/text>/.test(svg) && /<text [^>]*>ド<\/text>/.test(svg), 'セリフと効果音は文字のまま入る');
  check(/stroke-dasharray="/.test(svg) && /[Aa][\d.]+ [\d.]+ [\d.-]+ 0 [01] [\d.-]+ [\d.-]+/.test(svg), '破線と曲線（楕円・角丸）は線のまま入る');
  check(svg.includes('fonts.googleapis.com/css2?family=') && svg.includes('Dela+Gothic+One'), 'Webフォントの読み込みが入る');

  // canvas colour rules: invalid colours are ignored, translucent ones become an opacity
  const b1 = page.items.find(it => it.id === 'b1');
  b1.fill = 'rgba(255, 0, 0, 0.5)';
  const half = K.renderPageSVG(page);
  check(/fill="#ff0000" fill-opacity="0.5"/.test(half), '半透明の色は色と不透明度に分かれる');
  b1.fill = 'transparent'; b1.stroke = 'not-a-colour';
  const none = K.renderPageSVG(page);
  check(!/fill="#ff0000"/.test(none) && wellFormed(none), '透明な塗りは書かず、読めない色は無視する（キャンバスと同じ）');

  // background
  page.bg = '#fff8e8';
  check(K.renderPageSVG(page).includes('fill="#fff8e8"') && !K.renderPageSVG(page, { transparent: true }).includes('fill="#fff8e8"'), '--transparent でページの背景を書かない');

  // the overlay used by --annotate draws into the same SVG
  const [ann] = await E.renderPages([0], { format: 'svg', annotate: true, width: 1000 });
  const annSvg = ann.buffer.toString('utf8');
  check(ann.unit === 'px' && annSvg.includes('width="1000" height="1412"') && annSvg.includes('>b1</text>') && wellFormed(annSvg), '--width では px の大きさになり、--annotate の番号とidも入る');

  // the web app's アンチック font (KW Antique) is written as real fonts, per run
  const K2 = createCore(Object.assign({}, E.PLATFORM, { splitFont: null, svgFamily: null }));
  K2.project = K2.newProject('B5');
  const pg = K2.newPage();
  K2.project.pages.push(pg);
  pg.items.push(K2.makeText(500, 500, { text: 'あ漢字いABC', font: 'antique', vertical: false, bold: false }));
  const anti = K2.renderPageSVG(pg);
  check(!/font-family="[^"]*KW Antique/.test(anti) && /<tspan font-family="'Yu Mincho'[^"]*" font-weight="600">あ<\/tspan><tspan font-family="'Yu Gothic'[^"]*" font-weight="700">漢字<\/tspan><tspan font-family="'Yu Mincho'[^"]*" font-weight="600">い<\/tspan>/.test(anti), 'アンチック風は かな＝明朝・それ以外＝ゴシック の実在のフォント名で書く');
  check(anti.includes(`font-family="'Yu Gothic', YuGothic, 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Noto Sans CJK JP', 'Noto Sans JP', 'Zen Antique', 'Zen Kaku Gothic New', sans-serif"`), 'フォント名の並びは重複なし');

  if (failed) { console.error(`svg: ${failed} failed`); process.exit(1); }
  console.log('svg all ok');
})().catch(err => { console.error(err); process.exit(1); });
