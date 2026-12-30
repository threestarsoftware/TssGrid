# 変更履歴 (Changelog)

TssGrid の各リリースの変更点。日付は JST。形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) 準拠（ゆるめ）。
数値は特記なき限り**自社調べ**（headless Chrome / Windows 11・環境差あり）。

## [Unreleased]

## [0.4.0] - 2026-12-30

### 下流の方へ
- **0.x では `^0.3.x` が 0.4.0 を拾いません**。上げる時は `^0.4.0` にしてください。
- **並べ替えの順が変わる所があります**: 空のセルは昇順でも降順でも最後、数字と文字が混ざった列は数字が先（下の「修正」）。
- **履歴を消さなくなりました**: 絞り込みをかけた・外した時、並べ替え中の `appendRows`、入力用の空行のある表の `appendRows` で Undo が消えていたのを、消さないようにしました。Undo が消えるのを前提にした作りがあれば見直してください（消すなら `history.clear()`）。
- **絞り込みで隠れている行を Undo / Redo で戻すと、その行が見えるようになり、`onFilter` が出ます**。
- **`TssMerge` の結合・解除を絞り込み中に Undo / Redo すると、先に絞り込みを外します**（結合と絞り込みは一緒に使えないため）。
- 本体の写しを持っている所は、`tssgrid.js` と一緒に `tss-merge.js`・`tss-formula.js`・`tss-sort.js` もそろえてください（使っている物だけ）。

### 追加
- **`TssSort` に `cycle` を足した**（利用者の相談）: 見出しを押すたびに回る順を渡せる。`'asc'`・`'desc'`・`'none'`（元の順）を並べた配列で、既定は `['asc', 'desc', 'none']`（今までと同じ）。届くデータがもともと新しい順の時、最初を降順にすると、次の「元の順」で並びが変わらず、押しても何も起きないように見えていた。`cycle: ['desc', 'asc']` にすると、押すたびに ▼ と ▲ が入れ替わる。まちがった値（知らない値・重ね・`'asc'` も `'desc'` も無い）は作る時にエラー。
- **列に `sortValue` を足した**（並べ替えに使う値）: `sortBy`・`sortByCols`・`TssSort`・並べ替え中の `appendRows` の差し込み位置が、セルの値の代わりにこの値で比べる。見た目も値も変えない。表示用の文字の日時（`9:05` と `10:00` は文字の順だと逆になる）を元の日時で、漢字を読みで並べる時に（ブラウザは漢字の読みを知らない）。例 `{ data: 'name', sortValue: (v, { src }) => src.nameKana }`。Date を返せば時刻で比べる。1行につき1回だけ呼ぶ。関数でない値はエラー。

### 変更
- **Undo / Redo は、行を「何行目」でなく行そのもので覚えるようにした**。並べ替え・絞り込み・`appendRows`（履歴に積まない）で何行目が変わっても、Undo / Redo は変えた行に当たる。そのため、**履歴を消していた場面をなくした**: 絞り込みをかけた・外した時、並べ替え中に `appendRows` の行が並びの途中に入った時、入力用の空行のある表で `appendRows` が来た時。読み込みの途中に打った値も Ctrl+Z で戻せる。履歴が消えるのは `setData` と `history.clear()` だけ（[docs/promise.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/promise.md) に書いた）。
  - 絞り込みで隠れている行の値を Undo / Redo すると、**その行を見えるようにしてから戻す**（見える行の件数が変わるので `onFilter` も出す・何が戻ったか見える・ふつうの変更と同じく `onAfterChange` の一覧に入る＝変更の一覧で動くプラグイン〔ふりがな・共有・式〕にも届く）。絞り込みをかけ直すと、また隠れる。
  - 並べ替え・行の移動の Undo / Redo は、前後の並びを行そのもので覚える。その間に `appendRows` で届いた行は、その場所に残る。
  - 行の追加・削除の Undo / Redo は、外した行を「全部の行の中ですぐ後ろにあった行」の手前へ戻す（同じ行＝同じ配列）。外した時に絞り込みで隠れていた行は、隠れたまま戻る。
  - 列の追加・削除の Undo / Redo は、絞り込みで隠れている行にも当てる（絞り込み中に Undo すると、隠れている行の列がずれていた）。
  - Undo / Redo の後のカーソルも、行そのもので戻す。
  - セル単位の整列（`setAlignment`）・読み取り専用（`setCellReadOnly`）も、行の追加・削除と、その Undo / Redo・`appendRows`（末尾の空行の手前に入れる時）の後に同じ行に付いたまま。今までは、行の追加・削除を Undo すると、その時に撮った写しで全体を書き戻していたので、その後に付けた整列・読み取り専用が消えていた。消した行の物は行と一緒に取っておき、Undo で戻る。
  - `TssMerge` の結合・解除の Undo / Redo も、行そのもので覚える（結合で空にしたセルの値も）。結合と絞り込みは一緒に使えないので、絞り込み中に結合の Undo / Redo が来たら、絞り込みを外してから戻す。

### 修正
- `TssFormula`: 絞り込み中に `appendRows` で読み込んで隠れた行の式が、絞り込みを外しても計算されなかった（見えている行だけを計算していた）。絞り込みが変わった時（外した時も）に計算し直す（`TssTotals`・`TssRunningTotal` と同じ）。
- **数字と文字が混ざった列を並べ替えると、順番が1つに決まらなかった**。両方が数字なら数で、片方でも文字なら文字で比べていたので、`12 < 12x < 7` なのに `12 > 7` になり、並べ方の手順で結果が変わっていた。数字どうしは数の大小・**数字は文字より先**・文字どうしはロケールの順、にした。**空のセルは、昇順でも降順でも最後**（どちらも Excel と同じ。0.3.2 までは空のセルを文字として比べていたので、昇順で先頭・降順で最後になっていた）。並べ替え中に `appendRows` で読み込んだ行の位置も、同じ比べ方で決める。数字と文字や空のセルが混ざった列は、並びが変わることがある（行の全部の列が空の行は、今までどおり一番下）。
- 末尾の入力用の空行（`minSpareRows`）にカーソルがある時に `appendRows` で行が届くと、カーソルが読み込んだ行に移っていた（空行の手前に行を入れる時、カーソルを「何行目」のまま残していた）。カーソル・選択・打ちかけの入力欄は同じ行のまま。
- 末尾に入力用の空行を持つ表で `appendRows` の後に Undo / Redo すると、別の行に当たる・空行の位置がずれることがあった（空行は Undo / Redo で最後に付け直すため、読み込んだ行の後ろに入っていた）。Undo で外した空行は、外した時の場所へ戻す。
- 並べ替え中の `appendRows` で、位置を決める時に、途中の空の行（並べ替えの後に足した行）まで比べる相手に入れていた。
- 絞り込み中に足した行を Undo して Redo すると、その間に `appendRows` で行が届いていた時に、全部の行の中で別の位置に入っていた（見えている隣の行から位置を決め直していた）。最初に決めた位置へ入れる。Redo で入れ直す行は同じ行（配列）にした。
- 0件の表（仮の空の行だけ）を絞り込んで `appendRows` すると、仮の行が全部の行に残り、解除すると出てきた。
- 0件の表の仮の空の行に打っている最中（変換中も）に `appendRows` で行が届くと、打っている行を外してしまい、確定すると例外になっていた。打っている最中の仮の行は外さない。

### テスト
- でたらめな長い操作のテスト（`tests/fuzz`）を足した。「壊れないか」でなく「正しい結果か」を、行そのもので確かめる（絞り込みで見えている行・並べ替えの順番・後ろで届いた行が打ちかけを変えない・Undo を全部すると同じ行が同じ値に戻る）。上の修正は、どれもこのテストで見つけた。npm test に種 40 × 150 手、名指しの `fuzz-deep` に種 400 × 400 手。

## [0.3.2] - 2026-12-29

### 修正
- **絞り込み中に `appendRows` で行を足すと、条件に合わない行も見える行に入っていた**（利用者の報告）。少しずつ読み込んでいる途中で絞り込むと、後から届いた行が絞られずに並んでいた。全部の行（`getAllRows`）には足したうえで、今の条件に合う行だけを見える行に入れるようにした。`onFilter` で件数（`count` / `total`）も知らせる（描き直した後に知らせる＝中で行の並びや画面を読んでも、入れた後の状態が見える）。
- **並べ替え中に `appendRows` で行を足すと、並びに入らず最後に付いていた**（利用者の報告）。少しずつ読み込んでいる途中で並べ替えると、後から届いた行が正しい位置に入らなかった。足した行を今の並べ替えの位置に入れるようにした（よく使われる表の部品と同じ）。今ある行は動かさず、カーソルと選択も同じ行のまま・フォーカスも取らない。空の行は下の空の行の所へ。並べ替えを解除すると、読み込んだ順で最後に並ぶ。
  - **並びの途中に入った時は、それより前の Undo を消す**。Undo は「何行目」で覚えているので、途中に行が入ると前の Undo が別の行に当たるため（絞り込みをかけた時と同じ扱い）。全部が最後に入った時は消さない。**読み込みの途中に打ち終えた値も、その後に行が途中へ入ると Ctrl+Z で戻せない**（読み込みが終わってからの編集は今までどおり戻せる）。
  - 並べ替えの後に並べ替えの列を書き換えた行（並びから外れた行）は、位置を決める時の比べる相手から外す（利用者の報告）。並びどおりに残せる行を最も多く残す形（最長の昇順の並び）で選ぶので、外れるのはほぼ書き換えた行だけ。隣どうしが入れ替わっただけの形（どちらを書き換えたか値では決められない）は、ずれることがある。確認用の版では、書き換えた行に当たるとずれた所に入っていた（10〜90 の昇順で 50 を 999 にしてから 75 を足すと、40 の後ろに入る）。
  - **編集中（日本語の変換中も）に届いた行は、いったん最後に付けて、編集が終わってから並べ替えの位置へ動かす**（利用者の報告）。確認用の版では行を動かす前に打ちかけを確定していたため、変換の途中に行が届くと、かなのまま確定されて入力欄が閉じていた。

## [0.3.1] - 2026-12-28

### 追加
- **`isEditing()`・`commitEdit()`・`cancelEdit()`**（利用者の相談）: 表の外から編集を扱う。`isEditing()` はセルに打っている途中・プルダウンや部品の小窓が開いている時に `true`。`commitEdit()` は打ちかけの値を確定して開いている部品を閉じる（選ぶ前の小窓は値を変えずに閉じる）、`cancelEdit()` は Esc と同じに捨てて閉じる。どちらも編集中でなければ何もしない・フォーカスは動かさない。保存ボタンを押した時に、打ちかけのセルを入れてから読む、などに。

### 下流の方へ
- `grid.mode === 'edit'` を見て `grid._commitActive()` を呼んでいた所は、`grid.commitEdit()` に置き換えてください（編集中でなければ何もしないので、`mode` を見る分かれ道も要りません）。`mode` と `_commitActive` は約束の外です。

### 修正
- **クリックで開く入力の部品（候補の TssAutocomplete など `openOnClick` の部品）で、クリックしてから打つと、打った文字が元の値の後ろにつながっていた**（利用者の報告）。普通の欄は、クリックで選んでから打つと置き換わるのに、クリックで開く部品は開いた時に元の値を入力欄に入れて、末尾にカーソルを置いていた。クリックで開いた時は中身を全部選ぶようにした＝打てば置き換わる（日本語の入力でも）。一部だけ直したい時は、もう一度クリックすればその位置にカーソルが入る。F2 で始めた時は今までどおり末尾につなげる（普通の欄・Excel と同じ）。列の `selectOnEdit: false` で、クリックで開いた時も選ばない（今までの動き）にできる。
- クリックで開く入力の部品の欄をダブルクリックして打つと、中身が全部置き換わっていた（利用者の報告）。普通の欄のダブルクリックは F2 と同じく末尾につながるので、そろえた（1回目のクリックで全部選び、2回目のクリックがその選んだ所の上に来ていた）。
- 列と部品の `selectOnEdit` を型定義に入れた（前から使えたが型に無かった）。

## [0.3.0] - 2026-12-28

1.0.0 に向けて、**CSS のクラス名と CSS 変数（＝テーマのキー）の名前**と、**コールバック・設定に渡す関数の形**を、決まりを作ってそろえ直しました。決まりは [docs/naming.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/naming.md) にあります（名前: 略さない・1つの物に1つの名前・プラグインの部品はプラグイン名で始める・1つの言葉に意味は1つ／形: 知らせは `info` 1つ・取り消せる「前」は `onBeforeX`・セルの関数は `(値, ctx)`）。**古い名前・古い形は残していません**（壊す変更）。見た目は 0.2.1 と同じです（全サンプルと小窓で見た目を比べて確認）。

### 変更（コールバックと関数の形・壊す変更）
- **知らせ（`on〜`）は、引数が `info` 1つになった**。`info.grid` にその表が入る。全部の形は [docs/naming.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/naming.md) の表にあります。
  - 値の変更: `onAfterChange(changes, source)` → `onAfterChange({ changes, source })`（`onBeforeChange`・`onInvalid({ rejections, source })`・`onReadOnly({ cells, source })` も同じ）。変更の1件は `{ r, c, key, oldValue, newValue }`（列の data キー `key` を足し、1件ごとの `source` はなくした）。
  - 貼り付け・コピー・切り取り: `onBeforePaste(data)`・`onAfterPaste(data, { range })` など → `({ data, range })`。切り取りの後は `onAfterCopy` の `cut: true` でなく **`onAfterCut`** を新しく。
  - 並べて渡していた物: `onViewportChange(start, end)` → `({ start, end })`・`onBefore/AfterAutofill(src, target)` → `({ from, to })`・`onHeaderRender(th, c)` → `({ th, c, key })`・`onColumnWidthsChange(widths)` → `({ widths })`・`onBeforeKeyDown(e)` → `({ event })`。
- **「前」の知らせで中身を変える時は、`info` の中身を書き換える**（`info.changes[i].newValue`・`info.data`）。配列を返す形はなくした（返すと `console.error` で知らせる）。
- **名前を「対は `onBeforeX` / `onAfterX`・対の無い物は `onX`」にそろえた**: `onSelectionChange` → `onAfterSelectionChange`・`onStructureChange` → `onAfterStructureChange`・`onAfterRowMove(from, to, count)` → `onRowMove({ from, to, count })`・`onHeaderClick(c, e)` → `onBeforeHeaderClick({ c, key, event })`（`false` で列を選ばない＝取り消せるので「前」）。
- **`onChange(grid)` をなくし、`onDataChange({ reason })` にした**。`onChange` は値が変わっていない描き直し（列の固定・`redraw` など）でも呼ばれていた。`onDataChange` は値が変わった時だけ、どの経路でも呼ぶ（入力・貼り付け・Undo・`setValue`・行の追加や削除・`setData`・並べ替え・行の移動など。`reason` は値の変更の `source` か、変えたメソッドの名前）。
- **行・列の変更の取り消し/やり直しの印**: `info.undo: true` → `info.source: 'undo' / 'redo'`（行の移動・値の変更と同じ）。
- **`source` に `'api'` を足した**: `setValue`・`setCells`・外から呼んだ `setColumnChecked` の変更は `'api'`（今までは利用者の入力と同じ `'edit'` で、見分けられなかった）。
- **`onDataChange` の `info.changes`**: セルの値が変わった時だけ、変わったセルの一覧（`onAfterChange` と同じ形）を入れる。無い時は行の並び・数・全体が変わった＝全部を見直す。計算し直す物は「`changes` があればそのセル、無ければ全部」と書ける（理由の一覧で選ぶと、理由が増えた時に漏れる）。
- **`setCells(cells, { force: true })` を足した**（`setValue` の `force` と同じく、読み取り専用のセルも書く）。マスタからの転記などで値を書いた後、自分で `onAfterChange` を呼んで「普通の編集と同じ後の処理」を走らせていた所は、これで書けば知らせは本体が出す（`on()` で付けた合計欄などにも届く・本当に変わったセルだけが入る・Undo できる）。知らせだけを外から流す口は作らない＝知らせと実際の値が食い違わないように。
- **何本でも付けられる `grid.on('afterChange', fn)` を足した**（戻り値の関数を呼ぶと外れる）。同梱プラグインはこれを使うようにした＝利用者が後から `grid.onAfterChange = …` と書き換えても、プラグインが外れない。
- **設定に渡す関数は、セルの関数が `(値, ctx)`、行・列の単位の関数が `(ctx)`**。`ctx` には `r`・`c`・`key`・`row`・`src`・`grid` が入る。
  - 列の `format(value, { r, c }, row)` → `format(value, ctx)`（行は `ctx.row`）。`validator`・`parse`・`readOnly` も `ctx` に `row`・`src` などが入るようになった（今の書き方はそのまま動く）。`filterSplit(value, row)` → `filterSplit(value, ctx)`。
  - 列の `options(r, row)` → `options(ctx)`・`rowClass(r, row, src)` → `rowClass(ctx)`・`rowHeaderLabel(r)` → `rowHeaderLabel(ctx)`・`filter((row, i, src) => …)` → `filter((ctx) => …)`（`ctx.row`・`ctx.index`・`ctx.src`）・`filter({ 列: fn })` の `fn` は `(値, ctx)`。
  - 右クリックメニューの項目の `name` / `disabled` / `hidden(range, ctx)`・`callback({ range, key, ctx })` → 全部 `(info)`（`{ item, range, on, r, c, key }`。**`item` が項目の key、`key` は列の data キー**）。
  - ショートカットの `handler(e, { grid, context })` → `handler({ event, context, grid })`。`nextCell({ r, c, key, shift })` → `nextCell({ r, c, key, by, shift })`（**押したキーは `by` で、値は DOM の `event.key` と同じ `'Enter'` / `'Tab'`〔前の `key` は小文字の `'enter'` / `'tab'`〕。`key` は列の data キー**）。
  - 例外は `sortRows(cmp)` の比べる関数だけで、JS の並べ替えと同じ `(a, b)`。
- **古い書き方の知らせ方**:
  - 古い名前（`onSelectionChange` など）は、オプションに書いても `grid.onX = …` と代入しても `grid.on(…)` でも、エラーで新しい名前を出す。
  - 引数を2つ以上書いた関数は、作る時（付けた時）にエラーで新しい形を出す。
  - 引数を1つで書いた古い形は、行番号を数として使う（`rowClass: (r) => r % 2 …`）・`filter` で `row[2]` のように番号で触る、などの所でエラーになる。
  - **見つけられない物（自分で確かめてください）**: `nextCell` の `a.key`（押したキー → `a.by`）・メニューの `callback` の `arg.key`（項目の key → `info.item`）・`filterSplit(value, row)`（2番目が行の配列 → `ctx`）・行・列の変更の `info.undo`（→ `info.source`）・`source === 'edit'` で `setValue` の変更も拾っていた所（→ `'api'` も見る）・1件ごとの `change.source`（→ `info.source`）。

### 変更（同梱プラグインの関数の形・壊す変更）
- 同梱プラグインも同じ決まりにそろえた。表とのつなぎは `grid.on(…)` にした（`destroy` で外れる）。
  - `TssSum`: `when(row)` / `of(row)` → `(ctx)`（`ctx.row`・`ctx.r`・`ctx.src`）・`onCompute(values)` → `onCompute({ values, grid, sumGrid })`。
  - `TssTotals`: `onTotals(totals)` → `onTotals({ totals, grid })`。
  - `TssRunningTotal`: `step(prev, row, ctx)` → `step(prev, ctx)`（前の第2引数の `{ dataキー: 値 }` は `ctx.values`）。
  - `TssComment`: `rowId(row, r)` → `rowId(ctx)`（`ctx.values` が前の `row`）・`canComment(r, c)` → `canComment(ctx)`・メニューの項目は本体と同じ `(info)`。
  - `TssCalendar`: `monthLabel(year, month)` → `monthLabel({ year, month })`・`rangeValue` / `rangeTooltip(start, end)` → `({ start, end })`。
  - `TssHyperlink`: 返す `format` と `url` / `label` / `attrs` / `className` の関数は `(value, ctx)`（3つ目の `row` は `ctx.row`）。
  - `TssAutocomplete`: `match(item, query)` → `match(item, ctx)`（打った文字は `ctx.query`。**小文字にしない、打ったままの文字**）・`source(query, ctx)` の `ctx.row` はその行の値の配列（前は `getRow(r)`）。
  - `TssFormula`: 列の `formula: (row, { r, c, grid })` → `formula: (ctx)`（行の `{ dataキー: 値 }` は `ctx.values`。例 `({ values: v }) => v.qty * v.price`）。中で起きた例外は黙って空にしていた＝空にしたうえで `console.error` に出す。
- **`TssFormula` が、列を足す・消すと別の列に書いていた（データが壊れる）**。式の列の位置を作った時に1回だけ調べていた。列を足すと、式の結果で別の列（入力した値）を上書きしたり、関数でない物を呼んでエラーになったりしていた。位置を毎回調べるようにした。
- `appendRows` で行が増えた後に、その前の並べ替え・行の移動を Undo すると、行が消える・例外になることがあった（覚えた並び順が、足した行の分だけ短かった）。その前の編集で足された末尾の空行を Undo で外す時も、空行でなく足した行を消していた（「末尾から N 行」で外していた）。空行その物を覚えて外すようにした。
- `TssFormula` が、空の行（末尾の空行など）にも式の結果（`0` など）を書いていた。その行が「空でない」扱いになり、末尾の空行が増えていく・累計がその行を数える・Undo で空行の数が合わない、が起きていた。入力の列が全部空の行は計算せず結果も空にした（`TssFormula.plugin({ skipEmpty: false })` で前の動き）。
- 仮想スクロールで列を固定した表で、画面の外の行のセルの位置を測ろうとして例外になることがあった（行の移動・固定の変更のやり直しなど）。
- 末尾の空行（`minSpareRows`）がある表で、`appendRows` が空行の**後ろ**に行を足していた。空行が表の途中に挟まり、最後の行に空行が無くなっていた。読み込んだ行は空行の手前に足すようにした（空行は「次に打ち込む行」としていつも最後）。
- 計算するプラグイン（`TssFormula`・`TssTotals`・`TssRunningTotal`・`TssSum`）は、`setData` を上書きするのをやめ、`onDataChange` で計算し直すようにした。`TssRunningTotal` と `TssSum` は、並べ替えた時にも計算し直すようになった（前はしていなかった）。
- 古い書き方は、引数を数えて分かる物は作る時にエラー、引数1つの物は `ctx` の知らない名前に触った所でエラー。**見つけられない物**: `TssAutocomplete` の `match` で打った文字の長さだけを使う書き方・`source` でオブジェクトのデータの行を `ctx.row.キー` で読む書き方（`ctx.row` は配列）。
- `TssCalendar` の `monthLabel` が、どこにも効いていなかった（渡した時だけ月の選択欄の文字に使うようにした。既定の表示は同じ）。

### 変更（CSS の名前・壊す変更）
- **CSS の名前は、古いまま書いても何も言わずに効かなくなるだけです。** そこで次の2つで知らせます。
  - `setTheme({ … })` / `theme: { … }` に古いキー（`selBg`・`'--tg-sel-bg'` など）を渡すとエラーになり、新しい名前が出ます。
  - 最初の表を作った時に、ページの CSS（同じサイトから読んだ物）に古いクラス名・変数名があれば、`console.error` で一覧を出します。別のサイトから読んだ CSS と、表を作った後に読んだ CSS は見られません。
- よく書かれる名前: 外枠 `tg-wrap` → `tg-frame`（色 `--tg-wrap-border` → `--tg-frame-border`）・選択中のセル `tg-sel` → `tg-selected`（色 `--tg-sel-bg` → `--tg-selected-bg`）・行番号 `tg-rowhead` → `tg-row-header`・選択中の見出し `tg-selhdr` → `tg-selected-header`・数値のセル `tg-num` → `tg-number`。
- プラグインの部品はプラグイン名で始まる形にした: `tg-cal-*` → `tg-calendar-*`・`tg-dt-*` → `tg-datetime-*`・`tg-ac-*` → `tg-autocomplete-*`・`tg-casc-*` → `tg-cascade-*`。変数も同じ（`--tg-cal-*` → `--tg-calendar-*`・`--tg-cmt-*` → `--tg-comment-*`・小窓の共通色 `--tg-pop-*` → `--tg-popup-*`）。祝日の種類のクラスは `tg-cal-hol-<type>` → `tg-calendar-holiday-<type>`。
- 状態のクラスを共通の語に揃えた: 選ばれている＝`tg-selected`（セルの `tg-sel`・一覧の `tg-on`・カレンダーの `tg-cal-sel`・**トグルの選んである側の `tg-active`**）・キーで今いる項目＝`tg-active`（`tg-hi`・`tg-cal-focus`）・絞り込み中＝`tg-filtered`（フィルタのボタンの `tg-on`）。トグルの `tg-active` は名前が残っているので、`.tg-toggle-option.tg-active`（または 0.1 の `.tg-seg.active`）と部品の名前と並べて書いた所だけ、上の `console.error` で見つかります（`.tg-toggle-option.tg-selected` に書き換えてください）。
- 表全体の設定と列ごとの設定は同じクラスにした: `tg-ellip-cell` → `tg-ellipsis`・`tg-wrap-cell` / `tg-wordwrap` → `tg-word-wrap`・`tg-hide-ro-pick-cell` / `tg-hide-ro-picker` → `tg-hide-picker-on-readonly`（表全体なら `.tssgrid` に、列ならそのセルに付く）。
- 本体が書き込む見出しの高さ・固定部分の幅と高さ（`--tg-header-height`・`--tg-frozen-width`・`--tg-frozen-height`）は、**読むだけの公開の値**として約束に入れた（スクロールの位置合わせ等に）。選択中の見出しの自動の文字色 `--tg-selected-header-fg-auto` だけは内部の物で、約束の外です。

