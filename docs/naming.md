# 名前の付け方（クラス名・CSS 変数・テーマのキー）

TssGrid が表の中に付ける CSS のクラス名と、色や大きさを決める CSS 変数は、次の決まりで名付けています。
名前を見れば何の部品か分かり、知らない名前でも当てられるようにするためです。

## 決まり

1. **頭は `tg-`。** クラスは `tg-…`、CSS 変数は `--tg-…`。表そのものの外枠だけは `.tssgrid` です。
2. **略さない。** 単語はハイフンでつなぎます（`tg-row-header`、`--tg-selected-bg`）。
   略してよいのは、誰でも読める次の4つだけです。
   - `bg`（背景）・`fg`（文字の色）
   - `row`（行）・`col`（列）… オプション名（`colWidths` など）と同じ書き方
3. **1つの物には1つの名前。**
   - プラグインの部品は、プラグインの名前で始めます。
     TssCalendar → `tg-calendar-…`、TssDatetime → `tg-datetime-…`、TssAutocomplete → `tg-autocomplete-…`、TssCascade → `tg-cascade-…`、TssComment → `tg-comment-…`
   - 表全体にも列ごとにも付けられる設定は、オプション名をハイフンにした同じクラスです。表全体なら `.tssgrid` に、列ごとならそのセルに付きます。
     `ellipsis` → `tg-ellipsis`、`wordWrap` → `tg-word-wrap`、`hidePickerOnReadOnly` → `tg-hide-picker-on-readonly`
4. **1つの言葉には1つの意味。**
   - `frame` … 表の外枠（`tg-frame`、`--tg-frame-border`）
   - `wrap` … 文字の折り返し（`tg-word-wrap`、`tg-header-wrap`）
   - `selected` … 選ばれている状態（`tg-selected`、`--tg-selected-bg`）
   - `selection` … 選んだ範囲に重ねて描く枠や塗り（`tg-selection-box`）
5. **状態のクラスは、部品の名前を付けない共通の語です。**

   | クラス | 意味 |
   |---|---|
   | `tg-selected` | 選ばれている（選択中のセル、一覧で選んである値、トグルの選んである側） |
   | `tg-active` | キーボードで今いる項目（一覧の上下キー、カレンダーの日） |
   | `tg-disabled` | 押せない・選べない |
   | `tg-readonly` | 読み取り専用のセル |
   | `tg-invalid` | 入力の誤り |
   | `tg-changed` | 変更されたセル |
   | `tg-filtered` | 絞り込みが掛かっている |
   | `tg-asc` / `tg-desc` | 並べ替えの向き |

6. **CSS 変数は「何の」＋「どこの色か」。**
   - 背景は `-bg`、文字は `-fg`、線は `-border`、それ以外の1色は `-color` で終えます（`--tg-row-header-bg`、`--tg-copy-box-color`）。
   - ただし、テーマの元になる色（`--tg-accent`、`--tg-danger`、`--tg-changed` など）は、色の役目そのものの名前です。
7. **クラスと変数は対にします。** `tg-selected-header` の色は `--tg-selected-header-bg` / `--tg-selected-header-fg` です。
8. **テーマのキーは、CSS 変数の名前をキャメルケースにした物です。**
   `--tg-header-bg` → `TssGrid.setTheme({ headerBg: '…' })`

## コールバックと、設定に渡す関数の形

表で起きた出来事の知らせ（`on〜`）と、設定に渡す関数（`format` など）の引数は、次の決まりでそろえています。

1. **出来事の知らせ（`on〜`）は、引数が `info` 1つ。**
   - `info.grid` にその表が入ります（複数の表で同じ関数を使い回せます）。
   - DOM のイベントは `info.event`。
2. **取り消せる「前」の知らせは `onBeforeX`。** `false` を返すと取り消し。中身を変えたい時は `info` の中身を書き換えます（`info.changes[i].newValue`・`info.data`）。戻り値で配列を返す形はありません。
3. **名前は、対になる物が `onBeforeX` / `onAfterX`、対の無い物は `onX`。**
4. **設定に渡す関数は、セルの関数が `(値, ctx)`、行や列の単位の関数が `(ctx)`。**
   - `ctx` には、あれば必ず `r`（行）・`c`（列）・`key`（列の data キー）・`row`（その行の値の配列）・`src`（元のレコード）・`grid` が入ります。
   - 例外は `sortRows(cmp)` の比べる関数だけで、JS の並べ替えと同じ `(a, b)` です。
5. **付け方は3通り、どれも同じ。** オプション（`onAfterChange: fn`）・代入（`grid.onAfterChange = fn`）・`grid.on('afterChange', fn)`。`on()` は何本でも付けられ、戻り値の関数を呼ぶと外れます（プラグインはこちらを使います）。呼ぶ順番は `on()` の物（プラグイン）が先、オプション・代入の物が後です（利用者の知らせは、プラグインが計算し直した後の値を見ます）。「前」の知らせは全部呼び、どれか1つでも `false` なら取り消しです。
6. **中で起きたエラーは、名前つきで `console.error` に出します。** 表の処理は続けます（設定の関数は、同じ関数のエラーを1回だけ出します）。

### 出来事の知らせ（`on〜`）

