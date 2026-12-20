# komawari

シンプルなマンガ作成ツールです。Webページ版と CLI 版があり、人間も AI もマンガを作れます。コマ割り・画像・吹き出し・効果音・効果線・トーン・図形をJSONで指定してマンガのページを組み立て、PNG / JPEG / WebP に好きな解像度で、またはベクター形式の SVG で書き出します。LLMがそのまま使えるように、入力も出力もJSONで、間違えたときは直し方のヒントを返します。

作った作品ファイル（`.manga.json`）はWebアプリでそのまま開けるので、「LLMに下書きさせて、人が画面で仕上げる」使い方ができます。

## 必要なもの

- Node.js 18 以上（Windows / macOS / Linux）

## インストール

```sh
cd komawari
npm install          # 描画ライブラリ（@napi-rs/canvas）を入れる
npm link             # どこからでも komawari コマンドで使えるようにする（任意）
komawari --help
```

`npm link` をしない場合は `node bin/komawari.js …` で同じように使えます。

## 3分で試す

```sh
komawari example work                     # サンプルの spec.json と画像をコピー
komawari build work/spec.json --render --annotate --width 1000
komawari info work/spec.manga.json        # コマ番号・アイテムid・警告をJSONで確認
komawari render work/spec.manga.json -o final/ --dpi 600   # 印刷用に書き出し
komawari render work/spec.manga.json -o vector/ --format svg   # SVG（ベクター）で書き出し
```

`--annotate` を付けたプレビューには、コマの読み順番号（青丸）とアイテムのid（赤ラベル）が入ります。

## SVGで書き出す

Webアプリでは「書き出し」で形式に「SVG」を選びます。CLI では `--format svg` を付けるか、`-o page.svg` のように拡張子を `.svg` にします。

- コマ枠・吹き出し・効果線・トーン・図形はパスのまま、セリフや効果音は文字のまま入るので、Illustrator や Inkscape などで開いて手直しできます。コマやアイテムは id 付きのグループになっています
- 大きさは用紙の実寸（B5なら182×257mm）です。実寸のない用紙サイズではページのpx、CLI で `--width` / `--height` / `--scale` を付けたときはそのpxになります。`--dpi` と `--quality` は使いません
- 読み込んだ画像はファイルの中に埋め込まれます（同じ画像は1回だけ）。グレー・明るさ・コントラスト・2値化をかけた画像は、かけた状態で埋め込みます
- 文字はフォント名で記録されます。開くPCに同じフォントがないと別のフォントで表示されるため、どこでも同じ見た目が必要なときは PNG を使ってください。ブラウザで開いたときは Google Fonts のフォントを読み込みます

## LLMに使わせる

エージェントには次のように頼むと確実です。

> `komawari guide` を読んでから、komawari CLI でマンガのページを作ってください。画像は ./images にあります。spec.json を書いて build し、--annotate 付きのプレビューを見て ops.json で直してください。

- `komawari guide` … LLM向けの使い方（spec・操作・座標・セリフのコツ）。`GUIDE.md` と同じ内容
- `komawari schema` … すべての操作と項目の型をJSONで
- Claude Code で使う場合は `agent/SKILL.md` を `.claude/skills/komawari/SKILL.md` にコピーすると、マンガ制作の依頼で自動的に参照されます

基本は「ページ全体を `spec.json` に書いて `build`」→「プレビューを見て、直す点を操作の配列にして `apply`」の繰り返しです。

## フォント

Windows / macOS ではOSの游ゴシック・游明朝・ヒラギノが使われ、セリフの標準（アンチック風：かなは明朝、漢字はゴシック）もそのまま再現されます。効果音用の Dela Gothic One などWebアプリと同じWebフォントは、次のコマンドで Google Fonts から取得します（`~/.komawari/fonts` に保存）。

```sh
komawari fonts                 # 各フォントが何で描かれるかを確認
komawari fonts fetch dela      # 効果音の標準フォント
komawari fonts fetch all       # Webアプリと同じフォントを全部
```

日本語フォントのないLinuxでは `komawari fonts fetch base` も実行してください。会社のネットワークなどプロキシ経由の環境では、`HTTPS_PROXY` に加えて `NODE_USE_ENV_PROXY=1` を設定します（Node 22.21 以降）。

## フォルダの構成

```
src/core.js          共通コア（コマ割り・縦書き組版・吹き出し・効果・描画）。Webアプリと CLI の両方がここから作られる
src/web/             Webアプリ固有の部分（画面・操作・保存）
lib/core.cjs         src/core.js から生成した CLI 用のコア（npm run build で再生成）
lib/                 CLI（engine: 描画と入出力、ops: 操作と spec、info: 状態と警告、cli: コマンド）
web/index.html       Webアプリ（1ファイル。ダブルクリックでオフラインでも使える）
examples/demo/       サンプルの spec.json と画像（画像は動作確認用に作った絵）
GUIDE.md             LLM向けガイド（komawari guide の中身）
```

コアを直したら `npm run build` で `lib/core.cjs` と `web/index.html` の両方を作り直します。`npm test` で図形の結合の検証（test/geometry.js）と簡単な動作確認（test/smoke.js）ができます。

## プログラムから使う

```js
const kw = require('./komawari');
kw.newProject({ size: 'B5', title: 'テスト' });
kw.core.project.pages.push(kw.core.newPage());
await kw.runOps([{ op: 'layout', page: 1, template: 'basic-5' }, { op: 'bubble', page: 1, panel: 1, text: 'やあ' }]);
kw.saveProject('test.manga.json');
const [png] = await kw.renderPages([0], { width: 2000 });   // png.buffer に画像
const [svg] = await kw.renderPages([0], { format: 'svg' });  // svg.buffer にSVG（UTF-8）
```

## 注意点

- Windows の PowerShell で標準入力に日本語のJSONを流すと文字化けすることがあるため、JSONはファイルに保存して渡すのが確実です
- PNG / JPEG / WebP で書き出せる大きさは一辺16,384px・2億画素までです

## ライセンス
- MIT
- Google Fonts のフォントは SIL Open Font License です
