'use strict';
// npm test: build the example, edit it, render it, and check the results.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const bin = path.join(__dirname, '..', 'bin', 'komawari.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komawari-'));
const run = (...args) => JSON.parse(execFileSync(process.execPath, [bin, ...args, '--compact'], { encoding: 'utf8' }));
const check = (cond, msg) => { if (!cond) { console.error('NG:', msg); process.exit(1); } console.log('ok:', msg); };

const ex = run('example', path.join(dir, 'work'));
check(ex.ok && ex.files.includes('spec.json'), 'example をコピーできる');
const b = run('build', path.join(dir, 'work', 'spec.json'), '-o', path.join(dir, 'story.manga.json'), '--render', path.join(dir, 'prev'), '--width', '600');
check(b.ok && b.pages === 2 && b.rendered.files.length === 2, 'spec から2ページを作って書き出せる');
check(b.rendered.files.every(f => fs.statSync(f.file).size > 1000 && f.width === 600), 'プレビュー画像が幅600pxで出る');
fs.writeFileSync(path.join(dir, 'ops.json'), JSON.stringify([{ op: 'bubble', page: 1, panel: 4, text: 'テスト', id: 'smoke1' }, { op: 'split', page: 2, panel: 1, dir: 'v' }]));
const a = run('apply', path.join(dir, 'story.manga.json'), path.join(dir, 'ops.json'));
check(a.ok && a.results[0].id === 'smoke1', '操作を適用できる');
const i = run('info', path.join(dir, 'story.manga.json'), '--page', '1');
check(i.ok && i.pages[0].items.some(x => x.id === 'smoke1' && x.panel === 4), 'info に追加した吹き出しが出る');
fs.writeFileSync(path.join(dir, 'shapes.json'), JSON.stringify([
  { op: 'shape', page: 1, panel: 4, shape: 'rect', id: 'rc1', size: 0.5, at: [0.4, 0.5] },
  { op: 'shape', page: 1, panel: 4, shape: 'ellipse', id: 'el1', size: 0.5, at: [0.6, 0.5], fill: '#cccccc', line: 'dashed', pattern: 'dots' },
  { op: 'combine', ids: ['el1', 'rc1'], mode: 'subtract', id: 'cut1' },
  { op: 'shape', page: 2, points: [[0.1, 0.1], [0.4, 0.1], [0.25, 0.4]], id: 'tri', strokeAlign: 'outside' },
]));
const sa = run('apply', path.join(dir, 'story.manga.json'), path.join(dir, 'shapes.json'));
check(sa.ok && sa.results[2].id === 'cut1', '図形を追加して型抜きで結合できる');
const si = run('info', path.join(dir, 'story.manga.json'));
check(si.pages[0].items.some(x => x.id === 'cut1' && x.type === 'shape' && x.shape === 'path' && x.fill === '#ffffff') && !si.pages[0].items.some(x => x.id === 'rc1' || x.id === 'el1') && si.pages[1].items.some(x => x.id === 'tri' && x.vertices === 3), 'info に結合した図形と自由な多角形が出る');
fs.writeFileSync(path.join(dir, 'crop.json'), JSON.stringify([
  { op: 'image', page: 1, src: path.join(dir, 'work', 'person.jpg'), id: 'crop1', at: [0.5, 0.5], width: 0.2, crop: [0.25, 0, 0.75, 0.5] },
  { op: 'set', id: 'crop1', crop: [0.25, 0, 0.5, 0.5] },
]));
const ca = run('apply', path.join(dir, 'story.manga.json'), path.join(dir, 'crop.json'));
const cinfo = run('info', path.join(dir, 'story.manga.json'), '--page', '1'), ci = cinfo.pages[0].items.find(x => x.id === 'crop1'), h0 = cinfo.frame.w * 0.2 / 0.75;
// person.jpg is 900x1200: the first crop is 450x600 px, the second 225x600 px at the same scale
check(ca.ok && ci && ci.crop.join() === '0.25,0,0.5,0.5' && Math.abs(ci.box[3] - h0) < 2 && Math.abs(ci.box[2] / ci.box[3] - 0.375) < 0.01, '自由配置の画像をトリミングでき、set で範囲を変えても位置と縮尺が保たれる');
let badCrop;
try { execFileSync(process.execPath, [bin, 'apply', path.join(dir, 'story.manga.json'), '-'], { input: JSON.stringify([{ op: 'image', page: 1, panel: 1, crop: [0, 0, 0.5, 0.5] }]), encoding: 'utf8' }); } catch (err) { badCrop = JSON.parse(err.stdout); }
check(badCrop && badCrop.ok === false && /zoom/.test(badCrop.hint), 'コマの画像に crop を付けるとヒントが返る');
fs.writeFileSync(path.join(dir, 'prune.json'), JSON.stringify([{ op: 'clear', page: 1, what: 'images' }, { op: 'remove', id: 'crop1' }, { op: 'clear', page: 2, what: 'images' }, { op: 'image', page: 1, panel: 1, asset: 'img1' }, { op: 'assets.prune' }]));
const pr = run('apply', path.join(dir, 'story.manga.json'), path.join(dir, 'prune.json')), pruned = pr.results[4];
const after = run('info', path.join(dir, 'story.manga.json')).assets;
// person.jpg and hills.jpg are no longer used; sky.jpg (put back) and the free chara.png stay
check(pr.ok && pruned.removed.map(x => x.name).sort().join() === 'hills.jpg,person.jpg' && after.map(a => a.id).join() === 'img1,img4' && after.every(a => a.used), '使っていない画像をまとめて削除でき、使っている画像は残る');
const r = run('render', path.join(dir, 'story.manga.json'), '-o', path.join(dir, 'final', 'p{n}.jpg'), '--page', 'all', '--scale', '0.5');
check(r.ok && r.files.length === 2 && r.files[0].width === 910, 'JPEGで縮小書き出しできる');
const sv = run('render', path.join(dir, 'story.manga.json'), '-o', path.join(dir, 'vector', 'p{n}.svg'), '--page', 'all', '--dpi', '600');
check(sv.ok && sv.files.length === 2 && sv.files.every(f => f.unit === 'mm' && f.width === 182 && /\.svg$/.test(f.file) && fs.readFileSync(f.file, 'utf8').includes('viewBox="0 0 1820 2570"')) && sv.warnings.some(w => /--dpi/.test(w)), '拡張子 .svg でSVGに書き出せる（--dpi は使わず実寸のmm）');
let bad;
try { execFileSync(process.execPath, [bin, 'validate', '-'], { input: '[{"op":"bubbel","text":"x"}]', encoding: 'utf8' }); } catch (err) { bad = JSON.parse(err.stdout); }
check(bad && bad.ok === false && /bubble/.test(bad.hint), '間違いには直し方のヒントが返る');
fs.rmSync(dir, { recursive: true, force: true });
console.log('all ok');
