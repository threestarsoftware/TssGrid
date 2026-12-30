# TssGrid

軽量・ノービルド・**日本語IMEに強い**編集グリッド（vanilla JS / 依存なし / MIT）。

Excel ライクなセル入力・範囲選択・フィル（連番/2D）・コピペ（Excel相互）・Undo/Redo を、
バンドラ無し・`<script>` 一発で使える小さなコンポーネントとして提供する。

## なぜ作ったか

無料の Web グリッドは「日本語IMEが弱い」「商用は有料化」「中国製で採用しづらい」のどれかに当たりがち。
TssGrid は **IME堅牢 × ノービルド × MIT** を満たすことを目的にしている。

主要グリッド（Handsontable / AG Grid / jspreadsheet CE / SpreadJS）との**機能比較と立ち位置**は → [`examples/compare.html`](https://tssgrid.threestarsoftware.co.jp/examples/compare.html)（他社が強い領域＝TssGridの伸びしろも正直に併記）。

## 導入事例（Showcase）— 使ってる方へ 📣

TssGrid を使っている会社・ブランドを [`examples/showcase.html`](https://tssgrid.threestarsoftware.co.jp/examples/showcase.html) に**無料・承認制**で掲載します（個人・小規模も歓迎）。掲載すると**サイトURLへリンク**（被リンク）し、相互に宣伝になります。
- **申請**: [導入事例の掲載申請（GitHub Issue）](https://github.com/threestarsoftware/TssGrid/issues/new?template=showcase.yml) から、会社名＋ロゴ（PNG/JPG・200KB目安）を送るだけ。内容を確認のうえ承認・掲載します（スパム防止のため承認制）。
- **バッジ**: 採用いただいた方は `Powered by TssGrid` バッジを自社サイトに貼っていただけると嬉しいです（任意）。

> 仕組み: 申請(Issue) → メンテナが `showcase/adopters.js` に追記（＝承認）→ ページに表示。サーバー不要・GitHub だけで完結。

## 特長

- **IME堅牢**: アクティブセルに常時フォーカスした本物の `<input>` を重ねる方式。「あ」が「a」に化けない / 変換確定の Enter でセルが飛ばない。
- **ノービルド**: 素の HTML/JS。`file://` で直接開ける（外部Excelからの貼り付けのみ http 推奨。後述）。
- **依存なし / MIT**: 商用利用可。
- 範囲選択（ドラッグ / Shift+矢印 / Shift+クリック）、フィルハンドル（連番 / 2D矩形）、Excel相互コピペ、Undo/Redo。
- **Undo を上位で共有**: `HistoryManager` を外出しにし、複数グリッドへ同じインスタンスを注入すると **1本の Undo タイムライン**になる。

## クイックスタート

```html
<link rel="stylesheet" href="src/tssgrid.css">
<div id="grid"></div>
<script src="src/tssgrid.js"></script>
<script>
  const grid = new TssGrid(document.getElementById('grid'), {
    headers: ['名前', 'よみ', '数値'],
    data: [['彩瀬', 'あやせ', '1'], ['', '', '2']],
  });
  // 値の取得
  // grid.getData()  -> string[][]
</script>
```

**npm / バンドラ（Vite・Webpack・Next・Nuxt・Angular …）**:

```bash
npm i @threestarsoftware/tssgrid
```
```js
import { TssGrid, HistoryManager } from '@threestarsoftware/tssgrid';
import '@threestarsoftware/tssgrid/tssgrid.css';
// プラグインは個別に: import '@threestarsoftware/tssgrid/plugins/tss-merge.js'
```
**型定義 (`.d.ts`) 同梱**なので TypeScript ではそのまま補完が効きます（APIリファレンス → [tssgrid…/api](https://tssgrid.threestarsoftware.co.jp/api.html)）。

**プラグインの型（TypeScript）**: 主なプラグインは **`.d.ts` 同梱で `import` するだけで型が効きます**（`.js` 付きで import）:
```ts
import TssCombo from '@threestarsoftware/tssgrid/plugins/tss-combo.js';   // ← 型が効く
// 対応: tss-combo / tss-autocomplete / tss-cascade / tss-calendar / tss-datetime / tg-time / tss-comment / tss-hyperlink
//       tss-filter / tss-sort / tss-merge / tss-sum / tss-toggle（usePlugin 系も）
columns: [{ data: 'pay', editor: TssCombo({ options: [{ value: '01', label: '現金' }], other: { value: '99', label: 'その他' }, codeField: 'payCode' }) }];
```
上に無いプラグイン（`format` ヘルパ系など）は型定義がまだ無いので、必要なら5行のアンビエント宣言で補えます（`editor.open/close` を持つ戻り値は `EditorDef`）:
```ts
import type { EditorDef } from '@threestarsoftware/tssgrid';
declare function TssXxx(opts: any): EditorDef;   // 未同梱プラグインの暫定宣言
```

**Node / CommonJS**:

```js
const { TssGrid, HistoryManager } = require('@threestarsoftware/tssgrid');
```

（UMD。`<script>` 読み込みでは `window.TssGrid` / `window.HistoryManager`。CDN は `https://cdn.jsdelivr.net/npm/@threestarsoftware/tssgrid`。）

## フレームワークで使う（React / Vue / Angular）

**React / Vue には薄い公式アダプタ**（`@threestarsoftware/tssgrid/react`・`/vue`）があります。コアは無依存のまま＝`react`・`vue` は **peerDependency（任意）**、アダプタは `React.createElement` / `Vue.h` で手書き＝**ノービルド**。グリッドは「アンコントロールド」（マウントで生成・アンマウントで `destroy()`・**cell は React/Vue で描かない**＝高速）、値は **ref で公開した grid 本体（命令API）** ＋ `onAfterChange` 等のコールバック、`data` プロップは「差し替え」用（参照が変わった時だけ `setData`）。**TssGrid のオプションは全部そのままプロップ／属性に書けます**（React `maxRows={50}`・Vue `:max-rows="50"`）。**後から変えて効くのは `data`・`columns`（`setColumns`）・`columnDefaults`（`setColumnDefaults`）・`readOnly`（`setReadOnly`）**、それ以外は作成時の値（変えたい時は `key` で作り直す）。`on*` コールバックは常に最新の関数が呼ばれます（React のインライン関数でも古い state を掴まない）。型定義付き＝オプション名の書き間違いは TypeScript がエラーで教えます。動く例: [`examples/react.html`](https://tssgrid.threestarsoftware.co.jp/examples/react.html) / [`examples/vue.html`](https://tssgrid.threestarsoftware.co.jp/examples/vue.html)。

**React（公式アダプタ）**:
```jsx
import { useRef } from 'react';
import { TssGridReact } from '@threestarsoftware/tssgrid/react';
import '@threestarsoftware/tssgrid/tssgrid.css';

function Grid({ columns, data, locked }) {
  const ref = useRef(null);   // ref.current = grid 本体（命令API）
  return <TssGridReact columns={columns} data={data} readOnly={locked} maxRows={50}
    onAfterChange={({ changes, source }) => console.log(changes, source)} ref={ref} />;
  // 例: ref.current.sortBy('age','desc') / ref.current.getRows()
}
```

**Vue 3（公式アダプタ）**:
```vue
<script setup>
import { ref } from 'vue';
import { TssGridVue } from '@threestarsoftware/tssgrid/vue';
import '@threestarsoftware/tssgrid/tssgrid.css';
const g = ref(null);   // g.value.grid() = grid 本体
const locked = ref(false);   // 変えると setReadOnly で即反映
</script>
<template>
  <TssGridVue :columns="columns" :data="data" :read-only="locked" :max-rows="50"
    @after-change="({ changes, source }) => console.log(changes, source)" ref="g" />
</template>
```

アダプタを使わず**依存ゼロで直接**使うこともできます（vanilla on DOM。CRA/Vite/Next/Webpack/Angular/Nuxt でそのまま。コツは **マウント時に生成し、アンマウント時に `grid.destroy()`**）。

**React（直接）**:
```jsx
import { useEffect, useRef } from 'react';
import { TssGrid } from '@threestarsoftware/tssgrid';
import '@threestarsoftware/tssgrid/tssgrid.css';

function Grid({ columns, data }) {
  const ref = useRef(null);
  useEffect(() => {
    const grid = new TssGrid(ref.current, { columns, data });
    return () => grid.destroy();        // 後始末
  }, []);
  return <div ref={ref} />;
}
```

**Vue 3**:
```vue
<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { TssGrid } from '@threestarsoftware/tssgrid';
import '@threestarsoftware/tssgrid/tssgrid.css';
const el = ref(null); let grid;
onMounted(() => { grid = new TssGrid(el.value, { columns, data }); });
onBeforeUnmount(() => grid?.destroy());
</script>
<template><div ref="el"></div></template>
```

**Angular**:
```ts
import { Component, ElementRef, ViewChild, AfterViewInit, OnDestroy } from '@angular/core';
import { TssGrid } from '@threestarsoftware/tssgrid';

@Component({ selector: 'app-grid', template: '<div #host></div>' })
export class GridComponent implements AfterViewInit, OnDestroy {
  @ViewChild('host') host!: ElementRef;
  private grid!: TssGrid;
  ngAfterViewInit() { this.grid = new TssGrid(this.host.nativeElement, { columns, data }); }
  ngOnDestroy() { this.grid.destroy(); }
}
```

## 複数グリッドで Undo を共有

```js
const history = new HistoryManager();
new TssGrid(elA, { name: '甲', history, headers, data });
new TssGrid(elB, { name: '乙', history, headers, data });
// 甲乙どちらで編集しても、Ctrl+Z は「やった順の逆」で戻り、該当グリッドが自動でフォーカスされる。
// history.undo() / history.redo() を上位の Undo ボタンに繋げてもよい。
```

`history` を渡さなければグリッドが自前で `HistoryManager` を生成する（単体動作。コードは同じ）。

## データの持ち方（配列 / オブジェクト配列）

`data` は **2次元配列**（`string[][]`）でも **オブジェクト配列**（`object[]`）でも渡せます（**自動判別**）。列にキーを紐付けると、列名でアクセスできます。

```js
const grid = new TssGrid(el, {
  columns: [
    { data: '品番' },                    // ← columns[c].data で列にキーを紐付け
    { data: '品名' },
    { data: '数量', type: 'number', thousands: true },
  ],
  data: [
    { 品番: 'P-100', 品名: 'ボルト', 数量: '1200', id: 42 },  // ← オブジェクト配列で渡せる
    { 品番: 'P-101', 品名: 'ナット', 数量: '1200', id: 43 },
  ],
});

grid.getValue(0, '品番');     // → 'P-100'（列名 or 列index でアクセス）
grid.setValue(0, '数量', '5'); // → 列名で書き込み（Undo 可）
grid.getRow(0);               // → {品番:'P-100', 品名:'ボルト', 数量:'1200', id:42}（1行を横断）
grid.getColumn('品番');       // → ['P-100','P-101',...]（getRow の対。1列を縦断）
grid.getRows();               // → [{品番:'P-100', ...}, ...]（全行をオブジェクト配列で）
grid.getRows({ typed: true }); // → [{品番:'P-100', 数量:1200, ...}]（number 列は数値・空欄は null／checkbox 列は true/false）
grid.getColumns();            // → {品番:['P-100',...], 品名:[...], 数量:[...]}（列ごとの値配列）

grid.toCSV();                 // → CSV文字列（RFC4180クォート / 既定は素の値・空行除外）
grid.downloadCSV('在庫.csv'); // → UTF-8 BOM付きで即ダウンロード（Excel日本語が文字化けしない）
// JSON出力は専用APIなし＝ JSON.stringify(grid.getRows()) で足ります（JSONは標準、CSVは非標準なので内蔵）
```

- **CSV出力**: `toCSV(opts)` / `downloadCSV(filename, opts)`。`opts`: `headers`(既定true) / `formatted`(既定false＝素の値で数値はそのまま, trueで表示形 `¥1,234`) / `skipEmpty`(既定true＝空行除外) / `eol`(既定 `'\r\n'`) / `sanitizeFormula`(既定true)。`"`/カンマ/改行を含むセルは自動でクォート。**CSV数式インジェクション対策も既定ON**＝`=`/`@`/`+`/`-` 始まりの非数値セルを `'` で無害化（Excel/Sheetsで式として実行されない。`-100` 等の数値は保全）。生値が要るなら `toCSV({sanitizeFormula:false})`。**CSV入力（読込）は非内蔵**＝Excelからの貼り付けで取り込めるため（パースが必要なら PapaParse 等を）。
- **Excel(xlsx)出力**: コア非搭載（zipバイナリで重いため）。`getRows()` + **ExcelJS**（MIT, CDN+SRI）でサンプル提供。数値を数値のまま・太字ヘッダ・`¥#,##0`書式・ヘッダ行固定まで付けられます → 動く例: [`examples/excel-export.html`](https://tssgrid.threestarsoftware.co.jp/examples/excel-export.html)。
- **Excel(xlsx)読込**: 同じく ExcelJS でサンプル提供。**データ（セルの値）のみ**取り込み（書式・数式は無視＝**数式は結果値**、日付は ISO）。1行目を見出し、2行目以降を `setData` に → 動く例: [`examples/excel-import.html`](https://tssgrid.threestarsoftware.co.jp/examples/excel-import.html)（外部ファイル不要の「生成→読込」round-trip 付き）。CSV と違い ExcelJS がパースを担うので自前実装は不要。
- **CSV読込**: コア非搭載（簡単な取り込みは Excel からの貼り付けで足りるため）。**PapaParse**（MIT, CDN+SRI）でサンプル提供。素朴な `split(',')` では壊れる**クォート内カンマ・改行・`""` エスケープ**（RFC4180）を正しく解き、**文字コード指定**（Excel の **Shift_JIS** な `.csv` も読める）・**大容量のストリーミング/Worker**まで対応。1行目を見出し、2行目以降を `setData` に → 動く例: [`examples/csv-import.html`](https://tssgrid.threestarsoftware.co.jp/examples/csv-import.html)（クォート/改行入りの「生成→読込」round-trip ＋ ファイル D&D・文字コード切替付き）。

- **保存値は常に文字列の2次元配列**を内部に持ち、描画・編集・コピペ・履歴はすべて従来どおり。オブジェクト配列は**入出力時の変換層**です（大きな作りは変えていません）。
- **`getData()`** は常に2次元配列を返す（後方互換）。**`getRows()`** はオブジェクト配列で返す。
- 取り出した値は**文字列**（数値列も `'1200'`）。保存や計算で型が要るときは **`getRows({ typed: true })`**（`getRow` / `getAllRows` も同じ）＝ `type:'number'` 列は数値（空欄は `null`・`'1,200'` も 1200・数にならない値は文字列のまま）、`type:'checkbox'` 列は `true`/`false`。表の中の値は変わりません。
- `columns[c].type` に使える型は `text` / `number` / `date` / `time` / `dropdown` / `checkbox`。**それ以外（`'numeric'` 等の書き間違い）はコンソールに警告**を出し、`text` として扱います。
- **画面に出さないフィールド**（上の `id` など）も `getRows()` で**保持**されます（元オブジェクトを内部に退避。編集・行挿入・削除をしても維持）。
- 見出し `headers` を省略すると、`columns[c].title`（あれば）→ `data` キー → `A,B,C…` の順で補完します。
- `getValue` / `setValue` の列指定は **数値index** でも **`data` キー文字列** でも可。`setData(rows)` も配列/オブジェクトを自動判別。
- 配列形式しか使わない場合は今までどおり。`getRows()` は `data` キーのある列だけを対象にします。
- **ネストパス対応**: `columns[c].data` は **`'name.last'` のようなドット区切り**も指定できます（Handsontable 互換）。

```js
new TssGrid(el, {
  columns: [{ data: 'age' }, { data: 'name.last' }, { data: 'name.first' }],
  data: [{ name: { first: '佐藤', last: '一郎' }, age: 25 }, /* … */ ],
});
grid.getValue(0, 'name.last');   // → '一郎'
grid.getRows()[0];               // → { name: { first:'佐藤', last:'一郎' }, age:'25' }（入れ子で復元、非バインドの入れ子フィールドも保持）
```

## 整列 / セル単位の読み取り専用（実行時）

```js
// 整列（range 省略時は現在の選択範囲）。'left'|'center'|'right'|'top'|'middle'|'bottom'|{h,v}|'reset'
grid.setAlignment('center');
grid.setAlignment('right', { r0: 0, c0: 2, r1: 5, c1: 2 });
grid.getAlignment(0, 2);            // → { h:'right', v:null }
new TssGrid(el, { columns: [{ align: 'center', valign: 'middle' }] });   // 列既定

// セル単位の読み取り専用（実行時トグル。列の readOnly とは別に効く）
grid.setCellReadOnly(true);                                   // 選択範囲を読取専用に
grid.setCellReadOnly(false, { r0: 1, c0: 1, r1: 1, c1: 1 });  // 解除
```

- 整列はセル上書き＞列既定（`columns[c].align`/`valign`）の順。数値列の既定右寄せも上書きできます。
- どちらも**列の挿入・削除でセルに自動追従**（Undo も整合）。`setData` で新データを入れるとクリアされます。
- `setAlignment`/`setCellReadOnly` 自体は Undo に積みません（書式・状態のため。`setColumnWidth` と同様）。

## 並べ替え（ソート）

コアにソートUIは持たせていません（業務フォーム志向）。**並べ替えは数行で外から**組めます。

```js
grid.sortBy('数量', 'asc');        // 列キー or index で並べ替え（数値っぽければ数値比較）
grid.sortBy(2, 'desc');
grid.sortByCols([                  // ★ 多段（複数列）: 先頭=第1キー。同値のときだけ次段で決める
  { col: '部署', dir: 'asc'  },
  { col: '売上', dir: 'desc' },
]);
grid.sortRows((a, b) => a.qty - b.qty);   // 任意比較（行はオブジェクト/配列）
```
- `sortBy`/`sortByCols`/`sortRows` は**データ実体を並べ替え**ます。整列・セル readOnly・checkbox・隠しフィールド（`_src`）は**行ごと追従**します。**Undo には積みません**（書式系と同じ割り切り）。
- `sortByCols` の各段は `sortBy` と**同じ比較規則**（数値/文字列自動判定）。安定ソートなので、全段が同値の行は**元の並びを保ちます**。**多段ソートのヘッダUI（▲▼アイコン＋優先度番号・本体クリックで列選択と両立）**は `onHeaderRender` を使った → 動く例: [`examples/multisort.html`](https://tssgrid.threestarsoftware.co.jp/examples/multisort.html)。
- **未入力（空）行はソート対象外**＝元の順序のまま**最下部に固定**（`minSpareRows` の追加用行が上に来ない）。
- **比べ方**: 数は大きさ、文字は辞書の順（数は文字より前）、空のセルは昇順でも降順でも最後。比べるのは**表示でなくデータの値**＝日付は `'2026-12-30'` のような並ぶ形で持ち、見た目は列の `format` で作れば正しく並ぶ。
- **列の `sortValue`**＝並べ替えに使う値を列ごとに渡す（`sortBy`・`sortByCols`・TssSort・並べ替え中の `appendRows` の差し込み位置がみな使う）。見た目も値も変えない。表示用の文字の日時を元の日時で、漢字を読みで並べる時に（ブラウザは漢字の読みを知らない＝文字コードに近い順になる）:
  ```js
  columns: [
    { data: 'createdAtDisplay', sortValue: (v, { src }) => src.createdAt },  // 表示用の文字でも元の日時で
    { data: 'name',             sortValue: (v, { src }) => src.nameKana },   // 漢字は読みで
  ]
  ```
  ctx は他の列の関数と同じ形（`row`・`src`・`key` …）。`r` は今の行番号で、絞り込みで隠れた行は `-1`。Date を返せば時刻で比べる。1行につき1回だけ呼ぶ。
- `clearSort()` で**初期状態（入力順）に戻せます**（`isSorted()` で判定）。行参照ベースなので**編集してもズレず**、ソート後に追加した行は末尾へ、削除済みは無視。

**ヘッダクリックで並べ替え（▲▼インジケータ付き）も外部で**組めます（→ 動く例: [`examples/sort.html`](https://tssgrid.threestarsoftware.co.jp/examples/sort.html)）:

```js
let sortCol = -1, dir = 'asc';
const base = ['品番', '数量', '単価'];
new TssGrid(el, {
  headers: base.slice(),
  onBeforeHeaderClick({ c }) {                        // ヘッダクリックを横取り（false で列選択をしない）
    dir = (sortCol === c && dir === 'asc') ? 'desc' : 'asc'; sortCol = c;
    grid.headers = base.map((h, i) => i === c ? h + (dir === 'asc' ? ' ▲' : ' ▼') : h);  // ▲▼ は文字を足すだけ
    grid.sortBy(c, dir);
    return false;                                     // 既定の列選択は抑止
  },
});
```

### 行のドラッグ移動（rowReorder）

`rowReorder: true` で**行ヘッダ左に「つまみ」⠿**が出て、ドラッグで行を並べ替えられます（ドロップ位置に緑のガイド線）。データ実体ごと動くので**値・整列・readOnly・隠しフィールドも追従**、行番号は自動で振り直し（→ 動く例: [`examples/row-reorder.html`](https://tssgrid.threestarsoftware.co.jp/examples/row-reorder.html)）。**複数行**は行ヘッダで範囲選択（クリック→Shift＋クリック）してから選択内のつまみを掴めば**まとめて移動**します。

```js
new TssGrid(el, {
  rowReorder: true,                              // 行ヘッダにつまみを表示
  onRowMove: ({ from, to, count, source }) => { /* … */ },// 確定後（from=元の先頭, to=新しい先頭, count=行数）。Undo/Redo で戻した・やり直した時も呼ぶ（source='undo'/'redo'）
});
grid.moveRow(from, to);                           // 1行（to は 0..rowCount の挿入境界）
grid.moveRows(r0, r1, to);                        // 連続する複数行をまとめて移動
```
- 行移動は**Undo/Redo 対応**（`Ctrl+Z`/`Ctrl+Y`。意図的な編集なので戻せる。※`sortBy` の並べ替えは履歴非対象でこちらと別）。
- `minSpareRows` と併用すると追加用の空行が末尾以外に動くことがあるので、入力途中の表では `rowReorder` を切るか並べ替え確定後に使うのが無難。

### 行削除アイコン（rowDelete）

`rowDelete: true` で**右端に専用の「削除列」**が出て、各行の **🗑 を1クリックで当該行を削除**できます（右クリック→「行を削除」と同一経路）。削除は**Undo/Redo 対応**（`Ctrl+Z` で復活）なので確認ダイアログは出しません。非技術者にも分かる削除アフォーダンスとして、右クリックに気づかなくても消せます（→ 動く例: [`examples/row-delete.html`](https://tssgrid.threestarsoftware.co.jp/examples/row-delete.html)）。

```js
new TssGrid(el, {
  rowDelete: true,           // 右端に🗑削除列（既定 false）
  rowDeleteWidth: 36,        // 削除列の幅(px)・任意（既定 36）
  rowReorder: 'header',      // 併用可: 左=⠿で移動 / 右=🗑で削除（役割が左右で分かれる）
});
```
- 削除列は**非データのシステム列**です。`getData`/`getRows`/`toCSV`・列インデックス・列選択・リサイズ・並べ替えの**対象外**で、データ列とは混ざりません。データ列の右隣に並ぶ末尾列で、横幅がはみ出す表では横スクロールで表示されます（表がはみ出す時に🗑を貼り付けると、選択枠やデータ列と重なるため貼り付けません）。
- **最後の1行**（0行にはできない）で🗑を押すと、**削除ではなく「中身クリア（行は残す）」**になります＝🗑は無効にならず、行の内容だけ空に（`readOnly` セルは保持・1 undo で復活。ツールチップも「内容をクリア」に変わります）。「消してから空行を足す」のと同じ結果を、0行に一瞬も落とさず1手で。
- **`allowDeleteRows: false` なら削除列そのものを出しません**。`minRows` を **2 以上**に設定した場合は下限で🗑を**淡色の無効表示**にします（そのロック行は削除もクリアもしません）。
- 込み入った削除（一括・条件付きなど）は、削除列に頼らず**チェックボックス列＋「選択行を削除」ボタン**で組むのが素直です（🗑は「1行1クリック」の単機能に留めています）。

### ブラウザ自動入力の抑止（`suppressAutofill`）

グリッドは編集用に本物の `<input>` を重ねる方式なので、稀に **Chrome の自動入力（「ポイントカードを管理…」等）** がセル編集時に被さることがあります。既定で `name` ＋ `autocomplete="off"` ＋各パスワードマネージャの無視属性を付けて抑止していますが、**Chrome はポイントカード/住所/支払い系で `autocomplete="off"` を無視する**ことがあり、特に**周囲に自前のラベル付き `<input>`（フォーム塊）を並べた画面**（モーダルのヘッダ入力欄など）だと Chrome がそれをフォームと認識して誘発します。

その場合は `suppressAutofill: true` を渡すと、共有エディタの `autocomplete` を **`new-password`** に切り替えて確実に止めます（Chrome が `off` を無視する系にも効く唯一の実用手）。

```js
new TssGrid(el, { suppressAutofill: true });   // 既定 false
```
- 副作用として環境により**鍵アイコン**や**生成パスワードの提案**が出ることがあるため **opt-in**（既定は付けません）。値はマスクされません（`type` は `text` のまま）。
- **あわせて、あなたのページ側の素の `<input>`（テーブル名欄など）にも同じ `autocomplete="new-password"` を付けてください**。誘発の主因はグリッドではなく周囲のフォーム塊のことが多いためです。

### 依存ドロップダウン（`options` を関数に＝行ごとにリスト差替え）

`columns[c].options` は配列（列共通）のほか、**関数 `(ctx) => [...]`** を渡せます。すると**行ごとに違う候補**になり、「A 列で選んだ値に応じて B 列のリストが変わる」**依存ドロップダウン**（都道府県→市区町村 等）が作れます。`ctx.row` はその行の値配列（`grid.data[r]`）・`ctx.r` は行番号。開くたびに `options` を読み直すので、**列共有の静的配列では両立できない「行ごとに別リスト」が同時に成立**します（→ 動く例: [`examples/dependent-dropdown.html`](https://tssgrid.threestarsoftware.co.jp/examples/dependent-dropdown.html)）。

```js
const CITY = { 東京都:['渋谷区','新宿区'], 大阪府:['大阪市','堺市'] };
columns: [
  { type:'dropdown', options: Object.keys(CITY) },          // 親（静的）
  { type:'dropdown', options: ({ row }) => CITY[row[0]] || [] }, // 子（行依存）
]
// 親が変わったら子をクリア（古い値が残らないように）
onAfterChange: ({ changes }) => changes.forEach(ch => { if (ch.c === 0 && ch.oldValue !== ch.newValue) grid.setValue(ch.r, 1, ''); });
```
- 行依存でも**表示ラベル・検証（保存値が候補にあるか）はその行の候補で解決**します。静的配列は従来どおり（後方互換）。

### セル内ボタン（`html:true` ＋ クリック委譲）

専用のボタン列 API はありません。**`columns[c].html:true` ＋ `format` が返す HTML** でセルにボタンを描き、**`grid.table` に click 委譲**して `data-*` で拾うのが定石です。**行の状態でボタンを出し分け**たいときは、状態を**列に持たせて** `format` の**第2引数 `ctx` の `row`（その行の値配列）**から読みます（→ 動く例: [`examples/cell-button.html`](https://tssgrid.threestarsoftware.co.jp/examples/cell-button.html)＝未申請/申請中/編集中でボタン切替）。

```js
// format の引数は (value, ctx)。ctx = { r, c, key, row, src, grid }・row = その行の値配列（grid.data[r]）
columns: [ /* …, 状態列(index 2), … */,
  { html:true, readOnly:true, format: (_v, { row }) => {
    const st = row[2];                       // 状態を「行の値配列」から読む（grid は参照しない）
    if (st === '編集中') return '<button class="mybtn" data-act="save">保存</button>';
    if (st === '申請中') return '<button class="mybtn" data-act="edit">編集</button>';
    return '<button class="mybtn" data-act="submit">申請</button>';
  } } ]
grid.table.addEventListener('click', e => {
  const b = e.target.closest('.mybtn'); if (!b) return;
  const r = +b.closest('tr[data-r]').dataset.r;
  grid.setValue(r, '状態', '申請中', true);   // 状態遷移（readOnly列は force=true）
  grid.redraw();                             // ← format 再実行でボタンが変わる
});
```
- ボタン列は `readOnly:true` にして編集モードに入らないように。行番号は `closest('tr[data-r]')` から。空セルでも `format` は走ります（飾り列を全行に描ける）。
- **⚠️ 初回描画は `new TssGrid(...)` の構築中に走る**ので、`format` の中で **`grid` 変数を参照しない**（まだ未代入＝TDZ で例外）。状態は**`ctx.row`** から読むのが安全（`grid.getValue` を使いたくなるが初回で落ちる）。状態を変えたら **`grid.redraw()`** で `format` を再実行してボタンを更新します。
- **`html:true` はエスケープを外す**ので、ラベルにユーザー入力を入れる時は自分でエスケープを（XSS 責任は HTML 提供側）。

### 非破壊フィルタ（`filter` / `clearFilter`）

**コア内蔵**の非破壊フィルタ（行インデックスマッパ）。全行は内部の `_allRows`（マスタ）に保持したまま、**絞り込んだ可視部分集合だけを描画**します。要点は**絞り込み後の描画・ライブ検索が軽い**こと（自社調べ：10万行を保持して約200行に絞り込み → 初回描画 ≈ 0.5 秒、絞り込み済みのライブ検索 ≈ 数 ms）→ 動く例: [`examples/filter-live.html`](https://tssgrid.threestarsoftware.co.jp/examples/filter-live.html)。
なお**全件をそのままスクロール表示**したい大量行は、仮想スクロール `virtual: true` を使います（下記）。

```js
grid.filter(({ row }) => row[2] >= 100);   // 述語: (ctx) => bool。ctx = { row, index（全部の行の中の番号）, src, grid }
grid.filter({ 部署: '営業' });          // 簡易形: {列キー or 見出し名: 値|関数}（AND）
grid.clearFilter();                    // 解除＝全行へ（フィルタ中の編集も残る＝非破壊）
grid.isFiltered();                     // 真偽
grid.getAllRows();                     // マスタ全行（フィルタ中でも全件）
// onFilter: ({count, total, cleared}) => {...}
```
- **非破壊**: フィルタ中に編集した値も、**行参照の共有**でマスタへ自動反映。`clearFilter()` で全件＋編集が残る。`rowH`/整列/セル readOnly も非破壊に往復。
- **フィルタ中の行挿入/削除OK**（マスタへ追従＋**Undo対応**／同一フィルタ内）。**ソートはビュー内**で有効。
- **`minSpareRows` の末尾の空の入力行は、条件に関係なく残る**＝絞り込んだまま新しい行を打てる。打てば次の空の行が足され（外した時の並びでも最後）、打った行・`pasteAutoGrow` で貼って増えた行は**その場では消さない**（Excel と同じ・次に絞り込み直した時に条件で振り分け）。途中の空の行は今までどおり条件で振り分ける。
- **選択/ナビ/結合/幾何はビューのまま無改変**＝フィルタ未使用なら一切コスト無し。
- 制限（v1）: フィルタ中は **列の挿入削除・行移動・セル結合**はロック（解除してから）。Undo は行そのもので覚えているので、`filter`/`clearFilter` をはさんでも戻せる（絞り込みで隠れている行は、見えるようにしてから戻す）。
- **フィルタUI**（ヘッダの絞り込み等）はコアに入れず**プラグイン** `tss-filter`（下記）で。

### 仮想スクロール（`virtual: true`）

大量行を**全件そのままスクロール表示**したい時に。全行は `data` に保持したまま、**画面に見える窓ぶん＋バッファだけを描画**します（固定行高ウィンドウイング）。全件を一度に DOM 化しないので**初期描画が一瞬・スクロールも軽い**。有効化は**オプション一行**だけ。

```js
new TssGrid(el, { virtual: true, data, /* … */ });
new TssGrid(el, { virtual: { buffer: 10 }, data });   // 窓の上下バッファ行数（既定6）
```
- **自社調べ**（headless Chrome / Win11）: 10 万行で**初回描画 ≈ 46 ms**（全件描画 ≈ 10.5 秒に対して）。スクロール 1 コマの窓差し替え ≈ 3 ms。動く例: [`examples/virtual.html`](https://tssgrid.threestarsoftware.co.jp/examples/virtual.html)。
- 行ごとの高さ（`rowHeights`・`setRowHeight`）は使えます。制約: **固定行列・折り返し・セル結合は非対応**（指定時は自動で無効化＋警告）。行番号の列は、行数が5桁（1万行）を越えると桁に合わせて自動で広がります（`rowHeaderWidth` を指定すればその幅に固定）。
- フィルタとの関係: `filter()` は「絞り込んだ部分集合だけ描く」軽さ、`virtual` は「絞らず全件をスクロールする」軽さ。両方を一緒に使うこともでき、その時は絞り込んだ行を窓ぶんだけ描きます。

### ページネーション（サーバ側ページング）

ページネーションは**サーバの API 形（offset/limit・`total` 件数の有無）に依存**するので、**TssGrid 本体は「渡された1ページ分を描く」だけ**に徹します（コアに作り込みません）。ロジックはアプリ側で、**ページ変更 → fetch → `grid.setData(pageRows)`**、ページ番号ボタンや「N 件中 M〜」は**グリッドの外**に置きます。動く例: [`examples/pagination.html`](https://tssgrid.threestarsoftware.co.jp/examples/pagination.html)。

```js
async function load() {
  const { rows, total } = await fetchPage((page - 1) * size, size);  // サーバの offset/limit
  grid.setData(rows);          // ← TssGrid は1ページ分を描くだけ
  renderCount(total);          // 「N 件中 M〜」はグリッドの外で
}
// 前/次/ページ番号は <button> で外に置き、go(p) → load() を呼ぶ
```
- **`total` が返るサーバ**: 「全何件・何ページ」まで出せる（上の例）。**`total` が無い（cursor のみ）**: ページ番号は出せないので **`appendRows` で「もっと読む」＝無限スクロール型**に。
- **1本の長いスクロールで必要分だけ取得**したいなら、ページ送りでなく `setRowCount(total)` ＋ `onViewportChange({ start, end })` ＋ `fillRows(start, rows)`（AG Grid の Infinite Row Model 相当・`virtual:true` 前提／未取得行は「読込中」表示）。動く例: [`examples/lazy-load.html`](https://tssgrid.threestarsoftware.co.jp/examples/lazy-load.html)（10万件を見える範囲だけ取得）。
- sort/filter をサーバ側でやる場合も同じ＝**操作 → 再 fetch → `setData`**（遅延スクロール型なら `onSortFilterChange` で委譲）。

### 同梱プラグイン: ヘッダ オートフィルタ（filter UI）

`plugins/tss-filter.js`＋`.css`＝ 各見出しの**ロート（漏斗）アイコン**をクリックで**値チェックリスト＋検索**のポップアップ（Excel風。ソートの▲▼と区別できるアイコン）。複数列の条件は **AND**。中身は上の**コア `filter()` を呼ぶだけ**。動く例: [`examples/filter-ui.html`](https://tssgrid.threestarsoftware.co.jp/examples/filter-ui.html)。

```html
<link rel="stylesheet" href="plugins/tss-filter.css">
<script src="plugins/tss-filter.js"></script>
```
```js
plugins: [ TssFilter.plugin() ]                 // 全列にフィルタUI
plugins: [ TssFilter.plugin({ columns:['部署', 2] }) ]   // 対象列を限定
// 最初から「値を選択」で絞った状態で開く
plugins: [ TssFilter.plugin({ columns:['status'], initial:{ status:['承認待ち','取消依頼'] } }) ]
grid.getPlugin('filter').setValues('status', ['承認済み']);  // あとから条件を差込（null で解除）
grid.getPlugin('filter').clear();            // 全条件クリア
grid.getPlugin('filter').setRange('h', { min: 10, max: 40 });          // 範囲（数・日付・時間の列）
grid.getPlugin('filter').setValues('d', ['2026-01'], { level: 'month' }); // 日付を年月でまとめて
// 1つのセルに複数の値がある列（「Java, Python, Vue」）＝列定義に区切りを書く
columns: [ { data:'skills', title:'技術', filterSplit:',' } ]          // 文字列・正規表現（/[,、]/）・(値, ctx) => 配列
```
- 値候補は**マスタ全行から集計**（絞り込み中でも全値が出る）。フィルタ済み列に印。値は HTML エスケープ。
- **`filterSplit`**（列定義）: 「値を選択」の一覧は分けた値（Java／Python／Vue …）を重複なしで並べ、**チェックした値のどれかを含む行**を残す（OR）。分けた値の前後の空白は取る（「Java,Python」も「Java, Python」も同じ値）。部分一致・前方一致はセルの文字全体に対して。`initial` / `setValues` も同じ意味。
- **範囲（数・日付・時間の列）**: モードに「範囲」＝〜以上・〜以下（片方だけ可）。打った文字は表のセルと同じ読み方（`1,000`・`2026/01`・`202601`・`9:00`・全角も可）、読めない時は欄が赤くなって閉じない。日付は打った細かさで比べる（年月日の列に `2026/01`〜`2026/03`＝1月1日〜3月31日）。空のセルは外す。API は `setRange('h', { min: 10, max: 40 })`。
- **時間の列（`type:'time'`）は 時／分／時分 の切り替え**（9時台だけ・毎時0分だけ・09:30）。API は `setValues('t', ['09'], { level: 'hour' })`。
- **日付の列（`type:'date'`）は「値を選択」に 年／年月／年月日 の切り替え**（まとめる単位）。最初は列の `unit`（年月の列は 年／年月・年の列は切り替え無し）。「年」なら 2025年・2026年 の様にまとめて、チェックした年（年月）に入る行を残す。一覧は古い順（(空白) は最後）、列の単位の時は列の `format` で見せる。API は `setValues('d', ['2026-01'], { level: 'month' })`（値は単位の頭の形＝年 `'2026'`・年月 `'2026-01'`。`level` 省略＝列の単位）。
- `initial` / `setValues(列,[値])` は手で「値を選択」したのと同じ扱い（完全一致・列間 AND・漏斗印も点灯・ポップアップにチェック済）。列は **data キー or index**。データに無い値は無視（エラーにしない）。**`setData` で行を入れ替えても条件は残り新しい行に効く**。`setValues(列, null)` でその列を解除、`clear()` で全解除。

### 同梱プラグイン: 見出しクリックで並べ替え（sort UI）

`plugins/tss-sort.js`＋`.css`＝ 各見出しに **▲▼** を出し、押すたび **昇順 ▲ → 降順 ▼ → 元の順** を1列で循環。中身はコアの **`sortBy` / `clearSort` を呼ぶだけ**。**列選択は今までどおり**効き、**空行（`minSpareRows`）は常に最下部**。`tss-filter` と併用しても ▲▼（ソート）と漏斗（フィルタ）は**並ぶだけでぶつからない**。動く例: [`examples/sort-plugin.html`](https://tssgrid.threestarsoftware.co.jp/examples/sort-plugin.html)。

```html
<link rel="stylesheet" href="plugins/tss-sort.css">
<script src="plugins/tss-sort.js"></script>
```
```js
plugins: [ TssSort.plugin() ]                                  // 全リーフ列に ▲▼
plugins: [ TssSort.plugin({ columns:['createdAt', 'workDate'] }) ]  // 対象列を限定
plugins: [ TssSort.plugin({ initial:{ col:'createdAt', dir:'desc' } }) ]  // 初期の並び
plugins: [ TssSort.plugin({ iconOnly:true }) ]                 // ▲▼ の所だけ（本体クリックは純粋に選択）
plugins: [ TssSort.plugin({ cycle:['desc', 'asc'] }) ]         // 押すたびに ▼ と ▲ を入れ替える（元の順へは戻らない。既定は ['asc','desc','none']）
grid.getPlugin('sort').getState();   // { col, dir } または null
grid.getPlugin('sort').clear();      // 入力順へ戻す
```
- 単一列ソート（多段は `grid.sortByCols(specs)` を直接）。`onBeforeHeaderClick` / `onHeaderRender` に `grid.on()` で付ける（あなたが書いた物と両方動く）。`sortBy`→再描画→`onHeaderRender` 再実行で ▲▼ の点灯も自動更新。

### 同梱プラグイン: 共有マスタ（複数グリッドで1データ）

`plugins/tss-shared.js`＝ **1つのマスタ（同じ行データ）を複数グリッドで共有**。左右を**別フィルタ/別ソート**で表示でき、**片方の編集がもう片方の同じ行へ即反映**（行参照を共有）。A系/B系を並べて突き合わせ編集する用途。動く例: [`examples/shared-master.html`](https://tssgrid.threestarsoftware.co.jp/examples/shared-master.html)。

```html
<script src="plugins/tss-shared.js"></script>
```
```js
const shared = TssShared.create(masterRows, { headers:[...], columns:[...], rowHeaders:true });
const gridA = shared.attach(hostA, { plugins:[TssFilter.plugin()] });
const gridB = shared.attach(hostB, { plugins:[TssFilter.plugin()] });
gridA.filter({ 部署:'営業' });  gridB.filter({ 勤務地:'東京' });   // 各々別フィルタ
gridA.insertRow(0); gridA.deleteRows(2);   // 行の挿入/削除も両ビュー＆マスタへ伝播
shared.getMaster();                         // マスタ全行（getRows 形式）。 shared.detach(gridA);
```
- **値編集**は行参照共有で即反映。**行/列の挿入削除**も伝播（構造変更後は他ビューを master から再構成＝フィルタは再適用・そのビューのソートはリセット）。
- **配列データ／オブジェクト配列データ どちらも対応**（オブジェクト時は非表示フィールドも保持）。`minSpareRows:0` 推奨。
- 連携に [同期スクロール](#同梱プラグイン-同期スクロール左右2表を並べて比較) を足せば「並べて比較＋同時スクロール＋同時編集」に。

## ショートカット / プラグイン / 破棄

**カスタムショートカット**（軽量 shortcut-manager 相当。`context` は `'grid'`=ナビ / `'editor'`=編集中 / `'all'`）:

```js
new TssGrid(el, {
  shortcuts: [
    { keys: 'Alt+D', name: 'dup', context: 'grid', handler: ({ grid }) => grid.insertRow(grid.active.r, 'below') },   // info = { event, context, grid }
    { keys: ['Ctrl+S', 'Ctrl+Shift+S'], handler: () => save() },   // 複数キー可
  ],
});
grid.addShortcut({ keys: 'Ctrl+K', handler: () => {} });   // 実行時に追加
grid.removeShortcut('dup');
```
- マッチすると既定動作を抑止します（`handler` が `true` を返すと既定も続行）。`cmd`/`meta` は `Ctrl` 扱い。
- 全キーをまとめて捌きたいなら **`onBeforeKeyDown({ event })`**（`false` / `event.preventDefault()` でグリッド既定を止める）。

**組込ショートカット（Excel 互換・既定 ON）**: 業務入力でよく使うキーを最初から用意（すべて未バインドキー＝追加的）。

| キー | 動作 | 備考 |
|---|---|---|
| `Ctrl+;` | **今日の日付**（`YYYY-MM-DD`）をセルへ | `date` 列にそのまま入る |
| `Ctrl+:` | **現在時刻**（`HH:MM`）をセルへ | **JIS の `:` 専用キーも US の `Ctrl+Shift+;` も両対応**（打鍵結果の文字で判定） |
| `Ctrl+D` | **上のセルをコピー**（fill down）| 範囲選択なら先頭行を下へ一括 |
| `Ctrl+R` | **左のセルをコピー**（fill right）| 範囲選択なら左端列を右へ一括 |

- いずれも `setValue`／検証を通り **Undo 1回**で戻せます（fill は**列の型に合わない値は貼り付けと同様に弾かれます**）。`readOnly` セルはスキップ。
- 無効化: `dateShortcuts: false`（`Ctrl+;`/`Ctrl+:`）・`fillShortcuts: false`（`Ctrl+D`/`Ctrl+R`）。独自に `addShortcut` で同じキーを登録すれば**そちらが優先**されます。
- `Ctrl+;`/`Ctrl+:` は **date/time/カレンダー等のピッカーを開いている編集中でも効きます**（ピッカーを閉じて今日/現在時刻を挿入。これによりキーがブラウザ既定に素通りするのも防止）。テキスト（自由入力）編集中は横取りしません。**JIS で時刻は `Ctrl+:`**（`:` 専用キー）を使ってください（`Ctrl+Shift+;` は JIS では `+` ＝ブラウザ拡大になります）。
- **入れる形式**: `date`/`time` 型の列は**列の仕組みに従う**（ISO 保存＝`YYYY-MM-DD`/`HH:MM`、見た目は列の `format` で `/` でも自由）。**それ以外（テキスト等）の列は** `todayFormat` / `nowFormat` で形式を選べます（既定 `'YYYY-MM-DD'` / `'HH:MM'`。トークン `YYYY`/`MM`/`DD`・`HH`/`mm`、または `(d: Date) => string`）。例: `todayFormat: 'YYYY/MM/DD'`（スラッシュ区切り）。

**プラグイン**（軽量 base-plugin 相当。`init(grid)→{destroy?}` の薄い契約）:

```js
const autoSavePlugin = (grid) => {
  // grid.on() は何本でも付けられる＝利用者の onAfterChange を上書きしない。戻り値を呼ぶと外れる
  const off = grid.on('afterChange', () => localStorage.setItem('grid', JSON.stringify(grid.getData())));
  return { name: 'autosave', destroy() { off(); } };
};
new TssGrid(el, { plugins: [autoSavePlugin] });
grid.usePlugin(autoSavePlugin);                 // 実行時に追加
TssGrid.registerPlugin('autosave', autoSavePlugin);   // 名前登録 → plugins:['autosave'] で使える
```

**破棄**: SPA でグリッドを出し入れするときは **`grid.destroy()`** で document/window リスナ・ResizeObserver・プラグインを全解除し、DOM も除去します（**リーク防止**）。

## カスタムエディタ

組込エディタ（text/dropdown/checkbox/date/time/number）以外に、**独自の編集UI**を列に差せます。`columns[c].editor` に**薄いオブジェクト契約**を渡すだけ。

```js
const myEditor = {
  // 編集開始時に呼ばれる。UI を出して、確定で commit(値) / 取消で cancel() を呼ぶ。
  open({ grid, r, c, value, td, commit, cancel }) {
    const inp = document.createElement('input');
    inp.value = value;
    const box = td.getBoundingClientRect();
    Object.assign(inp.style, { position: 'fixed', left: box.left + 'px', top: box.top + 'px', width: box.width + 'px' });
    document.body.appendChild(inp); inp.focus();
    inp.onkeydown = e => { if (e.key === 'Enter') commit(inp.value); if (e.key === 'Escape') cancel(); };
    this._inp = inp;
  },
  close() { this._inp.remove(); },     // 任意。後片付け
};

new TssGrid(el, { columns: [{ editor: myEditor }] });
// editor は () => ({...}) のファクトリでも可（セルごとに生成したい時）
```

- `open` が受け取る `{ grid, r, c, value, td, commit, cancel }` だけ知っていれば作れます。F2 / ダブルクリック / 文字入力で開きます。
- **`commit(value)` は通常の確定経路（pushCmd）を通る**ので、`validator`/`parse`/`format`/読み取り専用がそのまま効き、**Undo にも積まれます**。
- 編集中に別セルをクリックすると `cancel()` 相当で閉じます。描画（セルの見た目）は従来どおり `format` 等で制御。
- ⚠️ 上記の（フォーカスを奪う）エディタは **クリック / F2 で開く**型です。**打鍵の1文字目や IME 直打ちから始めたい**なら次の `inline` を使ってください。

### `editor.inline`: 打鍵・IME 直打ちを殺さないエディタ（サジェスト向け）

`editor.inline = true` を宣言すると、**入力は本体の IME 堅牢な共有 input のまま**で、エディタは「候補を描く」役に徹します。＝**打った1文字目が残り、IME 直打ち（変換）も素のテキスト列と完全に同じ**に効きます。「セルに打ちながら候補を絞るサジェスト／ルックアップ」はこの型で作ります。

```js
const suggest = {
  inline: true, icon: '🔍',                 // icon / openOnClick は inline でも使えます
  open(ctx) { /* ctx.input = 打鍵/IMEが入る共有input。ここに候補ポップアップを添える（フォーカスは奪わない） */ },
  onInput(value, ctx) {
    // 打つたびに呼ばれる＝候補を絞る。値として解釈したいなら ctx.parseCell（＝セルと同じ読み方。
    // 独自パーサを書くと本体と食い違う）。解釈できない打ちかけは null。
    const v = ctx.parseCell(value); if (v == null) return;
  },
  onKeyDown(e, ctx) {                       // 本体より先に受ける。IME 変換中も呼ばれる
    if (e.isComposing || e.keyCode === 229) return;   // ★変換中は手を引く（↑↓を奪わない）
    if (e.key === 'ArrowDown') { /* 候補を選ぶ */ return false; }   // false で本体既定を止める
    if (e.key === 'Enter') { ctx.commit(選んだ値); return false; }  // commit＝関所を通る
  },
  close() { /* 候補を片付ける */ },
};
new TssGrid(el, { columns: [{ editor: suggest }] });
```
- `ctx` は通常の `{grid,r,c,value,td,commit,cancel}` に加えて **`input`（共有input）/ `setValue(v)`（候補で置換・確定はしない）/ `parseCell(v)` / `inline:true`** が入ります。
- **打った内容に追従するなら `ctx.parseCell(v)` を使ってください**＝**セルの確定と同じ読み方**（`columns[c].parse` があればそれ、無ければ型ごとの組込＝date/time/number）で保存値に解釈し、解釈できなければ `null`（打ちかけ）。**エディタが独自パーサを持つと「セルは受け付けるのに UI は追従しない」食い違い**になります（実際 `TssCalendar` がこれを踏みました）。
- **確定は本体の `commit()`＝関所を通る**ので `validator`/`parse`/`format`/読み取り専用/Undo はそのまま効きます。
- ポップアップ側は **`mousedown` を `preventDefault`** してフォーカスを奪わないこと（共有 input に打ち続けられる）。
- 対象は **text/number 系の列**（`dropdown`/`checkbox`/ネイティブ日付は従来どおり対象外）。
- **`openOnClick` の inline エディタに Excel の範囲を貼ると表へ貼ります**: クリックで開いた直後（まだ1文字も打っていない）に、タブか改行を含む文字（複数セル）を Ctrl+V すると、編集を取り消して、クリックしたセルから表へ貼ります（選んだだけの所で Ctrl+V した時と同じ）。1セル分の文字・打ち始めた後・F2/キーで始めた編集では、これまでどおり入力欄に入ります。
- **自作エディタの `inline` は既定 false**（宣言しない限り挙動は一切変わりません）。共有 input に乗るには実装側の合意が要るためで、ここは opt-in が正しい既定です。
- **同梱プラグインの `inline` は既定 true**：`TssAutocomplete`（打ちながら候補を絞る）／`TssCalendar`・`TssDatetime`・`TssTime`（**日付/時刻をそのまま直打ち**できる。カレンダーは打った内容に追従してその日へジャンプ）。**何も書かずにコピペした人が、看板どおりの「打ち始めれば書ける」を得ます**。
  - 日付系は **「キー派は打つ／マウス派はクリック」** の割り切り＝**矢印キーは奪いません**（文字カーソル/セル移動のまま）。伝票入力のように「`6/20` と打つ方が速い」場面向け。
  - `inline: false` で旧型（ポップアップにフォーカスし ←→↑↓ で日移動）に戻せます。ただし **セルにいきなり打ち始めて上書き**（表計算で一番よく使う操作）ができなくなる＝クリック/F2 で開いてから打つことになります。矢印での日送りが要る場面だけ選んでください。

### 同梱プラグイン: 休日カレンダー対応の日付ピッカー

`plugins/tss-calendar.js`＝ ネイティブ `<input type=date>` では出来ない**会社の休日カレンダー（JSON）対応**の日付ピッカー。勤怠・シフト・予約などで効きます（動く例: [`examples/calendar.html`](https://tssgrid.threestarsoftware.co.jp/examples/calendar.html)）。

```html
<link rel="stylesheet" href="plugins/tss-calendar.css">
<script src="plugins/tss-calendar.js"></script>
```
```js
const cal = TssCalendar({
  holidays: { '2026-01-01': '元日', '2026-08-13': { name: '夏季休業', type: 'company' } },  // 日付→名称
  weekend: [0, 6],            // 既定。土日を色分け
  // min, max, disable:['holiday','weekend']（選択不可）, weekLabels, monthLabel …
});
new TssGrid(el, { columns: [{ type: 'date', editor: cal, format: 'yyyy/mm/dd' }] });
```
- セル右端に **📅** が出て**シングルクリックで開閉**（再クリックで閉じる＝トグル）、開いている間も**フィルハンドルで下へコピー可**（ドロップダウンと同じ操作感）。**年・月はプルダウン**で直接ジャンプ。祝日は赤＋**名称ツールチップ**、土日は色分け。保存値は ISO のまま。
- **打つ人はそのまま打てます**（既定 `inline`）: セルに `6/20` と打ち始めればそのまま編集開始（**1文字目も落ちない・IME 直打ちも効く**）、カレンダーは打った日へ追従。確定は Enter か日をクリック。**矢印はセル移動のまま**（カレンダーは奪いません）。
  - 矢印/PageUp・Down でカレンダー内を移動する旧型が要るなら `inline: false`（→ [`editor.inline`](#editorinline-打鍵ime-直打ちを殺さないエディタサジェスト向け)）。**セルに直接打ち始める操作は失われます**。
- 見た目は CSS 変数（`--tg-calendar-accent` など）と `tg-calendar-*` クラスで自由に（依存ゼロ）。グリッド外でも `cal.openAt(anchorEl, isoValue, onPick, onCancel?)` で単体利用可（→「表の外で同じ部品を使う」）。
- `opts`: `icon`(既定 `'📅'`, `''` で消す) / `openOnClick`(既定 true) / `yearMin`・`yearMax`(年プルダウンの範囲) も。
- **選べる範囲と、空の時に開く所**: `TssCalendar({ min: '2015-04', max: '2027-03', defaultView: '2015-07' })`。`min` / `max` の外は灰色で選べません（ピッカーの上だけ＝打った値・貼った値まで止めたい時は列の `validator` で）。`defaultView` は値が空のセルで開いた時に見せる年月（値は入れない・`'YYYY-MM-DD'`／`'YYYY-MM'`／`'YYYY'`）で、`defaultView: ctx => ctx.grid.getRow(ctx.r).start` の様に行ごとにも。書かなければ今日で開き、今日が `min` / `max` の外なら近い端で開きます。
- 仕組み: カスタムエディタが **`icon` / `openOnClick` を申告**すると、グリッドが右端アイコン表示＋シングルクリック起動を行います（自作エディタでも同様に使えます）。

### 同梱プラグイン: 時刻ピッカー（時/分プルダウン）

`plugins/tss-time.js`＝ 業務の時刻入力向けの**時/分プルダウン**ピッカー（クロックフェイスのようなリッチさは省き、任意時刻を素早く）。保存値は常に **24h `'HH:MM'`**（組込 `type:'time'` と互換）。動く例: [`examples/time.html`](https://tssgrid.threestarsoftware.co.jp/examples/time.html)。

```html
<link rel="stylesheet" href="plugins/tss-time.css">
<script src="plugins/tss-time.js"></script>
```
```js
const t = TssTime({ step: 15, hour12: false });   // 15分刻み / 24h
new TssGrid(el, { columns: [{ type: 'time', editor: t }] });
```
- `opts`: `step`(分刻み, 既定1) / `hour12`(AM/PM 表示, 既定false) / `icon`(既定 `'🕐'`) / `openOnClick`(既定true) / `className`。
- **選べる範囲** `min` / `max`（`'HH:MM'`）: `TssTime({ step: 15, min: '08:30', max: '17:45' })` で、外の時・分は灰色で選べません（時を選ぶと、その時で選べる分だけになる・「現在」も範囲の端へ寄せる）。`TssCalendar` の `min` / `max` と同じくピッカーの上だけなので、打った値・貼った値まで止めたい時は列の `validator` で。日をまたぐ範囲（22:00〜05:00）は書けません。
- **空の時に開く時刻** `defaultView`: `TssTime({ step: 15, defaultView: '09:00' })` で、値が空のセルを開くと時・分のプルダウンが 09:00 で開きます（値は入れない＝触らずに外を押せば空のまま／「決定」ボタンはその時刻を採る／時か分を選べばそこから）。`defaultView: ctx => ctx.grid.getRow(ctx.r).start` の様に行ごとにも。`TssCalendar` の `defaultView` と同じ考えです。
- 🕐 を**シングルクリックで開閉**、**現在**/**決定**ボタン、キーボード（Enter 決定 / Esc 取消）、外側クリックで採用、フィルで下へコピー。見た目は `--tg-time-*` 変数と `tg-time-*` クラスで自由に。
- カスタム `editor` を付けた列は**ネイティブ `<input type="time">` を重ねません**（`picker:false` を書かなくてもOK）。`hour12` 列は編集中も **12h 表示**で一貫（保存は 24h）。
- **日付＋時刻**は姉妹プラグイン `tss-datetime`（`editor: TssDatetime({ step: 5 }), format: TssDatetime.format`）。保存値は `'YYYY-MM-DDTHH:MM'`、表示は曜日つき。表示形→保存形の逆変換 **`TssDatetime.parse`**（列に `parse` 未指定なら自動付与）で、打鍵追従も確定の round-trip も成立。年/月/時/分のプルダウンは inline でもそのまま選べます。

### 同梱プラグイン: セルのコメント（tss-comment・Excel のメモ風）

`plugins/tss-comment.js`＝ セルに注釈を付ける。コメントのあるセルは**右上に赤い三角**、**PC はホバー・スマホはタップで吹き出し**、**右クリック or Shift+F2 で挿入・編集・削除**。動く例: [`examples/comment.html`](https://tssgrid.threestarsoftware.co.jp/examples/comment.html)。

**★他プラグインと干渉しません**：セルのフック（`cellClass`/`cellStyle`/`editor`/`format`）を一切奪わず、コメント済みの `<td>` に自前でクラスを足すだけ（再描画追従は `MutationObserver`）。条件付き書式・heatmap・cascade/calendar と**同じセルで共存**できます。

```html
<link rel="stylesheet" href="plugins/tss-comment.css">
<script src="plugins/tss-comment.js"></script>
```
```js
const menu = [];                                   // contextMenu は参照渡し（下で項目を足す）
const grid = new TssGrid(el, { data, columns, contextMenu: menu });
const cmt = grid.usePlugin(TssComment.plugin({     // 作る時なら plugins: [TssComment.plugin({…})]＋grid.getPlugin('comment')
  rowId: ({ src }) => src.id,                      // 安定キー（ソート/フィルタ/再読込に追従）。既定は行index。ctx = { r, row, values, src, grid }
  comments: [{ id: 101, dataKey: 'score', text: '要確認' }],   // 初期（保存済み）
  onCommentChange: ({ id, dataKey, text, action }) => save(id, dataKey, text, action),  // 永続化はホストへ
}));
menu.push(...cmt.menuItems());                     // 右クリックに「挿入/編集・削除」を追加
```
- キーは **`rowId(ctx)` ＋ 列 `data` キー**で持つ（r/c では持たない＝ソート/フィルタ/行削除でズレない）。永続化は持たず `onCommentChange` で通知するだけ（保存はホストが担当）。
- `opts`: `rowId` / `comments` / `onCommentChange` / `canComment(ctx)` / `readOnly`(閲覧専用) / `labels` / `className`。API: `set/get/remove/open/getAll/menuItems/refresh/destroy`。
- グリッドを作り直すホストは、作り直すたびに `plugins: [TssComment.plugin({ comments: cmt.getAll(), … })]` で貼り直す。見た目は `--tg-comment-*` 変数と `tg-comment-*` クラスで自由に。

### 同梱プラグイン: 派生列（formula / computed column）

`plugins/tss-formula.js`＝「その行の値だけから計算する列」を `columns[c].formula` 関数で書けるようにする。金額＝数量×単価、税込＝金額×1.1 のような**派生列**を宣言的に。動く例: [`examples/formula.html`](https://tssgrid.threestarsoftware.co.jp/examples/formula.html)。

```html
<script src="plugins/tss-formula.js"></script>
```
```js
new TssGrid(el, {
  columns: [
    { data: 'quantity', type: 'number' },
    { data: 'price',    type: 'number' },
    { data: 'amount',  type: 'number', formula: ({ values: v }) => v.quantity * v.price },     // ← 派生列
    { data: 'withTax', type: 'number', formula: ({ values: v }) => Math.round(v.amount * 1.1) },  // ← 前の formula 結果も使える
  ],
  plugins: [TssFormula.plugin()],   // これだけ。作った後なら grid.usePlugin(TssFormula.plugin())
});
```
- `formula` は**行スコープの純粋関数** `(ctx) => value`（`ctx.values`=その行の `{dataキー:値}`、ほかに `r`・`c`・`key`・`row`〔値の配列〕・`src`・`grid`）。文字列ではなく**関数**で渡す（`eval` 不要・CSP安全）。
- formula 列は**自動 readOnly** / **同じ行が変わると自動再計算**（編集・フィル・貼付・Undo/Redo すべて追従）/ 書き込みは履歴に積まない（派生値が独立 Undo 段にならない）/ **columns 定義順に評価**＝後ろの formula は前の結果を使える。
- 値は内部文字列なので算術は JS が数値強制（`'120' * '18' = 2160`）。`+` の連結を避けたいときは `Number(row.x)` を。
- **列方向の集計（縦の SUM・合計行）は formula の範囲外**＝下の `TssTotals` で。

### 同梱プラグイン: 列の集計（totals / 縦の SUM・平均…）

`plugins/tss-totals.js`＝ 列方向の集計（`sum`/`avg`/`count`/`min`/`max`/独自関数）を担う。**計算だけで描画はしない**＝結果を `onTotals` で受けて好きな場所へ（フッタ・ラベル・**別の TssGrid の合計表**でも）。`formula` と併用すると派生列の後に集計が連動。動く例: [`examples/formula.html`](https://tssgrid.threestarsoftware.co.jp/examples/formula.html)（明細＝formula／合計＝totals）。

```html
<script src="plugins/tss-totals.js"></script>
```
```js
new TssGrid(el, {
  columns: [ /* …amount 等… */ ],
  plugins: [ TssFormula.plugin(), TssTotals.plugin({
    columns: { quantity: 'sum', amount: 'sum', price: 'avg' },   // dataキー → 集計種別
    skipEmpty: true,                                              // 全列空の行を除外（既定true）
    onTotals: ({ totals }) => { footerEl.textContent = '合計 ' + totals.amount; },  // 再計算のたびに呼ばれる
  }) ],
});
// 取得は handle 経由でも: grid.getPlugin('totals').getTotals()  // → { quantity:…, amount:… }
```
- **コアに合計行を埋めない**理由＝置き場が `minSpareRows`/ソート/空行処理と衝突して肥大化するため。集計を外出しして「どこに出すかは自由」にした。
- formula と併用時は **`plugins: [TssFormula.plugin(), TssTotals.plugin(…)]` の順**（合計を派生列の結果の後に計算するため）。`sum`/`avg`/`min`/`max` は数値セルのみ・`count` は非空セル数。

### 同梱プラグイン: 条件付き合計（tss-sum / ラベル付き合計行・整列表示）

`plugins/tss-sum.js`＝ **ラベル付きの"合計行"**（小計・消費税10%・消費税8%・合計 など）を、**条件(`when`)＋対象(`of`)を宣言**で定義して作る。`tss-totals` が「列ごと1値」なのに対し、こちらは**同じ列を条件別に何本でも集計**でき（消費税10%と8%は両方 amount 由来＝per-column では衝突する）、**ソースと同一列構成の readonly 集計グリッドを生成**するので**金額が縦にピッタリ揃う**（画面でも印刷でも）。請求書・見積などの合計欄に。動く例: [`examples/invoice.html`](https://tssgrid.threestarsoftware.co.jp/examples/invoice.html)（インボイス請求書の合計欄）。

```html
<script src="plugins/tss-merge.js"></script>  <!-- ラベルの横結合に利用 -->
<script src="plugins/tss-sum.js"></script>
```
```js
const sum = TssSum.attach(grid, document.getElementById('sumgrid'), {
  format: v => '¥' + Number(v).toLocaleString('ja-JP'),
  rows: [
    { label: '小計（税抜）',  of: ({ row }) => (+row[2]||0)*(+row[3]||0) },                      // 全データ行の合計
    // 条件付き＋集計後フック: of で税抜を集めて、after でその合計に 1 回だけ端数処理
    { label: '消費税（10%）', when: ({ row }) => row[4]==='10%', of: ({ row }) => (+row[2]||0)*(+row[3]||0), after: s => Math.round(s*0.10) },
    { label: '消費税（8%）',  when: ({ row }) => row[4]==='8%',  of: ({ row }) => (+row[2]||0)*(+row[3]||0), after: s => Math.round(s*0.08) },
    { label: '合計（税込）',  total: v => v[0]+v[1]+v[2] },                                      // 既出行から派生
  ],
  onCompute: ({ values }) => { /* 上部の総額表示など */ },
});
// sum.refresh() 手動再計算 / sum.destroy() フック解除＋集計グリッド破棄
```
- 行は **`{label, when?, of, after?}`**（`when` 一致行で `of(ctx)` を合計＝SUMIF。`ctx = { r, row, src, grid }`）または **`{label, total}`**（既出行の値から派生）。`ctx.row` は内部配列（列index）。
- **`after(sum)`＝集めた合計に対して最後に1回だけ**走る（行ごとではない）。**適格請求書の消費税は「税率ごとに1回だけ」端数処理する**のが要件で、`of` の中で丸めると**明細行ごと**になってしまうため（`105円×2行@10%`: `after`＝`端数処理(210×0.10)=¥21` / 行ごと＝`floor(10.5)×2=¥20` で**1円ずれる**）。`when` で税率ごとに行が分かれるので、`after` は**その税率の合計**に対して走る（請求書全体で1回ではない）。`after` の結果は後続の `total(vals)` にも渡る＝**合計（税込）が丸め後の税額を見る**。
- ソースの **`afterChange`/`afterStructureChange`/`rowMove`/`dataChange` に `grid.on()` で付いて再計算**＝編集・行追加削除・行の移動・データの差し替え（Vue の `:data`・React の `data`）・Undo すべてに追従。
- 集計グリッドは**表示専用**（選択の枠も出さない・`cursor:true` で出す）。明細の**列幅・行ヘッダ（表示/幅/`rowHeaderLabel`）・右端の🗑列の幅**を写すので、`金額` 列が縦にそろう。列幅は**実際に描かれている幅**（`stretchH`/`flex` の配分込み）で、後から変わっても（ドラッグ・`setColumnWidth`・置き場の幅・列の表示切替）追いかける。明細が横にスクロールすると合計の表も一緒に動く。
- **import（Vite など）で使う時**は `window` に載らないので、`TssGrid`・`TssMerge` を opts で渡す（型の定義も同梱）。
  ```js
  import { TssGrid } from '@threestarsoftware/tssgrid';
  import TssMerge from '@threestarsoftware/tssgrid/plugins/tss-merge.js';
  import TssSum from '@threestarsoftware/tssgrid/plugins/tss-sum.js';
  TssSum.attach(grid, el, { TssGrid, TssMerge, valueCol: 4, rows: [ /* … */ ] });
  ```

### 同梱プラグイン: 残高／累計（running total・縦の連鎖）

`plugins/tss-running-total.js`＝「**前の行の結果 ＋ この行の増減**」で縦に積む列。`formula`（行内）でも `totals`（全体合計）でも出せない**縦方向の連鎖**を担う。出納帳/通帳の**残高**、在庫受払の**在庫数**、経費・ポイントの**累計**など。動く例: [`examples/running.html`](https://tssgrid.threestarsoftware.co.jp/examples/running.html)（現金出納帳＝入金・出金→残高）。

```html
<script src="plugins/tss-running-total.js"></script>
```
```js
new TssGrid(el, {
  columns: [ /* …deposit, withdraw, balance… */ ],
  plugins: [ TssRunningTotal.plugin({
    column: 'balance', initial: 10000,                                       // 残高列（自動readOnly）／前残
    step: (prev, { values }) => prev + Number(values.deposit||0) - Number(values.withdraw||0),   // values＝その行の { dataキー: 値 }
  }) ],
  // 単純累計なら step の代わりに delta: 'amount'（running += Number(row.amount)）
});
```
- 編集・行の挿入/削除・`setData`（＋それらの Undo/Redo）で**上から全部引き直し**。書き込みは履歴に積まない。
- `column`(残高列) / `initial`(前残) / `delta` か `step` / `skipEmpty`(全列空の行は連鎖を進めず空表示、既定true)。
- **行の移動（rowReorder・`moveRows`）とその Undo/Redo にも自動で追従**（順序が変わると累計が変わるため）。

> 「**行＝formula／列＝totals／縦＝running**」の3点が揃う。いずれも `setValueRaw`＋`grid.on()` で動く**プラグイン**。

### 同梱プラグイン: 氏名→フリガナ 自動入力（furigana・辞書不要）

`plugins/tss-furigana.js`（**辞書不要**）＝ 漢字を入力（IME変換）すると**読みが別列に自動で入る**（スマホ連絡先の よみがな 自動入力と同じ）。辞書引きではなく、**IME変換の composition イベントから「変換前のかな」を拾う**方式。TssGrid は**アクティブセルに本物の `<input>` を重ねる**設計なので composition が確実に取れる＝「**IMEに強い**」を機能で体現。動く例: [`examples/furigana.html`](https://tssgrid.threestarsoftware.co.jp/examples/furigana.html)。

```html
<script src="plugins/tss-furigana.js"></script>
```
```js
new TssGrid(el, {
  columns: [ { data: 'name', title: '氏名' }, { data: 'kana', title: 'フリガナ' }, /* … */ ],
  plugins: [ TssFurigana.plugin({ source: 'name', target: 'kana', katakana: true }) ],
  // 複数ペアは pairs: [{source,target}, …] / ひらがな出力は katakana:false
});
```
- `source`(漢字を入れる列) → `target`(読みを入れる列)。`target` は **readOnly にしない**＝**手修正できる**。
- **正直な限界**: 手入力（IME変換）した時だけ取れる。**貼り付け・既存の漢字からは取れない**（辞書を持たないため）。「自動入力＋手直し」が現実解。

### 同梱プラグイン: セル内ミニ計算式（calc・=12*3）

`plugins/tss-calc.js`（**eval/Function 不使用**）＝ セルに `=12*3+5` と打つと確定時に **41** に。四則 `+ - * /`・括弧・小数対応の**自前再帰下降パーサ**（CSP安全）。`columns[c].parse`（入力変換）seam に乗るだけ。動く例: [`examples/calc.html`](https://tssgrid.threestarsoftware.co.jp/examples/calc.html)。

```html
<script src="plugins/tss-calc.js"></script>
```
```js
// (a) 列の parse に直接（一番素直）
columns: [ { data: 'amount', type: 'number', parse: TssCalc() } ]
// (b) プラグインで対象列にまとめて注入（既存 parse があれば合成）
plugins: [ TssCalc.plugin({ columns: ['quantity', 'price'] }) ]   // columns 省略で number 列すべて
```
- `=` 始まりは強制評価、`=` 無しの素の式（`120*1.1`）も計算（`bare:false` で無効化）。**ただの数値・文字は素通り**。構文エラー/0除算は入力を残す（validator が弾く）。
- `prefix`(既定 `'='`) / `bare`(既定 true) / `decimals`(結果の小数桁)。`formula` と併用すると「式で入力→派生列が再計算」も連動。

### 同梱プラグイン: オートコンプリート（autocomplete エディタ）

`plugins/tss-autocomplete.js`＝ 自由入力＋**候補の絞り込み**。固定 dropdown の上位版で「だいたい決まってるが新規もある」項目（取引先・商品名）向け。**IME変換中の Enter は奪わない**（変換確定が最優先）。動く例: [`examples/autocomplete.html`](https://tssgrid.threestarsoftware.co.jp/examples/autocomplete.html)。

```html
<link rel="stylesheet" href="plugins/tss-autocomplete.css">
<script src="plugins/tss-autocomplete.js"></script>
```
```js
columns: [
  { data: 'client', editor: TssAutocomplete({ source: ['三星商事','三星製作所', …] }) },          // 自由入力可
  { data: 'pay',    editor: TssAutocomplete({ source: ['現金','振込', …], strict: true }) },        // 候補のみ
];
// 動的候補: source: (query, {row,r,c,grid}) => string[]
```
- ↑↓で候補移動・Enter確定・Esc取消・クリック選択。`source`(配列 or 関数) / `strict`(候補のみ) / `minChars` / `max` / `match`(`includes`/`startsWith`/関数) / `openOnClick`。
- カスタムエディタ契約（`editor.open/close`）に乗るだけ。見た目は `tg-autocomplete-*` クラスと `--tg-autocomplete-*` 変数で。

### 同梱プラグイン: コード付きプルダウン＋その他自由入力（tss-combo）

`plugins/tss-combo.js`＝ 「**選択肢から選ぶ。ただし『その他』を選んだら自由入力**」を、業務側で**その他かどうかを分岐せず** **(コード, 値) のペア**で扱えるようにするエディタ。**コードはそのまま**（選んだ項目の code／その他は固定 code）、**値だけ**が「選択ラベル or 入力文字列」に変わる。動く例: [`examples/combo-other.html`](https://tssgrid.threestarsoftware.co.jp/examples/combo-other.html)（tss-combo の各パターン＋ autocomplete / 2セル方式の比較も）。

```html
<link rel="stylesheet" href="plugins/tss-combo.css">
<script src="plugins/tss-combo.js"></script>
```
```js
columns: [
  { data: 'payCode', readOnly: true },                  // コード列（hidden 運用も可＝hiddenColumns:[…]）
  { data: 'payName', editor: TssCombo({
      options: [ { value:'01', label:'現金' }, { value:'02', label:'振込' } ],
      other:     { value:'99', label:'その他' },          // 選ぶと入力欄に切替（省略で自由入力なし）
      codeField: 'payCode',                              // コードの書き戻し先（data キー or 列 index）
  }) },
];
// 通常項目 → (payCode, payName) = (その code, label)／その他 → ('99', 入力文字列)
```
- 値列にエディタを付け、`codeField` で**別のコード列へ code を書き戻す**（`setValueRaw`＝派生値・`readOnly` 列にも書ける）。`options` は `{code,label}` か文字列配列（code=label）。既存の「その他」値（選択肢に無い値）は開くと**入力欄に復元**。
- undo/redo・貼付で code を値に追従させたい時は `TssCombo.codeOf({options, other})` を `onAfterChange` に噛ませる（任意）。
- 見た目は `tg-combo*` クラス、色は `--tg-accent` を流用。`openOnClick` / `otherPlaceholder` / `icon` / `className`。
- **開いたリストの見た目はネイティブ `type:'dropdown'`（OS 描画の `<select>`）とはあえて別**（自前ポップアップ＝角丸・影・アクセント色＝「ここは『その他』入力もできる」合図）。**セル右の ▾ キャレットはネイティブ dropdown と統一済み**。リストを素の dropdown に寄せたい場合は `.tg-combo*` / `--tg-accent` を上書きすれば調整できます（※逆にネイティブ `<select>` のリストは OS 製で CSS 装飾不可）。
- 表の外からも開ける（`openAt`）→ 下の「[表の外で同じ部品を使う](#表の外で同じ部品を使うスマホのカード入力など)」。

### 同梱プラグイン: 多段プルダウン（tss-cascade）

`plugins/tss-cascade.js` ＝「大分類 ▸ 中分類 ▸ 小分類」と段をたどって選ぶプルダウン。葉に `other: true` を付けると、その葉は「その他」＝選ぶと入力欄に切り替わり、打った文字を値にする。動く例: [`examples/cascade-other.html`](https://tssgrid.threestarsoftware.co.jp/examples/cascade-other.html)。

```js
const OPTS = [
  { label: '有給', children: [
    { label: '私用', value: 'paid:personal' },
    { label: 'その他', other: true, value: 'paid:other' },   // ← この枝の「その他」のコード
  ] },
  { label: '午前休', children: [ /* … */ ] },
];
columns: [
  { data: 'categoryCode' },                                              // コード列（hidden: true でも可）
  { data: 'leaveReason', editor: TssCascade({ options: OPTS, codeField: 'categoryCode' }) },
]
// 有給 ▸ 私用            → leaveReason='有給 / 私用' / categoryCode='paid:personal'
// 有給 ▸ その他 で「通院」 → leaveReason='通院'        / categoryCode='paid:other'
```
- `codeField` を省くと、葉の `value` をそのまま値セルに入れる（表示は `TssCascade.pathFormat(OPTS)` を列の `format` に）。
- 開くと今の選択の所にカーソルがある。「その他」は前に打った文字を「その他…（通院）」と添え、選ぶと入力欄にその文字を入れて開く。
- **表示の仕方 `layout`**：`'auto'`（既定）＝スマホ（指で操作する幅 600px 未満の画面）は**1枚の中で段を入れ替える**表示（枝を押すと次の段に入れ替わり、上の「‹ 有給」で戻る）、ほかは右へ横に開く表示。`'flyout'` / `'drill'` で固定もできる。
- 表の外からも開ける（`openAt`）→ 次の節。

### 表の外で同じ部品を使う（スマホのカード入力など）

一覧の列に渡すのと**同じ部品**を、表の外の欄（カードの日付欄・区分欄など）から開けます。選択肢や「その他」の決まりを一覧とカードで二重に持たずに済みます。

```js
// 一覧の列定義と同じものをそのまま使う
const cal   = TssCalendar({ holidays });
const kubun = TssCascade({ options: OPTS, codeField: 'categoryCode' });
const pay   = TssCombo({ options: PAY, other: { value: '99', label: 'その他' } });

cal.openAt(dateEl, '2026-11-19', iso => { rec.date = iso; });
kubun.openAt(kubunEl, { value: rec.leaveReason, code: rec.categoryCode }, r => {
  rec.leaveReason = r.value; rec.categoryCode = r.code;   // r = { value, code, other }
});
pay.openAt(payEl, { value: rec.payName, code: rec.payCode }, r => { rec.payName = r.value; rec.payCode = r.code; });
```

| 部品 | 呼び方 | 選んだ時 |
|---|---|---|
| TssCalendar / TssTime / TssDatetime | `openAt(要素, 今の値, onPick, onCancel?)` | `onPick('2026-11-19')`（値の文字。`TssCalendar({ unit: 'month' })` は `'2026-11'`・`'year'` は `'2026'`） |
| TssCascade / TssCombo | `openAt(要素, 今の値 または { value, code }, onPick, onCancel?)` | `onPick({ value, code, other })` |

- **置き場所**：欄の下（入らなければ上、どちらにも入らなければ広いほう）。プルダウン類は、入らない時は高さを縮めて中をスクロールする＝欄に重ならない。カレンダーは形が決まっているので、上にも下にも入らない横向きのスマホでは欄に重なることがある。
- **付いていく**：ページのスクロール、画面の向きの変更、**スマホのキーボードの出入り**（見えている範囲＝`visualViewport` に収める）に合わせて動く。欄が画面から外れたら閉じて `onCancel`。外側を押した時も閉じる。
- 開く時に、ほかの文字欄にあるカーソルを外す（キーボードが出たままだと、キーボードの裏に開いてしまうため）。
- 一覧の中で開いた時も同じ置き場所の決め方（表やページのスクロールに付いていく）。

### 同梱プラグイン: セル内スパークライン（sparkline・ミニグラフ）

`plugins/tss-sparkline.js`（**SVG自前描画**）＝ セルの数列を**ミニ折れ線/棒**で描く。`columns[c].html:true` ＋ `format`（format が返す SVG がセルに入る）seam に乗るだけ。Chart.js 等は積まない。動く例: [`examples/sparkline.html`](https://tssgrid.threestarsoftware.co.jp/examples/sparkline.html)（月次売上→動向グラフ・編集でライブ更新）。

```html
<script src="plugins/tss-sparkline.js"></script>
```
```js
// 値 "12,15,9,20,18"（カンマ/空白区切り）→ ミニ折れ線
{ data:'trend', title:'動向', html:true, readOnly:true, format: TssSparkline({ width:96, height:24, fill:'rgba(13,148,136,.12)' }) }

// formula で月次列から数列を組み立てると、月を編集→グラフがライブ更新
{ data:'trend', html:true, readOnly:true, format: TssSparkline(),
  formula: ({ values }) => ['m4','m5','m6','m7','m8','m9'].map(k=>values[k]).filter(v=>v!=='').join(',') }
```
- `type`('line'/'bar') / `width` / `height` / `color` / `strokeWidth` / `fill`(折れ線下の塗り) / `min`・`max`(既定は自動)。
- **`fill` を指定すると折れ線の下が塗られて「面グラフ（area）」**になります（＝推移＋量感）。`fill` 無し＝ただの線（line）。別プラグイン不要で line/area を使い分け。

### 同梱プラグイン: セル内ハイパーリンク（tss-hyperlink・安全URL）

`plugins/tss-hyperlink.js`＝ セルの値を**クリックで開くリンク**に（format ヘルパ）。値は **「表示テキスト｜URL」** か **URL 単体**。`columns[c].html:true` ＋ `format: TssHyperlink()` で使います。動く例: [`examples/hyperlink.html`](https://tssgrid.threestarsoftware.co.jp/examples/hyperlink.html)。

```html
<link rel="stylesheet" href="plugins/tss-hyperlink.css">
<script src="plugins/tss-hyperlink.js"></script>
```
```js
columns: [
  { data:'url', html:true, readOnly:true, format: TssHyperlink() },
];
// 値: 'GitHub|https://github.com' / 'https://example.com' / 'example.com' / 'メール|mailto:a@b.jp'
```
- **★安全URL**: `http`/`https`/`mailto`/`tel` のみリンク化。**`javascript:`・`data:` 等は素のテキストに落とす**（XSS 無効化）。スキーム無しは `https://` 補完、表示テキスト・href は HTML エスケープ、`target=_blank` に `rel="noopener noreferrer"` を付与。
- `separator`(既定 `'|'`) / `target`(既定 `'_blank'`) / `className`(既定 `'tg-link'`)。`TssHyperlink.safeUrl(u)` で URL 安全化だけ単体利用も可（許可外は `null`）。
- **モードB（値＝文字だけ・URL はシステムが付与）**: `url` オプション（文字列 or `(value,ctx)=>string`。行の値は `ctx.row`）を渡すと値は表示テキストだけになり、**入力・コピー・編集も文字だけ**（Tabulator の `link` フォーマッタ同様）。安全な URL を返せば `<a>`、`null`/`''`/不正なら `<span>`（href 無し＝**SPA クリックをホストが拾う**用）、`false` で素テキスト。`className` は関数化（行ごとに出し分け）、`attrs`(`data-*`/`aria-*`/`title`/`id`/`role` のみ・値はエスケープ・`null` は出さない)で `data-id` 等を安全付与。`label` で表示差し替え。サイト内相対パス（`/x`・`./`・`../`・`#`・`?`）は許可、`//host` は拒否。例: `format: TssHyperlink({ url:(v,{r},row)=>'/members/'+row.id })`。
- 数値しか SVG に入れない＝安全。`formula`/`html-cells` と同じ仕組みで、**有料グリッドの "セル内グラフ" を無料で**。

### 同梱プラグイン: セル内 横棒グラフ（bar・データバー）

`plugins/tss-bar.js`＝ 列の `cellStyle` に乗せて、**数字の後ろに横棒を敷く**（認知率・進捗%・スコア）。セルに HTML を入れない（`html:true` 不要）＝**数字はそのまま見せて編集でき**、表示の形は列の `format` に任せる。動く例: [`examples/bar.html`](https://tssgrid.threestarsoftware.co.jp/examples/bar.html) / [`examples/heatmap.html`](https://tssgrid.threestarsoftware.co.jp/examples/heatmap.html)。

```html
<script src="plugins/tss-bar.js"></script>
```
```js
// 背景いっぱいの棒（数字の後ろ）
{ data:'rate', type:'number', align:'right', cellStyle: TssBar({ min:0, max:100, color:'rgba(13,148,136,.22)' }) }
// 細い棒＋下地＋右端に数字の余白（棒と数字を横に並べる見え方）＋閾値で色分け
{ data:'rate', type:'number', align:'right', format: v => Number(v).toFixed(1) + '%',
  cellStyle: TssBar({ max:100, height:13, track:'#eef2f6', space:52, color: v => v < 40 ? '#dc2626' : '#0d9488' }) }
```
- `min`/`max`(既定0/100) / `color`(文字列 or `(value)=>色`＝閾値色分け) / `track`(下地) / `height`(棒の太さ px・省くとセルいっぱい) / `space`(数字の余白 px) / `align`(`'right'` で右から伸ばす)。
- 0.1.x の `TssBar`（`format` 用・`showValue`/`decimals`/`suffix`/`labelWidth`/`radius`）と `TssDataBar`（tss-heatmap.js）は 0.2.0 でこれ1つにまとめた（古い使い方はエラーで移り先を出す）。

### 同梱プラグイン: ヒートマップ（cellStyle）

`plugins/tss-heatmap.js`＝ コアの `cellStyle` フックに乗せる**連続色（ヒートマップ）**。**セル背景**を塗る＝**数値はそのまま見せて編集できる**。動く例: [`examples/heatmap.html`](https://tssgrid.threestarsoftware.co.jp/examples/heatmap.html)。

```html
<script src="plugins/tss-heatmap.js"></script>
```
```js
// ヒートマップ: 低→高で背景連続色。文字色は自動コントラスト。
{ data:'sales', type:'number', cellStyle: TssHeatmap({ min:100000, max:400000, colors:['#f8b4b4','#fff','#93c5fd'] }) }
```
- `TssHeatmap`: `min`/`max`（明示。セル単位呼び出しで列範囲を知らないため）/ `colors`(2色以上のストップ) or `low`/`high` / `text`(自動文字色, 既定on)。

> 「セル内グラフ」3点: **前景の折れ線＝`html:true`+`format`（tss-sparkline）**、**背景の棒・連続色＝`cellStyle`（tss-bar / tss-heatmap）**。どれもノービルド。

### グラフ連携（Chart.js などと）— 編集でライブ更新

セル内グラフより大きく見せたいときは、**外部チャートライブラリ（MIT）と連携**。データの持ち主はグリッド、グラフはその"ビュー"です。連携は `onAfterChange` で `grid.getRows()` → `chart.data` → `chart.update()` するだけ。コアには積まず **CDN+SRI のサンプル**として提供（excel-export と同じ位置づけ）。動く例: [`examples/chart-chartjs.html`](https://tssgrid.threestarsoftware.co.jp/examples/chart-chartjs.html)（Chart.js・MIT・編集で折れ線/棒がリアルタイム更新）。

```js
const chart = new Chart(ctx, { type:'line', data: toChartData(grid) });
new TssGrid(el, { columns, data, onAfterChange: () => { chart.data = toChartData(grid); chart.update(); } });
```
- **おすすめ（いずれも `<script>`/CDN で no-build）**: **Chart.js**（MIT・定番・バランス◎）/ **ApexCharts**（MIT・モダンで映え）/ **Apache ECharts**（Apache-2.0・多機能）/ **uPlot**（MIT・超軽量）。Highcharts/AG Charts は商用有料なので MIT 方針なら避ける。

### 同梱プラグイン: 択一トグル／ラジオ（toggle・2択以上）

`plugins/tss-toggle.js`＋`.css`＝ 択一（**2つ以上**）を**並んだセグメント（有効｜無効／未回答｜出席｜欠席）**で表示、クリックで切替。ラジオボタンの「**全選択肢が常に見える・1クリックで確定**」をセル内で実現。値は dropdown 同様 **value を保存**。動く例: [`examples/toggle.html`](https://tssgrid.threestarsoftware.co.jp/examples/toggle.html)。

```html
<link rel="stylesheet" href="plugins/tss-toggle.css">
<script src="plugins/tss-toggle.js"></script>
```
```js
plugins: [ TssToggle.plugin({ columns: {
  status: ['有効', '無効'],                                      // 文字列（value=label）。2つ以上でOK
  ans:    ['未回答', '出席', '欠席'],                             // 3択以上も可
  pub:    [{ value:'1', label:'公開' }, { value:'0', label:'非公開' }],  // value/label 分離
} }) ]
```
- クリックでその値に確定（`setValue`＝**検証・Undo を通る**）。アクティブセルで **Space** で次の値へ循環（2択なら反対側）。許可値以外の打ち込みは自動 validator で拒否。
- 単純な ON/OFF 1個なら組込 `type:'checkbox'`。**短いラベルの少数択一**（出欠・高/中/低 等）に向き、短ければ dropdown と同程度の幅で収まる。**選択肢が多い／ラベルが長い／列幅が狭い**なら `type:'dropdown'` が省スペース。見た目は `--tg-toggle-accent` 等で。

### 同梱プラグイン: セル結合（merge・横/縦/矩形）

`plugins/tss-merge.js`＝ データセルの**矩形結合**（`colspan`×`rowspan`）。左上の**アンカーが値・編集・選択の対象**で、覆われた従属セルは**描画スキップ＋読み取り専用**（貼り付け・フィルは弾く）。動く例: [`examples/merge.html`](https://tssgrid.threestarsoftware.co.jp/examples/merge.html)。（見出しの結合は `nestedHeaders` を参照）

```html
<script src="plugins/tss-merge.js"></script>
```
```js
plugins: [ TssMerge.plugin({ merges: [
  { r:0, c:0, colspan:1, rowspan:2 },   // 縦結合（2行）
  { r:0, c:2, colspan:2 },              // 横結合（rowspan 省略=1）
] }) ]
```
| API | 説明 |
|---|---|
| `grid.setMerge(r, c, colspan, rowspan?)` | (r,c) を起点に結合。`rowspan` 省略=横結合。従属セルの値はクリア（Excel流）。成功で `true`、範囲外/1×1/既存結合と重なれば `false` |
| `grid.mergeSelection()` | 選択中の矩形を結合 |
| `grid.removeMerge(r, c)` | (r,c) を含む結合を解除 |
| `grid.getMerges()` | `[{r,c,colspan,rowspan}, …]` |
| `grid.destroyMerged()` | 全結合を解除 |

- **Undo 対応**: `setMerge`/`removeMerge`/`mergeSelection`/`destroyMerged` は履歴に積み、結合時にクリアした値も復元（初期 `merges` は設定扱いで非対象）。
- **行/列の挿入削除**で結合座標が縦横対称に追従（拡張・縮小・解除、Undo 対応）。
- **割り切り**: ソートは結合中ロック。行移動は**横結合のみ可**（行と一緒に移動）、**縦結合がある間はロック**（行順を崩すと縦結合が分断＝auto-split を避ける）。
- 既知の限界: frozen 境界をまたぐ結合は想定外。結合範囲のコピーは従属位置が空セル。

### 同梱プラグイン: 同期スクロール（syncscroll・左右2表を並べて比較）

`plugins/tss-syncscroll.js`＝ 並べた複数グリッドのスクロールを連動（Excel「並べて比較＋同時にスクロール」相当）。A系/B系で別々に絞り込んだ表を**突き合わせながら編集**する用途に。動く例: [`examples/sync-scroll.html`](https://tssgrid.threestarsoftware.co.jp/examples/sync-scroll.html)。

```html
<script src="plugins/tss-syncscroll.js"></script>
```
```js
const link = TssSyncScroll.link([gridA, gridB]);                 // 既定: 相対・縦横ピクセル
const link = TssSyncScroll.link([gA, gB], { by: 'row' });        // 行で揃える（行高が違っても対応行が並ぶ）
const link = TssSyncScroll.link([gA, gB], { relative: false });  // 絶対（スナップして一致）
link.destroy();                                                   // 連動解除
```
- **`relative: true`（既定・Excel流）**＝ ON した時点の**位置差を保ったまま移動量(delta)だけ連動**。連動OFF→片方スクロール→ON でも“その場から”続けて同期できる。`false` で絶対スナップ。
- **`by`**: `'pixel'`(既定・スクロール量) / `'row'`（コアの実測行高キャッシュ `_rowTops` で行を揃える＝**左右で行高が違っても**対応行が並ぶ）。
- **`axis`**: `'both'`(既定) / `'vertical'` / `'horizontal'`。`link()` は `{ unlink, rebase, grids }` を返す（`rebase()`＝相対モードで“今の差”を基準化）。

## 実例: 在庫管理ミニアプリ（機能てんこ盛り）

TssGrid 1本（＋カレンダープラグイン）で組んだ**業務画面のショーケース** → 動く例: [`examples/inventory.html`](https://tssgrid.threestarsoftware.co.jp/examples/inventory.html)。項目を差し替えれば**勤怠・発注・工程**などにも転用できます。

入っている機能: ドロップダウン / 数値書式 / **計算列**（金額＝数量×単価, 読み取り専用）/ チェックボックス＋ヘッダ全選択 / 休日カレンダー / 入力検証 / ヘッダクリックで並べ替え / 右クリックで行挿入削除・全チェック / 末尾に常に空行 / Excel相互コピペ・Undo / `getRows()` で保存 / **CSV出力**（BOM付）。

**計算列**は、読み取り専用セルへ `setValue(r, c, val, /*force*/ true)` で書き込みます（プログラムからの確定的な書き込みは readOnly を貫通＝ユーザー編集だけ保護）。

```js
onAfterChange: ({ changes }) => {
  for (const ch of changes) if (ch.c === 数量 || ch.c === 単価) {
    const amt = String((+grid.getValue(ch.r, 数量) || 0) * (+grid.getValue(ch.r, 単価) || 0));
    grid.setValueRaw(ch.r, 金額, amt);   // ★ 計算列は setValueRaw（履歴に積まない派生値・readOnly貫通）
  }
}
```
> **計算列は `setValueRaw` で書く**のが正解です。`setValueRaw(r,c,val)` は**履歴に積まず・検証も通さず**値を直接セット（readOnly も貫通、表示書式は描画時に適用）。これにより計算結果は**独立した undo ステップにならず**、`undo`/`redo` では入力セルが履歴復元→`onAfterChange` で**自動的に再計算されて追従**します（入力1つ＝undo1回・計算列は勝手に付いてくる）。
> ※ 逆に `setValue(...,true)`（履歴あり）で計算列を書くと、計算結果が別の undo ステップになり、undo/redo 中の再計算が redo スタックを壊します。派生値は必ず `setValueRaw`。

## 実例: 方眼ガント（予定/実績・遅延管理）

専用ライブラリを積まず、**コアだけ**で組んだ**方眼ガント＋遅延管理**ツール → 動く例: [`examples/gantt.html`](https://tssgrid.threestarsoftware.co.jp/examples/gantt.html)。依存ゼロ。

入っている表現: **予定／実績の2段バー**（実績が予定より延びると**遅延を赤**で）/ **状態列**（完了・進行中・遅延・未着手）/ **期間＆「今日」線** / **進捗データバー**（`cellStyle` だけで描画）/ **曜日＋土日色**（`nestedHeaders` のリーフに改行を入れ `buildTable` ラップで色分け）。日付は手入力可（`format`＋`parse`＋`invalidMode:'keep'` で不正日を赤検証）。

> 「ガントの“升目”はグリッドそのもの」という割り切りで、専用コンポーネントなしに**スケジュール表をそのまま画面化**できます。バーをドラッグして日付を動かす版は将来候補（コアは無改変のまま外側で組める）。

## テーマ / 見た目のカスタマイズ

> クラス名・CSS 変数・テーマのキーの名前は、決まりに沿って付けています（略さない・プラグインの部品はプラグイン名で始める など）。決まりと、1.0 で変えないと約束する名前の範囲は [docs/naming.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/naming.md) にあります。

色は **3段**で決まります。テーマが決めるのは ① だけで、② は自動で作られます。どの段も業務側で直接書けばそれが勝ちます。

| 段 | 中身 | 例 |
|---|---|---|
| ① 元の色 | 背景・文字・罫線・ヘッダ・アクセントなど十数色 | `--tg-cell-bg` `--tg-fg` `--tg-header-bg` `--tg-header-fg` `--tg-accent` … |
| ② 作る色 | 選択中・hover・アイコン・読み取り専用の灰色・**表の外に開く小窓**（カレンダー・プルダウン・フィルタ等） | `--tg-selected-header-bg` `--tg-selected-bg` `--tg-header-accent` `--tg-popup-bg` … |
| ③ 部品 | 表本体と同梱プラグイン。② の変数だけを見る（固定の色を持たない） | |

**入れる所に色を付ける**: `--tg-input-bg` を指定すると、読み取り専用でないセルの背景がその色になります（既定は未指定＝`--tg-cell-bg`）。「クリーム色＝ここに入れる」を全部の表で揃える時に、テーマか `:root` に1行。

```css
:root { --tg-input-bg: #fff3cd; }
```

- 選択中・編集中・読み取り専用・検証 NG・`cellClass`/`rowClass`/`cellStyle` の色は、これより優先されます（セルの背景を変数にしただけで、強さの順番は今までと同じ）。
- 塗らない所: チェック・ラジオの列（行を選ぶ列。`columns[c].inputBg: true` で塗る・ほかの列も `inputBg: false` で外せる）、カーソルの無い表（`cursor: false`＝打てない。見せるだけの表も）。

**同梱テーマ**（`themes/`）: `light`（既定に近い・自分のテーマを作る時のひな形）/ `navy` / `black` / `green` / `wine`（臙脂）/ `dark`。ファイルは ① の色を数行書いただけなので、**コピーして色を変えれば自社のテーマ**になります。

```html
<link rel="stylesheet" href="tssgrid.css">
<link rel="stylesheet" href="themes/tss-theme-navy.css">   <!-- 使うテーマだけ -->
<html data-tg-theme="navy">                                  <!-- ページ全体（小窓にも届く） -->
```
```js
TssGrid.setTheme('navy');                                     // ページ全体（JS から）
TssGrid.setTheme({ headerBg: '#1f3a5f', accent: '#f59f00' });  // 色だけ指定（文字色は省けば白か黒を自動）
TssGrid.setTheme({ name: 'navy', accent: '#e8590c' });         // 同梱テーマ＋一部だけ変える
new TssGrid(el, { theme: 'wine' });                           // この表だけ（grid.setTheme(…) で後から）
TssGrid.setTheme(null);                                       // 外す
```

- キーは CSS 変数の `--tg-` を取って camelCase（`--tg-header-bg` → `headerBg`）。`'--tg-xxx'` のまま書いても可。知らない名前は console に警告・TypeScript では型エラー。
- **② も1つずつ決められます**: `TssGrid.setTheme({ headerBg: '#1f3a5f', selectedHeaderBg: '#ffd54f' })`、CSS なら `.tssgrid { --tg-selected-header-bg: #ffd54f; }`。
- **表の外に開く小窓も同じ色**になります（小窓は body の直下に出ますが、開いた欄の色・テーマを写します）。表ごとにテーマが違っても、その表から開いた小窓はその表の色。
- **テーマを付けない時は今までと同じ見た目**です（② は今までの色のまま）。テーマ無しで `--tg-header-bg` 等を変えるのも従来どおり使えますが、② は追従しないので、濃いヘッダにする時はテーマ（`TssGrid.setTheme({ headerBg })` か `data-tg-theme`）を使うと選択中・アイコンまで揃います。
- **読み込み順は問いません**。色の変数は CSS の層（`@layer`）の中に置いてあり、「既定 ＜ テーマから自動で作る色 ＜ テーマのファイル ＜ `setTheme`」の順で勝ちます（画面ごとに tssgrid.css を後から読み込む作りでも、テーマが負けない）。業務側の CSS は層に入れずに書けば、どれよりも勝ちます。業務側も `@layer` を使っている場合（Tailwind v4 等）は、その層の中で書いた `--tg-…` は層の順番で決まるので、`@layer tssgrid-base, tssgrid-auto, tssgrid-theme, tssgrid-set, app;` のように TssGrid の層を先に宣言してください。
- 自動で作る色は CSS の `color-mix()`（Chrome 111 / Safari 16.2 / Firefox 113 以降）。
- 変数の一覧と意味は [`src/tssgrid.css`](src/tssgrid.css) の先頭。見比べ: [examples/theme.html](examples/theme.html)

**罫線まわり**: 色はセル全体なら `--tg-border`、セル単位なら `cellClass` で `border-right/bottom-color` を指定（各セルは右・下の罫線を持つ設計）。**任意の1セルを四角く囲む**なら border ではなく**同梱の `.tg-box` クラス**を `cellClass` で付与（`box-shadow: inset` ベースなので **A1・1行目・1列目・端セルでも全4辺を囲め、レイアウトも動きません**）。色/太さは `--tg-box-color`・`--tg-box-width`、用途別は `.tssgrid td.tg-box-warn{ --tg-box-color:#e67e22 }` のように。

```js
columnDefaults: { cellClass: (v, { r, c }) => isAlert(r, c) ? 'tg-box tg-box-warn' : '' },   // 該当セルを橙枠で強調（全列に効かせる）
```

## 列の表示/非表示

列を**プログラムから**隠せます（メニュー項目は付きません。`hiddenColumns` で初期指定も可）。

```js
grid.hideColumn(1);          // 列1を隠す
grid.showColumn(1);          // 再表示
grid.toggleColumn('memo');   // 切替（列番号でも data キーでも可）
grid.isColumnHidden(1);      // → true/false
grid.getHiddenColumns();     // → [1, 3]
new TssGrid(el, { hiddenColumns: [1] });                 // 初期で隠す（番号でも data キーでも可）
new TssGrid(el, { columns: [{ data: 'id', hidden: true }, …] });   // 列定義に同居（並べ替えても追従）
```

- 隠した列の値も **`getRows()` には含まれます**（画面に出さないだけ）。
- `setColumns` で列定義を差し替えると、各列の `hidden: true/false` が反映されます。

- 隠し列は**畳まれ**（幅0）、**カーソル移動は隣の可視列へスキップ**、幅計算・固定列オフセットからも除外されます。
- **コピーは隠し列を除外**し、**貼り付けは可視列へ**流し込みます（見たままをコピペ）。
- **データは消えません**（表示だけ。`getData()`/`getRows()` には隠し列の値も入ります）。
- 最低1列は残ります（全列は隠せません）。列の挿入・削除をしても隠し状態のインデックスは自動で追従します。

## API

### `new TssGrid(container, options)`

| option | 型 | 既定 | 説明 |
|---|---|---|---|
| `headers` | `string[]` | `['A','B','C']` | 列見出し |
| `data` | `string[][]` | — | 初期データ（行 × 列） |
| `history` | `HistoryManager` | 自前生成 | 渡すと Undo を共有 |
| `name` | `string` | `'grid'` | 履歴ラベル / 識別 |
| `showDump` | `boolean` | `false` | データ確認用の表示 |
| `enterMoves` | `'down'\|'up'\|'right'\|'left'\|'none'` | `'down'` | Enter 確定後の移動方向 |
| `tabMoves` | `'down'\|'up'\|'right'\|'left'\|'none'` | `'right'` | Tab 確定後の移動方向 |
| `pickMoves` | `boolean` | `false` | プルダウン・部品（TssCascade・TssCombo・TssCalendar・TssTime の「決定」など）の一覧を**クリックで選んだ時も** `enterMoves` の向きへ進む。部品の中で Enter・Tab で決めた時は、これに関わらず進む。Esc・外側を押して閉じた時は動かない |
| `initialCell` | `[r,c]` or `{r,c}` | `[0,0]` | 初期カーソル位置。`c` は index か `data` キー（例 `{r:0, c:'start_hours'}`） |
| `nextCell` | `({r,c,key,by,shift})=>{r,c}\|null` | — | **入力フロー制御**: Enter/Tab の移動先を上書き（`null` で既定方向）。**入力セルだけを論理順で巡回**でき、readonly 列を飛ばせる（業務フォーム向け）。`by`＝押したキー（`Enter`/`Tab`）・`key`＝その列の data キー |
| `columns` | `ColumnDef[]` | `[]` | 列ごとのセルタイプ / バリデータ（下記） |
| `columnDefaults` | `ColumnDefaults` | — | 全列の既定。列の設定と同じ形で書き、全部の列に効く（列に同じ設定があれば列が勝つ・`data`/`title`/`hidden` は効かない）。全セルの条件付き書式（`cellClass`/`cellStyle`）もここ。後から変える時は `setColumnDefaults(新しい既定)` |
| `invalidMode` | `'revert'\|'keep'` | `'revert'` | 検証 NG 時。`revert`=元の値に戻す / `keep`=入力値を残してセルを赤く警告 |
| `invalidTitle` | `boolean` | `true` | `keep` 時、赤セルに validator メッセージを `title=`（ホバーで理由）。`false` でOFF。全件は `getInvalidCells()` |
| `messages` | `{code:…}\|fn` | — | エラーの**共通メッセージカタログ**。`validator` が `{code,params,level}` を返すと本文を解決（`{label}`/`{value}`/params 差込）。本文を外部JSON/CSV/XMLで一元管理 |
| `pasteOverflow` | `'clip'\|'error'` | `'clip'` | 貼り付けがグリッド外に超過した時。`clip`=はみ出し分を切り捨て / `error`=貼り付け中止 |
| `pasteAutoGrow` | `boolean` | `false` | 貼付元の行数がグリッド行数を超える時、不足分を **`insertRows` で先に一括生成**してから貼る（Excel から貼れば貼った行数だけ行が増える）。**行生成＋値貼付は1回の undo で両方戻る**。`maxRows` 上限内・超過分は `pasteOverflow` に従う。既定 `false`＝従来どおりはみ出しは切り捨て |
| `colWidths` / `rowHeights` | `number[]` \| `{[key]:number}` | `[]` | 列幅 / 行高の初期値(px)。未指定の要素は既定値。`colWidths` は**配列（位置指定）でも、`{ dataキー: px }` のオブジェクト（列ID指定）でも可**＝後者は列を入れ替えても幅が追従する。列定義側に `columns[c].width` で同居指定も可（並べ替え・コピペで幅が一緒に動く＝最も壊れにくい）。優先度: 実行時リサイズ/明示 `colWidths` > `columns[c].width` > 既定 |
| `defaultColWidth` / `defaultRowHeight` | `number` | `120` / `28` | 既定の列幅 / 行高(px) |
| `minColWidth` / `minRowHeight` | `number` | `30` / `18` | リサイズの下限(px) |
| `resizeMode` | `'preview'\|'live'` | `'preview'` | リサイズの見せ方。`preview`=Excel風に線で予告→離して確定 / `live`=即時反映 |
| `frozenCols` | `number` | `0` | 左から固定する列数（横スクロールしても残る）。`freezeColumns(n)` で実行時変更も可 |
| `frozenRows` | `number` | `0` | 上から固定する行数（縦スクロールしても残る）。`freezeRows(n)` で実行時変更も可。`frozenCols` 併用で**四隅固定** → 動く例: [`examples/frozen-rows.html`](https://tssgrid.threestarsoftware.co.jp/examples/frozen-rows.html) |
| `nestedHeaders` | `array[]` | — | **ヘッダ結合**（複数段見出し）。各段は配列で要素は文字列 or `{label,colspan}`。最下段が**リーフ＝実列**（並べ替え・全選択チェック等は機能）。上段グループのクリックで範囲列を選択 → 動く例: [`examples/nested-headers.html`](https://tssgrid.threestarsoftware.co.jp/examples/nested-headers.html) |
| `width` / `height` | `number\|string` | — | 枠(wrap)の幅/高さ。**指定するとテーブル自身に横/縦スクロールバーが出る**（未指定だと枠が内容幅まで広がりページ側がスクロール）。固定行/列・縦横スクロールを使うなら指定推奨 |
| `resizeCols` / `resizeRows` | `boolean` | `true` | 列幅/行高のリサイズ可否（全体）。`false` でグリップを出さない |
| `crosshair` | `boolean \| 'row' \| 'col'` | `false` | カーソルのある**行と列に薄い背景**（`'row'`＝行だけ・`'col'`＝列だけ）。1か月30行以上の勤怠・交通費など、長い表で今の行・列を見失わない用。キー・クリック・`setActive` のどれでも追従し、範囲選択中も active の行・列だけ。色は `--tg-crosshair-row-bg` / `--tg-crosshair-col-bg`（既定 `rgba(25,118,210,.06)`）。`cellClass`・`rowClass`・読み取り専用・選択の色より下に重なる（そちらが見える）。固定列・仮想スクロール・絞り込み・行の並べ替えでもずれない。印は行の `<tr>` に `tg-crosshair-row`、列のセルに `tg-crosshair-col` |
| `cursor` | `boolean` | `true` | 選択カーソル（青の選択枠/範囲/セルハイライト/フィルハンドル）を表示するか。`false` で**表示専用グリッド向けに非表示**＋セルカーソルも既定に（内部の選択は保持＝コピーは可）。合計表・サマリ等に。`readOnly:true` と併用すると読み取り専用の灰色を付けず普通の色で表示（見せるだけの表）。隠れた入力欄は Tab や iPhone のキーボードの ＜ ＞ の順に入れない（タッチでは編集していない間 `disabled`） |
| `columns[c].width` | `number` | — | 列ごとの初期幅(px)。**列定義に同居するので並べ替え・コピペで幅が一緒に動く**（`colWidths` より壊れにくい）。実行時リサイズ・明示 `colWidths` があればそちらが優先 |
| `columns[c].flex` | `boolean\|number` | — | **この列で表の幅を吸収**（置き場の幅に合わせて伸び縮み）。`width` が出発点・`minWidth`〜`maxWidth` の範囲で、縮めて最小に達したらそこからは横スクロール。置き場の幅が変わると自動で配り直す。数値は flex 列が複数の時の配分の重み。flex 列がある表では `stretchH` より優先（flex 列が全部 `maxWidth` に当たって余った幅は、`stretchH` があれば flex でない列に回す）。例 `{ data:'reason', width:90, flex:true, minWidth:60, maxWidth:90 }` |
| `columns[c].minWidth` / `maxWidth` | `number` | — | 列の最小／最大の幅(px)。flex の伸び縮み・ドラッグ・自動調整・`setColumnWidth` で効く |
| `columns[c].resizable` | `boolean` | `true` | 列ごとの幅ロック。`false` でその列だけリサイズ禁止 |
| `columns[c].headerClass` | `string` | — | この列の見出し（th）にクラスを付ける（空白区切りで複数可）。見出しの文字は変えない。例 `headerClass: 'tss-required'` ＋ `.tss-required::after { content: ' *' }` |
| `stretchH` | `'none'\|'last'\|'all'` | `'none'` | 列を枠幅まで伸ばす。`'last'`=余りを最終列へ / `'all'`=全列で配分（`width` 指定時に効く・隠し列は対象外）。決めた列で伸び縮みさせたい時は列の `flex` |
| `onColumnWidthsChange` | `({widths})=>void` | — | 実際に描く列幅が変わった時（ドラッグ・`setColumnWidth`・`stretchH`・`flex`・列の表示切替・行番号の列が桁で広がった時＝`grid.rowHeaderW`）。今の幅は `getColumnWidths()`（隠し列は 0） |
| `headerWrap` | `boolean` | `false` | 長い見出しを列幅で折り返す（ヘッダ行が伸び、固定行もそれに合わせて下がる）。既定は1行で切る |
| `rowHeaders` / `colHeaders` | `boolean` | `true` | 行番号列 / ヘッダ行の表示。`false` で隠す |
| `rowHeaderWidth` | `number` | 自動 | 行番号列の幅(px)。指定しない時は4桁まで 40px、5桁（1万行）からは番号の桁に合わせて広がる（`appendRows`・`setRowCount`・行の挿入で桁が上がった時も追従）。指定するとその幅に固定 |
| `hiddenColumns` | `(number\|string)[]` | `[]` | 初期で隠す列（番号か data キー）。列定義の `columns[c].hidden: true` でも可。実行時は `hideColumn`/`showColumn`/`toggleColumn`（→ [列の表示/非表示](#列の表示非表示)） |
| `wordWrap` | `boolean` | `false` | セル内で折り返し（行高は内容に合わせ伸びる）。`columns[c].wordWrap` で列単位も可 |
| `ellipsis` | `boolean` | `false` | 溢れた文字を **… で省略**し、溢れたセルは**ホバーで全文（`title`）**。`columns[c].ellipsis` で列単位も可。見え方だけ＝値・コピー・編集は全文のまま。`wordWrap` と同時なら折り返しが優先 |
| `hidePickerOnReadOnly` | `boolean` | `false` | **読取専用セルのピッカー▾/アイコンを消す**。既定は**表示**（グレーで「押せない」は分かるが、「選ぶ欄」という情報として ▾ は残す）。`columns[c].hidePickerOnReadOnly` で列単位も可。対象はカスタムエディタ列（`editor.icon` ＝ ▾ や 📅 等）。CSS は ▾ 描画より強い詳細度で効くので、本番ビルドの読み込み順でも安定 |
| `columns[c].selectOnEdit` | `boolean` | — | 編集を始めた時に**中身を全部選ぶ**か（打てば丸ごと置き換わる）。既定は、**クリックで開く部品（`openOnClick`・候補の TssAutocomplete など）はクリックで開いた時に選ぶ**＝普通の欄で打つのと同じに置き換わり、**F2 は末尾につなげる**（普通の欄・Excel と同じ）。時刻・日付の部品は F2 でも選ぶ。`true`＝F2 でも選ぶ／`false`＝クリックで開いた時も選ばない（元の値の後ろにつなげる）。 |
| `placeholder` | `string` | — | 空セルに薄いヒント文字（`getData` には入らない）。`columns[c].placeholder` で列単位も可 |
| `className` | `string` | — | コンテナ(`.tssgrid`)に付ける任意クラス（テーマ付け） |
| `theme` | `string \| TssTheme` | — | この表だけの色のテーマ（`'navy'` 等の同梱テーマ名か `{ headerBg, accent, … }`）。→ [テーマ](#テーマ--見た目のカスタマイズ) |
| `fillHandle` | `boolean \| {direction,autoInsertRow}` | `true` | **`false`でフィル完全OFF**（ハンドルを出さない＝ドラッグでの消去/上書きなし。フィルの起点はハンドルのみなので fill 自体が無効に）。`{direction:'vertical'\|'horizontal'\|'both', autoInsertRow:true}`で詳細指定（下へドラッグで行追加）。設定/表示専用グリッドで誤フィルを防ぐのに有効 |
| `touchSelect` | `boolean \| 'both'\|'vertical'\|'horizontal'` | `'both'` | **タッチ端末の範囲選択**（選択の**左上と右下の角の丸**。Excel のスマホ版と同じ）。丸を引けば反対の角を起点に範囲を伸縮、**丸をタップした時・引いて離した時にメニュー**（横一列のバーを選択の上に。切り取り・コピー・貼り付け・内容をクリア・**フィル**）。「フィル」を選ぶと右下の丸がフィル■に替わり、引けばフィル（引き終わる・ほかをタップすると丸に戻る）。`'both'`=縦横どちらへも（斜めに引けば四角）／`'vertical'`=行方向だけ（斜めに引いても列は変わらない）／`'horizontal'`=列方向だけ／`false`=出さない（タッチでもフィル■を常に出す）。PC（マウス）には出ない。実行時は `setTouchSelect(v)`。**列ごとに出さない**: `columns[c].touchSelect: false`（選んだセルが全部その列なら丸・メニュー・フィル■を出さない。見出しの列など。タップで選ぶ・長押しメニューはそのまま） |
| `touchSelectEdge` | `'keep'\|'hide'` | `'keep'` | 表の端（先頭/最終行・最初/最後の表示列）に接した角の丸。`'keep'`=残す（端側から縮められる）／`'hide'`=隠す（もう外へは伸ばせない丸を減らす）。どちらでも、端で1マス幅の丸（伸ばすも縮めるも出来ない）は常に隠す（例: 左上のセル1つを選んだ時の左上の丸）。`'vertical'` なら行の端だけ、`'horizontal'` なら列の端だけで判定。実行時は `setTouchSelect(v, edge)` |
| （iPhone の ＜ ＞） | — | — | 入力中にキーボードの ＜ ＞ を押すと、表の中で隣の打てるセルへ動いて入力を続ける（＞＝右・行の終わりは次の行の頭／＜＝左）。読み取り専用・チェック・プルダウンは飛ばす。設定は要らない |
| `touchPicker` | `'list'\|'native'` | `'list'` | **タッチでのドロップダウンの一覧**。`'list'`=表が出す自前の一覧（指で押しやすい行高・一覧を開いたまま別のセルをタップするとそのまま次が開く・キーボードの出入りで閉じない）／`'native'`=ブラウザ純正のピッカー（`<select>`）。`columns[c].touchPicker` で列単位に上書き可。PC（マウス）は常に純正 |
| `touchDropdown` | `'tap'\|'secondTap'` | `'tap'` | **タッチでのドロップダウンの開き方**。`'tap'`=タップ1回で開く／`'secondTap'`=1回目は選択だけ（丸ハンドルで範囲選択できる・キーボードも出ない）、同じセルをもう一度タップで開く（スマホ版 Excel 流）。`columns[c].touchDropdown` で列単位に上書き可。PC（マウス）は常にクリック1回で開く |
| `onBeforeAutofill` / `onAfterAutofill` | `({from,to})=>…` | — | フィル前後。before は `false` で取消。`from`（元の範囲）/`to`（埋める範囲）= `{r0,c0,r1,c1}` |
| `autoColumnSize` | `boolean \| number` | `false` | 初期化時に列幅を内容に合わせて自動調整（数値=上限px）。`autoSizeColumn`/`autoSizeAllColumns` API・列境界ダブルクリックでも |
| `columns[c].align` / `valign` | `string` | — | 列既定の整列（→ [整列](#整列--セル単位の読み取り専用実行時)） |
| `columns[c].editor` | `object \| ()=>object` | — | カスタム編集UI（→ [カスタムエディタ](#カスタムエディタ)）。`editor.inline:true` で**打鍵の1文字目・IME 直打ちを殺さない**サジェスト型に（→ [`editor.inline`](#editorinline-打鍵ime-直打ちを殺さないエディタサジェスト向け)） |
| `copyPaste` | `boolean` | `true` | `false` でコピー/カット/ペーストを無効化 |
| `emptyRow` | `boolean` | `true` | データが0件の時に空の行を1行出す。`false`＝見出しだけにして行を出さない（見るだけの一覧向け・`setData([])` でも同じ）。`minRows`/`minSpareRows` を指定した時はそちらの行数を出す |
| `minSpareRows` | `number` | `0` | 末尾に常に確保する空行数（Excel風に下へ打ち足せる） |
| `autoWrapRow` / `autoWrapCol` | `boolean` | `false` | Tab で行末→次行頭 / Enter で列末→次列頭に折り返し |
| `minRows` / `maxRows` | `number` | — | 行数の下限/上限（min は初期パディング、削除の床。max は天井＝挿入・`minSpareRows` の空行・フィルハンドルの自動追加すべてを打ち止める） |
| `minCols` / `maxCols` | `number` | — | 列数の下限/上限（max は挿入の天井） |
| `readOnly` | `boolean` | `false` | **グリッド全体**を読み取り専用に（ビューア用途） |
| `columns[c].readOnly` | `boolean \| (value,ctx)=>boolean` | — | **列単位**の読み取り専用。関数を渡すとセル単位で判定（→ [読み取り専用](#読み取り専用readonly)） |
| `onDataChange` | `({reason})=>void` | — | **値が変わった時だけ**呼ばれる（どの経路でも1回）。`reason` は値の変更の `source`（`edit`/`paste`/`api` …）か、変えたメソッドの名前（`setData`/`appendRows`/`sortBy`/`moveRows`/`insertRow` …）。描き直し（`redraw` など）では呼ばれない。保存ボタンの「変更あり」表示などに |
| `onInvalid` | `({rejections, source})=>void` | — | 列ルールで弾かれた時。`rejections = [{ r, c, key, value, code, level, message }]` |
| `flashInvalid` | `boolean` | `true` | 不正値を弾いて**巻き戻した時にセルを短く赤く点滅**して知らせる（`.tg-reject`・`prefers-reduced-motion` 配慮）。`onInvalid` は別途そのまま発火。`false` で無効 |
| `onReadOnly` | `({cells, source})=>void` | — | 読み取り専用セルへの変更を弾いた時。`cells = [{ r, c, key, value }]`。貼り付け/Delete/フィルに加え、**打鍵（`value`＝打った文字）・F2・ダブルクリック・チェックのトグル**でも `source:'edit'` で呼ばれる（「🔒 変更できません」の表示用）。クリックで選んだだけでは呼ばれない |
| `contextMenuIcons` | `boolean` | `true` | メニュー項目のアイコン（右クリックのメニューは左、タッチの選択の丸のバーは上）。`false` で文字だけ。組込項目の絵は `TssGrid.MENU_ICONS`（差し替え可） |
| `contextMenu` | `boolean \| Array \| {items}` | `true` | 右クリックメニュー。`true`=既定項目 / `false`=無効 / **配列**=項目を構成（組込キー＋カスタム項目）（→ [右クリックメニュー](#右クリックメニュー行列の挿入削除)） |
| `allowInsertRows` / `allowDeleteRows` | `boolean` | `true` | 行の挿入 / 削除の可否（メニュー項目の表示も連動） |
| `allowInsertCols` / `allowDeleteCols` | `boolean` | `true` | 列の挿入 / 削除の可否 |
| `onAfterStructureChange` | `(info)=>void` | — | 行/列の挿入・削除後。`info = { type, ... , source? }`（取り消し/やり直しは `source:'undo'/'redo'`） |
| `onBeforeStructureChange` | `(info)=>false\|void` | — | 行/列の挿入・削除の前。`false` で中止 |
| `onBeforePaste` / `onAfterPaste` | `({data,range})=>…` | — | 貼り付けの前後。before は `false` で取消・`info.data` を書き換えると差し替え |
| `onBeforeCopy` / `onBeforeCut` | `({data,range})=>false\|void` | — | コピー/カットの前。`false` で取消・`info.data` を書き換えると差し替え |
| `onAfterCopy` / `onAfterCut` | `({data,range})=>void` | — | クリップボード書込後（コピーは onAfterCopy・切り取りは onAfterCut） |
| `onBeforeSelectionChange` / `onAfterSelectionChange` | `({range,active,extent})=>…` | — | 選択変更の前後。before は `false` で中止 |
| `onBeforeKeyDown` | `({event})=>false\|void` | — | キーをグリッドより先に。`false` / `event.preventDefault()` で既定を止める |
| `onBeforeHeaderClick` | `({c,key,event})=>false\|void` | — | 列ヘッダのクリック。`false` で既定（列選択）を抑止（ソートUI等を外部で組む用） |
| `onHeaderRender` | `({th,c,key})=>void` | — | 各列ヘッダ `th` の生成後に呼ぶ（**再描画毎に自動で再実行**）。ソートアイコン等の要素差し込み用 → 動く例: [`examples/multisort.html`](https://tssgrid.threestarsoftware.co.jp/examples/multisort.html) |
| `disjointSelect` | `boolean` | `true` | Ctrl+ヘッダで**行/列を飛び飛びに複数選択**（`false` で Ctrl+クリックは単一選択に戻る）。`getSelectedColumns()`/`getSelectedRows()`・飛び飛びコピー/カットと連動 |
| `shortcuts` | `Array` | `[]` | カスタムショートカット（→ [ショートカット / プラグイン](#ショートカット--プラグイン--破棄)） |
| `dateShortcuts` | `boolean` | `true` | 組込 `Ctrl+;`=今日 / `Ctrl+:`=現在時刻（`false` で無効） |
| `fillShortcuts` | `boolean` | `true` | 組込 `Ctrl+D`=上をコピー / `Ctrl+R`=左をコピー（`false` で無効） |
| `todayFormat` | `string \| (d:Date)=>string` | `'YYYY-MM-DD'` | `Ctrl+;` が**テキスト等の列**に入れる日付形式（トークン `YYYY`/`MM`/`DD`）。`date` 列は列準拠 |
| `nowFormat` | `string \| (d:Date)=>string` | `'HH:MM'` | `Ctrl+:` が**テキスト等の列**に入れる時刻形式（トークン `HH`/`mm`）。`time` 列は列準拠 |
| `plugins` | `Array` | `[]` | プラグイン（関数 or 登録名）。`init(grid)` で初期化 |
| `onPasteOverflow` | `(info)=>void` | — | `pasteOverflow:'error'` で超過時。`info = { anchor:{r,c}, height, width, rows, cols, overRows, overCols }` |

コールバック（`on〜`）は**引数が `info` 1つ**で、`info.grid` にその表が入ります。付け方はオプション・`grid.onAfterChange = fn`・`grid.on('afterChange', fn)`（何本でも付けられる・戻り値を呼ぶと外れる）の3通り。中で起きたエラーは名前つきで `console.error` に出ます（表の処理は続く）。決まりと全部の一覧は [docs/naming.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/naming.md)。

`enterMoves` / `tabMoves` は **Shift 押下で逆方向**に移動します（例: 既定で Shift+Enter は上、Shift+Tab は左）。プロパティとして実行時に書き換えても次のキー入力から反映されます（例: `grid.enterMoves = 'right'`）。

**入力フロー制御（`nextCell`）**: Enter/Tab の移動先を上書きして、**入力セルだけを論理順で巡回**できます（readonly の計算列を飛ばす／行末で次行の先頭入力へ）。"Excel ではなくシステム" だからできる、フォームに近い入力体験（→ 実例: [`examples/attendance.html`](https://tssgrid.threestarsoftware.co.jp/examples/attendance.html)）:

```js
const FLOW = [3, 4, 5, 13];                    // 出勤→退勤→所定外休→備考（入力列だけ）
new TssGrid(el, {
  initialCell: { r: 0, c: 3 },                 // 初期カーソル＝1日目の出勤
  nextCell: ({ r, c, shift }) => {             // by（押したキー）・key（列の data キー）も来る
    const i = FLOW.indexOf(c);
    if (i < 0) return null;                     // 入力列以外は既定移動
    return i < FLOW.length - 1 ? { r, c: FLOW[i + 1] } : { r: r + 1, c: FLOW[0] };  // 備考→次行の出勤
  },
});
```

どこまでを 1.x の間は変えないと約束するか（型定義が正本・`_` で始まる名前と `@experimental` は約束の外・版の番号・動くブラウザ）は [docs/promise.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/promise.md) にあります。

メソッド: `getData()` / `getRows()` / `getRow(r)` / `getSourceRow(r)`（元のレコードそのもの＝列に出していない値も読める・書ける） / `batch(fn)`（中の変更を Undo の1段にまとめ、描くのも最後に1回） / `isEditing()` / `commitEdit()`（打ちかけを確定して開いている部品を閉じる。編集中でなければ何もしない＝保存ボタンの前などに） / `cancelEdit()`（Esc と同じ） / `getColumn(cOrKey)` / `getColumns()` / `getColumnDef(cOrKey)`（列の定義） / `getColumnType(cOrKey)` / `getSelectedRange()` / `startEdit(value?)` / `rowCount` / `columnCount` / `setData(rows)` / `appendRows(rows,opts?)`（**背景で"育てる"追記**＝data末尾に足し可視窓だけ再描画。buildTable全再描画せずスクロール位置・選択・編集中エディタを保ち履歴にも積まない。「先頭ページを描く→残りをidleでappendRows」でfirst-paintを早める土台。既存経路は不変のopt-in。0件の表の仮の空の行は読み込んだ行に置き換わる。**「行を足す」ボタンには `insertRow(grid.rowCount - 1, 'below')`**＝Undo でき、0件の表でも1行増える） / `setRowCount(total)` ＋ `fillRows(start,rows)`（**遅延ロード=on-demand**＝virtual前提。総件数を確保し未取得ぶんは「読込中」行、`onViewportChange({ start, end })` で要る範囲を受け `fillRows` で実データを流し込む。sort/filterは遅延中ローカル計算せず `onSortFilterChange` でサーバ委譲、未取得セルは編集不可、export（getData/toCSV）はロード済みのみ＝AG Grid の Infinite Row Model 相当を push で） / `getValue(r,cOrKey)` / `setValue(r,cOrKey,val,force?)` / `setValueRaw(r,cOrKey,val)`（履歴に積まない派生値書き込み・計算列用） / `hideColumn(c)` / `showColumn(c)` / `toggleColumn(c)` / `isColumnHidden(c)` / `getHiddenColumns()` / `setAlignment(align,range?)` / `getAlignment(r,c)` / `setCellReadOnly(flag,range?)` / `autoSizeColumn(c)` / `autoSizeAllColumns()` / `sortBy(cOrKey, dir)` / `sortRows(cmp)` / `addShortcut(s)` / `removeShortcut(name)` / `usePlugin(fn)` / `getPlugin(name)` / `destroy()` / `setActive(r,c)` / `scrollToRow(r, align?)`（**指定行までスクロール＝HTML の `#` アンカー相当**。`align` は `'start'`〔既定＝先頭・sticky ヘッダ直下〕/`'center'`/`'end'`/`'nearest'`〔可視ならそのまま〕。仮想・非仮想どちらでも動き、範囲外 `r` は自動クランプ。**選択は変えない**ので目印は `rowClass` 等を併用。例 `examples/scroll-to-row.html`） / `selectRow(r)` / `selectColumn(c)` / `selectAll()` / `setColumnWidth(c,px)` / `setRowHeight(r,px)` / `freezeColumns(n)` / `freezeRows(n)` / `moveRow(from,to)` / `moveRows(r0,r1,to)` / `clearSort()` / `getSortState()`（今の並べ替え `[{ col, key, dir }]`。Undo / Redo で行の順番と一緒に戻る＝自前の ▲▼ は `onHeaderRender` の中でこれを読む） / `toCSV(opts)` / `downloadCSV(name,opts)` / `insertRow(ri,'above'|'below')` / `insertRows(ri,count?,'above'|'below')`（count 行を1回の再描画・1 undo で一括挿入＝大量挿入が O(N)） / `deleteRows(r0,r1?)` / `deleteRows([r,…])`（飛び飛びの行） / `insertColumn(ci,'left'|'right')` / `deleteColumns(c0,c1?)` / `redraw()`（列定義変更後の再描画, データ・選択は保持） / `renderCell(r, cOrKey)`（**セル1つだけ表示を描き直す**＝テキスト/HTML・条件付き書式・無効表示を最新データで。全体 `redraw()` より軽い。`format` が外部状態に依存する／セル内ボタンの状態を更新した等に。窓外/非表示は no-op）ほか。


**0.2.0 で名前を揃えました**（列は `Column`・行は `Row` で省略しない形に）。古い名前は残していません（呼ぶとエラーになり、メッセージに新しい名前が出ます）。

| 古い名前 | 新しい名前 |
|---|---|
| `selectCol(c)` | `selectColumn(c)` |
| `insertCol(ci, where)` | `insertColumn(ci, where)` |
| `deleteCols(c0, c1)` | `deleteColumns(c0, c1)` |
| `deleteColsSet(cols)` | `deleteColumns(cols)`（配列を渡す） |
| `deleteRowsSet(rows)` | `deleteRows(rows)`（配列を渡す） |
| `setColWidth(c, px)` | `setColumnWidth(c, px)` |
| `freezeCols(n)` | `freezeColumns(n)` |
| `colCfg(c)` | `getColumnDef(c)` |
| `colType(c)` | `getColumnType(c)` |
| `rectRange()` | `getSelectedRange()` |
| `toEdit(value, caretEnd)` | `startEdit(value, caretEnd)` |
| `ROWS` / `COLS` | `rowCount` / `columnCount`（`ROWS`/`COLS` は型から消した。内部の持ち物なので値は読めるが、予告なく変わる） |
| 表全体の `cellClass(r, c, value, row, src)` / `cellStyle(…)` | `columnDefaults: { cellClass: (value, { r, c, row, src }) => … }`（書くと作る時にエラー） |
| `onStructureChange` の `type` `'insertCol'` / `'deleteCols'` | `'insertColumn'` / `'deleteColumns'`（**ここだけはエラーが出ない**＝比べている所を探して直す。0.3.0 で `onAfterStructureChange` に） |

`selectColumn`・`setColumnWidth`・`setColumnChecked`・`getColumnDef`・`getColumnType` は列番号のほか data キー（`'price'` など）でも指定できます。オプション名（`colWidths`・`colHeaders`・`frozenCols` など）は、他の表ライブラリでも見慣れた名前なのでそのままです。

同梱プラグインの付け方（`plugins: [TssX.plugin(opts)]` にそろえた）・プラグインの名前・CSS のクラス名と変数（`tg-` / `--tg-` にそろえた）の変更は、[CHANGELOG の 0.2.0](CHANGELOG.md) に古い名前と新しい名前の表があります。

**0.3.0 でコールバックと関数の形を揃えました**。コールバックは `info` 1つ（`onAfterChange({ changes, source })` など）、列の関数は `(値, ctx)`（`format(value, { r, c, key, row, src })`）、行の単位の関数は `(ctx)`（`rowClass({ r, row, src })`・`options({ row })`）。名前も `onSelectionChange` → `onAfterSelectionChange`・`onStructureChange` → `onAfterStructureChange`・`onAfterRowMove` → `onRowMove`・`onHeaderClick` → `onBeforeHeaderClick`・`onChange` → `onDataChange`（値が変わった時だけ）に。古い名前・引数を2つ以上書いた古い形は作る時にエラーになります。全部の対応は [CHANGELOG](CHANGELOG.md)、決まりは [docs/naming.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/naming.md)。
## イベント

入力・貼付・フィル・Delete の **すべての値変更が同じ `changes` 形式で同じフックを通る**ので、検証や整形を **一度書けば全経路に効きます**。

```js
new TssGrid(el, {
  headers, data,

  // 確定の“直前”。検証・自動整形のフック。changes = [{ r, c, key, oldValue, newValue }]
  onBeforeChange({ changes, source }) {
    // ・return false        → 変更を全部取り消す
    // ・change.newValue を書換 → 整形して確定（例: 全角→半角、trim、大文字化…）
    // ・1セルだけ拒否したい   → その change.newValue を oldValue に戻す
    changes.forEach(c => { c.newValue = c.newValue.trim(); });
    if (changes.some(c => c.c === 0 && c.newValue === '')) return false; // 例: A列必須
  },

  // 確定の“直後”。保存・再計算など。source: 'edit'|'paste'|'fill'|'delete'|'undo'|'redo'|'api'（setValue など）
  onAfterChange({ changes, source }) { /* save(grid.getData()) など */ },

  // 値が変わった（どの経路でも・描き直しでは呼ばない）。reason = source か変えたメソッド名（'setData'|'sortBy'|'insertRow' …）
  onDataChange({ reason }) {},

  // 編集の開始 / 終了（IME確定後に発火。Esc キャンセルは canceled:true）
  onEditStart({ r, c, key, value }) {},
  onEditEnd({ r, c, key, oldValue, newValue, canceled }) {},

  // 選択範囲の変更。before は false で“選択させない”ことも可（特定セルへの移動を禁止 等）
  onBeforeSelectionChange({ range, active, extent }) { /* return false で選択中止 */ },
  onAfterSelectionChange({ range, active, extent }) {}, // range = { r0, c0, r1, c1 }

  // 貼り付けの前後。before は data（2次元文字列配列）を書き換えて加工 / false で取消、after は確定後の通知
  onBeforePaste(info) { /* return false で取消 / info.data = 加工した string[][] で置換 */ },
  onAfterPaste({ data, range }) { /* 貼り付け確定後。range = 落ちた範囲 */ },

  // コピー / カットの前後。before は false で取消・info.data を書き換えて差し替え可
  onBeforeCopy({ data, range }) {},
  onBeforeCut({ data, range }) {},
  onAfterCopy({ data, range }) {},
  onAfterCut({ data, range }) {},

  // 行/列の挿入・削除の前後。before は false で中止できる
  onBeforeStructureChange(info) { /* info.type = 'insertRow'|'insertRows'|'deleteRows'|'insertColumn'|'deleteColumns'。return false で中止 */ },
  onAfterStructureChange(info) {},   // 後。取り消し/やり直しの時は info.source = 'undo' / 'redo'

  // 遅延ロード(push・on-demand)。setRowCount/fillRows と組で使う
  onViewportChange({ start, end }) {},   // 描画窓が変わった＝「今この範囲が要る」。ここで fillRows(start, 取得した行) する
  onSortFilterChange({ type, sort, filter }) {},   // 遅延中の sort/filter 要求。ローカル計算せずサーバで並替/絞込→setRowCount+fillRows し直す（type='sort'|'filter'）
});
```

`onBeforeChange` で取り消した変更は **履歴（Undo）にも積まれません**。`undo`/`redo` では `onBeforeChange` は呼ばれず、`onAfterChange` のみ `source:'undo'|'redo'` で発火します。`onBefore*` 系（`Paste`/`Copy`/`Cut`/`StructureChange`/`SelectionChange`/`Autofill`/`KeyDown`/`HeaderClick`）は **`false` を返すとその操作を中止**します（履歴にも積まれません）。挿入/削除・コピー/カットの `onBefore*` は **redo では再発火しません**（確定済み操作の再実行のため）。

## セルタイプ / バリデータ

`columns` で列ごとに型と検証を指定できます。検証は `onBeforeChange` の **手前** に効くので、編集・貼付・フィルのどの経路でも同じルールが適用されます。

```js
new TssGrid(el, {
  headers: ['担当', '状態', '完了', '期限', '数量'],
  columns: [
    {},                                            // text（既定）
    { type: 'dropdown', options: ['未着手','進行中','完了'] },
    { type: 'checkbox' },                          // 既定 ON='1' / OFF=''
    { type: 'date' },                              // ISO(YYYY-MM-DD)。不正値は拒否
    { validator: v => v === '' || /^\d+$/.test(v) ? true : '数値で入力' },
  ],
  onInvalid({ rejections }) { alert(rejections.map(x => x.message).filter(Boolean).join('\n')); },
});
```

| `type` | 編集 UI | 保存値 / 検証 |
|---|---|---|
| `'text'`（既定） | テキスト入力 | そのまま |
| `'dropdown'` | `<select>`（`options` 必須）。セルに ▾ を表示、**1クリックで一覧が開き**、選ぶと即確定 | 選択肢 or 空のみ許可。範囲外は拒否。**クリア用の空オプションは自動で先頭に付く**ので `options` に `''` を入れない（入れると空が二重）。`allowEmpty:false` で**空オプションを出さず空値も弾く**＝ラジオ的な必須選択。**`options` は `string[]` または `{value,label}[]`＝保存値(value=内部コード)と表示(label)を分離**（`getData`/`getRows` は value で返る・検証も value で照合） |
| `'checkbox'` | Space / クリックでトグル | `checked`(既定 `'1'`) / `unchecked`(既定 `''`)。貼付値も正規化 |
| `'date'` | `<input type="date">` | `YYYY-MM-DD` のみ。実在しない日付（例 `2026-02-30`）は拒否。**全角→半角を正規化**（IME ON のまま `２０２６／０１／０５` と打っても受理。区切りは `-` `/` `.` ＋ 8桁 `20260105` も可） |
| `'time'` | `<input type="time">` / テキスト | `HH:MM[:SS]`（24時間制）で保存。`hour12:true` で AM/PM 表示・入力。**全角→半角を正規化**（IME ON のまま `９：３０` と打っても受理） |
| `'number'` | テキスト（編集時は素の数値） | 数値のみ。`decimals`/`thousands`/`prefix`/`suffix` で表示書式（→ [CellFormat](#cellformat宣言的な表示書式数値--日付)）。**全角→半角を既定で正規化**（`１２３`→`123`、`zenkaku:false`で無効化）。右寄せ |

- **`validator(value, ctx)`**（`ctx = { r, c, key, row, src, grid }`）: `true`/`undefined` で許可、`false` で拒否、**文字列を返すとエラーメッセージ付きで拒否**。型と併用可（型 → validator の順で評価）。
- 検証 NG 時の挙動は **`invalidMode`** で選べます:
  - `'revert'`（既定）: 元の値に巻き戻す。
  - `'keep'`: **入力値を残してセルを赤く**警告（`td.tg-invalid`）。値を直せば赤は自動で消えます。フォームのように「後でまとめて直す」運用向き。`getData()` には不正値も入るので、保存前に再検証してください。
  - `keep` 時は**赤セルにホバーで理由（`title`＝validator のメッセージ）**が出ます。`invalidTitle:false` でOFF。
- どちらのモードでも確定時に `onInvalid({ rejections, source })` が呼ばれます（`rejections=[{r,c,key,value,code,level,message}]`）。
- **誤りを外から付ける**（保存を押した時のチェック・サーバーから返った誤り）: `invalidMode` に関係なく、赤＋ホバーの理由が付く。行に紐づくので**並べ替え・行の移動でも同じセルに付いたまま**、描き直しても消えず、**そのセルを打ち直すと消える**。
  ```js
  grid.validateAll();   // 全セルを validator で検証して赤＋理由（触っていないセルも）。返り値は getInvalidCells() と同じ
  grid.setInvalid([{ r: 0, c: 'quantity', message: '入力してください' }]);   // サーバーの誤りなど（c は列番号か data キー）
  grid.clearInvalid();  // 全部消す（[{ r, c }] でそのセルだけ）
  ```
  空の行（`minSpareRows`）を誤りにしないよう、validator は「行が空なら `true`」と書く。`validateAll()` をもう一度呼ぶと前回の印は付け直す（`setInvalid` の誤りは残る）。
- **全エラーをまとめて取得**: `grid.getInvalidCells()` → `[{r,c,key,value,code,level,message}]`（今の値を全セル検証）。保存前チェックや**エラー一覧パネル**の表示に → 動く例: [`examples/validation.html`](https://tssgrid.threestarsoftware.co.jp/examples/validation.html)（赤＋ホバー＋一覧パネルがライブ更新）。

#### エラーを コード / レベル / 共通メッセージ で管理（messages カタログ）

業務システム向けに、**エラー本文を外部の共通メッセージ（設定系）で一元管理**できます（トーン統一・差し替え・多言語）。`validator` は**コードを返すだけ**にし、本文は `messages` カタログから解決します。

```js
new TssGrid(el, {
  messages: {                                              // システム共通メッセージ（外部JSON/CSV/XML から）
    E_RANGE: { level: 'error', text: '{label}は {min}〜{max} の範囲で入力してください' },
    W_LONG:  { level: 'warn',  text: '{label}がやや長めです（{value}）' },
  },
  columns: [{ data:'age', title:'年齢',
    validator: v => v==='' || (+v>=0 && +v<=120) || { code:'E_RANGE', params:{min:0,max:120} } }],
});
```
- `validator` の戻り: `true/undefined`=OK / `false`=拒否 / **文字列**=その本文 / **`{ code, params?, level?, message? }`**=コード管理。
- `messages` は `{ code: 'text' | {level,text} }` か関数 `(code, ctx)=>text`。本文は **`{label}`（列タイトル）・`{value}`・任意 `params`** を差し込み。
- 各エラーは **`code` / `level` / 解決済み `message`** を持ち、`getInvalidCells()`・`onInvalid` で取得。**`keep` モードでは `level` で色分け**（赤セルに `data-err-level`＝error/warn、CSS でトーン指定）。保存可否は `getInvalidCells()` を level でフィルタしてプログラム側で判断。
- カタログを**CSVから作る**ヘルパー: `plugins/tss-messages.js` の `TssMessages.fromCSV(text)` / `fromRows(rows)`（`code,level,text` の設定ファイルを読込）。動く例: [`examples/messages.html`](https://tssgrid.threestarsoftware.co.jp/examples/messages.html)。
- checkbox の保存値は `checked` / `unchecked` で変更可（例: `{ type:'checkbox', checked:'TRUE', unchecked:'FALSE' }`）。
- **checkbox 列はヘッダに全選択チェックボックス**が出ます（クリックで全 ON/全 OFF、部分選択は indeterminate）。`columns[c].headerCheckbox: false` で非表示に。プログラムからは **`setColumnChecked(c, true/false)`**（readOnly セルはスキップ・**Undo 一発**）。右クリックメニューに出したいときは `contextMenu` に組込キー **`'check_column'` / `'uncheck_column'`** を入れます。見た目は外部CSS `.tssgrid .tg-header-checkbox { … }` で変更可。
- **1行しか選べない一覧はラジオに**: `{ data:'pick', type:'checkbox', radio:true }`。丸いラジオで描き、見出しの全選択は出しません（右クリックの「すべてチェック」も出さない）。行に入れるとほかの行は外れます（クリック・Space・貼り付け・`setValue` のどれでも・**Undo 一発**で戻る）。入っている行をもう一度押しても外れません（ふつうのラジオと同じ）。外すのは `setValue(r, c, '')` か `setColumnChecked(c, false)`。フィルタで隠れている行のチェックも外れます（その分は Undo・`onAfterChange` には出ません）。保存値は checkbox と同じ（`checked` / `unchecked` も効く）。選んだ行は `grid.getRows().find(o => o.pick === '1')` などで。

### 入力の正規化 / 表示の整形（`parse` / `format`）

**保存値**（`getData()` が返す内部値）と、**入力**・**表示**を分離できます。外部ライブラリは同梱せず、必要なら列のフックに差し込む方針です。

| フック | 向き | 役割 |
|---|---|---|
| `parse(input, { r, c })` | 入力 → 保存値 | 入力文字列を保存値に正規化。`false`/`null` を返すと不正扱い。編集・貼付・フィルの全経路に効く |
| `format(stored, { r, c })` | 保存値 → 表示 | セルに出す文字列を整形（保存値そのものは変えない） |

```js
columns: [
  // 日付を yyyymmdd で打ちたい: テキスト入力にして、保存は ISO・表示は yyyy/mm/dd
  { type: 'date', picker: false, format: v => v ? v.replace(/-/g, '/') : '' },
  // 任意フォーマット（外部ライブラリも可）: 入力 "500円" → 保存 "500" → 表示 "500円"
  { parse: s => (s.match(/^(\d+)円$/) || [])[1] ?? false, format: v => v ? v + '円' : '' },
]
```

- **`type:'date'` の既定 `parse`**: `yyyymmdd` / `yyyy-mm-dd` / `yyyy/mm/dd` / `yyyy.mm.dd` を `yyyy-mm-dd` に正規化（実在日チェック付き）。`time` は `HH:MM[:SS]` を 24時間制に正規化（`1:30 PM` などの AM/PM 入力も受理）。
- **編集 UI**: `date`/`time` は既定でネイティブのピッカー（`<input type=date/time>`）。**`picker:false`** か `parse`/`format` を付けると**テキスト入力**になり、入力の並び順を自分で決められます（ネイティブの表示順はブラウザのロケール依存なので、yyyymmdd 固定で打ちたい時はこちら）。
- 評価順は **`allowChars` → `parse` → 型チェック → `maxLength` → `validator`**。`format` は表示時のみ。`invalidMode:'keep'` なら `parse` 失敗値もそのまま赤く残ります。
- **`columns[c].maxLength`**: 桁数（文字数）上限。**編集中はそれ以上打てない**（`<input maxlength>`）＋**貼り付け・`setValue` は超過分を切り詰め**。社員番号・電話・郵便番号など「無制限ではない」項目に。例: `{ data:'code', maxLength: 5 }`。さらに厳密な書式は `validator` 併用（`{ maxLength:8, validator: v => /^[A-Z0-9]+$/.test(v) || '英数字のみ' }`）。
- **`columns[c].allowChars`**: 打てる文字（1文字に当てる正規表現か `(ch) => boolean`）。**編集中は合わない文字を入れない**（日本語入力は確定した時に落とす）＋**貼り付け・`setValue` も落とす**（`validator` はそのまま効く）。全角は1文字ずつ見る＝そのまま合えば残す → 半角にして合えば半角で（`０１２`→`012`）→ 合わなければ落とす（全体を半角にしないので、カナの列の「ー」は化けない）。`zenkaku:false` で半角にして見るのをやめる。複数行の列は改行を残す。
  ```js
  { data:'acct', title:'口座番号', allowChars:/[0-9]/, maxLength:7, inputMode:'numeric' }   // 数字だけ・7桁まで・スマホは数字のキーボード
  { data:'kana', title:'名義', allowChars:/[ァ-ヶー　]/ }                                    // 全角カタカナ（半角ｶﾅは全角にしない＝落ちる）
  ```
  表の外の欄（スマホのカード・ダイアログ）でも同じ規則: **`TssGrid.allowCharsFilter(列の定義, text)`**（セルも中でこれを通る）。例 `input.addEventListener('input', e => { if (!e.isComposing) input.value = TssGrid.allowCharsFilter(col, input.value); })`＋`compositionend` でも同じ。
- **`columns[c].inputMode`**: スマホのキーボードの種類（セルの編集欄の `inputmode`）。`'numeric'`＝数字・`'tel'`・`'email'` など。

### CellFormat（宣言的な表示書式：数値 / 日付）

`parse`/`format` 関数を書かずに、**列定義のオプションだけ**で数値・日付の表示書式を指定できます。**保存値は正規のまま**（`getData()` は素の値）、**表示だけ**整形します。

```js
columns: [
  // 数値: type:'number' + 書式オプション
  { type: 'number', thousands: true },                          // 1234567 → 1,234,567
  { type: 'number', thousands: true, decimals: 2, prefix: '¥' },// 1234.5  → ¥1,234.50
  { type: 'number', decimals: 1, suffix: '%' },                 // 33.33   → 33.3%
  // 日付: type:'date' + 文字列パターン
  { type: 'date', format: 'yyyy年m月d日' },                     // 2026-06-30 → 2026年6月30日
]
```

| オプション（`type:'number'`） | 役割 |
|---|---|
| `decimals` | 小数桁（四捨五入して表示）。省略時は保存値のまま |
| `thousands` | `true` で 3桁カンマ区切り |
| `prefix` / `suffix` | 数値の前後に付ける文字（`'¥'` `'%'` `' 円'` など） |

- **入力**: グルーピングや前後綴り混じり（`'¥1,234'` `'50%'`）でも `parse` が正規化（`'1,234.50' → '1234.5'`）。非数値は拒否（検証経路に乗る）。
- **全角→半角**: 全角数字・符号を**既定で半角化**（`'１２３' → '123'`、`'１，２３４．５' → '1234.5'`、`'￥１，０００' → '1000'`）。IME 誤入力に強い。`zenkaku:false` で無効化。
- **非数値の扱いは `invalidMode`**: `'revert'`（既定＝黙って戻す）/ `'keep'`（**セルを赤くエラー**＋`onInvalid` でメッセージ）。両モードとも全角→半角は効く（→ 動く例: [`examples/number-input.html`](https://tssgrid.threestarsoftware.co.jp/examples/number-input.html)）。
- **編集時は素の数値**を表示（Excel 流。`¥1,234` のセルを編集すると `1234`）。
- 数値列は**右寄せ**（`td.tg-number`）。
- **日付パターン**（`type:'date'` に**文字列**の `format`）: トークン `yyyy` `yy` `mm` `m` `dd` `d`。`parse` は組込のまま（`20260630`・`2026年6月30日` 等で入力可）。

#### 年月・年・年度の列（`unit`・`fiscalStart`）

`type:'date'` のまま `unit` で細かさを選べます。並べ替え・Ctrl+;・`format`・カレンダーは日付と同じ仕組みで動きます。

```js
const cal = TssCalendar();
columns: [
  { data: 'acquired', title: '取得年月', type: 'date', unit: 'month', format: 'yyyy/mm', editor: cal },
  { data: 'grad',     title: '卒業年',   type: 'date', unit: 'year',  format: 'yyyy年',  editor: cal },
  { data: 'fy',       title: '年度',     type: 'date', unit: 'year',  fiscalStart: 4, format: 'yyyy年度', editor: cal },
  { data: 'ym',       title: '計上月',   type: 'date', unit: 'month', fiscalStart: 4, format: 'yyyy年m月', editor: cal },
]
```

| `unit` | 値（`getData()`） | 打てる形 | カレンダー |
|---|---|---|---|
| `'day'`（既定） | `'2026-01-15'` | `2026/1/15`・`20260115`・`2026年1月15日` | 日の一覧 |
| `'month'` | `'2026-01'` | `2026/01`・`2026/1`・`202601`・`2026年1月`（日付を貼っても年月に） | 年の切り替え＋1〜12月（3列×4行） |
| `'year'` | `'2026'` | `2026`・`2026年`・`2026年度` | 10年の一覧（‹ › で10年ずつ） |

- **`fiscalStart`（1〜12・既定 1）＝年度の始まりの月**。値はそのまま（年度の列も `2026`）で、「今」の数え方とカレンダーの並びが変わる:
  - 年の列：Ctrl+; とカレンダーの「今年」が年度になる（4月始まりなら 2027年2月は `2026`・3月31日→4月1日で切り替わる）。
  - 年月の列：カレンダーが「2026年度」の **4月〜3月** で並ぶ（1行＝四半期。3月を押すと `'2027-03'`）。
  - 年度は**始まりの年**で数える（2026年度＝2026年4月〜2027年3月）。
- **カレンダーは列に従う**：列に `editor: TssCalendar()` を付けるだけで、列の `unit`・`fiscalStart` で開く（カレンダー側に書かなくてよい・違う時は列が勝つ）。表の外は `TssCalendar({ unit: 'month', fiscalStart: 4 }).openAt(el, '2026-04', v => …)`。`min`/`max` は `'2025-06'`・`'2020'` の様に unit の形で。
- `editor` も `format` も無い年月の列は、ブラウザ標準の `<input type="month">` で開く（年の列は標準の部品が無いので文字で打つ）。
- 今のデータが手打ちの文字（`'2026/01'`）なら、読み込む時に `'2026-01'` に直して渡す（読み込んだ値は確定の読み方を通らないため）。
- これらは内部で `parse`/`format` の上に薄く乗っているだけなので、関数版の `format`/`parse` を渡せば従来どおり完全カスタムにできます（関数が優先）。
- **空のセルでは `format` を呼びません**（`'¥' + v` が空の行に `¥0` を出さないため）。**値を持たず行から計算して見せる列**（金額＝数量×単価 など）は `formatEmpty: true` を付けると空でも呼ばれます。
  ```js
  { data: 'amount', readOnly: true, formatEmpty: true, align: 'right',
    format: (_v, { row }) => { const a = (+row[1] || 0) * (+row[2] || 0); return a ? a.toLocaleString('ja-JP') : ''; } }
  ```
  `onAfterChange` の中で `redraw()` してもかまいません（その場で更新した値で描かれます）。`format` が読む値を後から（非同期に）作る場合だけ、描き直しはその後に。

### 条件付き書式（cellClass）

**値・行・列を見てセルにCSSクラスを付ける**フックです。**ルールエンジンは持たず**、付けるのはクラスだけ＝見た目は業務側CSSで自由（リーンコア方針）。**編集すると即座に再評価**されます（→ 動く例: [`examples/conditional-format.html`](https://tssgrid.threestarsoftware.co.jp/examples/conditional-format.html)）。

```js
columns: [
  { data: '差分', type: 'number',
    cellClass: (value, { r, c, row }) => +value < 0 ? 'tg-neg' : '' },   // 列版（値で判定）
],
columnDefaults: {   // 全列の既定（列と同じ形。列に cellClass がある列は列の物が勝つ）
  cellClass: (value, { src }) => src.holiday_kbn === '1' ? 'sat' : '' },   // src=元レコード＝非表示フィールドも見える
// CSS は業務側で: .tssgrid td.tg-neg { color:#c00 } .tssgrid td.tg-row-ng { background:#fdecea }
```
- 引数はいつも `(value, { r, c, row, src })`。全部の列に効かせる時は `columnDefaults: { cellClass }` に書きます（列に `cellClass` がある列では列の物が勝つ＝両方は付かない）。返り値は文字列／配列／空（クラス無し）。
- 0.1.x の表全体の `cellClass(r, c, value, row, src)` / `cellStyle(…)` は 0.2.0 でなくなりました（書くと作る時にエラーで移り先を出します）。`columnDefaults` に移して、引数を `(value, { r, c, row, src })` に直してください（例 `(r, c) => c === 0 ? 'lbl' : ''` → `(v, { c }) => c === 0 ? 'lbl' : ''`）。
- **行に色を付けるなら `rowClass` が簡単**: `rowClass: ({ r, row, src }) => 'row-ng'` で **`<tr>` に直接クラス**が付きます（全セルに同じクラスを付けるより素直）。**その行のセルを編集すれば即追従**。CSS は `.tssgrid tr.row-ng > td { background:#fdecea }` のように行単位で当てます。
- `src` は**元レコード**（オブジェクトデータ時）。**画面に出していない隠しフィールド基準の色付け**（勤怠の `holiday_kbn` で土日祝を色分け等）に使えます → 実例: [`examples/attendance.html`](https://tssgrid.threestarsoftware.co.jp/examples/attendance.html)。
- **他列に依存するセルのルール**（`columnDefaults.cellClass` で別の列の値を見る等）は、依存先の編集時に `grid.redraw()` で再評価（`onAfterChange: () => grid.redraw()`）。行の色なら `rowClass` を使えば redraw は要りません。
- 同じセルに行ルールとセルルールが両方付く場合は **CSSの記述順（後勝ち）**で優先を決めます（セル個別を後に書く）。

### セル単位インラインスタイル（cellStyle）— 連続色・データバー

`cellClass` が**クラス（離散）**なのに対し、`cellStyle` は**セルに直接インラインCSS／CSS変数を差す**フック。**値に応じた連続色（ヒートマップ）や背景データバー**など、クラスでは出せない表現に（**編集できる数値セルのまま**）。返り値は CSSプロパティのオブジェクト or 文字列。

```js
// 列の cellStyle(value,{r,c,row,src})。全部の列に効かせるなら columnDefaults: { cellStyle }
columns: [
  { data: '売上', type: 'number',
    cellStyle: (v) => ({ background: heat(+v), color: '#fff' }) },   // 連続色（オブジェクト）
  { data: '進捗', type: 'number',
    cellStyle: (v) => `--pct:${v}%` },                                // CSS変数も（'k:v;…' 文字列も可）
]
```
- 返り値プロパティ名は **CSS標準名/kebab/`--変数`**（`background`・`background-color`・`--pct` 等）。`{r,c,row,src}` は cellClass と同じ。
- **編集で即再評価**（`_renderCell` 経由）。前回分は自動でクリアして付け直し。連続色/バーの既製ヘルパーは`TssHeatmap`（tss-heatmap.js）/ `TssBar`（tss-bar.js）。

### セルに画像 / SVG / HTML（html:true）

列に `html: true` を付けると、その列は**表示だけ生HTML**になります（値 or `format` の戻りを innerHTML）。**値はテキスト保存のまま**＝`getData()`・コピペ・CSV は無傷で、**見た目だけ**HTML化。画像・SVGアイコン・状態バッジ・進捗バー・★評価などに（→ 動く例: [`examples/html-cells.html`](https://tssgrid.threestarsoftware.co.jp/examples/html-cells.html)）。

```js
columns: [
  { data:'状態',   html:true, readOnly:true, format:(v)=> badgeHtml(v) },   // SVGドット＋ラベル
  { data:'写真',   html:true, readOnly:true, format:(url)=> `<img src="${url}" height="22">` },
  { data:'アイコン', html:true, readOnly:true },                            // 値に inline SVG をそのまま
]
```
- ⚠️ **エスケープを外す＝XSSの責任は `format`/値の提供側**。外部由来の文字列をそのまま埋めないこと。**表示用途なので `readOnly` 推奨**。
- 非 `html` 列は従来どおりエスケープされ安全（`<img>` 等はテキスト表示）。
- 画像は行高(既定28px)を超えると `overflow:hidden` で切れるので `rowHeights` で調整。

### 読み取り専用（readOnly）

セル・列・グリッド全体を編集不可にできます。**編集モードに入れず**（クリック・F2・ダブルクリック・文字入力）、**貼り付け・フィル・Delete などの全変更経路でも拒否**して元の値に戻します（履歴にも積みません）。読み取り専用セルも**選択・コピーは可能**です。

```js
new TssGrid(el, {
  readOnly: false,                       // ← グリッド全体を読み取り専用にするならここで
  columns: [
    { readOnly: true },                  // 列まるごと固定（ID・計算結果など）
    {},                                  // 編集可
    // セル単位の判定: 「完了」の行だけロック
    { type: 'dropdown', options: ['受付','出荷','完了'], readOnly: v => v === '完了' },
  ],
  onReadOnly: ({ cells }) => console.log('変更を拒否:', cells),  // [{ r, c, key, value }]
});
```

- 列の `readOnly` は **`true`** または **`(value, { r, c }) => boolean`**（セル単位の判定）。
- 読み取り専用セルは淡色表示（`td.tg-readonly`）。checkbox は `disabled`、dropdown は ▾ を出しません。選んだ範囲が全部読み取り専用の時は、フィルハンドル（■）も出しません（引いても書き込めないので）。
- **矢印・Tab・Enter で止まらない列**: 列に `skipNav: true`。左右の移動で飛ばします（クリックでは選べる・コピーもできる）。左に固定した「日・曜」のような見出しの列に。先が全部 `skipNav` の列なら動きません。読み取り専用の列を飛ばすのはグリッドの `navSkipReadOnly`（Tab・Enter だけ・読み取り専用のセルすべて）。
- 検証（`validator`）とは独立。`invalidMode` に関係なく常に元の値へ戻します。

### セル内改行（複数行入力・multiline）

列に `multiline: true` を付けると、その列だけ**セル内で改行**できます（メモ・議事録・備考など）。TssGrid の本命である**日本語 IME の直打ち（セルに来ていきなり変換入力・1文字目が落ちない）はそのまま**——編集は隠しテキストエリアで行いますが、開いてから打つのではなく**そのまま打ち始められます**（→ 動く例: [`examples/multiline.html`](https://tssgrid.threestarsoftware.co.jp/examples/multiline.html)）。

```js
new TssGrid(el, {
  defaultRowHeight: 64,          // 見せる行数ぶんの高さを確保（固定・自動では伸びない）
  multilineEnter: 'commit',      // 既定=Excel風（Enter=確定 / Alt+Enter=改行）。'newline' でメモ帳風
  columns: [
    { data: 'task', title: '項目' },
    { data: 'memo', title: 'メモ', width: 340, multiline: true },   // ← これだけ
  ],
  data: rows,
});
```

- **行の高さは固定**（内容で伸びない＝行高一定なので**大量行・仮想スクロールでも崩れない**）。`defaultRowHeight` / `rowHeights` で見せる行数ぶんを確保し、はみ出しはクリップ。複数行セルの**右上に薄いヒント**が出て「ここは複数行」と分かります。
- **編集を始めると箱が内容ぶん下へ伸びて全行が見えます**（浮いたオーバーレイなので**行の高さ・スクロールには不干渉**・確定で元のクランプ表示に戻る）。`multilineEditMaxLines`（既定 `10`）で頭打ち＋箱内スクロール、画面端では上へフリップしてビューポートからはみ出しません。
- **`multilineEnter`**: `'commit'`（既定・Excel風＝Enter で確定 / **Alt+Enter で改行**）／ `'newline'`（メモ帳風＝Enter で改行 / **Ctrl+Enter で確定**）。同一画面での混在は非対応（起動時に選ぶ）。
- **`multilineMark`**: 右上ヒントの表示（既定 `true`）。`false` で消す。色は CSS 変数 **`--tg-multiline-mark`** で列/業務ごとに変えられます。
- **`multilineEditMaxLines`**: 編集で伸びる箱の最大行数（既定 `10`）。
- **コピー / 貼り付け**は Excel / Sheets と往復しても崩れません（改行を含むセルは引用符付き TSV で入出力）。改行コードは内部 **LF** に統一されます（貼り付け・入力とも CRLF→LF 正規化。`setData` で渡した値のみ無改変）。
- ネイティブの日付/時刻ピッカー（素の `type:'date'`/`'time'`）は従来どおり（別要素なので multiline と競合しません）。

### 右クリックメニュー（行/列の挿入・削除）

セルやヘッダを**右クリック**すると、行/列の挿入・削除メニューが出ます。複数行/列を選択しておけば**まとめて削除**できます。挿入・削除は **Undo/Redo に1操作で積まれ**（`Ctrl+Z` / `Ctrl+Y`）、列の挿入・削除では `frozenCols` も自動で追従します。

```js
new TssGrid(el, {
  contextMenu: true,        // 既定 true。false でブラウザ既定メニューに戻す
  allowInsertRows: true,    // 各操作は個別に ON/OFF（メニュー項目の表示も連動）
  allowDeleteRows: true,
  allowInsertCols: true,
  allowDeleteCols: true,
  onAfterStructureChange: (info) => console.log(info.type),  // 'insertRow' | 'insertRows' | 'deleteRows' | 'insertColumn' | 'deleteColumns'
});
```

プログラムからも操作できます: **`insertRow(ri, 'above'|'below')`** / **`insertRows(ri, count?, 'above'|'below')`**（`count` 行を **1回の再描画・1つの undo** で一括挿入＝大量行の追加が O(N²)→O(N)。CSV取込・テンプレ行のまとめ足しに） / **`deleteRows(r0, r1?)`** / **`insertColumn(ci, 'left'|'right')`** / **`deleteColumns(c0, c1?)`**。最低1行・1列は残します。大量貼付で行を増やしたい場合は `pasteAutoGrow: true` も参照。

既定メニューには行/列の挿入・削除に加え **コピー / 切り取り / 貼り付け / 内容をクリア** も入ります（クリップボードは `copyPaste:false` で消えます）。

#### メニューを自分で構成する

`contextMenu` に**配列**を渡すと、出す項目を選び、独自項目を足せます。

```js
new TssGrid(el, {
  contextMenu: [
    'row_above', 'row_below', 'remove_row',
    '---------',                       // 区切り線（ダッシュのみの文字列）
    'copy', 'cut', 'paste', 'clear',
    '---------',
    // カスタム項目
    { name: '行を複製', key: 'dup', callback({ range }) { /* range = {r0,c0,r1,c1} */ } },
    { name: '完了にする', disabled: ({ range }) => range.r0 === 0, callback() {} },  // disabled/hidden は関数も可（info 1つ）
    // サブメニュー
    { name: '一括操作', submenu: [
      { name: 'エクスポート', callback() {} },
      'clear',
    ] },
  ],
});
```

- **組込キー**: `row_above` / `row_below` / `remove_row` / `col_left` / `col_right` / `remove_col` / `copy` / `cut` / `paste` / `clear` / `undo` / `redo`、区切りは `'---------'`（ダッシュのみ）。
- **カスタム項目**: `{ name, callback, disabled?, hidden?, key?, submenu?, icon? }`。`icon` は SVG の文字列（`'<svg viewBox="0 0 24 24" …>'`・色は `currentColor` にすると文字色に揃う）か絵文字などの1文字。省くと、`key` が組込キーならその絵、無ければ空き（文字の位置は揃う）。組込項目の絵は `TssGrid.MENU_ICONS.copy` などで差し替えられます。`name`/`disabled`/`hidden`/`callback` は**関数**も可＝引数は同じ `info` 1つ＝`{ item, range, on, r, c, key, grid }`（`item`＝その項目の `key`・`range`＝選択範囲 `{r0,c0,r1,c1}`・`on`/`r`/`c`＝右クリックの対象・`key`＝その列の data キー）。`callback` の `this` はグリッド。
- **組込動作のまま name/disabled だけ変えたい**: カスタム項目に `callback` を**書かず** `key` に組込キー（`row_above` 等）を指定すると、**その組込アクションを実行**します（`disabled`/`name` はカスタム側を尊重）。例: `{ name: '行を上に追加', key: 'row_above', disabled: ({ range }) => … }`＝ラベルと活性条件だけ差し替え、挿入動作は組込のまま。
- **右クリックの対象**は `info.on` / `info.r` / `info.c`。`on` は `'col'`（列ヘッダ）/`'row'`（行ヘッダ）/`'cell'`（データセル）/`'corner'`（隅）。例: **列ヘッダを右クリックした時だけ項目を出す**なら `hidden: ({ on }) => on !== 'col'`。
- `submenu` に配列を渡すとフライアウトの**サブメニュー**になります（同じ組込キー／カスタム項目が使えます）。

#### 時刻の 12時間制（AM/PM）

```js
columns: [ { type: 'time', hour12: true } ]   // 表示・入力が 1:30 PM 形式。保存値は常に '13:30'(24h)
```

- 保存値は常に 24時間制 `HH:MM` なので、`hour12` を切り替えても**データは曖昧になりません**。
- 入力は `1:30 PM` / `1:30pm` / `13:30` のいずれも受理（24時間制に正規化）。
- 実行時に表示を切り替えるには、列の `hour12` を変更して **`grid.redraw()`**（データと選択は保持）。

```js
grid.columns[4].hour12 = !grid.columns[4].hour12;
grid.redraw();
```

### `HistoryManager`

`push(cmd)` / `undo()` / `redo()` / `canUndo()` / `canRedo()` / `clear()` / `onChange`。
command は `{ apply(), revert(), label }`。

## 変更の追跡（保存していない直しの印と一覧）

「一覧で直しても画面の中で変わるだけ。［保存］を押した時に、直した所だけまとめて送る」画面に。`trackChanges: true` で有効（既定は無効＝使わない画面には何も足さない）。

```js
const grid = new TssGrid(el, { trackChanges: true, columns, data });

grid.isDirty();          // 保存していない直しがあるか
grid.getChangedRows();   // [{ type:'updated'|'added'|'removed', r, row, old, src, changes:[{c,key,oldValue,newValue}] }]
grid.getChanges();       // セル単位 [{ type, r, c, key, oldValue, newValue }]
grid.commitChanges();    // 保存が済んだ＝今の値を「元」にして印を消す（[行番号 / getChangedRows の要素] でその行だけ）
grid.revertChanges();    // 直しを全部捨てて元に戻す
```

- **比べるのは「最後に `commitChanges` / `setData` した時の値」**。打ち直して同じ値に戻した・Ctrl+Z で戻した時は印が消える。`codeField` のように別の列へ書く部品も、両方の列が「変えた」になる。
- **行に付く**（番号でなく行そのもの）＝並べ替え・行の移動・絞り込みでもずれない。絞り込みで隠れている行も返す（`r` は `null`）。`src` は元のレコード（id 等の隠れた項目）＝サーバーへ送る時の目印に。
- 空の行（`minSpareRows` の行）に打つと `added`、行を消すと `removed`。空のままの行は数えない。`appendRows` / `fillRows` で読み込んだ行は「元」。
- 計算で出す列は `columns[c].trackChanges: false` で比べる対象から外す（例 金額・残高）。
- 印＝セルの左上の小さな三角（`td.tg-changed`・背景の模様で描く＝全部描いても軽い）と行の左端の線（`tr.tg-row-changed`）。背景色を使わないので、選択・読み取り専用の灰色・誤りの赤・`rowClass` の色と重なっても見分けがつく。色は `--tg-changed`（`transparent` で消せる）。
- 控えは**行を初めて変える直前にだけ取る**＝読み込み時の費用は無く、メモリは変えた行の分だけ。
- **まだ保存していない直しを持ったまま入れ直す**（日の切り替え等で `setData` し直す画面）は `setData(今の値, { original: 元の値 })`。`original[i]` が `rows[i]` の元の値（オブジェクト／配列）・`null` の行は「足した行」。印と一覧はそのまま続き、**元に戻す履歴には積まれず `onAfterChange` も呼ばれない**（元の値で `setData` → `setCells` で書き戻す方法だと、書き戻しが Ctrl+Z の対象になり、直しが消える）。
  ```js
  // curRows＝直しを含む今の値、origRows＝サーバーから読んだ元の値（同じ並び・まだ無い行は null）
  grid.setData(curRows, { original: origRows });
  ```

## キーボード / マウス

| 操作 | 動作 |
|---|---|
| 矢印 | セル移動 |
| Shift+矢印 / ドラッグ / Shift+クリック | 範囲選択 |
| Ctrl+矢印 | データの端へ（Excel と同じ: 値のある塊の中なら塊の端、塊の端・空のセルからは次の値のあるセル、無ければ表の端）。隠し列・`skipNav` の列は飛ばす。フィルタ中は見えている行だけ。Mac は ⌘+矢印 |
| Ctrl+Shift+矢印 | 同じ行き先まで範囲を広げる |
| Ctrl+Home / Ctrl+End | 先頭のセル / 値のある最後の行×最後の列のセルへ（Shift を足すと範囲選択） |
| Home / End | その行の左端 / 右端の列へ（Shift を足すと範囲選択） |
| PageUp / PageDown | 画面1つ分 上 / 下の行へ（表も同じだけスクロール。Shift を足すと範囲選択） |
| 行/列ヘッダをクリック（ドラッグ・Shift+クリックで複数） | 行・列の選択。左上の角で全選択 |
| **列/行ヘッダを Ctrl+クリック** | 列・行を**飛び飛びに複数選択**（トグル。Ctrl+Shift で範囲を追加。`disjointSelect:false` で無効化）。選択は `grid.getSelectedColumns()` / `grid.getSelectedRows()` で取得（昇順・飛び飛び対応）。**飛び飛びの列/行は Ctrl+C コピー / Ctrl+X カットOK**（選んだ列×全行／選んだ行×全列＝Excelに貼れる長方形。カットは貼付先で元の列/行がクリア）。**Delete で内容クリア・右クリック「N 列/行を削除」で構造削除**もまとめて効く |
| 列ヘッダ右端 / 行ヘッダ下端をドラッグ | 列幅 / 行高のリサイズ（既定はドラッグ中に線でプレビュー→離して確定） |
| `frozenCols` で左 N 列を固定 | 横スクロールしても残る（`width` で枠幅を制約してスクロール可能に） |
| 文字入力 / F2 / ダブルクリック | 編集 |
| Enter / Tab | 確定して移動（既定 下 / 右。`enterMoves`・`tabMoves` で変更可、Shift で逆方向） |
| Delete | 選択範囲クリア |
| Ctrl+C / V / X | コピー / 貼付 / 切取（TSVでExcel相互） |
| Ctrl+Z / Ctrl+Y(Ctrl+Shift+Z) | Undo / Redo |
| フィルハンドル(右下)をドラッグ | コピー。数値2つ以上=連番 / 単一+Ctrl=+1 / Alt=2D矩形 / Ctrlで連番↔コピー反転 |

## 設計メモ

- **なぜ `<input>` で contenteditable ではないか**: IMEのcomposition が contenteditable だとブラウザ間で不安定。変換中の `beforeinput` キャンセルも効かないため「入力抑制」目的でも結局確定時バリデーションが必要。`<input>` の方が IME が安定し、値がクリーンな文字列で、ペーストもプレーン、キャレット操作も簡単。
- **入力制限**は「打たせて確定時に検証/変換」が基本（IME中はキーを弾けないため）。`.tg-editor.tg-editor-invalid`（赤）のCSSフックを用意済み。
- **XSS**: セル/見出しは `&<>` をエスケープしてから描画。値はプレーン文字列のみ。

## 制限

- 外部（Excel等）→グリッドの貼り付けはブラウザのクリップボード読取許可が必要。`file://` で読めない場合は http（ローカルサーバ）で開く。グリッド間・グリッド内のコピペは内部バッファで常に動く。
- 仮想スクロールは `virtual: true` で対応（固定行高・固定行列/折り返し/セル結合は非対応）。日付の連番フィルはコピー扱い（数値のみ連番）。

## License

MIT