### 追加
- **[docs/promise.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/promise.md)**: 1.0 からの約束（何を壊さないか）。型定義が正本・既定の値も約束・`_` で始まる名前と `@experimental` の物は約束の外・不具合の直しは壊す変更ではない・版の番号の付け方・動くブラウザ。
- **`batch(fn)`**: 中でした変更（`setValue`・`setCells`・行や列の足し引き・並べ替えなど）を Undo の1段にまとめ、描くのも最後に1回にする。`fn` の戻り値を返す。知らせは中の操作ごとに出る。中で履歴が消える操作（`filter`・`setData` など）をすると、それより前の変更は戻せない。
- **`getSourceRow(r)`**: 行 r の元のレコード（オブジェクトの `data` の時。関数の `ctx.src` と同じ物）。列に出していない値（行の番号やサーバの版など）を読み書きでき、書いた値は `getRows` の出力にも残る。配列の `data` の表では `null`。
- **`getSortState()`**: 今の並べ替え `[{ col, key, dir }]`（先頭が第1キー・並べていない時と `sortRows` の時は `[]`）。並べ替えの状態を本体が持つようになり、Undo / Redo で行の順番と一緒に戻る。自前の ▲▼ は `onHeaderRender` の中でこれを読む（自分の変数に持つと、Ctrl+Z で行だけ戻って ▲▼ とずれる）。TssSort もこれを読むようにした（今までは自分で持っていて、Ctrl+Z の後や `grid.sortBy` を直接呼んだ時に ▲▼ が行と合わなかった）。列を足す・消すと並べ替えの列もずれて付いていき、並べ替えている列を消すとその並べ替えは外れる。
- **Home / End**＝その行の左端 / 右端の列へ。**PageUp / PageDown**＝画面1つ分（見出しと固定の行を除いた高さ）上 / 下の行へ動き、表も同じだけスクロールする（カーソルの画面の中の位置はそのまま・Excel と同じ）。どれも **Shift** を足すと範囲を広げる。隠し列・`skipNav` の列は飛ばす。編集中は今までどおり（入力欄の中のカーソル移動）。今まではこの4つのキーを表が扱わず、ブラウザがそのまま受け取っていた（PageDown でページ全体がスクロールする等）。PageDown と PageUp は同じ行数だけ動く＝行き来すると同じ行に戻る。表の中でスクロールしない表（`height: 'none'` などでページごとスクロールする表）は、1ページ＝ブラウザの画面の高さで、ページも同じだけスクロールする（枠の高さ＝表全体で計ると、1回で画面の外まで飛んでいた）。`addShortcut` で同じキーを登録すればそちらが優先。

### 修正
- **並べ替えの後に Undo すると、別の行の値が書き換わっていた（データが壊れる）**。Undo の履歴は「何行目」で覚えているのに、並べ替え（`sortBy`・`sortByCols`・`sortRows`・`clearSort`・並べ替えの見出しのクリック）は履歴に入らないまま行の順番だけを変えていた。例: 値を直す → 並べ替える → Undo で、直した行でなく、並べ替えの後にその位置へ来た行が元に戻る。並べ替えを Undo できる1つの操作にした（行の移動と同じ）＝Undo で並べ替えの前の順番に戻り、その前の Undo も正しい行に当たる。**並べ替えの後の Ctrl+Z は、並べ替えを戻すようになった**（Excel と同じ）。
- **並べ替えてから絞り込む（`filter` / `clearFilter`）と、並べ替えの状態と入力順の記録が消えていた**＝行は並んだままなのに ▲▼ が消え、`clearSort()` でも入力順に戻せなかった（TssSort と TssFilter を一緒に使った時も同じ）。絞り込みをまたいでも両方残るようにした。あわせて、**絞り込み中に並べ替えると見えている行だけが並び、解除すると並びが崩れていた**のを、全部の行を並べ替える形にした（見えている行はその順に並ぶ・`clearSort()` も全部の行を入力順に戻す）。絞り込みの出入りで Undo の履歴が消えるのは今までどおり。
- 行の順番が変わらない並べ替え（元から昇順の列を昇順に、など）で、見出しが描き直されず `onHeaderRender` も呼ばれなかった（0.3.0 の確認用の版での食い違い。0.2 までは毎回描き直していた）＝自前の ▲▼ が点かなかった。並べ替えの状態が変わった時は、行が動かなくても見出しを描き直し、Undo の1段にする（Ctrl+Z で ▲▼ が戻る・Excel と同じ）。状態も同じなら何もしない。
- 計算するプラグイン（`TssFormula`・`TssTotals`・`TssRunningTotal`・`TssSum`）が、並べ替えの Undo の後・絞り込みの後に計算し直していなかった（理由の一覧で選んで計算し直していた）。値が変わったら必ず計算し直し、見えている行で計算する物（合計・累計・合計の表）は絞り込みが変わった時も計算し直すようにした。`TssRunningTotal` は、列を足す・消すと足し込む列の位置がずれて、別の列を足していた。
- `TssMerge` で結合すると、覆われたセルの値が消えるのに `onDataChange` が出ていなかった。
- 遅延ロード: 読み込み中の行に `setValue` / `setCells` で書くと例外になっていた（何もしないようにした＝未取得のセルは書けない）。`data: []` で作ってから `setRowCount` すると、0行目だけ読み込み中にならず空の行として残っていた（`appendRows` でも空の表の先頭に空の行が残っていた）。0件の時に出す空の行は、誰も触っていなければ仮の行として外すようにした。
- `appendRows` で行が増えた後に、その前の列の削除を Undo すると例外になっていた。行の固定の数まで `appendRows` で行が増えた時、固定部分の高さ（`--tg-frozen-height`）が古いままだった。
- 末尾の空行（`minSpareRows`）がある表で、行・列の追加や削除のあとに本体が足し直した空行が、Undo の履歴に入っていなかった。空行を消して Undo すると空行が2つになり、続けて Undo すると行の番号がずれて例外になることがあった（値の変更の時と同じく、同じ Undo に畳むようにした）。
- 列を足した表に、元の幅のデータを `setData` で入れ直すと、足りない所が空でなく値の無いまま残っていた（配列のデータの短い行は、空の文字で埋めるようにした）。
- カスタムエディタ（カレンダー・コンボなどの小窓）で確定した時の `onEditEnd` の `oldValue` が、新しい値になっていた（書き換えた後に前の値を読んでいた）。
- 利用者のコールバックや設定の関数（`format`・`validator` など）の中で起きたエラーを、黙って捨てていた（`validator` が例外を出すと「OK」扱い）。名前つきで `console.error` に出すようにした（表の処理は続ける。設定の関数は同じ関数のエラーを1回だけ）。
- `--tg-frozen-width` / `--tg-frozen-height`（旧 `--tg-pane-w` / `--tg-pane-h`）は、キーでセルを動かした時にしか書かれていなかった（表を作った直後や列幅を変えた後は古いか空）。表を作った時・列幅・行の高さ・固定・見出しの高さが変わった時にも書くようにした。
- 整列の値（列の `align` / `valign`、`setAlignment({ h, v })`）を確かめずにセルのクラス名に入れていた。決まった値（`left` / `center` / `right`・`top` / `middle` / `bottom`）以外は無視するようにした（セルの値が使えない時は列の値）。セルの HTML の class 属性に入るので、変な値だと属性の外に抜け出せた。
- 十字の色（`--tg-crosshair-row-bg` / `--tg-crosshair-col-bg`）・並べ替えの反対の向き（`--tg-sort-off`）・入れる所の背景（`--tg-input-bg`）・カレンダーの土曜（`--tg-popup-saturday-fg`）を `setTheme` で渡すと、効くのに「知らない色の名前」と警告が出ていた。型にも無かった。プラグインの小窓ごとの色（`calendarAccent` など）も型に入れた。