| 名前 | info（`grid` は全部に入る） | 戻り値 |
|---|---|---|
| `onBeforeChange` / `onAfterChange` | `changes`（`{ r, c, key, oldValue, newValue }` の配列）・`source` | 前: `false` で取り消し・`newValue` を書き換えると整形 |
| `onInvalid` | `rejections`（`{ r, c, key, value, code, level, message }`）・`source` | |
| `onReadOnly` | `cells`（`{ r, c, key, value }`）・`source` | |
| `onDataChange` | `reason`（値の変更の `source`、または変えたメソッドの名前: `setData`・`appendRows`・`sortBy`・`moveRows`・`insertRow` など）・`changes`（セルの値が変わった時だけ。無い時は行の並び・数・全体が変わった＝全部を見直す） | |
| `onEditStart` / `onEditEnd` | `r, c, key, value` ／ `r, c, key, oldValue, newValue, canceled` | |
| `onBeforeSelectionChange` / `onAfterSelectionChange` | `range, active, extent` | 前: `false` で選択を変えない |
| `onBeforePaste` / `onAfterPaste` | `data`（2次元配列）・`range` | 前: `false` で取り消し・`data` を書き換えると差し替え |
| `onBeforeCopy` / `onAfterCopy`・`onBeforeCut` / `onAfterCut` | `data`・`range` | 前: 同上 |
| `onPasteOverflow` | `anchor, height, width, rows, cols, overRows, overCols` | |
| `onBeforeStructureChange` / `onAfterStructureChange` | `type`（メソッド名）・行なら `r0, r1, rows, count`・列なら `c0, c1, cols, count`・やり直し/取り消しは `source: 'redo' / 'undo'` | 前: `false` で取り消し |
| `onRowMove` | `from, to, count`（取り消し/やり直しは `source`） | |
| `onBeforeAutofill` / `onAfterAutofill` | `from`（元の範囲）・`to`（埋める範囲） | 前: `false` で取り消し |
| `onBeforeKeyDown` | `event`（押したキーは `event.key`） | `false`（または `event.preventDefault()`）で表の既定の動きをしない |
| `onBeforeHeaderClick` | `c, key, event` | `false` で列を選ばない（自前の並べ替え UI など） |
| `onHeaderRender` | `th, c, key` | |
| `onColumnWidthsChange` | `widths` | |
| `onFilter` | `count, total, cleared` | |
| `onViewportChange` | `start, end` | |
| `onSortFilterChange` | `type, sort, filter` | |

`source`（値の変更の出どころ）: `'edit'`（入力）・`'paste'`・`'fill'`・`'delete'`・`'undo'`・`'redo'`・`'api'`（`setValue` などプログラムから）。

### 設定に渡す関数

| 関数 | 引数 |
|---|---|
| 列の `format`・`parse`・`validator`・`readOnly`・`cellClass`・`cellStyle`・`filterSplit`（`columnDefaults` も同じ） | `(値, ctx)` |
| 列の `options` | `(ctx)` |
| `rowClass`・`rowHeaderLabel` | `(ctx)` |
| `filter(pred)` | `(ctx)`（`row`・`index`〔全部の行の中の番号〕・`src`） |
| 右クリックメニューの項目の `name`・`disabled`・`hidden`・`callback` | `(info)`（`item`〔項目の key〕・`range`・`on`・`r`・`c`・`key`） |
| ショートカットの `handler` | `(info)`（`event`・`context`） |
| `nextCell` | `(info)`（`r`・`c`・`key`・`by`〔押したキー `Enter` / `Tab`〕・`shift`） |
| 列の `editor`（カスタムエディタ）の口 | `open(ctx)`・`close()`・`onInput(値, ctx)`・`onKeyDown(event, ctx)`（キーのイベントが主役の値。`ctx` は開いた時の物で、`r`・`c`・`key`・`row`・`src`・`grid` ほか `commit` / `cancel` など） |
| 同梱プラグインの関数 | 同じ決まり（例 `TssSum` の `when` / `of` は `(ctx)`、`TssCalendar` の `monthLabel` は `({ year, month })`） |

0.3.0 より前の「引数を並べる」書き方は、引数を2つ以上書いてあれば、作る時（付けた時）にエラーで止まります。引数を1つしか書いていない古い書き方は、行番号を数として使うなど分かる所でエラーになります。

## 1.0 で約束する名前・しない名前

CSS 以外（メソッド・オプション・既定の値・版の番号・動くブラウザ）の約束は [promise.md](promise.md) にあります。

- **約束する（1.x の間は変えない）**
  - CSS 変数すべて（下の `--tg-selected-header-fg-auto` を除く）と、そのテーマのキー
  - 本体が書き込む、読むだけの変数（表の `.tg-frame` に付く。自分で書き換えても効かない）:
    - `--tg-header-height` … 見出しの高さ
    - `--tg-frozen-width` … 左の固定部分の幅（行番号＋固定列）
    - `--tg-frozen-height` … 上の固定部分の高さ（見出し＋固定行）

    表を作った時と、列幅・行の高さ・固定・見出しの高さが変わった時に最新になります。スクロールの位置合わせなどに使えます。
  - 利用者が CSS で狙う物: `.tssgrid`、`tg-table`、`tg-frame`、`tg-row-header`、`tg-corner`、状態のクラス（上の表）、`tg-frozen` / `tg-frozen-row`、`tg-hidden`、`tg-merged`、`tg-number` / `tg-dropdown` / `tg-checkbox` / `tg-radio`、`tg-align-*`、`tg-box`、`tg-link`、`tg-placeholder`、列の設定のクラス（決まり 3）、各プラグインの外枠（`tg-calendar`・`tg-filter-popup` など）、祝日の種類 `tg-calendar-holiday-<type>`
- **約束しない（1.x の間も変わることがある）**
  - 小窓の中の細かい部品（`tg-calendar-grid`、`tg-cascade-drill-back` など）。名前は同じ決まりで付けますが、作りを直す時に変わることがあります。
  - 表の中の HTML の組み立て（要素の入れ子）。
  - 選択中の見出しの文字色を本体が決めて書く `--tg-selected-header-fg-auto`（色を変えたい時は `--tg-selected-header-fg`）。
  - `_` で始まる JS の名前。