### 下流の方へ
- **`_` で始まる名前は 1.0 の約束の外です**（[docs/promise.md](https://github.com/threestarsoftware/TssGrid/blob/main/docs/promise.md)）。使っている所は公開の方法に置き換えてください: `_renderCell(r, c)` → `renderCell(r, c)`・`_selRows` / `_headerSel` → `getSelectedRows()`・`_allRows` → `getAllRows()`（絞り込み中も全部の行。形は `getRows` と同じオブジェクト）・`_batchHistory(fn)` → `batch(fn)`・`_src[r]` → `getSourceRow(r)`（書くのもこれで）・`_emit` / `_dataChanged` → `setCells`。
- **古い書き方のエラーは、投げる前に Console にも `console.error` で出ます**（同じ文は1回だけ）。呼ぶ側の `try/catch` がエラーを捨てていても、Console を見れば気づけます（例: 古い `filter(r => r[0])` を `try` の中で呼んで、何も出ないまま検索が効かなくなっていた）。
- **値を書き換えて「普通の編集と同じ後の処理」（合計欄・集計・`grid.on()` で付けた物）を走らせたい時は、`setCells(cells)` で書いてください**。本体が `onAfterChange` / `onDataChange` を出し、Undo の1段にもなります。外から知らせだけを出す公開の方法は作りません（値と知らせが食い違う書き方を許すことになるため）。`setValueRaw` は知らせも履歴も出さない「計算した値」用です。
- **書き換えが要る所は、次の名前で検索すると漏れません**（コールバックと関数の形）:
  - 名前が変わった物: `onChange`・`onSelectionChange`・`onStructureChange`・`onAfterRowMove`・`onHeaderClick`
  - 引数が `info` 1つになった物: `on` で始まる全部（特に `onAfterChange`・`onBeforeChange`・`onInvalid`・`onReadOnly`・`onBeforePaste`・`onAfterPaste`・`onBeforeCopy`・`onAfterCopy`・`onHeaderRender`・`onBeforeKeyDown`・`onViewportChange`・`onBefore/AfterAutofill`・`onColumnWidthsChange`）
  - 列の関数: `format`（3つ目の引数）・`options`・`filterSplit`／行の関数: `rowClass`・`rowHeaderLabel`・`filter(`
  - その他: `nextCell`（`key` → `by`。値は `'Enter'` / `'Tab'`）・右クリックメニューの `name` / `disabled` / `hidden` / `callback`・ショートカットの `handler`・`source === 'edit'`・`.undo`（行・列の変更の info）
  - 同梱プラグイン: `when`・`of`・`onCompute`（TssSum）・`onTotals`（TssTotals）・`step`（TssRunningTotal）・`formula`（TssFormula）・`rowId`・`canComment`（TssComment）・`monthLabel`・`rangeValue`・`rangeTooltip`（TssCalendar）・`url`・`label`・`attrs`・`className`（TssHyperlink）・`match`・`source`（TssAutocomplete）
- 自分で `onAfterChange` などを呼んで「普通の編集と同じ後の処理」を走らせていた所は、値を `setValue` / `setCells(cells, { force: true })` で書き直してください（知らせは本体が出す）。
- 本体と同梱プラグインの CSS・JS を一緒に差し替えてください（CSS と JS は対で名前が変わっています）。
- **並べ替えは Undo の1段になりました**。自前の ▲▼ を自分の変数で持っている所は、`onHeaderRender` の中で `grid.getSortState()` を読む形にしてください（Ctrl+Z で行だけ戻って ▲▼ とずれないように）。並べ替えのたびに履歴を消していた所は、消さなくて大丈夫です（Ctrl+Z で並べ替えの前に戻れる＝Excel と同じ）。
- **「行を足す」ボタンには `insertRow(grid.rowCount - 1, 'below')` を**使ってください。`appendRows` は「読み込んだ行を足す」ための物で、履歴に入らず、0件の表の仮の空の行は読み込んだ行に置き換わります（0件の時に `appendRows([空の行])` を呼ぶと、仮の行が空の行に置き換わるだけで、行が増えないように見える）。`insertRow` は Undo でき、0件の表でも1行増えます。
- 自分の CSS・`setTheme` に書いた名前を、下の対応表で書き換えてください。表を作って開発者ツールの Console に `[TssGrid] ページの CSS に古い名前（0.1・0.2 の名前）があります` が出なければ、同じサイトの CSS は済んでいます。0.1 の頭に `tg-` の無い名前（`th.rowhead`・`td.sel`・`.tss-ac-*`・`--cal-*` など）も見ます（`.tss-` で始まる名前は、0.1 にあった `.tss-ac*`・`.tss-cal*`・`.tss-dt*`・`.tss-time*`・`.tss-link` だけ＝自分で付けた `.tss-host` などは見ません）。ただし、別のサイトから読んだ CSS（中を読めない）・表を作った後に読み込んだ CSS・`<style>` を JS で後から足した物は見られません。0.1 から上げる時は、下の「0.1 からの直通の対応表」の名前でも検索してください。
- **JS とテストの中の名前は見つけられません**（`querySelector('.tg-sel')` や、テストで `.tg-cb` を探している所など）。`tg-` と `--tg-` で検索して、対応表で書き換えてください。

### 0.1 から上げる方へ: 直通の対応表（0.1 → 0.3）
0.2.0 で頭に `tg-` を付け、0.3.0 で語を直しました。0.1 の名前から今の名前へ、1回で引けるようにした表です。**0.1 で既に `tg-` が付いていた名前**（`tg-cb`・`tg-wrap` など）は、下の「対応表: クラス名」「対応表: CSS 変数」がそのまま 0.1 → 0.3 の表です。
- 表: `td.sel` → `td.tg-selected`・`th.selhdr` → `th.tg-selected-header`・`th.rowhead` → `th.tg-row-header`・`th.corner` → `th.tg-corner`・`.tg-editor.nav` → `.tg-editor.tg-navigating`・`.tg-editor.edit` → `.tg-editor.tg-editing`・`.tg-editor.invalid` → `.tg-editor.tg-invalid`
- 部品の状態（同じ `.active` でも部品で行き先が違う）: `.tss-ac-item.hi` → `.tg-autocomplete-item.tg-active`・`.tg-casc-item.active` → `.tg-cascade-item.tg-active`・`.tg-combo-item.active` → `.tg-combo-item.tg-active`・`.tg-seg.active` → `.tg-toggle-option.tg-selected`・`.tg-filter-btn.on` → `.tg-filter-button.tg-filtered`・`.tg-filter-mode a.on` → `.tg-filter-mode a.tg-selected`・`.tg-filter-level a.on` → `.tg-filter-level a.tg-selected`・`.tg-comment-btn.danger` → `.tg-comment-button.tg-danger`・`.tg-sort-ind.asc` → `.tg-sort-indicator.tg-asc`・`.tg-sort-ind.desc` → `.tg-sort-indicator.tg-desc`
- 小窓・プラグインのクラス: `.tss-ac` → `.tg-autocomplete`・`.tss-ac-input` → `.tg-autocomplete-input`・`.tss-ac-item` → `.tg-autocomplete-item`・`.tss-ac-list` → `.tg-autocomplete-list`・`.tss-cal` → `.tg-calendar`・`.tss-cal-day` → `.tg-calendar-day`・`.tss-cal-disabled` → `.tg-calendar-disabled`・`.tss-cal-focus` → `.tg-active`・`.tss-cal-grid` → `.tg-calendar-grid`・`.tss-cal-grid-u` → `.tg-calendar-grid-wide`・`.tss-cal-head` → `.tg-calendar-head`・`.tss-cal-holiday` → `.tg-calendar-holiday`・`.tss-cal-inrange` → `.tg-calendar-in-range`・`.tss-cal-nav` → `.tg-calendar-prev-next`・`.tss-cal-other` → `.tg-calendar-other-month`・`.tss-cal-range-end` → `.tg-calendar-range-end`・`.tss-cal-range-start` → `.tg-calendar-range-start`・`.tss-cal-sat` → `.tg-calendar-saturday`・`.tss-cal-sel` → `.tg-selected`・`.tss-cal-sels` → `.tg-calendar-selects`・`.tss-cal-sun` → `.tg-calendar-sunday`・`.tss-cal-title` → `.tg-calendar-title`・`.tss-cal-today` → `.tg-calendar-today`・`.tss-cal-toggle` → `.tg-calendar-toggle`・`.tss-cal-wl` → `.tg-calendar-weekday`・`.tss-dt` → `.tg-datetime`・`.tss-dt-body` → `.tg-datetime-body`・`.tss-dt-btns` → `.tg-datetime-buttons`・`.tss-dt-clear` → `.tg-datetime-clear`・`.tss-dt-ok` → `.tg-datetime-ok`・`.tss-dt-readout` → `.tg-datetime-readout`・`.tss-dt-ro-empty` → `.tg-datetime-readout-empty`・`.tss-dt-ro-wd` → `.tg-datetime-readout-weekday`・`.tss-dt-spacer` → `.tg-datetime-spacer`・`.tss-dt-time` → `.tg-datetime-time`・`.tss-dt-time-lbl` → `.tg-datetime-time-label`・`.tss-link` → `.tg-link`・`.tss-time` → `.tg-time`・`.tss-time-ap` → `.tg-time-ampm`・`.tss-time-btns` → `.tg-time-buttons`・`.tss-time-h` → `.tg-time-hour`・`.tss-time-m` → `.tg-time-minute`・`.tss-time-ok` → `.tg-time-ok`・`.tss-time-row` → `.tg-time-row`・`.tss-time-sep` → `.tg-time-separator`・`.tss-cal-hol-〜` → `.tg-calendar-holiday-〜`
- CSS 変数: `--ac-accent` → `--tg-autocomplete-accent`・`--ac-border` → `--tg-autocomplete-border`・`--ac-hover` → `--tg-autocomplete-hover-bg`・`--ac-input-border` → `--tg-autocomplete-input-border`・`--cal-accent` → `--tg-calendar-accent`・`--cal-accent-fg` → `--tg-calendar-accent-fg`・`--cal-bg` → `--tg-calendar-bg`・`--cal-border` → `--tg-calendar-border`・`--cal-fg` → `--tg-calendar-fg`・`--cal-font` → `--tg-calendar-font`・`--cal-holiday-bg` → `--tg-calendar-holiday-bg`・`--cal-hover` → `--tg-calendar-hover-bg`・`--cal-muted` → `--tg-calendar-faint-fg`・`--cal-radius` → `--tg-calendar-radius`・`--cal-sat` → `--tg-calendar-saturday-fg`・`--cal-sun` → `--tg-calendar-sunday-fg`・`--cal-weekday` → `--tg-calendar-weekday-fg`・`--cmt-accent` → `--tg-comment-accent`・`--cmt-bg` → `--tg-comment-bg`・`--cmt-border` → `--tg-comment-border`・`--cmt-bubble-bg` → `--tg-comment-bubble-bg`・`--cmt-bubble-border` → `--tg-comment-bubble-border`・`--cmt-bubble-fg` → `--tg-comment-bubble-fg`・`--cmt-danger` → `--tg-comment-danger`・`--cmt-danger-bg` → `--tg-comment-danger-bg`・`--cmt-fg` → `--tg-comment-fg`・`--cmt-hover` → `--tg-comment-hover-bg`・`--cmt-mark` → `--tg-comment-mark`・`--cmt-soft` → `--tg-comment-button-bg`・`--dt-accent` → `--tg-datetime-accent`・`--dt-accent-fg` → `--tg-datetime-accent-fg`・`--dt-bg` → `--tg-datetime-bg`・`--dt-border` → `--tg-datetime-border`・`--dt-danger` → `--tg-datetime-danger`・`--dt-fg` → `--tg-datetime-fg`・`--dt-font` → `--tg-datetime-font`・`--dt-hover` → `--tg-datetime-hover-bg`・`--dt-muted` → `--tg-datetime-secondary-fg`・`--dt-radius` → `--tg-datetime-radius`・`--time-accent` → `--tg-time-accent`・`--time-accent-fg` → `--tg-time-accent-fg`・`--time-bg` → `--tg-time-bg`・`--time-border` → `--tg-time-border`・`--time-fg` → `--tg-time-fg`・`--time-font` → `--tg-time-font`・`--time-hover` → `--tg-time-hover-bg`・`--time-radius` → `--tg-time-radius`

### 対応表: CSS 変数（テーマのキーは、これをキャメルケースにした物。例 `selBg` → `selectedBg`）
- 表: `--tg-blur-sel` → `--tg-selection-blur`・`--tg-colheader-bg` → `--tg-col-header-bg`・`--tg-copy` → `--tg-copy-box-color`・`--tg-cross-col-bg` → `--tg-crosshair-col-bg`・`--tg-cross-row-bg` → `--tg-crosshair-row-bg`・`--tg-editor-fg` → `--tg-edit-fg`・`--tg-editor-invalid` → `--tg-edit-invalid`・`--tg-editor-invalid-bg` → `--tg-edit-invalid-bg`・`--tg-fill-preview` → `--tg-fill-preview-color`・`--tg-frozen-edge` → `--tg-frozen-edge-color`・`--tg-invalid-sel-bg` → `--tg-invalid-selected-bg`・`--tg-menu-sep` → `--tg-menu-separator`・`--tg-ml-mark` → `--tg-multiline-mark`・`--tg-muted` → `--tg-disabled-fg`・`--tg-pending-a` → `--tg-loading-bg`・`--tg-pending-b` → `--tg-loading-shine`・`--tg-readonly-sel-bg` → `--tg-readonly-selected-bg`・`--tg-resize` → `--tg-resize-guide-color`・`--tg-rowdel-bg` → `--tg-row-delete-bg`・`--tg-rowhead-bg` → `--tg-row-header-bg`・`--tg-rowhead-fg` → `--tg-row-header-fg`・`--tg-sel-bg` → `--tg-selected-bg`・`--tg-selhdr-bg` → `--tg-selected-header-bg`・`--tg-selhdr-fg` → `--tg-selected-header-fg`・`--tg-wrap-bg` → `--tg-frame-bg`・`--tg-wrap-border` → `--tg-frame-border`
- 小窓・プラグイン: `--tg-ac-accent` → `--tg-autocomplete-accent`・`--tg-ac-border` → `--tg-autocomplete-border`・`--tg-ac-hover` → `--tg-autocomplete-hover-bg`・`--tg-ac-input-border` → `--tg-autocomplete-input-border`・`--tg-cal-accent` → `--tg-calendar-accent`・`--tg-cal-accent-fg` → `--tg-calendar-accent-fg`・`--tg-cal-bg` → `--tg-calendar-bg`・`--tg-cal-border` → `--tg-calendar-border`・`--tg-cal-fg` → `--tg-calendar-fg`・`--tg-cal-font` → `--tg-calendar-font`・`--tg-cal-holiday-bg` → `--tg-calendar-holiday-bg`・`--tg-cal-hover` → `--tg-calendar-hover-bg`・`--tg-cal-muted` → `--tg-calendar-faint-fg`・`--tg-cal-radius` → `--tg-calendar-radius`・`--tg-cal-sat` → `--tg-calendar-saturday-fg`・`--tg-cal-sun` → `--tg-calendar-sunday-fg`・`--tg-cal-weekday` → `--tg-calendar-weekday-fg`・`--tg-cmt-accent` → `--tg-comment-accent`・`--tg-cmt-bg` → `--tg-comment-bg`・`--tg-cmt-border` → `--tg-comment-border`・`--tg-cmt-bubble-bg` → `--tg-comment-bubble-bg`・`--tg-cmt-bubble-border` → `--tg-comment-bubble-border`・`--tg-cmt-bubble-fg` → `--tg-comment-bubble-fg`・`--tg-cmt-danger` → `--tg-comment-danger`・`--tg-cmt-danger-bg` → `--tg-comment-danger-bg`・`--tg-cmt-fg` → `--tg-comment-fg`・`--tg-cmt-hover` → `--tg-comment-hover-bg`・`--tg-cmt-mark` → `--tg-comment-mark`・`--tg-cmt-soft` → `--tg-comment-button-bg`・`--tg-dt-accent` → `--tg-datetime-accent`・`--tg-dt-accent-fg` → `--tg-datetime-accent-fg`・`--tg-dt-bg` → `--tg-datetime-bg`・`--tg-dt-border` → `--tg-datetime-border`・`--tg-dt-danger` → `--tg-datetime-danger`・`--tg-dt-fg` → `--tg-datetime-fg`・`--tg-dt-font` → `--tg-datetime-font`・`--tg-dt-hover` → `--tg-datetime-hover-bg`・`--tg-dt-muted` → `--tg-datetime-secondary-fg`・`--tg-dt-radius` → `--tg-datetime-radius`・`--tg-filter-hover` → `--tg-filter-hover-fg`・`--tg-filter-ico` → `--tg-filter-icon`・`--tg-filter-on-bg` → `--tg-filtered-bg`・`--tg-pop-accent` → `--tg-popup-accent`・`--tg-pop-accent-fg` → `--tg-popup-accent-fg`・`--tg-pop-bg` → `--tg-popup-bg`・`--tg-pop-border` → `--tg-popup-border`・`--tg-pop-danger` → `--tg-popup-danger`・`--tg-pop-danger-bg` → `--tg-popup-danger-bg`・`--tg-pop-faint` → `--tg-popup-faint-fg`・`--tg-pop-fg` → `--tg-popup-fg`・`--tg-pop-holiday-bg` → `--tg-popup-holiday-bg`・`--tg-pop-hover` → `--tg-popup-hover-bg`・`--tg-pop-line` → `--tg-popup-line`・`--tg-pop-muted` → `--tg-popup-secondary-fg`・`--tg-pop-pick` → `--tg-popup-edit-accent`・`--tg-pop-sat` → `--tg-popup-saturday-fg`・`--tg-pop-shadow` → `--tg-popup-shadow`・`--tg-pop-soft` → `--tg-popup-button-bg`・`--tg-sort-hover` → `--tg-sort-hover-fg`・`--tg-time-hover` → `--tg-time-hover-bg`・`--tg-toggle-hover` → `--tg-toggle-hover-bg`
- 本体が書き込む値: `--tg-pane-h` → `--tg-frozen-height`・`--tg-pane-w` → `--tg-frozen-width`・`--tg-selhdr-fg-auto` → `--tg-selected-header-fg-auto`・`--tg-thead-h` → `--tg-header-height`

### 対応表: クラス名
- 表: `tg-cb` → `tg-checkbox`・`tg-colgrip` → `tg-col-grip`・`tg-copybox` → `tg-copy-box`・`tg-cross-col` → `tg-crosshair-col`・`tg-cross-row` → `tg-crosshair-row`・`tg-ddl-empty` → `tg-dropdown-empty`・`tg-ddl-item` → `tg-dropdown-item`・`tg-ddlist` → `tg-dropdown-list`・`tg-edit` → `tg-editing`・`tg-editor-multi` → `tg-editor-multiline`・`tg-ellip-cell` → `tg-ellipsis`・`tg-fillhandle` → `tg-fill-handle`・`tg-fillpreview` → `tg-fill-preview`・`tg-grouphdr` → `tg-group-header`・`tg-h-center` → `tg-align-center`・`tg-h-left` → `tg-align-left`・`tg-h-right` → `tg-align-right`・`tg-has-sub` → `tg-has-submenu`・`tg-haspicker` → `tg-has-picker`・`tg-head-cb` → `tg-header-checkbox`・`tg-head-cb-solo` → `tg-header-checkbox-only`・`tg-head-wrap` → `tg-header-wrap`・`tg-hi` → `tg-active`・`tg-hide-ro-pick-cell` → `tg-hide-picker-on-readonly`・`tg-hide-ro-picker` → `tg-hide-picker-on-readonly`・`tg-lastvis` → `tg-last-visible`・`tg-mark-after` → `tg-row-move-mark-after`・`tg-mark-only` → `tg-row-move-mark-only`・`tg-mi` → `tg-menu-item`・`tg-mi-ico` → `tg-menu-item-icon`・`tg-mi-label` → `tg-menu-item-label`・`tg-ml-clip` → `tg-multiline-clip`・`tg-multiline-cell` → `tg-multiline`・`tg-nav` → `tg-navigating`・`tg-navsent` → `tg-focus-sentinel`・`tg-navsent-next` → `tg-focus-sentinel-next`・`tg-navsent-prev` → `tg-focus-sentinel-prev`・`tg-no-ml-mark` → `tg-no-multiline-mark`・`tg-num` → `tg-number`・`tg-on` → `tg-selected`・`tg-pending-cell` → `tg-loading-cell`・`tg-pending-dots` → `tg-loading-dots`・`tg-pending-row` → `tg-loading-row`・`tg-pending-shimmer` → `tg-loading-shimmer`・`tg-resizeguide` → `tg-resize-guide`・`tg-rowdel` → `tg-row-delete`・`tg-rowdel-cell` → `tg-row-delete-cell`・`tg-rowdel-col` → `tg-row-delete-col`・`tg-rowdel-hdr` → `tg-row-delete-header`・`tg-rowgrip` → `tg-row-grip`・`tg-rowhead` → `tg-row-header`・`tg-rowmove` → `tg-row-move`・`tg-rowmove-cell` → `tg-row-move-cell`・`tg-sel` → `tg-selected`・`tg-selbox` → `tg-selection-box`・`tg-select` → `tg-native-select`・`tg-selh` → `tg-selection-handle`・`tg-selh-br` → `tg-selection-handle-end`・`tg-selh-tl` → `tg-selection-handle-start`・`tg-selhdr` → `tg-selected-header`・`tg-selrange` → `tg-selection-fill`・`tg-sep` → `tg-menu-separator`・`tg-v-bottom` → `tg-align-bottom`・`tg-v-middle` → `tg-align-middle`・`tg-v-top` → `tg-align-top`・`tg-view` → `tg-view-only`・`tg-vspace` → `tg-virtual-spacer`・`tg-wordwrap` → `tg-word-wrap`・`tg-wrap` → `tg-frame`・`tg-wrap-cell` → `tg-word-wrap`
- プラグイン: `tg-ac` → `tg-autocomplete`・`tg-ac-input` → `tg-autocomplete-input`・`tg-ac-item` → `tg-autocomplete-item`・`tg-ac-list` → `tg-autocomplete-list`・`tg-cal` → `tg-calendar`・`tg-cal-day` → `tg-calendar-day`・`tg-cal-disabled` → `tg-calendar-disabled`・`tg-cal-focus` → `tg-active`・`tg-cal-grid` → `tg-calendar-grid`・`tg-cal-grid-u` → `tg-calendar-grid-wide`・`tg-cal-head` → `tg-calendar-head`・`tg-cal-hol-` → `tg-calendar-holiday-`・`tg-cal-holiday` → `tg-calendar-holiday`・`tg-cal-inrange` → `tg-calendar-in-range`・`tg-cal-mon` → `tg-calendar-month`・`tg-cal-nav` → `tg-calendar-prev-next`・`tg-cal-other` → `tg-calendar-other-month`・`tg-cal-range` → `tg-calendar-range`・`tg-cal-range-cb` → `tg-calendar-range-checkbox`・`tg-cal-range-end` → `tg-calendar-range-end`・`tg-cal-range-start` → `tg-calendar-range-start`・`tg-cal-sat` → `tg-calendar-saturday`・`tg-cal-sel` → `tg-selected`・`tg-cal-sel-mon` → `tg-calendar-month-select`・`tg-cal-sel-yr` → `tg-calendar-year-select`・`tg-cal-sels` → `tg-calendar-selects`・`tg-cal-sun` → `tg-calendar-sunday`・`tg-cal-title` → `tg-calendar-title`・`tg-cal-today` → `tg-calendar-today`・`tg-cal-toggle` → `tg-calendar-toggle`・`tg-cal-wl` → `tg-calendar-weekday`・`tg-cal-yr` → `tg-calendar-year`・`tg-casc-actions` → `tg-cascade-actions`・`tg-casc-arrow` → `tg-cascade-arrow`・`tg-casc-back` → `tg-cascade-back`・`tg-casc-cur` → `tg-cascade-other-text`・`tg-casc-dback` → `tg-cascade-drill-back`・`tg-casc-drill` → `tg-cascade-drill`・`tg-casc-input` → `tg-cascade-input`・`tg-casc-inputpop` → `tg-cascade-input-popup`・`tg-casc-inputwrap` → `tg-cascade-input-box`・`tg-casc-item` → `tg-cascade-item`・`tg-casc-label` → `tg-cascade-label`・`tg-casc-ok` → `tg-cascade-ok`・`tg-casc-other` → `tg-cascade-other`・`tg-combo-inputwrap` → `tg-combo-input-box`・`tg-combo-sep` → `tg-combo-separator`・`tg-comment-btn` → `tg-comment-button`・`tg-comment-btns` → `tg-comment-buttons`・`tg-comment-ta` → `tg-comment-textarea`・`tg-dt` → `tg-datetime`・`tg-dt-body` → `tg-datetime-body`・`tg-dt-btns` → `tg-datetime-buttons`・`tg-dt-cal` → `tg-datetime-calendar`・`tg-dt-clear` → `tg-datetime-clear`・`tg-dt-now` → `tg-datetime-now`・`tg-dt-ok` → `tg-datetime-ok`・`tg-dt-readout` → `tg-datetime-readout`・`tg-dt-ro-empty` → `tg-datetime-readout-empty`・`tg-dt-ro-wd` → `tg-datetime-readout-weekday`・`tg-dt-spacer` → `tg-datetime-spacer`・`tg-dt-time` → `tg-datetime-time`・`tg-dt-time-lbl` → `tg-datetime-time-label`・`tg-filter-bad` → `tg-filter-no-match`・`tg-filter-btn` → `tg-filter-button`・`tg-filter-btns` → `tg-filter-buttons`・`tg-filter-ico` → `tg-filter-icon`・`tg-filter-pop` → `tg-filter-popup`・`tg-seg` → `tg-toggle-option`・`tg-sort-dn` → `tg-sort-desc`・`tg-sort-icononly` → `tg-sort-icon-only`・`tg-sort-ind` → `tg-sort-indicator`・`tg-sort-up` → `tg-sort-asc`・`tg-time-ap` → `tg-time-ampm`・`tg-time-btns` → `tg-time-buttons`・`tg-time-h` → `tg-time-hour`・`tg-time-m` → `tg-time-minute`・`tg-time-sep` → `tg-time-separator`

## [0.2.1] - 2026-12-26

### 修正
- プラグインのコントローラの `destroy()` を呼んでも、表が持つプラグインの一覧から外れていなかった。同じ表に付け直すと一覧に古い物が残り、`getPlugin` が外した物を返していた（付け直すたびに一覧も増えていた）。`destroy()` で一覧からも外れるようにした（同梱・自作どちらのプラグインも）。
- `getPlugin(name)` は、同じ名前のプラグインが2つ付いている時、後から付けた方を返すようにした（今までは最初の物）。

## [0.2.0] - 2026-12-26

1.0.0 に向けて、名前と形を揃えました。**古い名前は残していません**（壊す変更）。古いメソッド名を呼ぶとエラーになり、メッセージに新しい名前が出ます。

### 変更（壊す変更）
- 列のメソッドを `Column` に揃えた（行は前から `Row`）: `selectCol` → `selectColumn`・`insertCol` → `insertColumn`・`deleteCols` → `deleteColumns`・`setColWidth` → `setColumnWidth`・`freezeCols` → `freezeColumns`。
- 低レベルな名前を、何をするか分かる名前にした: `colCfg` → `getColumnDef`（列の定義。値は `getColumn`）・`colType` → `getColumnType`・`rectRange` → `getSelectedRange`・`toEdit` → `startEdit`。
- 行数・列数は `rowCount` / `columnCount`。`ROWS` / `COLS` は型から消した（内部の持ち物なので値は読めるが、予告なく変わる）。
- 飛び飛びの削除は配列を渡す形にした: `deleteRowsSet(rows)` → `deleteRows(rows)`・`deleteColsSet(cols)` → `deleteColumns(cols)`。
- 表全体の `cellClass` / `cellStyle`（引数 `(r, c, value, row, src)`）をなくし、新しい `columnDefaults` に移した。引数は列の `cellClass` と同じ `(value, { r, c, row, src })`。例 `cellClass: (r, c) => c === 0 ? 'lbl' : ''` → `columnDefaults: { cellClass: (v, { c }) => c === 0 ? 'lbl' : '' }`。古い書き方は作る時にエラーで移り先を出す（黙って色が消えないように）。
- `onStructureChange` / `onBeforeStructureChange` の `info.type` をメソッド名に合わせた: `'insertCol'` → `'insertColumn'`・`'deleteCols'` → `'deleteColumns'`。**これだけはエラーが出ない**（古い文字列と比べている所は当たらなくなるだけ）ので、探して直す。TypeScript なら型エラーで気づける。
- 変えていないもの: オプション名（`colWidths`・`colHeaders`・`frozenCols` など）＝他の表ライブラリでも見慣れた名前。

### 変更（同梱プラグイン・壊す変更）
- 表に入れるプラグインは、全部 `plugins: [TssX.plugin(opts)]` の形にそろえた（作った後なら `grid.usePlugin(TssX.plugin(opts))`）。古い付け方は呼ぶとエラーで移り先を出す（`plugins: [...]` に古い物を渡すと黙って何も起きないため）。
  - `plugins: [TssFormula]` → `plugins: [TssFormula.plugin()]`（`plugins: ['formula']` の名前での登録もやめた）
  - `TssFurigana({…})` / `TssRunningTotal({…})` / `TssTotals({…})` → `TssFurigana.plugin({…})` など
  - `TssComment(grid, {…})` → `TssComment.plugin({…})`。コントローラは `grid.getPlugin('comment')`（`usePlugin` の戻り値でも同じ）
  - 列に付ける部品（エディタ・`format` / `cellStyle` / `parse` の関数）は今までどおり `TssX(opts)`。表どうしをつなぐ物（`TssSum.attach`・`TssShared.create`・`TssSyncScroll.link`）も今までどおり。
- 名前をそろえた: TssFilter `clearAll()` → `clear()`・TssSum `detach()` → `destroy()`・TssSyncScroll `unlink()` → `destroy()`・TssAutocomplete の `max`（候補の件数）→ `limit`・TssComment のコントローラに `name: 'comment'`。古い名前はエラーで案内。
- TssCombo の選択肢は `{ value, label }`（ほかの部品と同じ形）。`{ code, label }` はエラーで案内（黙って label をコードにするとデータがずれるため）。選んだ結果の `code` と `codeField` はそのまま。
- 棒は `TssBar` 1つにまとめた: 列の `cellStyle` に乗せて数字の後ろに棒を敷く（`html:true` 不要・数字の形は列の `format`）。オプション `min`/`max`/`color`/`track`/`height`/`space`（数字の余白）/`align`。0.1.x の `TssBar`（`format` 用・`showValue`/`decimals`/`suffix`/`labelWidth`/`radius`）と `TssDataBar`（tss-heatmap.js）はエラーで案内。角の丸みは無くなった。
- ファイル名と中の名前をそろえた: `plugins/tss-running.js` → `plugins/tss-running-total.js`（`TssRunningTotal`）。コントローラの名前も `getPlugin('running')` → `getPlugin('runningTotal')`。`tss-heatmap.js` は `TssHeatmap` だけ。
- 型定義の無かった11本に型を付けた（tss-bar / calc / formula / furigana / heatmap / messages / running-total / shared / sparkline / syncscroll / totals）。

### 変更（CSS の名前・壊す変更）
クラス名と CSS 変数を全部 `tg-` / `--tg-` にそろえた（Bootstrap の `.nav` などがセルや編集欄に当たらないように）。**自分で書いた CSS で古い名前を狙っている所は、エラーは出ずに効かなくなる**ので、下の表で探して直す。

| 古い名前 | 新しい名前 |
|---|---|
| `td.sel`（選択中のセル） | `td.tg-sel` |
| `th.selhdr`（選択中の見出し） | `th.tg-selhdr` |
| `th.rowhead`（行見出し） | `th.tg-rowhead` |
| `th.corner`（左上の角） | `th.tg-corner` |
| `.tg-editor.nav` / `.tg-editor.edit` | `.tg-editor.tg-nav` / `.tg-editor.tg-edit` |
| `.tss-cal-*`・`.tss-dt-*`・`.tss-time*`・`.tss-ac-*`・`.tss-link` | `.tg-cal-*`・`.tg-dt-*`・`.tg-time*`・`.tg-ac-*`・`.tg-link` |
| 小窓の中の状態 `.active`・`.on`・`.hi`・`.danger`、並べ替えの `.asc`/`.desc` | `.tg-active`・`.tg-on`・`.tg-hi`・`.tg-danger`・`.tg-asc`/`.tg-desc` |
| `--cal-*`・`--dt-*`・`--time-*`・`--ac-*`・`--cmt-*` | `--tg-cal-*`・`--tg-dt-*`・`--tg-time-*`・`--tg-ac-*`・`--tg-cmt-*` |

- 見た目は変えていない（全サンプル68本のセル・見出しと、カレンダー・時刻・日時・コンボ・カスケードの小窓を、0.1.72 と1要素ずつ見比べて一致）。

### 追加
- `columnDefaults`: 全列の既定。列の設定と同じ形で書き、全部の列に効く（列に同じ設定があれば列が勝つ・`data`/`title`/`hidden` は効かない）。条件付き書式のほか `align`・`readOnly`・`validator` なども書ける。指定しない表は今までと同じ動き・同じ速さ。後から変える時は `setColumnDefaults(新しい既定)`（null で外す）。React / Vue のアダプタでは `columnDefaults` プロップを変えれば反映される。
- `selectColumn`・`setColumnWidth`・`setColumnChecked`・`getColumnDef`・`getColumnType` は、列番号のほか data キーでも指定できる。

### 修正（同梱プラグイン）
- TssCalendar / TssDatetime: 休日の `type`（`holidays` の `{ name, type }`）をそのままクラス名として HTML に入れていた。外から読んだ休日データに細工があると、日付のマスの属性を壊せた。クラス名に使える文字（英数字・`_`・`-`）だけを通すようにした。
- TssRunningTotal: `initial` を文字（`'10000'` など）で渡すと、累計が足し算でなく文字のつなぎになっていた（`'100'` に 5・7 で `10057`）。数として足すようにした。
- TssCalc: 2文字以上の `prefix`（`'calc:'` など）が効かなかった。`TssCalc.plugin({ columns })` で列番号を指定しても効かなかった（data キーだけだった）。元からある `parse` と合わせた時に、元の `parse` へセルの位置が渡っていなかった。
- TssFurigana: `source` / `target` を列番号の 0 で指定すると、黙って無視されていた。列番号でも指定できるようにした。
- TssShared: `create` の共通設定に書いた `onStructureChange` が呼ばれていなかった（`onAfterChange` は呼ばれていた）。
- TssSyncScroll: 外した（`destroy()`）後も、返したオブジェクトの `grids` に表が残っていた。

### 型定義（tssgrid.d.ts）
- `TssGrid` の「何でも受ける」型（`[k: string]: any`）を外した。メソッド名の書き間違いが型エラーになる。内部の物に触る時は `(grid as any)._xxx`。
  代わりに、よく使う物を型に書いた: `data`・`headers`・`root`・`wrap`・`table`・`editor`・`grid.onAfterChange = …` などの後からの代入・`TssGrid.registerPlugin`。
- 実際の動きと違っていた型を直した: `getAlignment` の戻り値（文字列でなく `{ h, v }`）・`addShortcut` の `handler`（`(e, { grid, context })` で呼ばれる）・`getColumns` の戻り値（列名をキーにしたオブジェクト）・`setAlignment` の値。
- `shortcuts`・`plugins` の型を付けた（`Shortcut`・`TssGridPlugin`）。列の `hidePickerOnReadOnly` を足した。
- 遅延ロード（`setRowCount`・`fillRows`・`onViewportChange`・`onSortFilterChange`・`dataComplete`）と `appendRows` に `@experimental`（1.x の間でも形を変えることがある）。API リファレンスでは【実験的】と出る。

### 文書
- 仮想スクロールの説明を今の動きに合わせた: 行ごとの高さは使える（0.1.71 から）・絞り込み（`filter`）とも一緒に使える。
- 条件付き書式の例: 行の色分けは `rowClass`、全部の列に効かせる規則は `columnDefaults` に。

### 下流の方へ
- 本体とプラグインと CSS は **0.2.0 どうしで揃えて**更新してください（同梱プラグインは新しい名前を使うので、古い本体では動きません。古いプラグインは新しい本体でエラーになります）。
- 自前のコードで直す所: 上の改名（呼ぶとエラーで分かる）・表全体の `cellClass` / `cellStyle`（作る時にエラーで分かる）・プラグインの付け方（エラーで分かる）・**エラーが出ないので検索して直す所**＝`info.type === 'insertCol' / 'deleteCols'` と、自分の CSS の古いクラス名・変数（上の表）。

## [0.1.72] - 2026-12-24

### 修正
- 隠した列（`hiddenColumns`・`hideColumn`）が一番右にあると、見えている一番右の列に右の罫線が残り、外枠と並んで右端だけ線が二重（太く）見えていた。右の罫線を消す CSS（`:last-child`）が、隠した幅0の列に当たっていた。見えている一番右の列のセル・見出し（グループ見出しも）にクラス `tg-lastvis` を付けて右の罫線を消す。列を隠す・出すと付け直す。隠した列が無い表・真ん中を隠した表・右端に削除列がある表の見た目は今までどおり。

## [0.1.71] - 2026-12-16

### 修正
- 仮想スクロール（`virtual`）の表で行の高さを変えると（行見出しの下端のドラッグ・`setRowHeight`・`rowHeights`）、その行より下で選択の枠・Ctrl+C の点線の枠・入力欄がずれていた（変えた分だけ下）。仮想スクロールが「全行が同じ高さ」として位置を出していた。行ごとの高さを積み上げて計算する（スクロールの範囲・`scrollToRow`・ドラッグで選ぶ行も）。全行が標準の高さの表は今までどおりの計算（10万行でスクロールの重さは変わらない）。

## [0.1.70] - 2026-12-16

### 追加
- Ctrl+A で全選択（Excel と同じ。セルを選んでいる時だけ＝入力中の Ctrl+A は今までどおり文字の全選択）。

### 修正
- `cursor: false`（選択枠を出さない表示専用の表）で、Shift+クリック・ドラッグ・見出しのクリックで選んだ範囲が、その時は見えずにスクロールした時だけ出ていた（スクロールの描き直しが表示専用の判定を通っていなかった）。表示専用の表では **2セル以上の範囲を見せる**（Excel と同じ操作感：見出しで列・行を丸ごと／左上の角・Ctrl+A で全選択／先に押したセルから Shift+クリック）。1セルを押しただけなら今までどおり何も出さない（カーソルの枠は出ない）。Ctrl+C でコピーされる所が見える。見出しを押すと選べるので、見出しのカーソルは指の形のまま（利用者の報告「押しても何も起きないのに指の形」は、押すと選べるようになって解消）。
- Ctrl+C の点線の枠が、列幅・行の高さを変えた後も元の位置に残っていた。コピーした範囲に付いていく（スクロール・表の描き直しの後も）。表示専用（`cursor: false`）の表では、選択が変わったら（セルを押す・矢印で動く）点線の枠を消す＝貼り付け先を選ぶ表ではないので Esc まで残さない。普通の表は今までどおり Excel と同じく Esc・入力まで残る。

## [0.1.69] - 2026-12-08

### 修正
- 絞り込み（TssFilter）の「値を選択」で、検索欄に文字を入れて（例: 2025）そのまま「適用」しても絞り込まれなかった。検索で隠れた値のチェックも数えて「全部チェック＝条件なし」になっていた。検索中は**見えている値のチェックだけ**で絞る（Excel と同じ）。検索欄で Enter でも適用。検索に合う値が無い時は欄を赤くして閉じない。
- 同じく「値を選択」で絞り込んだ文字の列を開き直すと、チェックが全部に戻って見えていた（0.1.63 で日付の単位を入れた時から）。選んだ値だけにチェックが付いた状態で開く。

## [0.1.68] - 2026-12-08

### 追加
- オプション `pickMoves`：プルダウン・部品（TssCascade・TssCombo・TssCalendar・TssTime の「決定」など、`commit` を呼ぶ部品の全部）の一覧を**クリックで選んだ時も** `enterMoves` の向きへ進む（既定 `false`＝今までどおりそのセルに残る）。Esc・外側を押して閉じた時は動かない。利用者の相談。

### 修正
- TssCascade で選んだあと、フォーカスが表から外れていた（小窓ごと消えて body に落ちる）＝カーソルが灰色になり、矢印キー・打鍵・コピペが効かなかった。部品の確定のあとは表へフォーカスを戻す。
- 一覧を開いたまま（プルダウン・TssCombo・TssCascade のセルをクリックした直後）の Ctrl+C・Ctrl+X が効かなかった（0.1.64/0.1.65 の Ctrl+V と同じ型＝キーが表の入力欄に来ない）。一覧を閉じてセルをコピー・切り取りする。
- TssCascade の一覧で Enter で決めた時も、ほかの部品と同じく `enterMoves`（Tab は `tabMoves`）の向きへ進む（今までは残っていた）。

## [0.1.67] - 2026-12-07

### 追加
- オプション `crosshair`：カーソルのある行と列に薄い背景（`true`＝行と列／`'row'`／`'col'`・既定 `false`）。長い表（勤怠・交通費の1か月分など）で今の行・列を見失わない用。キー・クリック・`setActive` のどれでも追従し、範囲選択中も active の行・列だけ。色は CSS 変数 `--tg-cross-row-bg` / `--tg-cross-col-bg`（既定はごく薄い青・テーマ時はアクセント色から）。`cellClass`・`rowClass`・読み取り専用・選択・検証NG の色より下に重ねる。縦の移動は `<tr>` 2つの付け替えだけ（500行で移動の重さは変わらない）。利用者の相談。

## [0.1.66] - 2026-12-07

### 追加
- カレンダー（TssCalendar）に `defaultView`：値が空のセルで開いた時に見せる所（値は入れない）。`'2015-07'`・`'2015-07-01'`・`'2015'`（`'2015/7'` も可）か、`(ctx) => 文字列` で行ごと。日・年月・年のどの単位でも効く。
- 時刻ピッカー（TssTime）にも `defaultView`：値が空のセルで開いた時、時・分のプルダウンをその時刻で開く（`'09:00'` か `(ctx) => 文字列`）。値は入れない＝触らずに外を押せば空のまま、「決定」ボタンはその時刻を採る、時か分を選べばそこから。

### 変更
- カレンダーを空のセルで開いた時、今日が `min` / `max` の外なら近い端（`min` か `max` の月）で開くようにした（今までは押せない今月が出ていた）。

## [0.1.65] - 2026-12-05

### 修正
- 0.1.64 の「選ぶ列をクリックした直後の Ctrl+V」が、Chrome（実機）ではまだ貼れなかったのを直した。Chrome は文字を打てない要素（`<select>`・ボタン）にフォーカスがある時、paste を `<select>` でなく body に送るため、`<select>` に付けた受け口が呼ばれていなかった。今は document で受けて、`<select>` が出ていてフォーカスを持つ時だけ表へ貼る。TssCombo・TssCascade は 0.1.64 から document で受けているので、フォーカスが小窓のボタン等にあっても貼れる。利用者の報告。

## [0.1.64] - 2026-12-05

### 追加
- 時刻ピッカー（TssTime）に **選べる範囲** `min` / `max`（`'HH:MM'`）。外の時・分は灰色で選べない（時を選ぶとその時で選べる分だけ・「現在」も範囲の端へ寄せる・`hour12` は午前／午後も）。TssCalendar の `min` / `max` と同じくピッカーの上だけ。
- 絞り込みの例（examples/filter-ui.html）に日付・時間の列を足した（単位の切り替え・範囲・`setValues(…, { level })`・`setRange` のボタン）。

### 修正
- 選ぶ列（`type:'dropdown'`）のセルをクリックした直後（一覧を開いて選ぶ前）に、**右クリックで表のメニューが出ない／Ctrl+V で貼れない** のを直した。クリックで重なる `<select>` がフォーカスを持ち、右クリックと貼り付けを受けて表まで届いていなかった。今は文字の列のセルと同じく、右クリック＝表のメニュー、Ctrl+V＝表へ貼り付け（何行でも・`pasteAutoGrow` も効く）。値は開く前のまま。利用者の報告。
- 同じ形で、ポップアップ型のカスタムエディタ（`TssCombo`・`TssCascade` など）を開いた直後の **Ctrl+V** も表へ貼るようにした（今までは何も起きなかった）。小窓の中の文字欄（「その他」の自由入力など）への貼り付けはそのまま。

## [0.1.63] - 2026-12-03

### 追加
- 絞り込み（TssFilter）の「値を選択」で、日付の列を **年／年月／年月日** でまとめて絞れる（切り替え式）。最初は列の `unit`（年月の列は 年／年月・年の列は切り替え無し）。一覧は古い順で、列の単位の時は列の `format` で見せる（今までは保存の形 `2026-01-15` のまま出ていた）。`setValues(列, 値, { level })` でも指定できる。利用者の相談。
- 絞り込みの「値を選択」で、時間の列（`type:'time'`）を **時／分／時分** でまとめて絞れる（9時台だけ・毎時0分だけ）。
- 絞り込みに **範囲** のモード（数・日付・時間の列）。〜以上・〜以下（片方だけ可）で、打った文字は表のセルと同じ読み方。日付は打った細かさで比べる（`2026/01`〜`2026/03`＝1月1日〜3月31日）。空のセルは外す。API は `setRange(列, { min, max })`。

### 変更
- 絞り込んでも、`minSpareRows` の末尾の空の入力行を残す（今までは条件に合わず消え、絞り込み中は新しい行を打てなかった）。打てば次の空の行が足され（外した時の並びでも最後）、打った行・`pasteAutoGrow` で貼って増えた行はその場では消さない（次に絞り込み直した時に条件で振り分け）。途中の空の行は今までどおり。利用者の相談。

## [0.1.62] - 2026-12-03

### 修正
- 読み取り専用のセル（列の `readOnly`・表全体の `readOnly`）とチェックのセルで、IME がオンのまま文字を打つと変換の候補が出て、打てる様に見えていた。パソコンでは、こうしたセルにいる間だけ、キーを受ける隠れた入力欄を readonly にする（打てるセルに移る・編集を始めると外す）。カーソル・範囲の選択・矢印の移動・Ctrl+C／Ctrl+X／Ctrl+V・チェックの Space は今までどおり。`onReadOnly` の知らせ（打とうとした）は、readonly の入力欄では文字が入らないので、印字できるキーの keydown で出す（今までの知らせと同じく1回）。タッチ端末は今までどおり `inputmode="none"`（キーボードを出さない）。利用者の報告。

## [0.1.61] - 2026-11-28

### 追加
- 列の `headerClass`＝その列の見出し（th）にクラスを付ける（利用者の相談: 必須の列の見出しに印を付けたい）。見出しの文字は変えない（CSV の見出し等に混ざらない）。印の見た目は使う側の CSS で（例 `.tss-required::after { content: ' *' }`）。

### 修正
- クリックで開く列（TssAutocomplete・TssCalendar など `inline` のエディタ）で、切り取り→貼り付け先をクリック→右クリック→貼り付けとすると、元のセルが消えなかった（コピーの動きになっていた）。利用者の報告。
  - クリックしただけでは切り取りの点線と切り取りを取り消さない（Excel と同じ）。打ち始めた時に取り消す。
  - クリックで開いて、まだ打っていない入力欄の右クリックは、ほかの列と同じ表のメニューを出す（今まではブラウザのメニューで、貼り付けが入力欄に入っていた）。打ち始めた後はブラウザのメニューのまま。
  - その状態でブラウザの貼り付け（Ctrl+V など）が来た時も、切り取りの途中なら表に貼る（元のセルが消える）。
- 切り取って貼った時、貼り付け先で受け付けられなかった値まで元のセルから消えていた（日付の列に `a` を貼る・読み取り専用の列に貼る・validator が断る等＝値が黙って消えた）。**貼れたセルの元だけ消す**。利用者の報告。同じ仕組みで次の2つも直った:
  - 重なる移動（A1:A2 を切り取って A2 に貼る）で、入れたばかりの値を消していた。
  - 切り取りの範囲に隠し列があると、コピーされない隠し列の値まで消していた。
  - `invalidMode: 'keep'` の表は合わない値も先に残る（赤）ので、元は今までどおり消える。

## [0.1.60] - 2026-11-27

### 追加
- **年月・年・年度の列（`type:'date'` の `unit`・`fiscalStart`）と、TssCalendar の月の一覧・年の一覧**（利用者の相談: 期間の開始・終了や取得年月の欄を、ほかの日付の欄と同じ見た目・操作に）。
  - `unit: 'month'`＝値 `'YYYY-MM'`（`2026/01`・`2026/1`・`202601`・`2026年1月` を受ける・日付を貼っても年月に）／`unit: 'year'`＝値 `'YYYY'`（`2026`・`2026年`・`2026年度`）。全角も可。既定 `'day'`＝今までどおり。
  - 表示は `format`（`'yyyy/mm'`・`'yyyy年m月'`・`'yyyy年度'`）。Ctrl+; は今月・今年。`editor`・`format` の無い年月の列は `<input type="month">`。
  - `fiscalStart`（1〜12）＝年度の始まりの月。年の列は Ctrl+; とカレンダーの「今年」が年度（4月始まりなら 2027年2月＝`2026`）、年月の列はカレンダーが「2026年度」の 4月〜3月で並ぶ。値の形は変わらない。年度は始まりの年で数える。
  - TssCalendar は列の `unit`・`fiscalStart` で開く（本体がエディタに渡す ctx に `unit`・`fiscalStart` を足した＝セルの読み方と食い違わない）。年月＝年の切り替え＋1〜12月（3列×4行＝1行が四半期）、年＝10年＋前後1年。`min`/`max` も年月・年で効く。表の外は `TssCalendar({ unit, fiscalStart }).openAt(...)`。
- 日付の列が `2026年1月15日` の様に年・月・日の字の入った形も受ける（`format: 'yyyy年m月d日'` の列を F2 で開いてそのまま確定しても通る）。

### 修正
- ブラウザ標準の部品を使う列で編集を始める時、文字カーソルを置く処理を文字の欄だけに絞った（`<input type="month">` では例外になるため）。

## [0.1.59] - 2026-11-27

### 追加
- **オプション `emptyRow`＝データが0件の時に空の行を出すか**（利用者の相談: 見るだけの一覧で、0件の時に中身の無い行が1行出て見た目が悪い）。既定 `true`＝今までどおり1行出す。`false`＝見出しだけにして行を出さない（`setData([])` で0件にした時も同じ・`getData()`/`getRows()` は `[]`）。`minRows`/`minSpareRows` を指定した時はそちらが効く（`false` でもその行数は出す）。0件から `setData`/`appendRows` で行が来れば普通に描く（オブジェクトを `appendRows` した時は隠しフィールドも持つ）。

### 修正
- **行が0件の表で Delete・Ctrl+C・見出しのクリックをすると例外が出た**（フィルタで全部隠れた時など・`emptyRow: false` で見つかった）。0件の時は選択の行の範囲を空として扱い、選択の枠は見出しの中に収め、フィル■は出さない。

## [0.1.58] - 2026-11-26

### 修正
- **表を `overflow: auto` の箱で包んだ画面で、右下のセルを選ぶと外側の箱にスクロールバーが出た**（0.1.56 から）。0.1.56 でフィル■と選択の丸を枠の外の層に移し、表の端では角の外へはみ出して描くようにしたが、その数 px のはみ出しを外側の箱が「中身が大きい」と数えていた。つまみの層に `contain: layout` を付け、はみ出しを見た目だけの扱いにした（■と丸の見た目・位置・はみ出した所を掴めるのは今までどおり）。

## [0.1.57] - 2026-11-25

### 追加
- **CSS 変数 `--tg-input-bg`＝入れる所（読み取り専用でないセル）の背景**（利用者の相談: 「クリーム色＝ここに入れる」を全部の表で揃えたい）。既定は未指定＝`--tg-cell-bg` で見た目は変わらない。テーマか `:root` に `--tg-input-bg: #fff3cd` の1行で効く。
  - セルの背景の指定を変数にしただけでセレクタは足していない＝選択中（`.sel`）・編集中・読み取り専用・検証 NG・`cellClass`/`rowClass`/`cellStyle` の色は今までどおりこれより優先。選んだセルは今の選択の色（白から作る青み）になる。
  - チェック・ラジオの列（行を選ぶ列）は既定で塗らない。列ごとに **`columns[c].inputBg`**（`false`＝塗らない／`true`＝チェックの列でも塗る）。
  - カーソルの無い表（`cursor: false`・見せるだけの表も）は塗らない（打てない表が「入れる所」に見えないように）。

### 修正
- **`flex` の列と `stretchH` を一緒に使った表で、`flex` の列が `maxWidth` に当たると右に余りが空いた**（利用者の相談: 置き場 380px に表 366px）。`flex` の列がある表では `stretchH` を見ていなかったため、余った幅を受け取る列が無かった。余りは `stretchH` に従って `flex` でない列に回す（`'last'`＝最後の見えている列・`'all'`＝均等）。置き場が狭くて `flex` の列が縮む時は今までどおり。

## [0.1.56] - 2026-11-24

### 追加
- **iPhone のキーボードの ＜ ＞ で、表の中の隣のセルへ動く**（利用者の相談）。入力中に ＞ で右のセル（行の終わりは次の行の頭）、＜ で左のセルへ動き、そのまま入力を続ける（キーボードは閉じない）。読み取り専用・チェック・プルダウンなど打てないセルは飛ばし、表の端ではその場に留まる。入力欄の前後に見えない番兵の入力欄を置き、＜ ＞ でそこへフォーカスが来たら隣のセルへ読み替える仕組み（外から Tab で入って来た時は動かない）。
- **`columns[c].touchSelect: false`**: スマホ・タブレットで、選んだセルが全部その列の時は選択の丸を出さない（丸のメニュー・フィル■も出ない）。勤怠表の計算した列のように、触ると邪魔な列向け。タップで選ぶ・長押しメニューはそのまま。ほかの列にまたがる選択では出す。PC には影響しない。読み取り専用で自動に隠すのではなく列ごとに選ぶ形にした（読み取り専用でも範囲で選んでコピーしたい列があるため）。
- **メニューにアイコン**（`contextMenuIcons`・既定 ON）。右クリックのメニューは左に 16px のアイコン、タッチの選択の丸のバーはアイコンを上・文字を下に積む（Excel のスマホ版と同じ・5項目で約 290px）。絵は自前の線画 SVG（色は文字色＝テーマに追従）で `TssGrid.MENU_ICONS` から差し替えられる。自分で足した項目にも `icon`（SVG の文字列か1文字）。`contextMenuIcons: false` で今までの文字だけ。

### 修正
- **スマホのキーボードの Enter を、いつも Enter として扱うように明示した**（入力欄に `enterkeyhint="enter"`）。Android の Chrome は、後ろに入力欄があると Enter を「次の入力欄へ（→）」に変えることがあり、iPhone の ＜ ＞ 用の番兵がその対象になり得るため。Enter は確定して `enterMoves` の向きへ動く（PC と同じ）。
- **スマホで読み取り専用のセル（勤怠表の日・曜など）をタップすると、キーボードが出た**。選んだだけのセルでも隠れた入力欄にフォーカスするため。読み取り専用・チェックのセルでは入力欄に `inputmode="none"` を付けてキーボードを出さないようにした（フォーカスは外さない＝iPad の外付けキーボードの矢印でセルを動ける）。打てるセルに移ると今までどおり出る（列の `inputMode` も効く）。
- **iPhone のキーボードの ＜ ＞ で、選べない表（`cursor: false`）の隠れた入力欄に止まった**（利用者の報告: 下に合計の表を置いた画面）。`cursor: false` の表は、隠れた入力欄を Tab の順から外し（`tabindex=-1`）、タッチでは編集していない間 `disabled` にした。PC ではクリックで選んでコピーするのは今までどおり。

### 変更
- **スマホ・タブレットの範囲選択の丸を、選択の四辺の真ん中（4つ）から、左上と右下の角（2つ）に変えた**（Excel のスマホ版と同じ）。四辺の丸は隣のセルの真ん中あたりに来て、普通に入力する時にタップを奪っていた。
  - 丸を引けば、反対の角を起点に範囲を伸縮する。`touchSelect: 'vertical'` は斜めに引いても行だけ、`'horizontal'` は列だけが伸びる。
  - **丸をタップした時・引いて離した時にメニュー**（切り取り・コピー・貼り付け・クリア・フィル）。Excel のスマホ版と同じく横一列のバーで（幅 320px 未満の画面は文字と余白を詰めて1行に収める）、選択の上に出す（入らなければ下）＝選択や丸に被せない。「フィル」を選ぶと右下の丸がフィル■に替わり、引けばフィル。引き終わる・ほかをタップすると丸に戻る。タッチではフィル■を普段は出さない（右下の角で丸と取り合っていた）。`touchSelect: false` の時は今までどおりフィル■を出す。
  - `touchSelectEdge`（表の端の丸を残すか隠すか）は角の丸にもそのまま効く。
- **フィル■と選択の丸を、スクロールする枠の外の層（`.tg-handles`）に移した**。表の端（最後の列・最後の行）でも■や丸を内側へ押し込まず、角の外へはみ出して描く（枠にスクロールバーは出ない）。PC のフィル■も同じ。スクロールして角が見えない所へ行った時・固定の部分の下に潜った時は隠す。
  - 業務 CSS で `.tg-wrap .tg-fillhandle` のように枠の中を前提に書いていた場合は、`.tssgrid .tg-fillhandle` に直してください。`.tssgrid` に `position: relative` が付く。

## [0.1.55] - 2026-11-23

### 修正
- **フィルタ（漏斗）で表示する行が0件になると、枠に縦スクロールバーが出た**（利用者の報告）。キー入力用の隠し入力欄が、1行目があった位置（見出しの下）に残っていた。0件の時は見出しの中に置くようにした。
- **0件の表で文字を打つと入力モードに入り、Enter でエラーになった**。行が無い時は編集に入らないようにした（`onReadOnly` も呼ばない）。

## [0.1.54] - 2026-11-22

### 追加
- **Ctrl+矢印でデータの端へ**（Excel と同じ・利用者の相談）。値のある塊の中なら塊の端、塊の端・空のセルからは次の値のあるセル、無ければ表の端（10万行の表でも Ctrl+↓ で最終行へ）。**Ctrl+Shift+矢印**で同じ行き先まで範囲を広げる。**Ctrl+Home / Ctrl+End**＝先頭のセル / 値のある最後の行×最後の列のセル。隠し列・`skipNav` の列は飛ばし、フィルタ中は見えている行だけ。編集中は今までどおり（入力欄の中のカーソル移動）。`addShortcut` で同じキーを登録すればそちらが優先。

### 修正
- **行番号が5桁（1万行）を越えると切れて読めた（「10000」が「1000」に見えた）**（利用者の相談）。`rowHeaderWidth` を指定しない時は、番号の桁に合わせて行番号の列を広げるようにした（4桁までは今までどおり 40px）。`appendRows`・`setRowCount`・行の挿入で後から桁が上がった時も追従する。幅は行番号のフォントで測る。`rowHeaderWidth` を指定した時はその幅のまま。合計の表（tss-sum）も追従し、`onColumnWidthsChange` も呼ぶ。

## [0.1.53] - 2026-11-22

### 修正
- **クリックで開くエディタ（`openOnClick` の inline＝同梱の TssCalendar / TssDatetime / TssTime / TssAutocomplete など）のセルで Excel の複数行を Ctrl+V すると、表に貼られず入力欄に1行につながって入った**（利用者の報告）。クリックで開いた直後でまだ1文字も打っていない時に、タブか改行を含む文字（複数セル）を貼ったら、編集を取り消して表へ貼るようにした。1セル分の文字（末尾の改行だけは1セル）・打ち始めた後・F2/キーで始めた編集は今までどおり入力欄へ。

## [0.1.52] - 2026-11-22

### 追加
- **`columns[c].skipNav`**: 矢印（←→）・Tab・Enter の左右の移動でその列を飛ばす（クリックでは選べる）。勤怠表の「日・曜」のような、左に固定した見出しの列向け（利用者の相談）。先が全部 `skipNav` の列なら動かない。`autoWrapRow` / `autoWrapCol` の折り返し先も飛ばす。Shift+矢印の範囲選択は今までどおり。
- **選んだ範囲が全部読み取り専用の時は、フィルハンドル（■）を出さない**（引いても書き込めないので紛らわしかった・利用者の相談）。

### 修正
- **固定列（frozenCols）の右隣の列へ ← で戻ると、その列が固定の列の下に隠れたままだった**（利用者の報告: スマホの表示で）。キー移動の横スクロールが、固定の列の下も「見えている」と数えて戻しきらなかった。行番号だけの表（固定列なし）でも行番号の幅ぶん、固定行（frozenRows）で ↑ で戻る時も同じだった。固定でないセルに、その時の固定の幅・高さぶんの余白（scroll-margin）を付けて直した。

## [0.1.51] - 2026-11-21

### 追加
- **列の設定 `allowChars`＝打てる文字を絞る**（利用者の相談）。`{ allowChars:/[0-9]/ }` で、編集中は合わない文字を入れない（日本語入力は確定した時に落とす）・貼り付け・`setValue` も落とす。`validator` はそのまま効く。全角は1文字ずつ見る（そのまま合えば残す → 半角にして合えば半角で → 合わなければ落とす＝カナの列の「ー」は化けない）。正規表現の `g` は気にしなくてよい・関数 `(ch) => boolean` も可。
- **`TssGrid.allowCharsFilter(列の定義, text)`**：表の外の欄（スマホのカード・ダイアログ）で同じ規則を使う。セルの編集・貼り付け・`setValue` も中でこれを通る（規則は1か所）。
- **列の設定 `inputMode`**：セルの編集欄の `inputmode`（`'numeric'` でスマホに数字のキーボード）。
- **checkbox 列の `radio: true`＝1行しか選べない一覧をラジオに**（`{ data:'pick', type:'checkbox', radio:true }`）。丸いラジオで描き、見出しの全選択・右クリックの「すべてチェック」は出さない。行に入れるとほかの行は外れる（クリック・Space・貼り付け・`setValue` のどれでも・Undo 一発で戻る）。入っている行をもう一度押しても外れない。外すのは `setValue(r, c, '')` か `setColumnChecked(c, false)`。フィルタで隠れている行のチェックも外れる。

## [0.1.50] - 2026-11-20

### 追加（色のテーマ）
- **色を3段に整理**: ① 元の色（背景・文字・罫線・ヘッダ・アクセントなど十数色）→ ② 作る色（選択中・hover・アイコン・読み取り専用の灰色・小窓）→ ③ 部品。テーマが決めるのは ① だけで、② は ① から自動で作る（`color-mix`）。② も1つずつ上書きできる（書いたものが勝つ）。
- **同梱テーマ** `themes/tss-theme-{light,navy,black,green,wine,dark}.css`。`<html data-tg-theme="navy">`（ページ全体）か、表を置く要素・`new TssGrid(el, { theme: 'navy' })`（その表だけ）。ファイルは ① の色を数行書いただけ＝コピーして自社のテーマに。
- **`TssGrid.setTheme(名前 | 色 | null)`（ページ全体）と `grid.setTheme(…)`・`options.theme`（その表だけ）**。色は `{ headerBg, accent, … }`（CSS 変数の `--tg-` を取って camelCase）。文字色（headerFg / fg / accentFg）を省くと背景の明るさから白か黒を選ぶ。知らない名前は警告・型 `TssTheme` で型エラー。
- **表の外に開く小窓も同じ色**（tss-calendar / time / datetime / cascade / combo / autocomplete / filter / comment）。小窓は body の直下に出るので、開いた欄の色・テーマを写す。表ごとにテーマが違ってもその表の色。

### 追加（tss-filter）
- **列定義 `filterSplit`＝1つのセルに複数の値がある列**（「Java, Python, Vue」）。利用者の相談。`{ data:'skills', filterSplit:',' }` で「値を選択」の一覧が分けた値（Java／Python／Vue …）を重複なしで並べ、チェックした値のどれかを含む行を残す（OR）。部分一致・前方一致は今までどおりセルの文字全体に対して。文字列・正規表現で分ける（分けた値の前後の空白は取る＝「Java,Python」「Java, Python」どちらも同じ値）か、`(値, 行) => 配列` の関数。値が1つも無い行は「(空白)」。`initial` / `setValues` も同じ意味（どれかを含む）。

### 改善
- コアと同梱プラグインの CSS に直書きしていた色を変数へ（コア約50か所・プラグイン約130か所）。プラグインごとに別々だった変数（`--cal-*` `--time-*` `--dt-*` `--ac-*` `--cmt-*`）は残したまま、テーマの時は共通の色を見る。
- 濃いヘッダでも、並べ替えの ▲▼・フィルタの漏斗・行移動のつまみ・選択中ヘッダの文字が読める（テーマの時はヘッダの文字色から作る）。
- **選択中ヘッダ・ヘッダの文字色の自動は、実際のコントラスト比で選ぶ**（濃紺で 4.5:1 取れればそのまま＝既定は不変、取れなければ白・黒の読みやすいほう）。従来は明るさ 0.55 を境に白/濃紺の2択で、中間の色（グレー・くすんだ青など）では読みにくかった。同梱テーマはすべて選択中ヘッダ・行番号とも 5.3:1 以上（実測）。テーマを切り替えた時は表示中の表も描き直す。

### 修正
- **テーマの色が、後から読み込まれた tssgrid.css に負けていた**（0.1.50-rc.2 で利用者が報告。画面ごとに tssgrid.css を import する作りで `setTheme({ selhdrBg })` が効かない／テーマのファイルを tssgrid.css より先に読むとテーマ全体が効かない）。どちらも詳細度 0 で読み込み順で決まっていた。色の変数を CSS の層（`@layer tssgrid-base, tssgrid-auto, tssgrid-theme, tssgrid-set`）に入れ、読み込み順に関係なく後ろの層が勝つように。業務側の層に入れていない CSS はどの層よりも勝つ（従来の「書いたものが勝つ」を順番に関係なく）。
- **テーマを付けると、右端の削除列（🗑・rowDelete）が見えにくかった**（0.1.50-rc.3 で利用者が報告）。列の地が行番号と同じ濃いヘッダ色になり、🗑（絵文字＝色を変えられない）が埋もれていた。テーマの時は行の側の淡い色に（見出しのセルはヘッダ色のまま）。変数 `--tg-rowdel-bg`（テーマ無しは今までどおり行番号の色）。
- **コメント（tss-comment）の印があるプルダウンのセルで、▾ がずれて印が欠けていた**。印と ▾（📅 等のアイコン・複数行の印も）がセルの同じ描画場所（::after）を取り合っていた＝印を ::before に移した。
- コメントのある**固定列のセル**が横スクロールで固定から外れていた（コメントの CSS の `position: relative` が固定列の `sticky` を上書き）。
- tss-filter の `initial` で**列を番号で書くと効かなかった**（`{ 1: [...] }` のキーは文字列 `'1'` で届き、列が見つからなかった）。

### アップデート時の注意
- **テーマを付けない時の見た目は、並べ替えの ▲▼・フィルタの漏斗を除いて変わらない**（例のページ58本を前後で撮って画素を比べた）。
- **並べ替えの ▲▼・フィルタの漏斗を濃くした**（既定でも）。色を「その見出しの文字色を薄めた色」にしたので、選択中の見出し（青地・白文字）の上でも見える。非選択の時のコントラストは既定で 2.2→4.8（漏斗 1.6→4.8）、選択中の見出しの上で 1.8→3.5（漏斗 1.4→3.5）。点灯中の ▲▼ は従来どおりアクセント色、テーマの時はヘッダの文字色（テーマで色を決めればその色）。フィルタのボタンの hover が白の固定（濃いヘッダ前提）だったのも、見出しの文字色に。前の色に戻すなら `.tssgrid { --tg-sort-dim:#9aa6b4; --tg-filter-ico:#b9bfcc; }`。
- ① の変数の置き場所を `.tssgrid` から `:root` に移した（表の外の小窓に届くように）。どの変数も詳細度 0（`:where`）にしたので、業務側の `.tssgrid { --tg-… }` は今までどおり、むしろ読み込み順に関係なく勝つ。`body { --tg-accent: … }` のように表の外側で書いた変数が、今までは効かなかったのが効くようになる。
- 業務 CSS で `--tg-selhdr-fg` を書いても、今までは JS が背景の明るさから決めた色で上書きしていた。書いた時はそれを使うように直した（書かない時の自動は従来どおり）。

## [0.1.49] - 2026-11-19

### 追加（表の外で同じ部品を使う＝スマホのカード入力など）
- **TssCascade・TssCombo に `openAt(要素, 今の値 または { value, code }, onPick, onCancel?)`**：一覧の列に渡すのと同じ部品を、表の外の欄から開ける。選ぶと `onPick({ value, code, other })`。今の選択の所にカーソル・「その他」は前に打った文字を入れて開くのも一覧と同じ。
- **TssCascade の `layout`**：`'auto'`（既定）＝スマホ（指で操作する幅 600px 未満）は**1枚の中で段を入れ替える**表示（枝を押すと次の段・上の「‹ 有給」で戻る・行を高くして押しやすく）、ほかは従来どおり右へ横に開く。`'flyout'` / `'drill'` で固定。
- TssCalendar / TssTime / TssDatetime の `openAt` に `onCancel`（4つ目・省略可）。

### 改善（小窓の置き場所: tss-calendar / time / datetime / cascade / combo / autocomplete）
- **スクロールに付いていく**。従来は開いた瞬間に1回置くだけで、開いたままページや表をスクロールすると、小窓がその場に残って欄から離れていた。表の中ではセルに付いていき、単体（`openAt`）では欄が画面から外れたら閉じる（`onCancel`）。
- **スマホのキーボードを避ける**。見えている範囲（`visualViewport`）に収める＝キーボードの裏に開かない。単体で開く時は、ほかの文字欄のカーソルを外してキーボードを閉じる。
- **上にも下にも入らない時は広いほうへ**。プルダウン類（cascade / combo）はその高さに縮めて中をスクロール＝欄に重ならない（従来は画面の上端に寄せて欄に重なっていた）。
- 中身が変わって大きさが変わった時（月送り・候補の絞り込み等）も置き直す。
- スマホで「その他」の入力欄の文字を 16px に（iPhone は 16px 未満の欄に触れると画面を拡大してしまう）。

### 修正
- **TssCalendar / TssTime / TssDatetime を `openAt`（表の外）で開くと、外を押しても閉じなかった**（0.1.1 で表の中の直打ち `inline` を既定にした時から）。直打ちの時は外側の扱いを表に任せる作りで、表の外から開いた時も任せたままになっていた。表の外では自分で外側を見る：カレンダーは閉じて `onCancel`、時刻・日時は従来の設計どおり外を押すと今の値で確定（`onPick`）。

### アップデート時の注意
- **スマホでは TssCascade が1枚の表示になる**（既定 `layout:'auto'`）。従来の横に開く表示のままにしたい時は `layout: 'flyout'`。iPad（幅 600px 以上）とPCは変わらない。
- 単体で開いた小窓（`openAt`）は、欄が画面から外れると閉じるようになった（`onCancel` が呼ばれる）。

## [0.1.48] - 2026-11-19

### 追加
- **変更の追跡 `trackChanges: true`**：保存していない直しに印（セル左上の三角・行の左端の線）を付け、`isDirty()` / `getChangedRows()`（更新・追加・削除を別々に）/ `getChanges()` で取り出し、`commitChanges()`（一部の行だけも可）で印を消す・`revertChanges()` で元に戻す。最後に保存した時の値と比べる方式＝Undo・同じ値に戻した・`codeField` 等の別経路の書き込みも正しく扱う。行に付くので並べ替え・行の移動・絞り込みでもずれない。計算列は `columns[c].trackChanges: false` で除外。既定は無効。
  - 重さ（自社調べ・10列）: 控えは変えた行の分だけ・印は背景の模様で描く。全行に貼り付けて全部が「変えた」でも、貼り付けは 1万行（全部描く）1.19→1.23秒・仮想スクロール 1万行 11→21ms／10万行 93→140ms。`getChangedRows()` は 10万行全部変えて 0.2秒、`isDirty()` はほぼ0。
  - **`setData(rows, { original })`**：まだ保存していない直しを持ったまま入れ直す（日の切り替え等）。`original[i]` が `rows[i]` の元の値・`null` は足した行。元に戻す履歴に積まず `onAfterChange` も呼ばない（`setCells` で書き戻すと Ctrl+Z で直しが消える）。同梱プラグイン（tss-filter / tss-formula / tss-running / tss-totals）の `setData` の包みも2つ目の引数を渡すように。

### 修正
- **大量に貼り付けた後の Ctrl+Z / やり直しが極端に遅かった**（1万行×10列で約100秒）。貼り付けは最後に1回だけ描くのに、元に戻す・やり直すは1セルずつ描き直していた。大きな変更は最後に1回だけ描く（同条件で約1.2秒・仮想スクロールなら 0.01秒）。

### 改善（tss-cascade）
- **「その他」で打った文字を入れて入力欄を開く**。従来はもう一度「その他…」を選ぶと入力欄が空で、少し直したいだけでも全部打ち直しだった。`codeField` を使う形では、コードが開いた「その他」自身の `value` と同じ時だけ入れる（枝ごとの「その他」を取り違えない）。`codeField` を使わない形では、値がふつうの選択肢のどれでもない時に「その他」の文字とみなす。
- 一覧の「その他…」に、前に打った文字を薄く添える（例「その他…（通院）」）。
- **開いた時に、今の選択の所までたどってカーソルを置く**（例 有給 ▸ その他 が光った状態で開く）。従来は毎回いちばん上から。

### アップデート時の注意（見え方・動きが変わる点）
- `trackChanges` は既定で無効＝付けない画面は何も変わらない。
- 大きな変更（200セル以上かつ全行数の1/10以上）の Ctrl+Z / やり直しは、最後に表を1回描き直す（値・選択は同じ）。
- 自前のプラグインで `grid.setData` を包んでいる場合は、2つ目の引数も渡す（`function (rows, opts) { prev(rows, opts); … }`）。渡さないと `original` が届かない。

## [0.1.47] - 2026-11-18

### 追加
- **列に `formatEmpty: true`**：セルが空でも関数 `format` を呼ぶ。値を持たず行から計算して見せる列（金額＝数量×単価 など）向け。既定は従来どおり空はそのまま空（`'¥' + v` が空の行に `¥0` を出さない）。これまでは `html: true` を付けて回避するしかなかった。
- **列に `flex`・`minWidth`・`maxWidth`**：決めた列で表の幅を吸収する（置き場の幅に合わせて伸び縮み・最小に達したら横スクロール・置き場の幅が変わると自動で配り直す）。`stretchH` は伸ばすだけ・配る先は最後の列か全部の列だけだった。`minWidth`/`maxWidth` はドラッグ・自動調整・`setColWidth` でも効く。
- **`onColumnWidthsChange(widths)` と `getColumnWidths()`**：実際に描く列幅（`stretchH`/`flex` の配分込み）が変わった時に知らせる／今の幅を返す。
- **誤りを外から付ける `setInvalid` / `clearInvalid` / `validateAll`**：保存を押した時のチェック（触っていないセルも）やサーバーから返った誤りを、赤＋ホバーの理由で出す。行に紐づくので並べ替え・行の移動でも同じセルに付いたまま、描き直しても消えず、そのセルを打ち直すと消える。`invalidMode` に依らない。これまでは `keep` で打って確定したセルにしか出せず、`cellClass` と `title` の付け直しで回避するしかなかった。
- **型の定義を同梱**：`tss-sum`・`tss-merge`・`tss-toggle`・`tss-sort`・`tss-filter`（`package.json` の `exports` に `types`）。TypeScript から import しても「型が分からない」にならない。

### 改善（tss-sum）
- **明細の行ヘッダの表示・幅（`rowHeaderLabel`・`rowHeaderWidth`）も写す**。従来は `rowHeaders` だけで、明細が `rowHeaderWidth: 24` だと合計の数字が 16px 右にずれ、`rowHeaderLabel: false` でも合計側に行番号が出ていた。
- 明細に右端の🗑列（`rowDelete`）があれば、合計の表にも同じ幅の空き列を足して右端までそろえる。
- **`opts.TssMerge` で TssMerge を渡せる**（`opts.TssGrid` と同じ形）。import（Vite など）で使うと `window.TssMerge` が無く、ラベルが横につながらなかった。
- **合計の表は既定で選択の枠を出さない**（`cursor: false`・灰色にもしない）。`cursor: true` で従来どおり。
- **明細の列幅が後から変わっても追いかける**（ドラッグ・`setColWidth`・置き場の幅・`flex`・列の表示切替）。写すのは実際に描かれている幅＝明細が `stretchH` の時に最初からずれていたのも直った。明細で隠した列は合計でも隠す。
- **明細が横にスクロールすると合計の表も一緒に動く**（合計側にスクロールバーは出さない）。
- **データの差し替え（`setData`）でも再計算**。Vue の `:data`・React の `data` を差し替えると合計が古いままだった。
- **行の移動（`onAfterRowMove`）でも再計算**。空の行が途中に動く等、中身が変わる場合があった。`detach()` で元に戻す。

### 改善（React アダプタ）
- **親の `useEffect` で `ref.current` に grid が入っている**ように（表をブラウザでの描画前に作る＝layout effect・SSR では従来どおり何もしない）。従来は親の最初の `useEffect` では `null` で、`TssSum.attach(ref.current, …)` のような「付けたら終わり」の処理が書けなかった。

### 改善（tss-running）
- **行の移動でも累計を引き直す**。従来は「`onAfterRowMove` で `recompute()` を呼ぶこと」としていた。

### 修正
- **行の移動を Undo した時に `onAfterRowMove` が呼ばれていなかった**（Redo では呼ばれていた）。Undo で戻した後、合計・累計・並び順の保存が古いままになっていた。Undo では `(移動後の先頭, 元の先頭, 行数)` で呼ぶ。
- `stretchH` で配った後に置き場が狭くなっても、配った幅が残ったままだったのを、元の幅へ戻すように。固定列（`frozenCols`）の位置も配った後の幅で合わせる。
- **表を縦に並べると間に数 px の隙間が出る**のを解消（`.tg-wrap` に `vertical-align: top`＝inline-block の下に付く文字のベースライン余白）。明細＋合計（tss-sum）の組み合わせでほぼ必ず出ていた。

### アップデート時の注意（見え方・動きが変わる点）
- **tss-sum の合計の表は選択の枠を出さなくなる**（押しても緑の枠が出ない）。前の見た目にしたい時は `cursor: true`。
- tss-sum の合計の表の行ヘッダは、明細の `rowHeaderWidth`・`rowHeaderLabel` に合わせる（明細に合わせて自前で書き換えていたコードは不要）。
- 表の外枠（`.tg-wrap`）が `vertical-align: top` に。文字と同じ行に表を並べている画面では、表の縦の位置が文字の上端にそろう。
- **`onAfterRowMove` が Undo でも呼ばれる**。行の並びを保存している処理は、Undo の後も保存し直すようになる（引数は `(移動後の先頭, 元の先頭, 行数)`）。
- React: 表を作るのが描画前（layout effect）に。親の `useEffect` でも `ref.current` が使える。

## [0.1.46] - 2026-11-18

### 追加／改善（スマホ・タブレットの指操作）
- **表の端の選択ハンドル（丸）の出し分け `touchSelectEdge`**：`'keep'`（既定）＝端でも残す（端側から縮められる）／`'hide'`＝表の端に接した丸を隠す。実行時は `setTouchSelect(v, edge)`。
- どちらの設定でも、**端かつその向きが1マス幅の丸は常に隠す**（伸ばすも縮めるも出来ない丸）。1行だけの表では天地、1列だけの表では左右の丸が自動で消える。
- 引いている最中の丸は端に着いても消さず、指を離した時点で出し分けをやり直す。

### 追加
- **`headerWrap`**：長い見出しを列幅で折り返す（ヘッダ行が伸び、固定行もそれに合わせて下がる）。
- **`getRows({ typed: true })`**（`getRow` / `getAllRows` も）：number 列を数値（空欄は null・`'1,200'` も 1200）、checkbox 列を true/false にして取り出す。既定は従来どおり文字列。
- **`columns[c].type` の書き間違い（`'numeric'` など）をコンソールで警告**（使える型の一覧と「もしかして」を表示・動作は従来どおり text 扱い）。
- 例 `examples/data-io.html`（データの取り出しと流し込み：全行/選択行/絞り込み中も全部・数値で取り出す・件数・入れ替え/追記/空にする）。
- **列の表示切替を data キーでも**：`hideColumn` / `showColumn` / `toggleColumn` / `isColumnHidden` と `hiddenColumns` に `'tel'` のような data キーを渡せる（従来の列番号も可）。
- **列定義に `hidden: true`**（`hiddenColumns` の列定義版＝並べ替えても追従）。`setColumns` で差し替えた時も各列の `hidden` を反映。
- **読み取り専用セルで打った・F2・ダブルクリック・チェックをトグルした時も `onReadOnly` を呼ぶ**（`source:'edit'`・打鍵は打った文字を `value` に）。従来は貼り付け/Delete/フィルだけで、打っても無反応＝「🔒 変更できません」を出す手段がなかった。値は変わらない・クリックで選んだだけでは呼ばない。
- **見せるだけの表（`cursor:false`＋`readOnly:true`）は読み取り専用の灰色を付けない**（普通の色で読みやすく）。列/セル単位のロックは従来どおり灰色。`cellClass`/`cellStyle` の色付けはそのまま効く。
- `setActive(r, c)` の列も data キーで指定可（`setActive(2, 'qty')`）。
- 例 `examples/select-control.html`（表示専用と選択の制御：選択枠なしの表・一部だけ編集させない・選べるセルを絞る・ボタンから入力を始める）。
- 例 `examples/columns-visibility.html`（列の表示切り替え：チェックで出し入れ・最初から隠す・右クリックで隠す・表示を覚える）。
- 例 `examples/rows.html`（行の追加・削除と制限：ボタンで追加/削除・削除前の確認・上限/下限・利用者には禁止・末尾に常に空行）。
- 例 `examples/column-size.html`（列幅と表のサイズ：内容に合わせる・余白を埋める・高さ・行の高さ・見出しの折り返し）。

### 改善（React / Vue アダプタ・TypeScript）
- **React / Vue アダプタが TssGrid のオプションを全部渡すように**。従来は決め打ちの15種だけを渡し、型では書けるのに `readOnly` / `maxRows` / `hiddenColumns`（Vue）などが**黙って無視**されていた。Vue は `:max-rows` も `:maxRows` も可・`@after-change` で on* を受ける。
- **後から変えて効くプロップを追加**：`columns`（`setColumns`）・`readOnly`（`setReadOnly`）。`data` は従来どおり。列→データの順で反映。
- **on* コールバックは常に最新の関数を呼ぶ**（React のインライン関数が古い state を掴む問題を解消）。React StrictMode の二重実行では余計な `setData` を呼ばない（元に戻す履歴が消えない）。
- **TypeScript**：`TssGridOptions` から任意キーの受け皿を外し、**オプション名の書き間違いを型エラーに**（本体が読む全オプションを宣言。足りなかった `touchPicker` / `flashInvalid` / `hidePickerOnReadOnly` / `navSkipReadOnly` / `onAfterRowMove` / `onFilter` を追加）。列定義（`ColumnDef`）はプラグインが設定を足すため従来どおり拡張可。
- よくある書き間違いのオプション名（`rowHeight`→`defaultRowHeight`・`readonly`→`readOnly` など）を**実行時にコンソールで警告**。

### 修正
- **`rowHeight` は本体に無いオプションで、サンプル17本・サイトのデモ・旧アダプタが書いていたのに効いていなかった**（正しくは `defaultRowHeight`）。見た目は既定 28px のままにするため、サンプルからは削除。
- `tss-sum` の `rowHeight` 指定が合計行に効いていなかった（内部で本体に無い名前を渡していた）。
- d.ts の列定義で `touchPicker` が二重宣言になっており、`skipLibCheck:false` の TypeScript でエラーになっていた（0.1.45）。
- 読み取り専用のチェックボックス列で、**セルの真ん中（チェック）をクリックしてもセルを選べなかった**（無効なチェックがクリックを受け止めていた）。
- `setColumns` で列定義を差し替えた後も、**古い列番号の隠し状態が残っていた**（範囲外の番号を捨て、新しい定義の `hidden` を反映。全列が隠れる時は1列見せる）。
- 飛び飛びの行/列削除（`deleteRowsSet`／`deleteColsSet`・右クリック「N 行を削除」）で **`onBeforeStructureChange` が行（列）の数だけ呼ばれていた**のを、まとめて1回に（info に `rows`/`cols` と `count`）。確認ダイアログが何度も出る・途中で中止すると一部だけ消える、が起きなくなる。
- `stretchH:'all'`／`'last'` と隠し列（`hiddenColumns`／`hideColumn`）を併用すると、**隠した列が空の列として現れていた**のを修正（隠し列は配分の対象外に）。
- `autoColumnSize: 240` のように**数値（上限px）を渡しても上限が効いていなかった**。
- `rowHeights` を `{ 行番号: px }` のオブジェクトで渡すと**エラーで表が作られなかった**（配列は従来どおり）。

### アップデート時の注意（見え方・型チェックが変わる点）
- タッチ端末：**先頭行・最終行・端の列の1マス選択では、伸ばすも縮めるも出来ない丸が出なくなる**（例: 先頭行の1マスでは上の丸が消える）。
- `cursor:false`＋`readOnly:true` の表は、**灰色ではなく普通の色**で表示される。
- TypeScript：**`TssGridOptions` に無い名前のオプションは型エラー**になる（本体はもともと読んでいない＝効いていなかった指定）。`rowHeight` は `defaultRowHeight` へ。

## [0.1.45] - 2026-11-17

### 追加／改善（スマホ・タブレットの指操作）
- **フィルハンドル■を指でドラッグ**できるように（上下左右・自社調べで Android Chrome / iPad Safari 実機確認）。当たり判定は指サイズに拡大（見た目は 8px のまま）・ドラッグ中はページスクロールを止める・端に寄せると自動スクロール。
- **範囲選択ハンドル（選択枠の四辺の丸）**を追加。天地の丸＝縦、左右の丸＝横、斜めに引けば矩形。**掴んだ辺だけが動き、もう一方の軸の幅は保持**（横に広げてから縦を伸ばしても横幅が残る）。固定行/列（見出し）の下に潜った丸は隠す。
  - **オプション `touchSelect`**（`'both'` 既定／`'vertical'`／`'horizontal'`／`false`）・実行時 **`setTouchSelect(v)`**。PC（マウス）には出ない。
  - ドロップダウンをタップで開いた状態でも丸は出る（引けば値を変えずに閉じて範囲選択へ）。
- **タッチのドロップダウンは表が出す一覧で開く**（新オプション **`touchPicker`**: `'list'` 既定／`'native'`）。iPad Safari の純正ピッカーは「開いたまま別セルをタップすると、そのタップが閉じるだけに使われる」「タップ直後でないと開けない」「キーボードの出入りで閉じる/ずれる」ため、タップ1回で安定して開かなかった（自社調べ・iPadOS 18.7）。自前の一覧は指で押しやすい行高・現在値に ✓・開いたまま別セルのタップでそのまま次が開く・同じセルの再タップで閉じる。`columns[c].touchPicker` で列単位に上書き可。PC（マウス）は従来どおり純正の `<select>`。
- **オプション `touchDropdown`**（`'tap'` 既定／`'secondTap'`）: タッチでのドロップダウンの開き方。`'secondTap'` は1回目のタップで選択だけ（丸ハンドルで範囲選択できる・キーボードも出ない）、同じセルの2回目で開く（スマホ版 Excel 流）。`columns[c].touchDropdown` で列単位に上書き可。PC は常に1回で開く。
- **長押しメニュー**: セル・列見出し・隅・開いたドロップダウン上の長押しで右クリックメニュー。**iOS Safari は長押しで contextmenu を出さない**ため自前の長押し判定（指が動いた＝スクロール・2本指は取り消し／Android のネイティブメニューとは先着1回で二重にならない）。メニュー表示時はソフトキーボードを下ろす（次のタップで再び入力可）。
- **行番号の指操作**: タップ＝行選択／縦ドラッグ＝行移動／下端ドラッグ＝行高さ／**長押しして離す＝行メニュー**（長押し後にそのまま引けばメニューを出さずに行移動）。
- タッチでは**行/列見出しのタップで入力欄にフォーカスしない**（＝ソフトキーボードが出ない）。セルのタップは従来どおり入力可。
- iOS Safari で表の長押しに**文字選択・コピーの吹き出しが出ない**ように（`-webkit-user-select` / `-webkit-touch-callout`。編集中の入力欄は従来どおり選択可）。
- タッチでは**貼り付けたらコピーの点線枠を消す**（Esc が無いため。PC は従来どおり Esc/編集開始まで残す）。
- **同梱プラグインのポップアップ**（cascade / combo / autocomplete / calendar / datetime / time / comment / filter）が iPad で**外側をタップしても閉じない**ことがあったのを修正（外側判定を `mousedown` → `pointerdown`。iOS は押せない場所では `mousedown` を出さない）。
- 純正ピッカー（`touchPicker:'native'`）で値を選んだ後に**ソフトキーボードが出ない**ように（選択後に文字入力欄へフォーカスを戻していた）。指の素早い2回タップがダブルクリック扱いでドロップダウンを開き直さないように。
- メニューは外側を**タッチ**しても閉じる（行番号やハンドル等 touchstart を止める要素に触れた時に閉じなかった）。

## [0.1.44] - 2026-11-13

### 追加（tss-filter に初期選択の口）
- **`tss-filter` プラグインに「最初に選んでおく値」を外から渡す口を追加**。これまで選択値（active）は内側に閉じていて、外から触れるのは `clearAll()` だけだったため、**最初から絞った状態で開く**ことができなかった。
  - **生成時 `TssFilter.plugin({ columns:['status'], initial:{ status:['承認待ち','取消依頼'] } })`** — 最初から「値を選択」モードで絞った状態で開く。
  - **実行時 `grid.getPlugin('filter').setValues(列, [値,...])`** — あとから条件を差し込む。`setValues(列, null)` でその列を解除。
  - 挙動は**手で「値を選択」したのと完全に同じ扱い**（完全一致・他列とは AND・漏斗マークも「絞り込み中」に点灯・ポップアップを開くと渡した値にチェック済で手で足し引き可）。列は **data キー or index** で指定。**データに無い値を渡してもエラーにしない（無視）**。`clearAll()` は全解除（初期に戻すのではない）。
  - **`setData` で行を入れ替えても条件は残り、新しい行に効く**（`setData` はコア仕様でフィルタを落とすため、プラグインが直後に現条件を再適用）。承認・差戻しのたびに一覧を読み直す用途（利用者の相談）向け。

## [0.1.43] - 2026-11-13

### 修正／改善（貼り付けを Excel 準拠に）
- **コピーしたブロックの「繰り返し貼り付け」を Excel と同じ挙動に**（0.1.41 の敷き詰めを一般化）。選択範囲の**縦・横をそれぞれ独立に判定**し、選択がブロックの整数倍（かつ以上）の辺は**その倍数だけ繰り返し**、足りない辺は**1回＝ブロックの形を保ったまま隣へはみ出す**。
  - 例) `1×2`[a,b] を**縦4×1列**へ貼ると各行 `a b`（隣列へはみ出す）。`2×2` を**縦4×1列**へ貼ると `2×2` を縦に2回。`2×2` を**2列×4行**へ貼ると従来どおりタイル。
  - これまでは「縦横とも整数倍」でなければ繰り返さず、ブロックを1回だけアンカー貼付していた（縦1列選択では1行目にしか入らなかった）。
  - **表の端ではみ出した分（右の列／下の行）はロスト（クリップ）**。例外は出さない。単一セル選択・どちらの辺も整数倍でない選択は従来どおり（ブロックを1回アンカー貼付＝オートグロー/範囲超過も従来処理）。繰り返し貼付も1回の undo で戻る。

## [0.1.42] - 2026-11-10

### 修正／追加
- **読取専用セルのピッカー▾ の既定を「出す」に統一（標準化）＋消すオプションを追加**。
  - これまで、読取専用セルの ▾ を消す CSS（`td.tg-readonly.tg-haspicker::after { display:none }`）が、▾ 描画側 `td.tg-haspicker[data-ico="▾"]::after`（`[data-ico]` のぶん詳細度が高く後ろにある）に**読み込み順で負けて効かず**、読取専用セルにも ▾ が出ていた（読み取り専用のセルなど）。この打ち消し CSS を**削除**し、「読取専用でも淡色（グレー）のまま ▾/アイコンは出す（＝『押せない』は色で、『選ぶ欄』の情報は ▾ で残す）」を正式な標準挙動にした。
  - **オプション `hidePickerOnReadOnly`（表全体）／`columns[c].hidePickerOnReadOnly`（列単位）**で、読取専用セルの ▾/アイコンを**消せる**（`ellipsis` と同じ形）。消す CSS は ▾ 描画ルール（詳細度 0,4,2）より**強い複合セレクタ（0,5,2）**で当てるので、**読み込み順に依存せず**（vite でも本番の結合ビルドでも）確実に効く。`[data-ico="▾"]` でも 📅 等でも同様。
  - ネイティブ `dropdown`（`type:'dropdown'`）の読取専用 ▾ は従来どおり非表示（挙動不変）。

## [0.1.41] - 2026-11-10

### 追加／修正
- **コピーしたブロックを選択範囲へ「敷き詰め」貼り付け**（Excel/Sheets と同じ）。1行3列など 1セルを超えるブロックをコピーし、各辺がブロックの整数倍になる広い範囲を選んで貼ると、パターンを繰り返して範囲いっぱいに埋める。これまでは **1×1 コピー→範囲塗り（全セルへ同値）** だけが対応し、1×N を複数行／N×1 を複数列／N×M をタイル状に敷き詰めることができなかった（アンカー1箇所に1回貼るだけだった）。整数倍でない選択・単一セル選択は従来どおり（アンカー起点に1回貼り付け）。

## [0.1.40] - 2026-11-09

### 修正
- **`display:none` の中でビルドした表の見出し高さが 0 のまま直らない不具合**。非表示だと `offsetHeight` が 0 を返すため、ヘッダ高キャッシュ `_theadH`・ネストヘッダの段積み・固定行(`frozenRows`)の sticky-top が 0 で固まり、タブ/アコーディオンで後から表示しても崩れたままだった。表示されて実寸が得られた時（既存の ResizeObserver → `_reflow`）に**ヘッダ高を測り直し、値が変わった時だけ依存レイアウトを貼り直して自己修復**する `_remeasureHead()` を追加（レスポンシブなヘッダ高変化にも効く）。手動の再描画呼び出しは不要。

## [0.1.39] - 2026-11-08

### 修正
- **TssAutocomplete の候補ボックスがページスクロールでズレる不具合**。ポップアップは `getBoundingClientRect()`（ビューポート基準）の座標で位置決めしているのに CSS が `position: absolute`（＝ページ基準で解釈）だったため、下へスクロールするほど候補ボックスが上へずれていた。`position: fixed` に修正（他ピッカー tss-calendar / tss-time / tss-datetime / tss-combo / tss-cascade は元から `fixed`＝これで同挙動に揃う）。CSS 1行のみ・JS 変更なし。利用側で `.tss-ac { position: fixed }` を上書きしていた場合、その回避策は不要。

## [0.1.38] - 2026-11-06

### 追加
- **`selectOnEdit`（編集開始で中身を全選択＝打てば丸ごと置き換わる）**。クリック/F2 で編集を始めた時に共有 input を `select()`。**時刻/日付ピッカー（tss-time / tss-calendar / tss-datetime）は既定 ON**（値が入ったセルをクリックしてそのまま打てば置換）。列単位 `columns[c].selectOnEdit: true|false` でも指定でき、任意の列や個別の上書きに使える。
- **`flashInvalid`（不正値を弾いて巻き戻した時にセルを短く点滅して知らせる・コア／既定 ON）**。確定時の検証で弾かれた（＝元の値へ巻き戻した）セルに短い赤パルス（`.tg-reject` 0.5s、`prefers-reduced-motion` 配慮）。従来 "revert" は無言で戻っていた穴を埋める（他グリッド同様「弾いたら知らせる」）。既存の `onInvalid(rejections, source)` コールバックはそのまま発火。`flashInvalid: false` で無効化。

## [0.1.37] - 2026-11-06

### 追加（公式フレームワークアダプタ）
- **React / Vue 3 の薄い公式アダプタを追加**（`@threestarsoftware/tssgrid/react`・`@threestarsoftware/tssgrid/vue`）。競合（`ag-grid-react` / `@handsontable/react`）と同じ「コアはフレームワーク非依存のまま・薄いコンポーネントがライフサイクルと props を橋渡し」の形。**コアは無依存を維持**＝`react` / `vue` は **peerDependency（任意・`peerDependenciesMeta.optional`）**、アダプタは `React.createElement` / `Vue.h` で手書き＝**ビルド不要（UMD）**。
  - グリッドは**アンコントロールド**：マウントで生成・アンマウントで `destroy()`、**cell を React/Vue で描かない**（高速）。値は **ref で公開した grid 本体（命令API）** ＋ `onAfterChange` 等のコールバック。`data` プロップは参照が変わった時だけ `setData`（毎レンダー新配列を渡すとリセット＝頻繁な更新は命令APIで）。
  - React: `<TssGridReact columns={..} data={..} onAfterChange={..} ref={ref} />`、`ref.current` が grid 本体。StrictMode 二重マウント安全（`destroy` 冪等）、SSR/Next 安全（構築は `useEffect`＝クライアント専用）。
  - Vue: `<TssGridVue :columns :data :options="{ onAfterChange }" ref="g" />`、`g.grid()` が grid 本体。
  - `columns/data/plugins/options` と全 `on*` コールバックをそのまま透過。型（`.d.ts`）付き。例 `examples/react.html` / `examples/vue.html`（CDN UMD のノービルドデモ）。

## [0.1.36] - 2026-11-06

inline ピッカー3兄弟（**tss-time / tss-calendar / tss-datetime**）に共通して潜んでいた「ポップアップの `<select>` が使えない／確定がピッカー内部の値を書き戻す／編集中の表示が食い違う」を一掃。土台としてコアに2つの affordance を追加。

### 修正（コア）
- **inline エディタの補助ポップアップ（`<select>` 等 focus を奪う要素を含む）へフォーカスが移っても編集を閉じない**ようにした。従来は共有 input が blur した瞬間に確定＋ポップアップ破棄だったため、**時/分/年/月のプルダウンを開こうとクリックすると閉じてしまい選べなかった**。inline ctx に `setPopup(el)` を追加し、`blur` の `relatedTarget` が登録ポップアップ内なら編集継続。
- **カスタム `editor` を付けた date/time 列はネイティブ `<input type="date|time">` を重ねない**ようにした（`_nativeInputType` が `cfg.editor` を見る）。従来は `picker:false` を書き忘れるとネイティブ入力が裏に残り、**ブラウザのロケールで `09:00 AM` のように AM/PM 表示が出てセル表示（24h）と食い違っていた**。`picker:false` が無くてもカスタムエディタが入力/表示を一貫して握る。

### 修正（プラグイン）
- **`tss-time`**: inline で**打鍵後にポップアップの［決定］/Enter を押すと、select が持つ元の値を書き戻して打鍵が消えていた**のを修正（inline は共有 input を確定・select を触ったら input へミラー＋フォーカスを input へ戻す）。`hour12` 列で **AM/PM を切り替えると編集中だけ 24h 表記（`06:30`）がちらついた**のも、ミラーを 12h 表示形（`6:30 AM`・parser も受ける）にして解消。上記コア修正と合わせ、**時/分のプルダウンが選べる**ように。
- **`tss-calendar`**: **年/月のプルダウンを押すとポップアップが閉じて選べなかった**のを修正（`setPopup` 登録＋選択後に共有 input へフォーカスを戻す）。値の確定（日クリック）・打鍵追従（`onInput`）は従来どおり。
- **`tss-datetime`**: 同じく**年/月/時/分のプルダウンが選べなかった**のに加え、**打鍵がピッカーに反映されない／ピッカー操作が共有 input に出ない／`<select>` 変更後にクリックアウトすると表示文字列がそのまま生保存されて保存値が壊れる**（`YYYY-MM-DDTHH:MM` にならない）という問題を一括修正。**`TssDatetime.parse`（表示形→保存形。`format` の逆）を新設**し、列に `parse` が無ければ自動付与＝打鍵追従も確定（blur/Enter/決定）の round-trip も成立。ピッカー操作は表示形で共有 input にミラー＋フォーカスを戻す。保存値は常に `YYYY-MM-DDTHH:MM`。

## [0.1.35] - 2026-11-06

### 追加（プラグイン）
- **`tss-sort`（見出しクリックで並べ替えUI）を追加**。`tss-filter` と同じ形のプラグインで、各リーフ見出しに **▲▼** を出し、押すたび **昇順 ▲ → 降順 ▼ → 元の順（`clearSort`）** を1列で循環。中身はコアの `sortBy` / `clearSort` を呼ぶだけ（多段は従来どおり `sortByCols` を直接）。`onHeaderClick` / `onHeaderRender` を**連鎖**（既存指定を保ちつつ上乗せ）。`columns`（対象列限定・既定=全リーフ列）／`initial:{col,dir}`（初期の並び）／`iconOnly`（▲▼ の所だけで並べ替え・本体クリックは純粋に列選択）。**本体クリックの列選択は従来どおり**活き、**空行（`minSpareRows`）はコア仕様どおり常に最下部**。`tss-filter` と併用しても ▲▼（ソート）と漏斗（フィルタ）は並ぶだけで**ぶつからない**。API: `getPlugin('sort').getState()`／`.sortBy(col,dir)`／`.clear()`。例 `examples/sort-plugin.html`。従来の手組み例（`examples/sort.html`・`multisort.html`・`sort-filter.html`）はそのまま有効。

### 修正（プラグイン）
- **`tss-toggle` が関数の `readOnly` を見ていなかった不具合を修正**。列の `readOnly` が関数（`(val,{r})=>boolean`）だと、読取専用のセルでもセグメントを押せて値が変わってしまっていた（`cfg.readOnly === true` だけを見ていたため）。本体と同じ **`_isReadOnly(r, c)`** で判定するようにし、**関数 `readOnly`・セル単位RO・結合の従属・`grid.readOnly`** をすべて尊重。利用者の所で「直せないときはプラグインを付けない」でしのいでいた回避が不要に。

## [0.1.34] - 2026-11-05

### 改善（プラグイン）
- **`tss-toggle` を 2択から N択（3つ以上）へ拡張**。これまで内部で選択肢を2つに切り詰めていた（`slice(0,2)`）のを撤廃し、`columns: { ans: ['未回答','出席','欠席'] }` のように **3つ以上の択一**を「並んだセグメント＝ラジオ的に全選択肢が常に見える」形で置けるようにした。クリック確定（`setValue`＝検証・Undo を通る）・許可値以外の validator 拒否・アクティブセルで **Space は次の値へ循環**（2択なら従来どおり反対側）は据え置き。値は dropdown 同様 **value を保存**。**短いラベルなら dropdown と同程度の幅**で収まり、タップ数は「開く→選ぶ」の 2 から **1** に。用途: 出欠（未回答/出席/欠席）・優先度（高/中/低）など少数の短い択一。選択肢が多い／ラベルが長い／列幅が狭い場合は従来どおり `type:'dropdown'` が省スペース。例 `examples/toggle.html` に出欠3択パネルを追加。**後方互換**（2択の既存指定・`TssToggle.format()` 直指定は不変）。

## [0.1.33] - 2026-11-05

### 追加
- **`ellipsis`（溢れた文字を … で省略＋ホバーで全文）を追加**（コア・`wordWrap` の兄弟）。既定は従来どおり `overflow:hidden` で切るだけ（… は出ない）。`ellipsis:true`（グリッド全体）／`columns[c].ellipsis:true`（列単位）で**末尾を省略記号**にし、**溢れているセルだけホバーで全文を `title`**（ネイティブツールチップ）表示。溢れているセルだけ初回ホバーで1回測るので軽い（未使用なら即 return＝ゼロコスト）。**見え方だけ**＝値・コピー・編集は全文のまま（コピーは表示文字でなく元の値）。折り返し（`wordWrap`）と同時なら折り返しが優先。例 `examples/ellipsis.html`。

### 修正
- **`html:true` 列の編集がフォーマット後の生HTMLになる不具合を修正**（コア）— 編集開始値を作る `_editText` が、date/number 以外では `_displayValue`（format 適用後）を返しており、`html:true`＋`format` 列だと `<a>`/`<span>` の**生HTML**が編集欄に入って崩れていた（その後タグのままリンク化して二重に崩れる）。**`html:true` 列は「生の値」を編集する**ように修正（表示の装飾＝format と、編集対象＝値、を分離）。html でない format 列は従来どおり表示形を編集（回帰なし）。

### 改善（プラグイン）
- **`tss-hyperlink` に「モードB（値＝文字だけ・URLはシステムが付与）」を追加** — 従来は値 `"表示\|URL"` に URL を埋める必要があった（モードA）。`url` オプション（文字列 or `(value,ctx,row)=>string`）を渡すと、**値は表示テキストだけ**になり URL・装飾をシステム側で付与できる（入力・コピー・編集は文字だけ／Tabulator の `link` フォーマッタ同様）。安全な URL を返せば `<a>`、`null`/`''`/不正なら `<span>`（href 無し＝**SPA クリックをホストが拾う**用）、`false` で素テキスト。`className` は関数化（行ごとに出し分け）、`attrs`（`data-*`/`aria-*`/`title`/`id`/`role` のみ・値はエスケープ・`null` は出さない）で `data-id` 等を安全に付与。本文は常に自動エスケープ＝手書き format の XSS 罠を回避。**`safeUrl` がサイト内相対パス（`/path`・`./`・`../`・`#`・`?`）をそのまま許可**（SPA ルーティング用）、**プロトコル相対 `//host` は拒否**（不意の外部遷移回避）。`TssHyperlink()`（値＝"text\|url"）は**完全後方互換**。

## [0.1.32] - 2026-11-03

### 改善（プラグイン）
- **`tss-cascade`（多段プルダウン）にセル右端の目印 `▾` を追加** — 他のポップアップ型エディタ（`tss-combo`/`tss-autocomplete` は `▾`、`tss-calendar` は `📅`）は EditorDef の `icon` を既定で返していたが、`tss-cascade` だけ返しておらず**選ぶ列だと見た目で分からなかった**。`icon`（既定 `'▾'`／`''` で消す）を追加（`tss-combo` と同じ形）。印を押しても従来どおり多段メニューが開く（`openOnClick`）。描画はコア共通経路（`ed.icon`→`data-ico`＋`tg-haspicker`）＝**コア無改変**。型 `tss-cascade.d.ts` に `icon?: string`。

## [0.1.31] - 2026-10-29

### 改善（プラグイン）
- **`tss-comment` を実機タッチ対応** — これまで吹き出しは**ホバー（`mouseover`）**だけで、スマホ等のタッチ端末では合成 hover 任せ＝不安定だった。**タッチのときはタップで吹き出しをトグル**するよう分岐（同じセル再タップ・コメント外タップで閉じる）。マウスは従来どおりホバー（`pointerdown` の `pointerType` で判定）。desktop の挙動は不変。

## [0.1.30] - 2026-10-28

### 追加（プラグイン）
- **`tss-comment`（セルの注釈・Excel のコメント/メモ風）を追加** — コメントのあるセルは**右上に赤い三角**、**ホバーで吹き出し**、**右クリック or Shift+F2 で挿入・編集・削除**（編集中 Ctrl+Enter 保存／Esc 取消）。**他プラグインと干渉しない設計**＝セルのフック（`cellClass`/`cellStyle`/`editor`/`format`）を一切奪わず、コメント済みの `<td>` に自前でクラスを足すだけ（再描画追従は `MutationObserver`）。条件付き書式・heatmap・cascade/calendar 等と**同じセルで共存**できる。キーは `rowId(row)`（既定は行index／`row.detailId` 等を返せば**ソート/フィルタ/再読込に追従**）＋列 `data` キーで持ち、r/c ではズレない。永続化は持たず `onCommentChange({id,dataKey,text,action})` で通知するだけ（保存はホストへ委譲）。`contextMenu` に `cmt.menuItems()` を混ぜる／`readOnly` で閲覧専用。例 `examples/comment.html`。

## [0.1.29] - 2026-10-25

### 追加（プラグイン）
- **`tss-calendar` に範囲選択 `range` を追加** — 連続した日（休暇申請の開始〜終了など）を**1回の編集で**選べる。`range:true` で有効、`range:(ctx)=>boolean` で**行ごとにON/OFF**（半休の行は範囲を選ばせない等）。未指定は単日＝**従来動作**。1クリック目＝開始・2クリック目＝終了（**開始より前なら入替・同じ日を2回で単日確定**）、間の日に色が付く。1クリック目だけで閉じたら（Esc／外クリック）**値は変えない**。確定値は既定で `2026/10/13～2026/10/16`（**単日は ISO `2026-10-13`＝範囲なしの単日と同じ形**で保存値が混ざらない／区切りは `rangeSeparator`・既定 '～'／`rangeValue(startISO,endISO)` で完全差替可・**同日も呼ばれる**）。**入力中のセルに範囲ツールチップ**を出し、`rangeTooltip(startISO,endISO)` で文面を差し替え可能（休日を除いた日数などを外から足す口）。**休日スキップは利用側**＝カレンダーは範囲を返すだけ。範囲列は `type:'date'` を付けない素の列にする（範囲文字列を日付パーサに通さないため）。例 `examples/calendar-range.html`。
- **`tss-calendar` 範囲に「範囲で選ぶ」トグルを追加** — `range` が有効な行のカレンダー上部にトグル（チェックボックス）を出し、**OFF＝従来の単日**（1クリック確定・値 ISO・ツールチップ無し）／**ON＝範囲**（2クリック・間の色・ツールチップ）を編集中に切替可能。休暇申請はほとんどが1日なので**既定 OFF**（1クリックで決まる）。初期状態は `rangeDefault`（`true`／`(ctx)=>boolean`・既定 `false`）で、**どちらでもセル値が既に範囲なら ON で開く**。`range:(ctx)=>false` の行はトグルを出さない。文言は `rangeToggleLabel`（既定 `'範囲で選ぶ'`）。

## [0.1.28] - 2026-10-20

### 追加（プラグイン）
- **`tss-hyperlink`（セル内ハイパーリンク・安全URL）を追加** — 値を**クリックで開くリンク**にする `format` ヘルパ。値は「表示テキスト｜URL」または URL 単体。`columns[c].html:true` ＋ `format: TssHyperlink()` で使う。**URL は利用者データになり得る＝XSS を最初から潰す設計**：`http`/`https`/`mailto`/`tel` のみ許可（`javascript:`/`data:`/`vbscript:` 等は**リンクにせず素のテキスト**に落とす）、スキーム無しは `https://` 補完、表示テキスト・`href` は必ずエスケープ、`target=_blank` に `rel="noopener noreferrer"`。`TssHyperlink.safeUrl(u)` 単体でも利用可。例 `examples/hyperlink.html`（攻撃例含む）。
- **`tss-cascade` に「その他」自由入力を追加** — 多段（フライアウト）プルダウンの葉に `other:true` を付けると、選んだとき**入力欄に切替**＝自由入力できる（IME 合成ガード・確定/戻る付き）。**`codeField` 指定時**は、値セル＝普通の葉は「大 / 中 / 小」のパス・その他は打った文字／`codeField` セル＝その葉（その他ノード）の `value`。**「その他」が枝ごとにあっても（有給▸その他／午前休▸その他）コードで親が区別できる**（勤怠区分など）。`codeField` 省略時は従来どおり葉の `value` を値セルに保存＝**後方互換**。`separator`/`otherPlaceholder` オプション追加。例 `examples/cascade-other.html`。

### ドキュメント
- **sparkline の `fill` オプションを明記**（`fill` 指定＝面グラフ／無し＝折れ線）。新規実装ではなく既存オプションの周知（`examples/sparkline.html` は既に使用）。

## [0.1.27] - 2026-10-14

### セキュリティ修正
- **`rowClass` / `cellClass` の戻り値がエスケープされず `class` 属性に差し込まれる XSS を修正**（コア）— `rowClass` が返すクラス名が `<tr class="...">` に生で入っており（`data-rcls` は esc 済みだが class 側は未処理）、利用者データ（行の値／`src`）由来のクラス名に `"` を含めると属性を差し込める（`onmouseover` 等＝XSS）。`cellClass`→`class`／`classList.add` も同型。**`_cellClasses`/`_rowClassStr` が返すクラストークンを「安全なクラス名（空白や `" ' < > &` を含まない）」だけに絞る**ように修正（class 属性・`classList.add` の両経路に有効。Tailwind 風の `/` `:` `.` や Unicode クラスは保持）。あわせて **`TssGrid.esc` が `"` `'` も escape** するように（従来 `& < >` のみ）＝`data-rcls`/`data-ccls`/`title` 等 esc 済み属性の `"` 抜けも根から解消。正規のクラスでは挙動不変。

## [0.1.26] - 2026-10-14

### 追加
- **公開APIの棚卸し＝実務ギャップを一括で公開＋型付け**（コア・TS/Vue 利用向け）。
  - **`setColumns(columns, headers?)`**：実行時に列定義を差し替え（Vue の `:columns` 変更等）。object モードは元レコード(`_src`)から再展開、配列モードは行を新 COLS に詰める。
  - **`setReadOnly(flag)`**：グリッド全体の読み取り専用を実行時に切替（`:readonly`）。
  - **`getSelection()`** / **`rectRange()`**：現在の選択範囲を取得。
  - **`setCells(cells)`**：`[{r,c,value}]`（c は index か data キー）を **1 undo でまとめ書き込み**（値コピー→再計算等の batch 書き込み）。
  - **状態プロパティを `.d.ts` に宣言**：`name`/`active`/`extent`/`virtual`/`readOnly`（readonly。`ROWS`/`COLS`/`dataComplete` は既存）。
  - **`colCfg`/`colType`/`setColumnChecked`/`toEdit`/`pasteGrid` を `.d.ts` に宣言**（元から public だが未宣言だったものを TS で型付きに）。
  - examples `invoice`/`quote` の低レベル書き込みを `setCells` に移行。挙動は不変。

### 追加（サンプル）
- **遅延ロード例に「列に無い `src` 項目で行を色付け」を追加**（`examples/lazy-load.html`）— `rowClass:(r,row,src)=>src.retired?…` で退職者行を赤く＝v0.1.25 修正（`data:[]` 遅延ロードでも src が届く）の動く例。

## [0.1.25] - 2026-10-13

### 修正
- **`data: []` 始まりの遅延ロードで `rowClass` / `cellClass` の `src`（元レコード）が空になる不具合を修正**（コア）— `data: []` + `virtual` + `setRowCount` + `fillRows(オブジェクト)` の遅延ロードで、`_src` が未作成のため `fillRows` が src を保持せず、`rowClass`/`cellClass` の `src` が `undefined` になり**列に無いフィールド（例: `hidden`）を見られなかった**（`_ingest` は `data` 先頭がオブジェクトの時だけ `_src` を作るため `data: []` だと `null` のまま）。**`fillRows` にオブジェクトが来て `_src` が無ければ `ROWS` 長で作成（＋object モード化）**、**`setRowCount` は `_src` があるとき行数変更に長さを追従**するように。これで `data: []` → `setRowCount` → `fillRows` の遅延ロードでも、元レコードを見た行/セルの色付けが効く。型は従来どおり（`rowClass`/`cellClass` の `src` は `any`・`setRowCount`/`fillRows`/`onViewportChange` も宣言済み）。

## [0.1.24] - 2026-10-08

### 追加
- **遅延ロード（`setRowCount` / `fillRows` / `onViewportChange`）のサンプルを追加** — `examples/lazy-load.html`。AG Grid の Infinite Row Model 相当＝**10万件を一度に取らず、仮想スクロールで見える範囲だけ取得**する型を動く例に。①`setRowCount(total)` で確保（未取得は「読込中」表示）→ ②`onViewportChange(start,end)` で要る範囲を受け → ③`fillRows(start, rows)` で流し込む。ブロック単位取得（取得済み/取得中はスキップ）＋サーバ呼び出しログで「可視ぶんだけ取得」を可視化。README のページネーション節からリンク。コア変更なし。

## [0.1.23] - 2026-10-08

### 追加
- **`TssGrid.zen2han(s)` / `TssGrid.esc(s)` を公開 static として型定義（`.d.ts`）に追加**（コア）— 全角→半角ユーティリティ（内部名 `_zen2han` を公開名 `zen2han` にリネーム）と HTML エスケープ `esc` を、**TypeScript から型付きで呼べる**ように宣言。`number`/`date`/`time` の組込 parse で使うほか、**カスタム `parse`/`format` から `TssGrid.zen2han(v)` を再利用**できる（例: 和暦・年月日の自前パーサの前処理で全角も吸収）。挙動は不変。

## [0.1.22] - 2026-10-07

### 追加
- **`renderCell(r, cOrKey)` を公開**（コア）— セル1つだけ表示を描き直す（テキスト/HTML・条件付き書式〔cellClass/cellStyle/rowClass〕・無効表示を最新データで）。全体 `redraw()` より軽い。`format` が外部状態に依存する／セル内ボタンの状態を更新した等で「このセルだけ」描き直したい時に。`c` は列 index か data キー、範囲外 `r`・未解決 key・窓外/非表示は安全に no-op。**TypeScript の型定義（`.d.ts`）にも追加**。
- **`date` / `time` 列が IME ON の全角入力を受理**（コア）— 従来は半角しか受け付けず弾いていた全角の日付/時刻（`２０２６／０１／０５`・`９：３０` 等）を、**半角化して受理**するように（`number` 列と同じく `_zen2han` を通す。全角スラッシュ `／`・全角コロン `：` も対応）。全角の日付/時刻は元々不正なので常に正規化＝受理が広がるだけ（半角は従来どおり・実在しない日付/時刻は引き続き拒否）。
- **ページネーション（サーバ側ページング）のサンプルを追加** — `examples/pagination.html`。ページネーションはサーバ API 形に依存するため**本体は「渡された1ページ分を描く」だけ**に徹する方針を、モックサーバ `fetchPage(offset,limit)→{rows,total}` ＋ `grid.setData(rows)` ＋ グリッド外の前/次/ページサイズ/「N件中 M〜」で提示。README に「ページネーション（サーバ側ページング）」節も追加。

## [0.1.21] - 2026-10-06

### 修正
- **チェックボックス列のヘッダ全選択が、read-only 行のせいで「選べる行は全部 ON なのに − になる」のを修正**（コア）— v0.1.20 で全選択の無効判定（`_columnAllReadOnly`）は read-only 行を除外したが、**状態判定（`_columnCheckState`＝✓/−/☐）は read-only 行を total に数えたまま**だった。全選択（`setColumnChecked`）は read-only をスキップするので、状態判定も**「操作できる行（非空かつ非 read-only）」だけで数える**よう統一。選べる行が全部 ON なら **✓**（押せば全部外れる）。あわせて**全 read-only 列では右クリックメニュー「すべてチェック/外す」を出さない**（no-op なので・ヘッダ無効と整合）。これでチェックボックス×read-only の全経路（状態判定／無効判定／全選択書込／body トグル／コンテキストメニュー）が「操作できる集合」で揃った。

## [0.1.20] - 2026-10-06

### 修正
- **チェックボックス列が全部 read-only の時、ヘッダの全選択チェックが ✓↔− で不安定・押しても無反応だったのを修正**（コア）— ヘッダ状態を非空セルの checked/total だけで決めて read-only を無視していたため、全 read-only でもデータ次第で ✓（全ON）↔ −（一部ON）に切り替わり、しかも全選択は read-only をスキップするのでクリックしても無反応だった。**非空セルが1つ以上ありその全部が read-only の列は、ヘッダを無効化（押せない）＋ −（indeterminate）で安定表示**に。部分 read-only（操作できるセルが残る）・編集可の列は従来どおり（正確な状態＋トグル可）。
- **read-only のピッカー列（カレンダー等のカスタムエディタ）/ドロップダウン列で、文字位置が編集可行とズレる不具合を修正**（コア・CSS）— read-only セルはアイコン（📅/▾）を消すと同時に `padding-right` を 20px/18px→6px に戻していたため、その14px分だけ文字がズレ、中央寄せ列では read-only 行と編集可行で位置が食い違っていた。ズレの原因はアイコン（`::after` は絶対配置の重ね描画＝文字レイアウトに無関係）ではなく padding だったので、**アイコンは従来どおり出さないまま、`padding`（場所）だけ編集可行と同じに保つ**ことで文字位置を揃えた。`tg-haspicker`／`tg-dropdown` 両方。

## [0.1.19] - 2026-10-06

### 修正
- **`Ctrl+;`（今日）/ `Ctrl+:`（現在時刻）が、カレンダー等のピッカーを開いた編集中だと効かず、キーがブラウザ既定（環境により拡大など）に素通りしていたのを修正**（コア）— 従来は nav モードでしか処理していなかったため、date/time 列やカレンダー（`tss-calendar` 等のカスタムエディタ）の**ピッカーを開いている編集中**に押すとハンドラを素通りしていた。編集中でも **date/time/カスタムエディタ列なら横取り**し、`preventDefault`（ブラウザ既定への抜けを防止）→ピッカーを閉じて今日/現在時刻を挿入するように。テキスト（自由入力）編集中は横取りしない（打鍵・IME を壊さない）。**JIS で時刻は `Ctrl+:`**（`:` 専用キー）を使用（`Ctrl+Shift+;` は JIS では `+`＝ブラウザ拡大）。ON/OFF は従来どおり `dateShortcuts`。

## [0.1.18] - 2026-10-05

### 修正
- **見出し無しのチェックボックス列で、ヘッダの全選択チェックが中央からずれる不具合を修正**（コア・CSS/JS）— ヘッダの `.tg-head-cb` は見出し文字との間隔用に `margin-right:4px` を持つため、**見出しが無い（`title` 未設定/`''`）単独チェックの時はその4pxで列中央から左にずれ**、本体セル（`margin:0 auto` で中央）と縦に揃わなかった（v0.1.17 でヘッダ空が一般化して露出）。見出し文字が無い時は `tg-head-cb-solo` を付与し `display:block; margin:0 auto` で**本体と同じ中央寄せ**に。見出し有りは従来どおりインライン＋4px間隔。

## [0.1.17] - 2026-10-05

### 修正
- **チェックボックス列のヘッダに `data` 名（'checked' 等）が出てしまう不具合を修正**（コア）— `{ type:'checkbox', data:'checked' }` のように **`title` を書かない**と、見出し決定ロジックが「title 未設定 → `data` 名」に落ちてヘッダに「checked」が表示されていた。checkbox 列のヘッダは「**全選択チェックボックス**」なので data 名が出るのはほぼ常に不要。**checkbox 列は title 未設定でもヘッダを空**にするよう修正（`title` を明示すればそれを尊重／`title:''` も従来どおり空）。**非 checkbox 列は従来どおり**（title 未設定なら data 名→列ラベル）。

## [0.1.16] - 2026-10-04

### 修正
- **ドロップダウン（`type:'dropdown'`）で「未選択」のまま矢印キーを押すと先頭オプションが選ばれてしまう不具合を修正**（コア）— ネイティブ `<select>` はフォーカス中（リストが閉じていても）`↑↓←→` でオプションが変わる仕様で、特に「未選択（空）を選ぶと値が変わらず `change` が出ない＝エディタへフォーカスが戻らない」ため `<select>` にフォーカスが残り、次の矢印が `<select>` に吸われて **空→先頭** に変化＋即確定していた。`<select>` の keydown で `←→↑↓` を横取りし、**現在値を確定して隣セルへ移動（Excel 流の nav）**に。リスト展開中は OS ポップアップがキーを奪うのでこのハンドラは発火しない＝閉じてフォーカスだけ残った時の誤爆のみを防ぐ。`Enter`/`Tab`/`Esc` は不変。

## [0.1.15] - 2026-09-30

### 追加
- **Excel 入力ショートカットを組込**（コア・既定 ON・opt-out 可・すべて未バインドキー＝追加的）— 業務入力でよく使うキーを最初から用意。**`Ctrl+;`＝今日の日付** / **`Ctrl+:`＝現在時刻** / **`Ctrl+D`＝上のセルをコピー（fill down）** / **`Ctrl+R`＝左のセルをコピー（fill right）**。`Ctrl+;`/`Ctrl+:` は**打鍵結果の文字で判定**するので **JIS の `:` 専用キーも US の `Ctrl+Shift+;` も両対応**。fill は範囲選択で一括（単一セルは上/左をコピー）、`setValue`／検証を通り **Undo 1回**・`readOnly` スキップ・**列の型に合わない値は貼付同様に弾く**。無効化は `dateShortcuts:false` / `fillShortcuts:false`（`addShortcut` で同キー登録すればそちらが優先）。
- **`todayFormat` / `nowFormat`**（コア）— `Ctrl+;` / `Ctrl+:` が**テキスト等（date/time 型でない）列**に入れる日付/時刻の形式を選べる（既定 `'YYYY-MM-DD'` / `'HH:MM'`）。文字列トークン（`YYYY`/`MM`/`DD`・`HH`/`mm`）か `(d: Date) => string`。例 `todayFormat:'YYYY/MM/DD'`。**`date`/`time` 型の列は従来どおり列の仕組み（ISO 保存＋列 `format` 表示）に従う**（この設定に非依存）。

### 変更
- README のカスタムショートカット例を `Ctrl+D`→`Alt+D` に変更（組込 `Ctrl+D`=fill down と紛れないように・機能変更なし）。

## [0.1.14] - 2026-09-29

### 修正
- **カスタムエディタの ▾ アイコンをネイティブ `type:'dropdown'` と同じ SVG キャレットに統一**（コア・CSS のみ・挙動不変）— `editor.icon:'▾'`（`tss-combo` / `tss-autocomplete` 等）は従来 `tg-haspicker` の**文字グリフ**で描かれ、`tg-dropdown` の**SVG シェブロン**と字形・余白（20px vs 18px）が食い違っていた。`data-ico="▾"` のときだけネイティブ dropdown と同一の SVG（11×8・`#7d8a99`・`padding-right:18px`）に差し替えて統一。絵文字系アイコン（`📅`/`🕐` 等）は対象外。※開いたリスト自体は、ネイティブ dropdown が OS 描画の `<select>`（CSS 装飾不可）・combo 等は自前ポップアップ（角丸/影/アクセント色）で、**見た目差はあえて残す**（「その他」入力を持つ合図・combo 側は `.tg-combo*`/`--tg-accent` で調整可）。

## [0.1.13] - 2026-09-24

### 追加
- **エディタ系プラグイン6つに型定義 `.d.ts` を同梱（TypeScript ファースト）** — `columns[c].editor` に入れるエディタ工場プラグインを **`import` するだけで型が効く**ように。対象は `tss-combo` / `tss-autocomplete` / `tss-cascade` / `tss-calendar` / `tss-datetime` / `tss-time`。UMD 形（`export =` ＋ `export as namespace`）なので **module import でも `<script>` グローバルでも**型が効く。戻り値は `EditorDef` を満たし、静的メソッド（`TssCombo.codeOf` / `TssCascade.pathFormat`・`pathOf` / `TssDatetime.format`）や単体 `openAt` も型付け。`package.json` の `exports` に6プラグインの `types` エントリを追加（その他の `usePlugin`/`format` 系プラグインは従来どおり untyped＝必要なら5行のアンビエント宣言で補える。README 参照）。コア無改変。

## [0.1.12] - 2026-09-24

### 追加
- **コード付きプルダウン＋「その他」で自由入力 プラグイン `tss-combo`**（プラグイン・無依存・コア無改変）— 「**選択肢から選ぶ。ただし『その他』を選んだら自由入力**」を、業務側で**その他かどうかを分岐せず** **(コード, 値) のペア**で扱えるカスタムエディタ（`columns[c].editor` 契約に乗る）。**コードはそのまま**（選んだ項目の code／その他は固定 code）、**値だけ**が「選択ラベル or 入力文字列」に変わる。値列にエディタを付け `codeField` で**別のコード列へ code を書き戻す**（`setValueRaw`＝派生値・`readOnly` 列にも書ける）。`options` は `{code,label}` か文字列配列、`other` 省略で自由入力なし（素のコード選択）。既存の「その他」値（選択肢に無い値）は開くと**入力欄に復元**。undo/redo・貼付で code を追従させたい時用に `TssCombo.codeOf({options,other})` ヘルパ。動く例 `examples/combo-other.html`（tss-combo の各パターン＝コード+名称両表示/hidden/その他なし/文字列options ＋ autocomplete・2セル方式の比較も）。

## [0.1.11] - 2026-09-16

### 修正
- **表全体版 `cellClass` / `cellStyle` / `rowClass` と `CellClassCtx` の `src`（元レコード）を `any` に**（型定義のみ・実行時は不変）— `src` は関数の**引数（反変位置）**なので `Record<string, any> | null` で固定すると、**自分で行の型を書いている利用者が関数を渡せず** `as unknown as MyRow` の二重キャストを強いられていた（0.1.9〜0.1.10 で該当）。`any` にすると利用側が `src: MyRow` と**そのまま注釈でき、関数内はその型で検査される**（今より安全側・既に `row: any[]` なので揃う）。d.ts 4か所（`CellClassCtx.src` / 表全体 `cellClass`・`cellStyle`・`rowClass`）＋ api.html を更新。※将来の `TssGrid<Row>` ジェネリック化は 0.2 系で検討。

## [0.1.10] - 2026-09-16

### 追加
- **`scrollToRow(r, align?)`（指定行までスクロール＝HTML の `#` アンカー相当）**（コア）— 任意の行を画面の**先頭へ**持ってくる公開メソッド。`align` は `'start'`（既定＝先頭・sticky ヘッダ直下）/ `'center'` / `'end'` / `'nearest'`（可視ならそのまま）。**仮想（均一行高）でも非仮想（実DOM測定・可変行高）でも動く**。範囲外の `r` は自動クランプ。**選択は変えない**（目印が欲しい時は `rowClass` 等を併用）。動く例 `examples/scroll-to-row.html`（1000行・行番号ジャンプ＋align 切替＋rowClass ハイライト）。

## [0.1.9] - 2026-09-15

### 追加
- **`rowClass(r, row, src)`（行ごとに `<tr>` へクラスを付与）**（コア）— 行の状態で**行まるごと色を付ける**のが素直に書けるオプション。`rowClass: (r, row) => row[3] === '欠品' ? 'row-ng' : ''` のように返したクラスが `<tr>` に付く（配列可）。CSS は `.tssgrid tr.row-ng > td { background:#fdecea }` の要領。従来は表全体版 `cellClass` で全 `<td>` に付けて代用していたが、**行単位はこちらが自然**。編集で行の状態が変わっても `_applyRowClass` で即追従。

### 修正
- **`cellClass` / `cellStyle` の型定義（`.d.ts`）が実装と食い違っていたのを修正**（型のみ・実行時は元から正しい）— (1) **列版**（`columns[c].cellClass`）は第1引数がそのセルの値で `(value, { r, c, row, src }) => クラス`。旧型は `(r, c, value, row) => string` で**引数順が逆**だった。(2) **表全体版**（`TssGridOptions.cellClass` = `(r, c, value, row, src)`）は**そもそも型に無かった**ので追加。`cellStyle` も同様に両方を修正。返り値も `string | string[] | false | null` 等を許容する `ClassValue`/`StyleValue` に。**影響は TypeScript / エディタ補完のみ**（生の JS・README・examples は元から正しい）。

## [0.1.8] - 2026-09-02

### 追加
- **多段（フライアウト）プルダウン プラグイン `tss-cascade`**（プラグイン・無依存・コア無改変）— メニューのように「大分類 ▸ 中分類 ▸ 小分類」とフライアウトで開き、**葉を選ぶとセルに確定**するカスタムエディタ（`columns[c].editor` 契約に乗る）。`options` は入れ子配列 `[{ label, value?, children? }]`、保存は葉の `value`（未指定なら label）、表示は **`TssCascade.pathFormat(options)`** で「大 / 中 / 小」のパスに。クリック展開＋キーボード（↑↓/→←/Enter/Esc）＋画面端フリップ。動く例 `examples/cascade-dropdown.html`。

### 修正
- **右クリックメニューのカスタム項目が `key`（組込キー）だけ・`callback` 無しで無反応だったのを修正**（コア）— カスタム項目 `{ name, key:'row_above' }` は `callback` を実行する仕様で、`key` だけ書いても組込アクションが起動せず**何も起きなかった**（位置に依らず／組込文字列 `'row_above'` は最下行でも正常）。**`callback` 無しで `key` が組込項目を指す時はその組込アクションを実行**するようにし、「**組込動作のまま `name`/`disabled` だけカスタムしたい**」を可能に。`callback` 付き・未知 `key`・組込文字列・`disabled` は不変（後方互換）。

## [0.1.7] - 2026-08-01

### 追加
- **`format` に第3引数 `row`（その行の値配列＝`grid.data[r]`）**（コア）— `format(value, { r, c }, row)` の第3引数 `row` を追加（`options` の `(r, row)` と同形）。**行の状態でセル内容（ボタン/アイコン等）を出し分ける**時、`format` の中で `grid` を参照せず `row[列index]` から状態を読める＝**初回描画（`const grid = new TssGrid(...)` の構築中に `format` が走る時点で `grid` 未代入＝TDZ で例外）を回避**できる。既存の2引数 `format` はそのまま（後方互換）。
- **`examples/cell-button.html` を「行の状態で切替」に刷新**＋**`examples/file-upload.html` を追加**（コア無改修のサンプル）— 前者は 未申請/申請中/編集中 で出すボタンを切替（申請/コピー・編集/削除・保存/取消）、click 委譲で状態遷移→`redraw`、複製・削除も。後者は**行ごとのファイル添付**（セル内ボタン＋ドラッグ&ドロップ／落とした行を `closest('tr[data-r]')` で特定して `setValue`）。

## [0.1.6] - 2026-07-30

### 追加
- **依存ドロップダウン＝`columns[c].options` に関数 `(r, row) => [...]`**（コア）— options を関数にすると**行ごとに違う候補**になり、「A 列で選んだ値に応じて B 列のリストが変わる」依存ドロップダウン（都道府県→市区町村 等）が作れる。`row` はその行の値配列（`grid.data[r]`）。開くたびに options を読み直すので、**列共有の静的配列では両立できない「行ごとに別リスト」が同時に成立**（`_optList(c,r)`/`_optLabel(r,c,v)` に r を通し、表示ラベル・保存値の検証もその行の候補で解決）。静的配列は従来どおり（後方互換）。動く例 `examples/dependent-dropdown.html`。
- **`html:true` 列は `format` を空セルでも実行**（コア）— 従来は空セルだと `_displayValue` が値を素通しして `format` が走らず、**ボタン/アイコン等の"飾り"を空セルに描けなかった**。`html:true` かつ `format` が関数のときは空でも走らせ、**全行にボタン列などを描ける**ように（素テキスト列・非空 html セルは不変）。セル内ボタンは専用 API を持たず `html:true`＋`format`＋`grid.table` への click 委譲で作る（動く例 `examples/cell-button.html`）。

## [0.1.5] - 2026-07-25

### 追加
- **`rowDelete`（右端の🗑削除列・opt-in・既定 `false`）**（コア）— 右端に非データの「削除列」を1列出し、各行の 🗑 を1クリックで削除（右クリック「行を削除」と同一経路＝1 undo で復活）。列は `getData`/`getRows`/`toCSV`・列インデックス・列選択/リサイズ/並べ替えの**対象外**でデータ列と混ざらない。**最後の1行（0行にはできない）は削除でなく「中身クリア（行は残す）」**＝🗑 は無効化せず内容だけ空に（`readOnly` はスキップ・1 undo・新メソッド `clearRow(r)`）。`allowDeleteRows:false` で列ごと非表示、`minRows≥2` の下限では無効表示。仮想スクロール／ネストヘッダ／固定行に対応。幅は `rowDeleteWidth`（既定 36px）。
- **フィルタ UI に「部分一致 / 前方一致」モード**（プラグイン `tss-filter`）— ポップアップ上部のモード切替で「値を選択（Excel風チェックリスト・完全一致）／部分一致／前方一致」を列ごとに選べる。テキスト一致は既定で大小無視（`caseSensitive` で切替）。コアの `filter()` は元から関数述語対応＝プラグインの UI 追加のみ（コア無改変）。
- **`suppressAutofill`（オプション・既定 `false`）**（コア）— 共有エディタへのブラウザ自動入力（Chrome の「ポイントカード/住所/支払い」等）を強めに抑止。`true` で `autocomplete='new-password'` に切替（Chrome は loyalty/payment 系で `'off'` を無視するため）。周囲に自前のラベル付き `<input>`（フォーム塊）を並べる埋め込み画面で有効。既定でも一意 `name`＋各PWマネージャの無視属性を付与。

### 修正
- **`minSpareRows` の自動追加行が undo/redo で戻らない不具合**（コア）— 末尾スペア行の自動確保（`_ensureSpare`）が履歴の外で行われていたため、最後のスペア行に入力→新スペアが増える→その編集を undo しても追加行が残っていた。`pushCmd`（編集/貼付/フィル/クリア共通）で追加行数を履歴コマンドに畳み込み、値の取消/やり直しと一緒に外す/戻すよう修正。
- **先頭列が `hiddenColumns` の時、行選択→貼り付けが1列ずれて先頭値が落ちる不具合**（コア）— `selectRow` がアクティブを隠し列（`c=0`）に置くと貼付起点の `indexOf` が -1 になりずれていた。貼付起点を可視列へスナップして修正（`hiddenColumns` を使う全グリッドに効く）。
- **`rowDelete` 列の罫線**（コア/CSS）— 枠がグリッドより広い時に最終列の右罫線が消えて“開いて”見える／隣セルと重なり左罫線が 2px に太る、を修正（右端を閉じ、左は隣セルの右罫線に一任）。

### その他
- **改行コードを `.gitattributes`（`* text=auto eol=lf`）で LF に固定**（Windows の autocrlf 変換を上書き）。

## [0.1.4] - 2026-07-21

### 追加
- **`appendRows(rows, opts?)`＝背景で"育てる"progressive 追記**（コア）— `data` 末尾へ足し、可視窓＋スペーサだけ再描画する。`buildTable` 全再描画をせず、**スクロール位置・アクティブセル・選択・編集中エディタと値を保ち、履歴にも積まない**。「先頭ページを描く→残りを idle で `appendRows`」で first-paint を早める土台。既存の `setData`/`insertRows` 経路は不変＝opt-in。
- **遅延ロード（on-demand）＝`setRowCount(total)` / `fillRows(start, rows)` / `onViewportChange(start, end)` / `onSortFilterChange(state)` / `TssGrid.PENDING`**（コア・`virtual:true` 前提）— 総件数を確保して未取得ぶんは「読込中」行で持ち、スクロールで `onViewportChange` が必要な範囲を通知→アプリが取得→`fillRows` で流し込む。**sort/filter は遅延中ローカル計算せず `onSortFilterChange` でサーバへ委譲**、**未取得セルは編集不可**（カーソルは乗れる）、**export（`getData`/`getRows`/`toCSV`）はロード済みのみ**返す。＝AG Grid の Infinite Row Model 相当を、最小コアの push プリミティブで実装（datasource/ブロックキャッシュはコアに持たない＝将来アドオンに委ねる）。大量一覧の first-paint を大きく縮められる。
- **`insertRows(ri, count?, where?)`＝一括行挿入プリミティブ**（コア）— `count` 行を1回の再描画・1 undo で挿入。1行ずつの `insertRow` を繰り返す O(N²) を O(N) に。`insertRow` は `insertRows(…, 1, …)` へ委譲＝後方互換。
- **`pasteAutoGrow`（オプション・既定 `false`）**（コア）— 貼付元の行数がグリッド行数を超える時、不足分を先に `insertRows` で一括生成してから貼る（Excel から貼れば貼った行数だけ行が増える）。行生成＋値貼付は1回の undo で戻る。`maxRows` 上限内・超過は `pasteOverflow` に従う。

### 変更
- **貼り付けを paste イベント主経路化**（コア）— Ctrl+V を `navigator.clipboard.readText()`（初回に**許可プロンプト**が出る・Chrome 仕様）から、ネイティブ paste イベント（`clipboardData.getData`）へ移した。ジェスチャー内で同期に読める＝**許可プロンプト不要・より堅牢**（権限／非セキュアコンテキスト／非フォーカスで落ちない）。右クリックメニューの「貼り付け」とプログラム呼び出しは従来どおり `readText`。セル編集中の1セル貼付は native 挙動に委ねる（回帰なし）。

### 改善（性能）
- **大量貼付を O(N) 化**（コア）— 1000行規模の貼付で per-cell 描画 N 回を「最後に `buildTable` 1回」へ畳み、巨大選択の選択塗り（従来 O(行×列)）をアウトライン矩形へ委譲。`insertRows`/`pasteAutoGrow` と併せ、大量貼付が O(N²)→O(N)（自社調べ・実機で大幅短縮）。

## [0.1.3] - 2026-07-17

### 追加
- **`tss-sum` の行 spec に `after(sum)`＝集計後フック**（プラグイン）— `of` で集めた合計に対して**最後に1回だけ**走る（行ごとではない）。**適格請求書の消費税は「一の適格請求書につき税率ごとに1回だけ」端数処理する**のが要件だが、従来の `tss-sum` は `of(row)` を各行に適用して合計するため **`of` の中で丸める＝明細行ごと**の形しか書けず、「**集めてから1回丸める**」を宣言で表現する口が無かった（`105円×2行@10%`: 正しくは `端数処理(210×0.10)=¥21` / 行ごとだと `floor(10.5)×2=¥20` で**1円ずれる**）。`when` で税率ごとに行が分かれるので `after` は**その税率の合計**に対して走る（請求書全体で1回ではない）。`after` の結果は後続の `total(vals)` にも渡る＝**合計（税込）が丸め後の税額を見る**。`after` を書かない既存 spec は影響を受けない。利用者の側で先に作って使っていた物を本体へ取り込んだ（＝フォーク解消）。

### 修正
- **請求書/見積サンプルの消費税を「税率ごとに1回」の端数処理に修正**（examples）— `examples/invoice.html` は**明細行ごとに丸めた上で「適格請求書＝インボイス方式」と説明**しており、**要件を満たさない請求書の作り方を教えていた**（但し書きも「各明細行ごとに算出し」）。上記 `after` で税率ごと1回に修正し、説明と但し書きも訂正。`examples/quote.html`（見積書）も同じ形だったため揃えた（見積自体は適格請求書ではないが、そのまま請求書にした時に数字が食い違うため）。

## [0.1.2] - 2026-07-17

### 修正
- **inline カレンダーが `format` だけの列（`parse` 無し）で月ジャンプしない不具合を修正**（プラグイン＋コア）— `columns:[{type:'date', editor:TssCalendar(), format:'yyyy/mm/dd'}]` という**`parse` を書かない自然な使い方**で `2026/07/20` と打つと、**セルは受け付けるのにカレンダーだけ8月のまま**＝同じ本体の中で入力の解釈が2つあった。原因は 0.1.1 の `onInput` が `col.parse` **だけ**を見て、無ければ生文字を ISO 厳格な自前 `parseISO` に渡していたこと。コアの確定は `col.parse` が無ければ**型ごとの組込パーサ**（`_parseDate` 等）に落ちるので、そこで食い違っていた（`2026-07-20` と ISO で打てば動く＝症状が分かりにくい）。「休日が出ない」ようにも見えるが**休日機能は無事**で、休日のある月が表示されないだけだった。
- **`ctx.parseCell(v)` を追加**（コア／inline エディタの ctx）— 打たれた文字を**セルの確定と同じ読み方**で保存値に解釈する（`columns[c].parse` があればそれ、無ければ型ごとの組込。解釈できなければ `null`）。**エディタが独自パーサを持つと本体と食い違う**ため、打った内容に追従する実装はこれを使う。あわせてコア内部の「入力→保存値」の解釈を `_parseInput()` に括り出し、**確定の関所（`_coerceCell`）と inline エディタが同じ1箇所を共有**するようにした（＝解釈の二重実装を構造的に防ぐ）。`TssCalendar` の `onInput` をこれに載せ替え。既存の列・`col.parse` を持つ列の挙動は不変。

## [0.1.1] - 2026-07-17

### 変更（既定の挙動が変わります）
- **同梱プラグインの `inline` を既定 ON に**（`TssAutocomplete` / `TssCalendar` / `TssDatetime` / `TssTime`）— **旧挙動に戻すには `inline: false` を明示**してください。
  - **理由**: 0.1.0 で `inline` を opt-in として出したが、既定 false ＋**プラグイン自身のドキュメント例に `inline` が無い**ため、**「`inline: true` と書いた人だけが直る」**状態だった。例をコピペした人には修正が届かず、出荷されたのは修正ではなく**フラグ**だった。
  - **既定 false で実際に失われていたもの**（正確に言うと）: IME が使えなくなるわけではない。クリック/F2 でポップアップを開けば、その中の自前 input は普通のフォーカス済み input なので**日本語は普通に打てる**。失われるのは **「セルにいきなり打ち始めて上書き」＝打ち始めの経路**だけ（1文字目が捨てられる／IME 直打ちで編集に入れない）。
  - **なぜそれが重いか**: それは TssGrid が他ライブラリの回避策を批判した時に挙げた代償そのもの（「セルにいきなり打ち込んで上書きができなくなる。表計算で一番よく使う操作なのに」）。**批判した妥協を自分の既定で出荷していた**ので、既定を反転する。
  - **代償（日付系）**: 既定では**矢印キーを奪いません**＝カレンダー内の日移動が既定で無くなります（セル移動のまま）。「キー派は打つ／マウス派はクリック」の割り切り。矢印で日を送りたい場合のみ `inline: false`。
  - **自作カスタムエディタの `editor.inline` は既定 false のまま**（共有 input に乗るには実装側の合意が要るため。宣言しない限り挙動不変）。

### 追加
- **日付/時刻ピッカーも `inline` 対応：`TssCalendar` / `TssDatetime` / `TssTime`**（プラグイン）— これらは**自前のテキスト入力を持たずポップアップにフォーカスする**型だったため、カスタムエディタとして付けると（`col.format`/`parse` 併用時は特に）**日付をそもそも打ち始められず、クリックで選ぶしかなかった**（＝0.1.0 の `editor.inline` が解いた問題を、同梱の日付系も踏んでいた）。inline では本体の共有 input に乗り、**`6/20` のように直打ちでき（1文字目も落ちない）・IME 直打ちも効く**。ポップアップはフォーカスを奪わず"確認＋クリック補助"に降りる。`TssCalendar` は打った内容に**追従してその月/日へジャンプ**（`onInput`＋列の `parse` を解釈）。日をクリックで確定・Enter で打った値を確定・Esc で取消（本体既定）。

## [0.1.0] - 2026-07-17

### 追加
- **`TssAutocomplete({ inline: true })`＝「セルに打ちながら候補を絞る」サジェスト**（プラグイン）— 上記 `editor.inline` に載せた版。従来の同プラグインは**自前 input を持つポップアップ**（クリック/F2 で開き、その中に打つ）だったため、**セルに直接打ち始める／IME 直打ちで始める**経路が使えなかった（サンプルは「開いてから打つ」ので症状が見えていなかった）。`inline: true` を付けると自前 input を作らずフォーカスも奪わず、**打鍵の1文字目も IME 直打ちも素のテキスト列と同じ**に効き、候補リストだけを出す。**IME 変換中の ↑↓/Enter は奪わない**（変換確定が最優先＝従来からの流儀を維持）。確定は本体 `commit()`＝関所を通る。`examples/autocomplete.html` を inline 版に更新。**`inline` 無しは従来どおり（挙動不変・opt-in）**。
- **`editor.inline`＝打鍵の1文字目・IME 直打ちを殺さないカスタムエディタ**（コア）— 従来 `columns[c].editor` を付けた列は**クリック/F2 でしか編集を開始できず**、打鍵は `preventDefault` されて1文字目が捨てられ、IME 直打ち（`compositionstart`）は素通りで編集にすら入れなかった（＝TssGrid の看板である IME 堅牢な直打ちがカスタムエディタ列だけ効かない）。`editor.inline = true` を宣言すると **入力は本体の共有 input のまま**＝**打鍵も IME も素のテキスト列と完全に同じ**になり、エディタは候補表示に徹する型になる（「セルに打ちながら候補を絞るサジェスト/ルックアップ」がこれで作れる）。エディタ側の口: `open(ctx)`（ctx に **`input`**＝共有input / **`setValue(v)`** / `inline:true` を追加）・**`onKeyDown(e, ctx)`**（本体より先に受ける。**IME 変換中も呼ばれる**＝変換中の↑↓を奪わない実装が書ける。`false` で本体既定を止める）・**`onInput(value, ctx)`**（候補の絞り込み用）・`close()`。`icon`/`openOnClick` は inline でもそのまま使える。確定は本体 `commit()`＝関所を通るので validator/parse/format/readOnly/Undo はそのまま。対象は text/number 系（dropdown/checkbox/ネイティブ日付は従来どおり対象外）。**完全 opt-in＝`inline` を書かない既存エディタ（TssCalendar 等）の挙動は一切変わらない**。利用者の相談で足した。

### 修正
- **非仮想グリッドで↑キー等で先頭行へ移動すると、その行が sticky な列ヘッダの下に潜って読めなくなる不具合を修正**（コアCSS＋JS）— キーボード移動の可視化に使う `scrollIntoView({block:'nearest'})` が、枠内に浮く sticky ヘッダ（≈29px）を考慮せず「一部でも見えていれば再スクロールしない」ため、先頭行がヘッダ下に潜ったまま止まっていた。`buildTable` でヘッダ高を CSS 変数 `--tg-thead-h` にセットし、`td { scroll-margin-top: var(--tg-thead-h) }` でヘッダ高ぶんの余白を確保（`scrollIntoView` がヘッダ下に潜らなくなる。ヘッダ高の変化にも追従・ヘッダ無しは0px）。利用者の実機(Chrome)で発覚・実測。
- **`filter({ 0: '営業' })` のように「列 index を数値キー」にした絞り込みが効かなかったのを修正**（コア）— `Object.keys` が数値キーを文字列化する（`{0:…}`→`'0'`）ため `_resolveCol('0')` が列 index に解決できず、条件が空＝全行 true（絞り込まれない）になっていた。数値文字列キーは列 index として解決するフォールバックを追加（data キー/見出し名が優先＝未解決の時だけ index 扱い）。関数述語・data キー・見出し名・関数値・AND は従来どおり。tss-filter の漏斗UI経由は元々無影響。

## [0.0.10] - 2026-07-15

### 修正
- **固定列(`frozenCols`)＋dropdown/日付ピッカー/複数行セルで、そのセルが右にずれる不具合を修正**（コアCSS）— 2番目以降の固定列が `dropdown`（または `tg-haspicker`/`tg-multiline-cell`）だと、これら型の `position:relative` が固定列の `position:sticky` と**同じ詳細度で後勝ち**し、`sticky` が潰れて `_applyFrozen` の inline `left` が相対オフセットとして効き、body セルだけが固定ペイン幅ぶん右にずれていた（表示のみ・データは無影響だが実用不可）。複合セレクタ `td.tg-frozen.tg-dropdown` 等（詳細度を1段上げる）で `sticky` を維持するよう修正。行固定(`tr.tg-frozen-row > td`)は子結合子で詳細度が既に高く影響なし。利用者の実機で発覚→ヘッドレス最小再現。
- **開発用の幾何自己検査 `_geomDelta()` が仮想スクロール時に throw していたのを修正**（内部ヘルパ）— 窓外の未描画セルを `if(!cellEl)continue` でスキップし、仮想でも幾何検査を回せるようにした（実害は無いが回帰テストで使える）。

## [0.0.9] - 2026-07-13

### セキュリティ
- **CSV数式インジェクション対策を `toCSV`/`downloadCSV` に既定ONで追加**（コア）— セル値が `=`/`@`/`+`/`-`（およびタブ/CR）で始まる**非数値**のとき先頭に `'` を付けて無害化し、Excel/Google Sheets で開いた際に**数式として実行されない**ようにした（`=HYPERLINK(...)`・`=cmd|...`＝DDE 等の CSV インジェクション/情報漏えい経路を塞ぐ）。`-100`/`-3.14` 等の**正当な数値は保全**（数値のまま）。破壊的変更を避けたい生値用途は `toCSV({ sanitizeFormula:false })` でオプトアウト可。`downloadCSV` は `toCSV` 経由で自動的に保護。外部入力（例: kintone テキスト項目）を CSV 化する全利用者に影響するため本体で対処。

### 追加
- **行・列の飛び飛び（離散）複数選択 ＋ 飛び飛びコピー**（コア）— 列/行ヘッダの **Ctrl+クリックで複数をトグル選択**（飛び飛びOK）、**Ctrl+Shift+クリックで範囲を追加**。素クリック=単一・Shift+クリック=連続範囲は従来どおり（＝OS流の 単一/範囲/トグル が列・行とも揃う）。選択は **`grid.getSelectedColumns()` / `grid.getSelectedRows()`**（昇順・飛び飛び対応、そのモードでなければ `[]`）。ヘッダ＋セルをハイライト。**飛び飛びの列/行は Ctrl+C コピー／Ctrl+X カットOK**＝「選んだ列×全行」「選んだ行×全列」はきれいな長方形になり Excel にそのまま貼れる（カットは貼付先で元の列/行がクリア）。**`disjointSelect: false` で無効化**（Ctrl+クリックは単一選択に戻る）。**飛び飛び選択に対する Delete（内容クリア）・右クリック「N 列/行を削除」（構造削除、`deleteColsSet`/`deleteRowsSet`）も対応**（右クリックしても飛び飛び選択は解除されない）。**複数削除は1回のUndo/Redoでまとめて戻る/やり直す**（`_batchHistory` で N 個の構造変更を1段に合成）。既存の矩形選択エンジンには触れず、`_headerSel` が 'col'/'row' の時だけ効く軽いレイヤ（`_selCols`/`_selRows` 集合）として追加（**セル単位の離散選択・離散コピペは対象外**＝Excel自身も拒否する領域）。
- **ヘッダ装飾フック `onHeaderRender(th, c)`**（コア）— 各列ヘッダ `th` の生成後に呼ばれ、**再描画のたびに自動で再実行**される。ヘッダにソートアイコン等の**要素を差し込む**用（コアはヘッダをテキストで描くため、クリックできるUIはこのフックで足す）。これを使い `examples/multisort.html` を**ソートアイコン方式に刷新**＝ヘッダ右端の ▲▼ でソート（▲昇順/▼降順・点灯中を再クリックで解除・Ctrl+クリックで多段）＋**ヘッダ本体クリックは列選択**（Shiftで範囲選択）＝ソートと選択が別の場所で両立。優先度番号・固定スロットで列幅も不動。
- **右クリックメニューのカスタム項目に「右クリック対象」`ctx` を渡す**（コア）— `contextMenu` のカスタム項目の `name`/`disabled`/`hidden` が第2引数 `ctx` を、`callback` が `{ ctx }` を受け取れるようにした。`ctx = { on:'col'|'row'|'cell'|'corner', r, c }`＝どこを右クリックしたか。例: **列ヘッダを右クリックした時だけ項目を出す**なら `hidden: (range, ctx) => ctx.on !== 'col'`。既存の1引数（`range` のみ）の書き方は後方互換でそのまま動作。`.d.ts` に `MenuContext`/`MenuItem` 型を追加。
- **多段（複数列）ソート `grid.sortByCols([{col, dir}, …])`**（コア）— 先頭を第1キーに、同値のときだけ次段で決める複数列ソート。各段は既存 `sortBy` と**同じ比較規則**（数値/文字列自動判定）を共有し、単一列ソートと並び挙動が一致。安定ソートなので全段同値の行は元の並びを保つ。空行の最下部固定・`clearSort()` での復元も従来どおり。※ヘッダクリック等の**操作UIは未添付**（コアはソートUIを持たない方針。Shift+クリック/専用ダイアログ等の体験は別途 example で示す予定）。

### 修正・強化
- **`maxRows` の天井をすべての行増加経路に適用**（コア）— 従来はメニューの行挿入だけを止めていたが、`minSpareRows` の末尾自動空行と、フィルハンドルを下端外へドロップした際の行自動追加（`fillHandle.autoInsertRow`）も `maxRows` を超えないよう頭打ちにした。`maxRows` を「これ以上増やせない上限」として素直に使える。`minCols`/`maxCols`（列の下限/上限）も含め、上限・下限の挙動を確認済み。

## [0.0.8] - 2026-07-12

### 追加
- **セル内改行（複数行入力）`columns[c].multiline: true`**（コア）— 指定した列だけ**セル内で改行**できる一級の列タイプ。TssGrid の本命である**日本語 IME の直打ち（セルに来ていきなり変換入力・1文字目が落ちない）**をそのまま維持したまま複数行入力に対応（隠し `<textarea>` を編集時だけ使う二枚持ち設計）。
  - **行の高さは固定**（内容で伸びない＝行高一定なので**大量行・仮想スクロールでも崩れない**）。`defaultRowHeight`/`rowHeights` で見せる行数ぶんを確保し、はみ出しはクリップ。複数行セルの**右上に薄いヒント**が出て「ここは複数行」と分かる。
  - **編集時は箱が内容ぶん下へ伸びて全行が見える**（浮いたオーバーレイなので行高・スクロールには不干渉・確定で戻る）。最大行数は `multilineEditMaxLines`（既定 10）で頭打ち＋箱内スクロール、画面端では上へフリップしてビューポートからはみ出さない。
  - オプション: `multilineEnter`（`'commit'` 既定＝Excel 風 Enter=確定/Alt+Enter=改行 ／ `'newline'`＝メモ帳風）・`multilineMark`（右上ヒントの ON/OFF・CSS 変数 `--tg-ml-mark` で色替え）・`multilineEditMaxLines`。デモ `examples/multiline.html`。

### 修正・強化
- **コピー/貼り付けの TSV を引用符対応（Excel/Sheets 互換）に**（コア）— タブ・改行・引用符を含むセルを `"…"` で囲んで往復するようにし、**セル内に改行を含む値が Excel コピペで崩れない**ように修正。多列・タブ混じりの値にも効く。

## [0.0.7] - 2026-07-10

### 修正
- カスタムエディタ（`tss-calendar` / `tss-datetime` 等、`body` 直下にポップアップを出す型）を**開いたままフィルタ/ソート/フリーズ/再描画**すると、ポップアップが画面に取り残されて浮く不具合を修正（`buildTable()` が開いているエディタを閉じていなかった）。1修正で全カスタムエディタに効く。
- ポップアップ型エディタ（`tss-calendar` / `tss-time` / `tss-datetime` / `tss-autocomplete`）で、**別のセルを続けて開く**と前のポップアップと `document` リスナが片付かず取り残し／リークする不具合を修正（各 `show()` 冒頭で `teardown()` するよう統一）。

### 補足（挙動変化・影響範囲）
- カスタムエディタを開いたまま再描画/フィルタ/ソートすると、そのエディタは**キャンセル確定**となり `onEditEnd({ canceled: true })` が発火するようになりました（従来は発火せずポップアップだけ取り残していた）。
- ネイティブのドロップダウン（`<select>`）は永続要素のため上記いずれの影響も受けません（確認済み）。

## [0.0.6] - 2026-06-30

### 追加
- ドラッグ選択・フィルハンドルが**表示領域の外（上下左右）まで自動スクロールしながら伸びる**ように。ビューも一緒にスクロールし、速度は端からのはみ出し量に比例（少し超え＝ゆっくり／大きく超え＝速く）。仮想スクロール時・非仮想時の両方で動作。
- `rowHeaderLabel` オプション: 行ヘッダの表示を指定（`false`＝数字なしの空ヘッダ／関数 `(r)=>文字列`＝カスタム表示／未指定＝従来の行番号）。空にしても溝は残り、クリックでの行選択は効く。
- `rowReorder: 'header'`: 行ヘッダーセル（左端の行番号の列）**全体**を行移動の掴み手に（クリック=行選択／ドラッグ=移動）。従来の `rowReorder: true` は ⠿ アイコンのみ掴める（不変）。
- `rowReorderMark` オプション: 行ヘッダーの ⠿ マークの位置を `'before'`（番号の前・既定）/ `'after'`（番号の後）/ `false`（出さない）から選べる。

### 修正
- 仮想スクロールでドラッグ選択／フィルが窓の端で止まっていた問題。
- フィルが端を1行超えただけで大量に伸びてしまう暴走を修正（伸ばす先を常にポインタ位置のセルに）。
- `examples/virtual.html`: 部署ドロップダウンの選択肢が出ない不具合（`options` 指定漏れ）を修正／表示中インジケータの更新でツールバーがずれる問題を修正／パネルを縦リサイズ可能に。

### ドキュメント
- 比較表（`examples/compare.html`）: 仮想スクロールの行を「対応（`virtual:true`・opt-in）」に更新し、デモリンクに `virtual.html` を追加。

## [0.0.5] - 2026-06-25

### 追加
- **仮想スクロール `virtual: true`**（コア）— 大量行を「画面に見える窓ぶん＋バッファだけ」描画。全件を一度に DOM 化しないので、初期描画が一瞬・スクロールも軽い。有効化はオプション一行。
  - 自社調べ: 10万行で初回描画 ≈ 46ms（全件描画 ≈ 10.5秒に対して）。デモ: `examples/virtual.html`。
  - 制約(v1): 行高一定／固定行列・折り返し・セル結合は非対応（指定時は自動無効化）。
- **`rowHeaderWidth` オプション**（コア）— 大量行で行番号の桁数が増える時に行ヘッダ幅を調整。

### ドキュメント
- README: 非破壊フィルタの説明を実測値に正確化（「絞り込み後が軽い」を自社調べ値で）＋仮想スクロール節を追加。
- 比較表（`examples/compare.html`）に Tabulator を追加（公式デモ準拠）。

## [0.0.4] - 2026-06-24

### 追加
- 見積書デモ（`examples/quote.html`）— 印刷／日付ピッカー／列幅固定／Enter 横送り（`nextCell`）。
- `navSkipReadOnly` オプション（Tab/Enter 送りで readonly セルを飛ばす＝伝票入力向け）。
- プラグイン `tss-datetime`（日付＋時刻の同時ピッカー・曜日つき・別フィールド結合・時刻のみ対応）。

### 修正
- 編集中の `Ctrl+Z` で元の値に戻せない不具合（input 編集を Esc 同等でキャンセル）。
- グリッド外周の右・下が二重線になる不具合（最終行/列のセル罫線を枠線に一本化）。
- 全幅見出し帯の結合セルで列/行選択が他列へ広がる不具合（Excel 流にクランプ）。
- 結合解除で見出しラベルが消える不具合。

## [0.0.3] - 2026-06-23

### 追加
- プラグイン `tss-sum`（条件付き合計）＋請求書デモで採用。

### 修正
- 請求書デモの合計欄を別グリッド化して金額列に完全整列／No. 列見出しが選択色になる不具合／印刷で選択枠を非表示。

## [0.0.2] - 2026-06-22

### 追加
- **npm パッケージ化**（`@threestarsoftware/tssgrid`）＋公開 API の型定義 `tssgrid.d.ts`。
- 請求書（インボイス対応）デモ。
- サイト: `/docs` ドキュメント・`/api` リファレンス（`.d.ts` から自動生成）・会社名フッター。

### 修正
- 行/列ヘッダ選択中の右クリックで複数選択が解除される不具合。

## [0.0.1] - 2026-06-19

- 初回公開。コア（編集グリッド／日本語 IME 堅牢・全角半角・セル結合・固定行列・非破壊フィルタ・条件付き書式・コピー/貼付・Undo/Redo ほか）＋同梱プラグイン＋サンプル一式。
- 目玉デモ（方眼ガント／在庫管理）をサイトでライブ化。

[0.0.8]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.8
[0.0.7]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.7
[0.0.6]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.6
[0.0.5]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.5
[0.0.4]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.4
[0.0.3]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.3
[0.0.2]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.2
[0.0.1]: https://github.com/threestarsoftware/TssGrid/releases/tag/v0.0.1
