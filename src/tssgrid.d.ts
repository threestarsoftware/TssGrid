// =============================================================================
// TssGrid 型定義（公開APIの契約）
//   - これが「外から呼べるもの」の正本。エディタ補完にはここに宣言したものだけ出る
//     ＝内部メソッド（setCell / pushCmd / place など）は候補に出ず、自然に守られる。
//   - 低レベルだが公開しているメソッドは JSDoc に「通常は○○を推奨」と明記（逃げ道は塞がない）。
//   - 実装と差異を見つけたら本ファイルを正として揃える/直す。
//   - 0.2.0 で名前を揃えた（古い名前は型に無い・呼ぶとエラーで移り先を出す）。一覧は README「0.2.0 で名前を揃えました」。
//   - `@experimental` は 1.0 の約束（壊さない約束）の外＝1.x の間でも形を変えることがある。
//   - 使い方:
//       <script src="tssgrid.js"> 読み込み時 … グローバル TssGrid / HistoryManager に型が付く
//       import { TssGrid } from '@threestarsoftware/tssgrid' … npm から使う時
// =============================================================================

export type MoveDir = 'down' | 'up' | 'right' | 'left' | 'none';
export type CellType = 'text' | 'number' | 'date' | 'time' | 'dropdown' | 'checkbox';
/** getRows / getRow / getAllRows のオプション。 */
export interface GetRowsOptions {
  /** true で number 列→数値（空欄は null）・checkbox 列→true/false にして返す。既定 false＝入力欄と同じ文字列。 */
  typed?: boolean;
}
/** 値の変更の出どころ。'api' は setValue / setCells などプログラムから。 */
export type ChangeSource = 'edit' | 'paste' | 'fill' | 'delete' | 'undo' | 'redo' | 'api';

/** 1つの値の変更（onBeforeChange / onAfterChange の info.changes の要素）。 */
export interface ChangeItem {
  r: number;
  c: number;
  /** 列の data キー（配列のデータで data を書いていない列は null）。 */
  key: string | number | null;
  oldValue: any;
  /** onBeforeChange でこれを書き換えると、その値で確定（整形）。 */
  newValue: any;
}

/** 値の変更の知らせ（onBeforeChange / onAfterChange）。 */
export interface ChangeInfo extends EventInfo { changes: ChangeItem[]; source: ChangeSource; }
/** 検証で弾いた知らせ（onInvalid）。 */
export interface InvalidInfo extends EventInfo { rejections: Rejection[]; source: ChangeSource; }
/** 読み取り専用で弾いた知らせ（onReadOnly）。 */
export interface ReadOnlyInfo extends EventInfo { cells: ReadOnlyBlock[]; source: ChangeSource; }
/** onDataChange の理由: 値の変更の出どころ、または値を変えたメソッドの名前。 */
export type DataChangeReason = ChangeSource | 'setData' | 'appendRows' | 'setRowCount' | 'fillRows' | 'sortBy' | 'sortByCols' | 'sortRows' | 'clearSort' | 'moveRows' | StructureInfo['type'];
export interface DataChangeInfo extends EventInfo {
  reason: DataChangeReason;
  /** セルの値が変わった時だけ、変わったセルの一覧（onAfterChange と同じ形）。無い時は、行の並び・数・全体が変わった（全部を見直す）。 */
  changes?: ChangeItem[];
}
/** 貼り付け・コピー・切り取りの知らせ。data は2次元配列（前の知らせで書き換えると差し替え）。 */
export interface ClipInfo extends EventInfo { data: string[][]; range: SelectionRange; }
/** フィルの知らせ。from＝元の範囲、to＝埋める範囲。 */
export interface AutofillInfo extends EventInfo { from: SelectionRange; to: SelectionRange; }
/** 選択範囲。r0/c0=開始、r1/c1=終了（昇順とは限らない）。 */
export interface SelectionRange { r0: number; c0: number; r1: number; c1: number; }
export interface CellCoord { r: number; c: number; }
/** 設定に渡す関数の ctx（決まり: セルの関数は (値, ctx)、行・列の単位の関数は (ctx)。docs/naming.md）。
 *  row=その行の値の配列、src=元のレコード（オブジェクトのデータの時。隠れた項目も見える／配列のデータは null）。
 *  src は `any`＝利用側が自分の行の型（`src: MyRow`）でそのまま受けられる。 */
export interface CellCtx { r: number; c: number; key: string | number | null; row: any[]; src: any; grid: TssGrid; }
/** 行の単位の関数（rowClass / rowHeaderLabel / 列の options）の ctx。options では c / key も入る。 */
export interface RowCtx { r: number; c?: number; key?: string | number | null; row: any[]; src: any; grid: TssGrid; }
/** cellClass/cellStyle の戻り値のクラス。文字列（空白区切り可）／配列／null 等（＝クラス無し）。 */
export type ClassValue = string | string[] | null | undefined | false;
/** cellStyle の戻り値。CSS プロパティのオブジェクト（`{'background':'#fde','--pct':'42%'}`）か文字列（`'background:#fde;--pct:42%'`）。 */
export type StyleValue = string | Partial<CSSStyleDeclaration> | Record<string, string> | null | undefined;
export interface SelectionInfo { range: SelectionRange; active: CellCoord; extent: CellCoord; }
/** すべての知らせ（on〜）の info に入る物。 */
export interface EventInfo { grid: TssGrid; }

/** 変更の追跡（trackChanges）: 変えたセル。 */
export interface CellChangeRecord { type: 'updated' | 'added'; r: number | null; c: number; key: string | null; oldValue: any; newValue: any; }
/** 変更の追跡（trackChanges）: 変えた行。row＝今の値・old＝元の値（オブジェクト）・src＝元のレコード（id 等の隠れた項目も）。 */
export interface ChangedRow {
  type: 'updated' | 'added' | 'removed';
  r: number | null;
  row: Record<string, any> | null;
  old: Record<string, any> | null;
  src: Record<string, any> | null;
  changes: { c: number; key: string | null; oldValue: any; newValue: any }[];
}

/** validator が弾いたセル（onInvalid / getInvalidCells）。 */
export interface Rejection { r: number; c: number; key: string | number | null; value: any; code?: string; level?: string; message?: string; }
/** 読み取り専用セルへの変更を弾いた時（onReadOnly）。 */
export interface ReadOnlyBlock { r: number; c: number; key: string | number | null; value: any; }

/** 行/列の挿入・削除の情報（onStructureChange / onBeforeStructureChange）。type はメソッド名と同じ。'deleteRows' なら r0/r1、'deleteColumns' なら c0/c1。
 *  飛び飛びの削除（deleteRows([…]) / deleteColumns([…])・右クリック「N 行を削除」）では onBeforeStructureChange が**まとめて1回**呼ばれ、
 *  rows / cols に対象の一覧（昇順）、count に件数が入る。 */
export interface StructureInfo { type: 'insertRow' | 'insertRows' | 'deleteRows' | 'insertColumn' | 'deleteColumns'; /** やり直し・取り消しの時だけ。 */ source?: 'undo' | 'redo'; rows?: number[]; cols?: number[]; count?: number; [k: string]: any; }

/** validator の戻り値: true=OK / 文字列=エラー文 / オブジェクト=メッセージカタログ解決用。 */
export type ValidatorResult = true | string | { code: string; params?: Record<string, any>; level?: string };

/** 列定義（options.columns[c]）。`data` は data オブジェクトのキー（または列 index）。 */
export interface ColumnDef {
  /** data オブジェクトのキー。配列データなら省略可（位置で対応）。 */
  data?: string | number;
  /** ヘッダ見出し（headers より優先）。 */
  title?: string;
  /** セルタイプ。既定 'text'。 */
  type?: CellType;
  /** dropdown の選択肢。関数を渡すと**行ごとに異なる依存ドロップダウン**（例: 都道府県→市区町村）。
   *  `(r, row)=>[…]` の row はその行の値配列（`grid.data[r]`）。静的配列は全行共通（後方互換）。 */
  options?: Array<string | { value: string; label?: string }>
    | ((ctx: RowCtx) => Array<string | { value: string; label?: string }>);
  /** タッチでのドロップダウンの一覧（表全体の `touchPicker` をこの列だけ上書き）。 */
  touchPicker?: 'list' | 'native';
  /** タッチでのドロップダウンの開き方（表全体の `touchDropdown` をこの列だけ上書き）。 */
  touchDropdown?: 'tap' | 'secondTap';
  /** true で初期非表示（hiddenColumns の列定義版）。setColumns で差し替えた時も反映。値は getRows に含まれる。 */
  hidden?: boolean;
  /** 列ごとの初期幅(px)。列定義に同居＝並べ替え/コピペで幅が追従。 */
  width?: number;
  /** この列で表の幅を吸収する（置き場の幅に合わせて伸び縮み）。`width` が出発点で、`minWidth`〜`maxWidth` の範囲。
   *  縮めて最小に達したらそこからは横スクロール。数値は配分の重み（flex 列が複数の時）。flex 列がある表では stretchH より優先。
   *  flex 列が全部 maxWidth に当たって余った幅は、stretchH があれば flex でない列に回す（'last'=最後の列／'all'=均等）。 */
  flex?: boolean | number;
  /** 列の最小幅(px)。flex の伸び縮み・ドラッグ・自動調整で効く。 */
  minWidth?: number;
  /** 列の最大幅(px)。flex の伸び縮み・ドラッグ・自動調整で効く。 */
  maxWidth?: number;
  /** false でこの列だけリサイズ禁止。 */
  resizable?: boolean;
  /** この列の見出し（th）に付けるクラス（空白区切りで複数可）。見出しの文字は変えない。例 `'tss-required'` ＋ CSS `.tss-required::after { content: ' *' }`。 */
  headerClass?: string;
  /** 列既定の水平/垂直整列。 */
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  /** 列単位の読み取り専用。関数でセル単位判定も可。 */
  readOnly?: boolean | ((value: any, ctx: CellCtx) => boolean);
  /** 読み取り専用のセルでピッカー▾/アイコンを消す（表全体の `hidePickerOnReadOnly` の列版）。 */
  hidePickerOnReadOnly?: boolean;
  /** 矢印（←→）・Tab・Enter の左右の移動でこの列を飛ばす（クリックでは選べる）。左に固定した見出しの列（日・曜など）に。 */
  skipNav?: boolean;
  /** 編集を始めた時に中身を全部選ぶか（打てば置き換わる）。既定は、クリックで開く部品（`openOnClick`）なら選ぶ・F2 ならつなげる（部品の `selectOnEdit` があればそれ）。`true`＝F2 でも選ぶ・`false`＝クリックでも選ばない。 */
  selectOnEdit?: boolean;
  /** 入力検証。編集/貼付/フィルの全経路に効く。 */
  validator?: (value: any, ctx: CellCtx) => ValidatorResult;
  /** カスタム編集UI（薄いオブジェクト契約 or それを返す関数）。 */
  editor?: EditorDef | (() => EditorDef);
  /** `type:'date'` の列の細かさ。`'day'`（既定）＝値 `'YYYY-MM-DD'`／`'month'`＝年月・値 `'YYYY-MM'`／`'year'`＝年・値 `'YYYY'`。
   *  打てる形: 年月 `2026/01`・`2026/1`・`202601`・`2026年1月`（日付を貼っても年月に）／年 `2026`・`2026年`・`2026年度`。全角も可。
   *  表示は `format`（`'yyyy/mm'`・`'yyyy年m月'`・`'yyyy年度'`）。Ctrl+; は今月・今年。TssCalendar を `editor` にすると月の一覧・年の一覧で開く。 */
  unit?: 'day' | 'month' | 'year';
  /** 年度の始まりの月（1〜12・既定 1＝暦の年）。`unit:'month'`/`'year'` の列で効く。値は変わらず、「今」の数え方とカレンダーの並びが変わる:
   *  年の列＝Ctrl+; とカレンダーの「今年」が年度（4 なら 2027年2月＝`2026`）／年月の列＝カレンダーが「2026年度」の 4月〜3月で並ぶ。
   *  年度は**始まりの年**で数える（2026年度＝2026年4月〜2027年3月）。 */
  fiscalStart?: number;
  /** 入力の正規化（保存値へ変換）。 */
  parse?: (input: string, ctx: CellCtx) => any;
  /** 表示の整形（保存値→表示）。文字列 or 宣言的 CellFormat or 関数。
   *  関数は `(value, { r, c }, row)`＝第3引数 `row` はその行の値配列（`grid.data[r]`・options と同形）。
   *  html:true 併用でセル内にボタン/アイコン等の HTML を描ける（空セルでも実行される）。 */
  format?: string | object | ((value: any, ctx: CellCtx) => string);
  /** true で、セルが空でも関数 `format` を呼ぶ（既定 false＝空はそのまま空）。
   *  値を持たず行から計算して見せる列（金額＝数量×単価 など）に。例 `{ readOnly:true, formatEmpty:true, format:(v,{r},row)=>… }` */
  formatEmpty?: boolean;
  /** 並べ替えに使う値（sortBy・sortByCols・TssSort・並べ替え中の appendRows の差し込み位置）。セルの値の代わりにこの値で比べる＝見た目も値も変えない。
   *  表示用の文字の日時を元の日時で（`(v, { src }) => src.createdAt`）／漢字を読みで（`(v, { src }) => src.nameKana`）並べる時に。
   *  数は大きさ・文字は辞書の順・Date は時刻で比べる。空（'' / null）は昇順でも降順でも最後。1行につき1回だけ呼ぶ。
   *  ctx.r は今の行番号（絞り込みで隠れた行は -1）＝行の値は ctx.row / ctx.src で取る。 */
  sortValue?: (value: any, ctx: CellCtx) => any;
  /** false でこの列を変更の追跡（trackChanges）の対象から外す（計算で出す列など）。 */
  trackChanges?: boolean;
  /** 数値型: 千区切り表示。 */
  thousands?: boolean;
  /** 数値型: 接頭辞（例 '¥'）。 */
  prefix?: string;
  /** 値/行を見てセルに付与する CSS クラス（条件付き書式）。**引数は `(value, { r, c, row, src })`**（第1引数がそのセルの値）。
   *  全部の列に効かせるなら `columnDefaults.cellClass`（同じ形）。 */
  cellClass?: (value: any, ctx: CellCtx) => ClassValue;
  /** セル単位のインラインスタイル（連続色・データバー等）。**引数は `(value, { r, c, row, src })`**。 */
  cellStyle?: (value: any, ctx: CellCtx) => StyleValue;
  /** true で表示だけ生HTML（値はテキスト保存のまま）。 */
  html?: boolean;
  /** 列単位の折り返し。 */
  wordWrap?: boolean;
  /** 列単位の … 省略（溢れた文字を省略記号で切る／ホバーで全文を title 表示）。値・コピー・編集は不変＝見え方だけ。折り返し(wordWrap)と同時なら折り返しが優先。 */
  ellipsis?: boolean;
  /** 複数行(改行)入力を有効化。編集は隠し textarea（IME 直打ち対応）、表示は改行保持(pre-wrap)。行高は自動で伸びないので rowHeights 等で確保する。 */
  multiline?: boolean;
  /** 空セルの薄いヒント文字。 */
  placeholder?: string;
  /** 打てる文字（1文字に当てる正規表現 or `(ch) => boolean`）。例 `/[0-9]/`（数字だけ）・`/[ァ-ヶー　]/`（全角カタカナ）。
   *  編集中は合わない文字を入れない（日本語入力は確定した時に落とす）・貼り付け・setValue も落とす。validator はそのまま効く。
   *  全角は1文字ずつ: そのまま合えば残す → 半角にして合えば半角で（`０１２`→`012`）→ 合わなければ落とす。`zenkaku: false` で半角にして見るのをやめる。
   *  表の外の欄では `TssGrid.allowCharsFilter(col, text)`。 */
  allowChars?: RegExp | ((ch: string) => boolean);
  /** スマホのキーボードの種類（セルの編集欄の inputmode）。`'numeric'` で数字のキーボード。 */
  inputMode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  /** false で全角→半角の変換をしない（number の parse・allowChars）。 */
  zenkaku?: boolean;
  /** 桁数(文字数)の上限。編集中はそれ以上打てない・貼り付け/setValue は切り詰める。 */
  maxLength?: number;
  /** checkbox 列: false で見出しの全選択チェックを出さない。 */
  headerCheckbox?: boolean;
  /** checkbox 列を**ラジオ**に（1つの行しか選べない一覧）。丸いラジオで描き、見出しの全選択は出さない。
   *  行に入れるとほかの行は外れる（クリック・Space・貼り付け・setValue のどれでも・Undo 一発で戻る）。入っている行をもう一度押しても外れない。
   *  外すのは `setValue(r, c, '')` か `setColumnChecked(c, false)`。フィルタで隠れている行のチェックも外れる。 */
  radio?: boolean;
  /** false＝スマホ・タブレットで、選んだセルが全部この列の時は選択の丸を出さない（丸のメニュー・フィル■も出ない）。タップで選ぶ・長押しメニューはそのまま。
   *  ほかの列にまたがる選択では出す。PC には影響しない。読み取ってコピーしたい列は付けずにおく。 */
  touchSelect?: boolean;
  /** 入れる所の色（CSS 変数 `--tg-input-bg`）をこの列に塗るか。既定はチェック・ラジオの列（行を選ぶ列）だけ塗らない。
   *  false＝塗らない／true＝チェックの列でも塗る。読み取り専用のセルはどちらでも読み取り専用の色。 */
  inputBg?: boolean;
  /** TssFilter: 1つのセルに複数の値がある列（「Java, Python, Vue」）。「値を選択」の一覧を分けた値で並べ、チェックした値のどれかを含む行を残す（OR）。
   *  文字列/正規表現で分ける（分けた値の前後の空白は取る）か、`(value, row) => 配列`。部分一致・前方一致はセルの文字全体に対して。 */
  filterSplit?: string | RegExp | ((value: any, ctx: CellCtx) => any[]);
  [k: string]: any;
}

/** 全列の既定（options.columnDefaults）。列の設定と同じ形で、列ごとの物（data・title・hidden）は書けない。 */
export interface ColumnDefaults extends ColumnDef {
  data?: never;
  title?: never;
  hidden?: never;
}

/**
 * 色のテーマ（setTheme / options.theme）。キーは CSS 変数の --tg- を取って camelCase（--tg-header-bg → headerBg）。
 * ① 元の色（下の項目）を決めれば、② 作る色（選択中・hover・アイコン・小窓）は自動で作られる。
 * headerBg / cellBg / accent を渡して文字色（headerFg / fg / accentFg）を省いた時は、背景の明るさから白か黒を選ぶ。
 * ② も1つずつ決められる（selectedHeaderBg・selectedBg・headerAccent など。一覧は tssgrid.css の先頭）。'--tg-xxx' のまま書いても可。
 */
export interface TssTheme {
  /** 同梱テーマ等の名前（data-tg-theme の値）。色と一緒に渡すとそのテーマの上に色を重ねる。省略は 'custom'。 */
  name?: string;
  /** セル・小窓の背景 */
  cellBg?: string;
  /** 文字 */
  fg?: string;
  /** セル罫線 */
  border?: string;
  /** 外枠 */
  frameBorder?: string;
  /** ヘッダ/行番号の背景 */
  headerBg?: string;
  /** ヘッダの文字 */
  headerFg?: string;
  /** 選択枠・プルダウンの選択中 */
  accent?: string;
  /** アクセント色の上の文字 */
  accentFg?: string;
  /** 編集枠・カレンダー等の選択中 */
  editAccent?: string;
  /** 誤り・削除の赤 */
  invalidFg?: string;
  /** 変更の印 */
  changed?: string;
  radius?: string;
  fontSize?: string;
  /** ヘッダの上で点く色（並べ替えの向き） */
  headerAccent?: string;
  /** 選択中のヘッダの背景 / 文字 */
  selectedHeaderBg?: string;
  selectedHeaderFg?: string;
  /** 選択中のセルの背景 */
  selectedBg?: string;
  /** ② 作る色（そのほか。意味は tssgrid.css の先頭の一覧） */
  boxColor?: string; boxWidth?: string; cellFg?: string; colHeaderBg?: string; copyBoxColor?: string; crosshairColBg?: string; crosshairRowBg?: string; danger?: string; disabledFg?: string; editBg?: string; editFg?: string; editInvalid?: string; editInvalidBg?: string; fillPreviewColor?: string; filterHoverBg?: string; filterHoverFg?: string; filterIcon?: string; filteredBg?: string; frameBg?: string; frozenEdgeColor?: string; headerIcon?: string; iconFg?: string; inputBg?: string; invalidBg?: string; invalidSelectedBg?: string; loadingBg?: string; loadingShine?: string; menuBg?: string; menuFg?: string; menuSeparator?: string; multilineMark?: string; placeholderFg?: string; readonlyBg?: string; readonlyFg?: string; readonlySelectedBg?: string; resizeGuideColor?: string; rowDeleteBg?: string; rowHeaderBg?: string; rowHeaderFg?: string; sortAccent?: string; sortDim?: string; sortHoverFg?: string; sortOff?: string; toggleAccent?: string; toggleBorder?: string; toggleFg?: string; toggleHoverBg?: string;
  /** 表の外に開く小窓の共通の色（カレンダー・プルダウン・フィルタ等） */
  popupAccent?: string; popupAccentFg?: string; popupBg?: string; popupBorder?: string; popupButtonBg?: string; popupDanger?: string; popupDangerBg?: string; popupEditAccent?: string; popupFaintFg?: string; popupFg?: string; popupHolidayBg?: string; popupHoverBg?: string; popupLine?: string; popupSaturdayFg?: string; popupSecondaryFg?: string; popupShadow?: string;
  /** 小窓ごとの色（そのプラグインの小窓だけ変えたい時） */
  calendarAccent?: string; calendarAccentFg?: string; calendarBg?: string; calendarBorder?: string; calendarFaintFg?: string; calendarFg?: string; calendarFont?: string; calendarHolidayBg?: string; calendarHoverBg?: string; calendarRadius?: string; calendarSaturdayFg?: string; calendarSundayFg?: string; calendarWeekdayFg?: string; datetimeAccent?: string; datetimeAccentFg?: string; datetimeBg?: string; datetimeBorder?: string; datetimeDanger?: string; datetimeFg?: string; datetimeFont?: string; datetimeHoverBg?: string; datetimeRadius?: string; datetimeSecondaryFg?: string; timeAccent?: string; timeAccentFg?: string; timeBg?: string; timeBorder?: string; timeFg?: string; timeFont?: string; timeHoverBg?: string; timeRadius?: string; autocompleteAccent?: string; autocompleteBorder?: string; autocompleteHoverBg?: string; autocompleteInputBorder?: string; commentAccent?: string; commentBg?: string; commentBorder?: string; commentBubbleBg?: string; commentBubbleBorder?: string; commentBubbleFg?: string; commentButtonBg?: string; commentDanger?: string; commentDangerBg?: string; commentFg?: string; commentHoverBg?: string; commentMark?: string;
  /** CSS 変数の名前のまま */
  [cssVar: `--tg-${string}`]: string | undefined;
}

/** new TssGrid(container, options) のオプション。 */
export interface TssGridOptions {
  headers?: string[];
  /** 初期データ。2次元配列 or オブジェクト配列。 */
  data?: any[][] | Record<string, any>[];
  /** 渡すと複数グリッドで Undo を共有。 */
  history?: HistoryManager;
  name?: string;
  /** 表の下にデータの中身を出す（開発時の確認用）。 */
  showDump?: boolean;
  /** Enter 確定後の移動方向（既定 'down'）。Shift で逆。実行時に書換可。 */
  enterMoves?: MoveDir;
  /** Tab 確定後の移動方向（既定 'right'）。Shift で逆。実行時に書換可。 */
  tabMoves?: MoveDir;
  /**
   * 一覧をクリックして選んだ時も enterMoves の向きへ進む（プルダウン・TssCascade・TssCombo・TssCalendar・TssTime の「決定」など、部品の commit 全部）。既定 false＝そのセルに残る。
   * 部品の中で Enter・Tab で決めた時は、これに関わらず enterMoves・tabMoves へ進む。Esc・外側を押して閉じた時は動かない。実行時に書換可。
   */
  pickMoves?: boolean;
  initialCell?: [number, number] | { r: number; c: number | string };
  /** 入力フロー制御。Enter/Tab の移動先を上書き（null で既定方向）。入力セルだけ巡回できる。 */
  nextCell?: (info: { r: number; c: number; key: string | number | null; /** 押したキー（DOM の event.key と同じ）。 */ by: 'Enter' | 'Tab'; shift: boolean; grid: TssGrid }) => { r: number; c: number } | null;
  columns?: ColumnDef[];
  /** 全列の既定。ここに書いた列の設定は全部の列に効く（列に同じ設定があれば列が勝つ）。data・title・hidden は列ごとの物なので効かない。
   *  例: 全セルの条件付き書式 `columnDefaults: { cellClass: (v, { r, c }) => c === 0 ? 'lbl' : '' }`（引数は列の cellClass と同じ）。
   *  作る時の値を写して使う（後からこのオブジェクトを書き換えても効かない＝変える時は setColumnDefaults に新しい既定を渡す）。
   *  0.1.x の表全体の cellClass / cellStyle（引数が (r, c, value, row, src)）はこれに変わった。 */
  columnDefaults?: ColumnDefaults;
  /** 行ごとに `<tr>` へ付与する CSS クラス（**行に色を付けるならこれ**）。`(r, row, src)` で呼ばれ、文字列/配列を返す。
   *  編集でセルが再描画されると即追従。CSS は `.tssgrid tr.クラス > td { … }` のように行単位で当てる。 */
  rowClass?: (ctx: RowCtx) => ClassValue;
  /** 検証NG時。'revert'=元に戻す / 'keep'=赤く警告して残す。 */
  invalidMode?: 'revert' | 'keep';
  invalidTitle?: boolean;
  /** エラーの共通メッセージカタログ。 */
  messages?: Record<string, any> | ((info: { code: string; params?: any; level?: string }) => string);
  pasteOverflow?: 'clip' | 'error';
  /** 貼付元の行数がグリッド行数を超える時、不足分を insertRows で一括生成してから貼る（既定 false=従来のクランプ）。行生成＋値貼付は1回の undo で戻る。maxRows 上限内・超過分は pasteOverflow に従う。 */
  pasteAutoGrow?: boolean;
  colWidths?: number[] | Record<string, number>;
  rowHeights?: number[] | Record<string, number>;
  defaultColWidth?: number;
  defaultRowHeight?: number;
  minColWidth?: number;
  minRowHeight?: number;
  resizeMode?: 'preview' | 'live';
  /** 左から固定する列数。freezeColumns(n) でも変更可。 */
  frozenCols?: number;
  /** 上から固定する行数。freezeRows(n) でも変更可。frozenCols 併用で四隅固定。 */
  frozenRows?: number;
  /** ヘッダ結合（複数段見出し）。最下段がリーフ＝実列。 */
  nestedHeaders?: Array<Array<string | { label: string; colspan?: number }>>;
  width?: number | string;
  height?: number | string;
  resizeCols?: boolean;
  resizeRows?: boolean;
  /** false で選択カーソルを非表示（表示専用グリッド向け・内部選択は保持）。 */
  cursor?: boolean;
  stretchH?: 'none' | 'last' | 'all';
  /** 変えたセルを覚える（既定 false）。最後に commitChanges / setData した時の値と比べる＝Undo・同じ値に戻したら印が消える。
   *  印＝セルに tg-changed（左上の小さな三角）・行に tg-row-changed（左端の線）。色は CSS 変数 --tg-changed。 */
  trackChanges?: boolean;
  /** 長い見出しを列幅で折り返す（ヘッダ行が伸び、固定行もそれに合わせて下がる）。既定 false＝1行で切る。 */
  headerWrap?: boolean;
  rowHeaders?: boolean;
  /** 行番号列の幅(px)。指定しない時は自動（4桁まで 40・5桁から番号の桁に合わせて広がり、行が増えて桁が上がっても追従）。指定するとその幅に固定。 */
  rowHeaderWidth?: number;
  /** 行ヘッダの表示内容。未指定=行番号(r+1) / false=数字なし(空) / (r)=>文字列=カスタム表示。 */
  rowHeaderLabel?: false | ((ctx: RowCtx) => string | number);
  /** 行のドラッグ並べ替え。true=行ヘッダーセルの ⠿ アイコンを掴んで移動 / 'header'=行ヘッダーセル全体が移動ハンドル（クリック=選択／ドラッグ=移動）。 */
  rowReorder?: boolean | 'header';
  /** 行ヘッダーの ⠿ マークの位置。'before'=番号の前（既定）/ 'after'=番号の後 / false=マークを出さない。 */
  rowReorderMark?: 'before' | 'after' | false;
  /** 右端に非データの「削除列」（🗑）を1列出す。既定 false。クリックで deleteRows（右クリック→行を削除と同一経路・1 undo で復活）。
   *  最後の1行（0行にはできない）は削除でなく「中身クリア（行は残す）」＝🗑 は無効にならず内容だけ空に（readOnly はスキップ・1 undo で復活）。
   *  minRows>1 のロック時は下限で🗑 を無効表示（削除もクリアもしない）。allowDeleteRows:false なら列ごと出さない。
   *  getRows/getData/toCSV・列インデックス・列選択/リサイズ/reorder の対象外。 */
  rowDelete?: boolean;
  /** 削除列の幅(px)。既定 36。 */
  rowDeleteWidth?: number;
  /** 仮想スクロール（ウィンドウイング）。大量行を可視窓だけ描画。true か { buffer:窓上下バッファ行数(既定6) }。
   *  行ごとの高さ（rowHeights・setRowHeight）は使える。固定行列・折り返し・セル結合は非対応（指定時は自動無効化）。 */
  virtual?: boolean | { buffer?: number };
  colHeaders?: boolean;
  /** 初期で隠す列（番号か data キー）。列定義の `columns[c].hidden: true` でも可。 */
  hiddenColumns?: (number | string)[];
  wordWrap?: boolean;
  /** グリッド全体の … 省略（溢れた文字を省略記号で切る／ホバーで全文を title 表示）。列単位は columns[c].ellipsis。見え方だけ＝値・コピー・編集は不変。 */
  ellipsis?: boolean;
  /** multiline 列の Enter 挙動。'commit'(既定・Excel風): Enter=確定 / Alt+Enter=改行。'newline'(メモ帳風): Enter=改行 / Ctrl+Enter=確定。 */
  multilineEnter?: 'commit' | 'newline';
  /** multiline セル右上の「複数行」ヒント表示（既定 true）。色は CSS 変数 --tg-multiline-mark。false で非表示。 */
  multilineMark?: boolean;
  /** multiline 編集時に伸びる箱の最大行数（既定 10）。超えた分はボックス内スクロール。ビューポート/wrap を超える時はそちらが優先。 */
  multilineEditMaxLines?: number;
  placeholder?: string;
  className?: string;
  /** この表だけの色のテーマ。同梱テーマの名前（themes/tss-theme-xxx.css を読み込んでおく）か色の指定。ページ全体は TssGrid.setTheme。 */
  theme?: string | TssTheme;
  /** カーソル（active）の行と列に薄い背景（長い表で今の行・列を見失わない）。true＝行と列／'row'＝行だけ／'col'＝列だけ（既定 false）。
   *  行の <tr> に tg-crosshair-row、列のセルに tg-crosshair-col。色は CSS 変数 --tg-crosshair-row-bg / --tg-crosshair-col-bg（既定はごく薄い青・テーマ時はアクセント色から）。
   *  範囲選択中も active の行・列だけ。cellClass・rowClass・読み取り専用・選択・検証NG の色より下（そちらが見える）。編集中も付けたまま。 */
  crosshair?: boolean | 'row' | 'col';
  /** false でフィル完全OFF。詳細指定も可。 */
  fillHandle?: boolean | { direction?: 'vertical' | 'horizontal' | 'both'; autoInsertRow?: boolean };
  /** タッチ端末の範囲選択（選択の左上と右下の角の丸・Excel のスマホ版と同じ）。丸を引けば反対の角を起点に伸縮、タップした時・引いて離した時にメニュー（横一列のバーを選択の上に）
   *  （切り取り・コピー・貼り付け・内容をクリア・フィル）。「フィル」で右下の丸がフィル■に替わる（引き終わる・ほかをタップで丸に戻る）。
   *  既定 'both'＝縦横どちらへも（斜めで四角）／'vertical'=行方向だけ／'horizontal'=列方向だけ／false=出さない（タッチでもフィル■を常に出す）。PC（マウス）には出ない。 */
  touchSelect?: boolean | 'both' | 'vertical' | 'horizontal';
  /** 表の端（先頭/最終行・最初/最後の表示列）に接した角の丸の扱い。既定 'keep'＝残す（端側から縮められる）。
   *  'hide'＝隠す（もう外へは伸ばせないので丸を減らして誤タッチを防ぐ）。
   *  どちらでも、端で1マス幅の丸は伸ばすも縮めるも出来ないので常に隠す（例: 左上のセル1つを選んだ時の左上の丸）。 */
  touchSelectEdge?: 'keep' | 'hide';
  /** タッチでのドロップダウン（type:'dropdown'）の開き方。既定 'tap'＝タップ1回で開く。
   *  'secondTap'＝1回目は選択だけ（丸ハンドルで範囲選択できる）・同じセルをもう一度タップで開く（スマホ版 Excel 流）。
   *  `columns[c].touchDropdown` で列単位に上書き可。PC（マウス）は常にクリック1回で開く。 */
  touchDropdown?: 'tap' | 'secondTap';
  /** タッチでのドロップダウンの一覧。`'list'`（既定）=表が出す自前の一覧（指で押しやすい・開いたまま別セルのタップで次が開く・キーボードの出入りで閉じない）／
   *  `'native'`=ブラウザ純正のピッカー（`<select>`）。`columns[c].touchPicker` で列単位に上書き可。PC（マウス）は常に純正。 */
  touchPicker?: 'list' | 'native';
  /** 不正値を弾いて巻き戻した時にセルを短く赤く点滅（既定 true）。false で無効。 */
  flashInvalid?: boolean;
  /** 読み取り専用セルのピッカー▾/アイコンを消す（既定 false＝表示）。`columns[c].hidePickerOnReadOnly` で列単位も可。 */
  hidePickerOnReadOnly?: boolean;
  /** Tab/Enter の送りで読み取り専用セルを飛ばす（伝票入力向け＝編集する所だけ移動）。既定 false。 */
  navSkipReadOnly?: boolean;
  autoColumnSize?: boolean | number;
  copyPaste?: boolean;
  /** 共有エディタへのブラウザ自動入力（Chrome の「ポイントカード/住所/支払い」等）を強めに抑止する。既定 false。
   *  通常は name + autocomplete='off' で抑止するが、Chrome は loyalty/payment 系で 'off' を無視することがある。
   *  true にすると autocomplete='new-password' に切り替えて確実に止める（副作用として環境により鍵アイコンや生成PW提案が出る場合あり＝opt-in）。
   *  周囲に自前のラベル付き `<input>`（フォーム塊）を並べる埋め込み画面で有効。 */
  suppressAutofill?: boolean;
  /** データが0件の時に空の行を1行出すか。既定 true（今までどおり）。false＝見出しだけにして行を出さない（見るだけの一覧で中身の無い行を出さない）。
   *  setData([]) で0件にした時も同じ。minRows / minSpareRows を指定した時はそちらが効く（false でもその行数は出す）。 */
  emptyRow?: boolean;
  minSpareRows?: number;
  autoWrapRow?: boolean;
  autoWrapCol?: boolean;
  minRows?: number;
  maxRows?: number;
  minCols?: number;
  maxCols?: number;
  /** グリッド全体を読み取り専用（ビューア用途）。 */
  readOnly?: boolean;
  /** 右クリックメニュー。true=既定 / false=無効 / 配列 or {items} =構成（組込キー文字列＋カスタム MenuItem）。 */
  contextMenu?: boolean | Array<string | MenuItem> | { items: Array<string | MenuItem> };
  /** メニュー項目のアイコン（既定 true）。右クリックのメニューは左に、タッチの選択の丸のバーは上に出す。false で文字だけ。 */
  contextMenuIcons?: boolean;
  /** Ctrl+ヘッダで行/列を飛び飛び複数選択（既定 true）。false で Ctrl+クリックは単一選択に戻る。 */
  disjointSelect?: boolean;
  allowInsertRows?: boolean;
  allowDeleteRows?: boolean;
  allowInsertCols?: boolean;
  allowDeleteCols?: boolean;
  /** 独自のショートカット（addShortcut と同じ形の配列）。 */
  shortcuts?: Shortcut[];
  /** 組込ショートカット Ctrl+;（今日）/ Ctrl+:（現在時刻）を有効化（既定 true）。 */
  dateShortcuts?: boolean;
  /** 組込ショートカット Ctrl+D（上をコピー=fill down）/ Ctrl+R（左をコピー=fill right）を有効化（既定 true）。 */
  fillShortcuts?: boolean;
  /** Ctrl+; が「date 型でない列」に入れる日付形式（既定 'YYYY-MM-DD'）。トークン YYYY/MM/DD、または (d:Date)=>string。date 列は列の仕組み（ISO 保存＋列 format 表示）に従う。 */
  todayFormat?: string | ((d: Date) => string);
  /** Ctrl+: が「time 型でない列」に入れる時刻形式（既定 'HH:MM'）。トークン HH/mm、または (d:Date)=>string。time 列は 'HH:MM' 保存。 */
  nowFormat?: string | ((d: Date) => string);
  /** プラグイン（関数・init を持つオブジェクト・registerPlugin で登録した名前）。表を作り終えてから順に初期化。 */
  plugins?: TssGridPlugin[];

  // ---- イベント / コールバック -------------------------------------------
  // 決まり（docs/naming.md）: 引数は info 1つ（info.grid 入り）／取り消せる「前」は onBeforeX で false を返す・中身は info を書き換える／
  // 対は onBeforeX・onAfterX、対の無い物は onX。grid.on('afterChange', fn) でも付けられる（戻り値を呼ぶと外れる）。
  /** 確定の直前。false で全部取り消し、info.changes[i].newValue を書き換えると整形。undo / redo では呼ばない。 */
  onBeforeChange?: (info: ChangeInfo) => boolean | void;
  /** 確定の直後（undo / redo も）。保存・再計算に。 */
  onAfterChange?: (info: ChangeInfo) => void;
  /** 検証で弾いた時。 */
  onInvalid?: (info: InvalidInfo) => void;
  /** 読み取り専用セルを変えようとした時（値は変わらない・知らせだけ）。貼り付け/Delete/フィルに加え、
   *  打鍵（value＝打った文字）・F2・ダブルクリック・チェックのトグルでも source:'edit' で呼ばれる。クリックで選んだだけでは呼ばれない。 */
  onReadOnly?: (info: ReadOnlyInfo) => void;
  /** 値が変わった時（どの経路でも。描き直しだけでは呼ばない）。変更があったかの印・保存ボタンの有効化などに。 */
  onDataChange?: (info: DataChangeInfo) => void;
  onEditStart?: (info: EventInfo & { r: number; c: number; key: string | number | null; value: any }) => void;
  onEditEnd?: (info: EventInfo & { r: number; c: number; key: string | number | null; oldValue: any; newValue: any; canceled: boolean }) => void;
  /** false で選択を変えない。 */
  onBeforeSelectionChange?: (info: SelectionInfo & EventInfo) => boolean | void;
  onAfterSelectionChange?: (info: SelectionInfo & EventInfo) => void;
  /** false で取り消し。info.data を書き換えると差し替え。 */
  onBeforePaste?: (info: ClipInfo) => boolean | void;
  onAfterPaste?: (info: ClipInfo) => void;
  /** 範囲を超える貼り付けを止めた時（pasteOverflow:'error'）。 */
  onPasteOverflow?: (info: EventInfo & { anchor: CellCoord; height: number; width: number; rows: number; cols: number; overRows: number; overCols: number }) => void;
  /** false で取り消し。info.data を書き換えると差し替え。 */
  onBeforeCopy?: (info: ClipInfo) => boolean | void;
  onAfterCopy?: (info: ClipInfo) => void;
  /** false で取り消し。info.data を書き換えると差し替え。 */
  onBeforeCut?: (info: ClipInfo) => boolean | void;
  onAfterCut?: (info: ClipInfo) => void;
  /** 行・列の挿入/削除の前。false で取り消し。 */
  onBeforeStructureChange?: (info: StructureInfo & EventInfo) => boolean | void;
  onAfterStructureChange?: (info: StructureInfo & EventInfo) => void;
  /** 行の移動の確定後（from=元の先頭行, to=新しい先頭行, count=行数）。Undo/Redo で戻した・やり直した時も呼ぶ（info.source = 'undo' / 'redo'）。 */
  onRowMove?: (info: EventInfo & { from: number; to: number; count: number; source?: 'undo' | 'redo' }) => void;
  /** フィルの前。from＝元の範囲、to＝埋める範囲。false で取り消し。 */
  onBeforeAutofill?: (info: AutofillInfo) => boolean | void;
  onAfterAutofill?: (info: AutofillInfo) => void;
  /** キーを押した時（表が処理する前）。false か info.event.preventDefault() で表の既定の動きをしない。 */
  onBeforeKeyDown?: (info: EventInfo & { event: KeyboardEvent }) => boolean | void;
  /** 列の見出しをクリックした時（列を選ぶ前）。false で列を選ばない（自前の並べ替え UI など）。 */
  onBeforeHeaderClick?: (info: EventInfo & { c: number; key: string | number | null; event: MouseEvent }) => boolean | void;
  /** 各列の見出し th を作った後（描き直すたびに呼ぶ）。並べ替えのアイコン等の要素を差し込む用。 */
  onHeaderRender?: (info: EventInfo & { th: HTMLTableCellElement; c: number; key: string | number | null }) => void;
  /** 実際に描く列幅が変わった時（ドラッグ・setColumnWidth・stretchH・flex の伸び縮み・列の表示切替・行番号の列が桁で広がった時）。widths は列ごと（隠し列は 0）。 */
  onColumnWidthsChange?: (info: EventInfo & { widths: number[] }) => void;
  /** 非破壊フィルタ（filter / clearFilter）の適用・解除の後。count=見えている行数, total=全行数, cleared=解除した時 true。 */
  onFilter?: (info: EventInfo & { count: number; total: number; cleared?: boolean }) => void;
  /** 遅延ロード(push): 描画窓が変わった時。未取得(PENDING)行を fillRows で埋めるきっかけ。
   *  @experimental */
  onViewportChange?: (info: EventInfo & { start: number; end: number }) => void;
  /** 遅延ロード(push): dataComplete=false で sort/filter の要求が来た時。エンジンはローカル計算せず、これで知らせ＋パージ＝プラグインがサーバ側で並べ替え/絞り込みして setRowCount+fillRows し直す。
   *  @experimental */
  onSortFilterChange?: (info: EventInfo & { type: 'sort' | 'filter'; sort?: any; filter?: any }) => void;
  // ※ 任意キーの受け皿（[k: string]: any）は持たない＝オプション名の書き間違い（maxRowz 等）を型エラーで気づけるように。
  //   本体が読むオプションはすべてここに宣言済み（列ごとの拡張キーは ColumnDef 側で受ける＝プラグインが列に設定を足すため）。
}

/** プラグイン: grid を受け取る関数か、init(grid) を持つオブジェクトか、registerPlugin で登録した名前。返した物が usePlugin / getPlugin の戻り値。 */
export type TssGridPlugin = ((grid: TssGrid, opts?: any) => any) | { init(grid: TssGrid, opts?: any): any; pluginName?: string } | string;

/** 独自のショートカット（options.shortcuts / addShortcut）。 */
export interface Shortcut {
  /** removeShortcut で外す時の名前。 */
  name?: string;
  /** 'Ctrl+K'・'Ctrl+Shift+S' など（Cmd は Ctrl 扱い）。配列で複数。 */
  keys: string | string[];
  /** 効く場面。'grid'＝セルを選んでいる時／'editor'＝編集中／'all'（既定）＝両方。 */
  context?: 'all' | 'grid' | 'editor';
  /** 押された時。true を返すと表の既定の動きも続けて行う（既定は止める）。 */
  handler: (info: { event: KeyboardEvent; context: 'grid' | 'editor'; grid: TssGrid }) => boolean | void;
}

export interface CsvOptions {
  headers?: boolean; formatted?: boolean; skipEmpty?: boolean; eol?: string;
  /** CSV数式インジェクション無害化（既定 true）。=@+- 始まりの非数値セルを ' で保護。生値が要る用途は false。 */
  sanitizeFormula?: boolean;
  delimiter?: string; [k: string]: any;
}

/** カスタム編集UIが `open` で受け取る ctx。確定は commit＝本体の関所（検証/整形/readOnly/履歴）を通る。 */
export interface EditorContext {
  grid: TssGrid; r: number; c: number; value: any; td: HTMLTableCellElement | null;
  commit(value?: any): void; cancel(): void;
  /** inline エディタのみ: true。 */
  inline?: boolean;
  /** inline エディタのみ: 打鍵/IME が入る本体の共有 input（読み取り・listen 用）。 */
  input?: HTMLInputElement | HTMLTextAreaElement;
  /** inline エディタのみ: 共有 input の値を差し替える（候補で置換する用・確定はしない）。 */
  setValue?(value: any): void;
  /**
   * inline エディタのみ: 打たれた文字を**この列の保存値**に解釈する（＝セルの確定と同じ読み方。
   * `columns[c].parse` があればそれ、無ければ型ごとの組込＝date/time/number）。解釈できなければ `null`。
   * **エディタが独自パーサを持つと本体と食い違う**ので、打った内容に追従する実装は必ずこれを使うこと。
   */
  parseCell?(value: any): any;
  [k: string]: any;
}
/** カスタム編集UIの契約（`columns[c].editor`）。 */
export interface EditorDef {
  open(ctx: EditorContext): void;
  close?(): void;
  /** セル右端に出すアイコン。 */
  icon?: string;
  /** シングルクリックで開く（ドロップダウン同様）。クリックで開いた時は中身を全部選ぶ（打てば置き換わる＝普通の欄と同じ）。 */
  openOnClick?: boolean;
  /** `true` で F2 で始めた時も中身を全部選ぶ（時刻・日付の部品など）。`false` でクリックで開いた時も選ばない。列の `selectOnEdit` が優先。 */
  selectOnEdit?: boolean;
  /**
   * `true` で「本体の共有 input に乗るエディタ」＝**打鍵の1文字目・IME 直打ちが素のテキスト列と同じに効く**。
   * 入力は本体（IME 堅牢な共有 input）に任せ、エディタは候補表示等だけを担当する型。text/number 系の列で有効
   * （dropdown/checkbox/ネイティブ日付は従来どおり対象外）。未指定なら従来のフォーカスを奪うエディタ（挙動不変）。
   */
  inline?: boolean;
  /** inline のみ: 本体より先にキーを受ける（**IME 変換中も呼ばれる**＝変換中の↑↓を奪わない実装が書ける）。`false` で本体既定を止める。 */
  onKeyDown?(e: KeyboardEvent, ctx: EditorContext): boolean | void;
  /** inline のみ: 共有 input の入力通知（候補の絞り込み用）。 */
  onInput?(value: string, ctx: EditorContext): void;
  [k: string]: any;
}

/** 右クリックメニューの項目の関数（name / disabled / hidden / callback）が受け取る info。
 *  item＝その項目の key、on＝右クリックした所、key＝その列の data キー。 */
export interface MenuInfo { item: string | null; range: SelectionRange; on: 'col' | 'row' | 'cell' | 'corner'; r: number | null; c: number | null; key: string | number | null; grid: TssGrid; }

/** 右クリックメニューのカスタム項目。name / disabled / hidden / callback は関数なら (info) で呼ばれる。 */
export interface MenuItem {
  name?: string | ((info: MenuInfo) => string);
  callback?: (info: MenuInfo) => void;
  disabled?: boolean | ((info: MenuInfo) => boolean);
  hidden?: boolean | ((info: MenuInfo) => boolean);
  danger?: boolean; separator?: boolean; key?: string; submenu?: Array<string | MenuItem>;
  /** アイコン。SVG の文字列（'<svg …>'・色は currentColor 推奨）か、絵文字などの1文字。省くと key が組込キーならその絵・無ければ空き。 */
  icon?: string;
}

/** Undo/Redo 履歴。複数グリッドで共有すると Undo タイムラインが繋がる。 */
export declare class HistoryManager {
  constructor(max?: number);
  onChange: ((h: HistoryManager) => void) | null;
  push(cmd: { apply: () => void; revert: () => void }): void;
  undo(): void;
  redo(): void;
  clear(): void;
  canUndo(): boolean;
  canRedo(): boolean;
}

/**
 * 軽量・ノービルド・日本語IME堅牢な編集グリッド。
 * @example
 * const grid = new TssGrid(document.getElementById('app'), {
 *   columns: [{ data: 'name', title: '品名' }, { data: 'qty', title: '数量', type: 'number' }],
 *   data: [{ name: 'りんご', qty: 12 }],
 * });
 */
export declare class TssGrid {
  constructor(container: HTMLElement, options?: TssGridOptions);

  /** 行数（読み取り）。絞り込み中は見えている行の数。 */
  readonly rowCount: number;
  /** 列数（読み取り・隠した列も数える）。 */
  readonly columnCount: number;
  /** 列定義（実行時参照）。 */
  columns: ColumnDef[];
  /** 表の値（行ごとの値の配列・読み取り）。書き換えは setValue / setCells / setData で。 */
  readonly data: any[][];
  /** 見出しの文字（列ごと）。 */
  readonly headers: string[];
  /** 履歴マネージャ。 */
  history: HistoryManager;
  /** Enter/Tab 確定後の移動方向（代入で即反映）。 */
  enterMoves: MoveDir;
  tabMoves: MoveDir;
  /** 一覧をクリックして選んだ時も enterMoves へ進むか（代入で即反映）。 */
  pickMoves: boolean;
  /** グリッド名（読み取り）。 */
  readonly name: string;
  /** アクティブセル（読み取り。移動は setActive）。 */
  readonly active: { r: number; c: number };
  /** 選択の伸長端（読み取り。setExtent で移動）。 */
  readonly extent: { r: number; c: number };
  /** 仮想スクロール有効か（読み取り）。 */
  readonly virtual: boolean;
  /** グリッド全体の読み取り専用（読み取り。実行時変更は setReadOnly）。 */
  readonly readOnly: boolean;

  // ---- データ -------------------------------------------------------------
  /** 全データを2次元配列で取得（コピー）。 */
  getData(): any[][];
  /** 全行をオブジェクト配列で取得（columns[c].data キー基準）。値は入力欄と同じ**文字列**（数値列も "1200"）。
   *  `{ typed: true }` で number 列→数値（空欄は null・数にならない値は文字列のまま）、checkbox 列→true/false にして返す（表の値は変えない）。 */
  getRows(opts?: GetRowsOptions): Record<string, any>[];
  /** r 行目をオブジェクトで取得（`{ typed: true }` は getRows と同じ）。 */
  getRow(r: number, opts?: GetRowsOptions): Record<string, any>;
  /** 列を縦に取得（index か data キー）。 */
  getColumn(cOrKey: number | string): any[] | undefined;
  /** 全列を「列ごとの値の配列」で取得（getRows の列方向版）。キーは data キー（無ければ見出し）。列の定義は `columns` / `getColumnDef`。 */
  getColumns(): Record<string, any[]>;
  /** 1セルの値を取得（c は index か data キー）。 */
  getValue(r: number, cOrKey: number | string): any;
  /** データを差し替え（履歴・フィルタ・整列状態はリセット）。
   *  opts.original: rows[i] の元の値（null＝足した行）。trackChanges 時、まだ保存していない直しを持ったまま入れ直す。履歴・onAfterChange は動かない */
  setData(rows: any[][] | Record<string, any>[], opts?: { original?: (any[] | Record<string, any> | null)[] }): void;
  /** 実行時に列定義を差し替える（Vue の `:columns` 変更等）。`headers` 省略時は columns から再導出。
   *  object モードは元レコード(`_src`)から新 columns で再展開、配列モードは各行を新しい列数に詰める。
   *  列構造が変わるので整列/セル単位 readOnly はクリア、frozen/選択は範囲内へクランプ。 */
  setColumns(columns: ColumnDef[], headers?: (string | { label?: string })[]): void;
  /** 全列の既定（columnDefaults）を後から差し替える（null で外す・表を描き直す）。渡した値を写して使う。
   *  列幅（width）はここでは変わらない（作る時・setColumns の時に決まる。変えるなら setColumnWidth）。 */
  setColumnDefaults(defaults: ColumnDefaults | null): void;
  /** グリッド全体の読み取り専用を実行時に切替（Vue の `:readonly` 等）。 */
  setReadOnly(flag: boolean): void;
  /** タッチの範囲選択ハンドルを実行時に切替（`touchSelect` と同じ値。第2引数で `touchSelectEdge` も切替）。 */
  setTouchSelect(v: boolean | 'both' | 'vertical' | 'horizontal', edge?: 'keep' | 'hide'): void;
  /**
   * 背景で"育てる"追記（progressive）。data 末尾へ rows を足し、可視窓＋スペーサだけ再描画する。
   * buildTable 全再描画をせず、スクロール位置・アクティブセル・フォーカス・選択・編集中のエディタと値を保ち、履歴にも積まない。
   * 「先頭ページを描く→残りを idle で appendRows」して first-paint を早める土台（既存の setData/insertRows 経路は不変）。
   * rows は現在のデータと同形（オブジェクトモードはオブジェクト配列／配列モードは行配列）。
   * 絞り込み中は、全部の行（getAllRows）に足したうえで、今の条件に合う行だけを見える行に入れる（onFilter で件数も知らせる）。
   * 並べ替え中（sortBy / sortByCols）は、足した行を今の並べ替えの位置に入れる（今の行は動かさない・カーソルは同じ行のまま）。並べ替えの後に書き換えて並びから外れた行は、位置を決める時に比べない。編集中（日本語の変換中も）に届いた行は、いったん最後に付き、編集が終わってから並べ替えの位置へ動く（打ちかけを勝手に確定しない）。
   * 0件の表の仮の空の行は、読み込んだ行に置き換わる。「行を足す」ボタンには insertRow(grid.rowCount - 1, 'below')（Undo でき、0件の表でも1行増える）。
   * @experimental
   */
  appendRows(rows: any[][] | Record<string, any>[], opts?: { keepScroll?: boolean; noHistory?: boolean }): void;
  /**
   * 遅延ロード(push・on-demand)。総行数を total に確保し、未取得ぶんを PENDING 行で埋める（virtual 前提）。
   * dataComplete=false になり、この間 minSpareRows は自動無効。onViewportChange で「今要る範囲」を受け fillRows で埋める流れ。
   * setData で解除。AG Grid の Infinite Row Model 相当を push プリミティブで。
   * @experimental
   */
  setRowCount(total: number): void;
  /**
   * 遅延ロード(push): PENDING 行 [start, start+rows.length) を実データに差し替える（onViewportChange への応答）。
   * 塗り替え範囲が可視窓に重なる時だけ窓を再描画＝スクロール/選択/アクティブは不変。全 PENDING が埋まると dataComplete=true。
   * @experimental
   */
  fillRows(start: number, rows: any[][] | Record<string, any>[]): void;
  /** 遅延ロード: 全行がロード済みなら true。setRowCount で false、全 fillRows 完了で true に戻る。 @experimental */
  readonly dataComplete: boolean;
  /** 1セルに書き込み（履歴あり・検証/onBeforeChange 経由）。force=true で readOnly 貫通。 */
  setValue(r: number, cOrKey: number | string, val: any, force?: boolean): void;
  /** 履歴に積まず・検証も通さず直接書き込み（計算列など派生値用。readOnly 貫通）。 */
  setValueRaw(r: number, cOrKey: number | string, val: any): void;
  /** 複数セルをまとめて書き込み、1 undo にする。`c` は列 index か data キー。値コピー→再計算等の batch 書き込みに。 */
  /** 複数のセルをまとめて書く（1回の Undo）。知らせは source 'api'（on() で付けた物にも届く）。opts.force=true で読み取り専用のセルも書く。
   *  値が変わったのなら、知らせだけを外から流すのでなく、これで書く＝知らせと実際の値が食い違わない。 */
  setCells(cells: { r: number; c: number | string; value: any }[], opts?: { force?: boolean }): void;
  /** アクティブセルを編集モードにする（低レベル）。`value` 指定でその値から開始、`caretEnd` でキャレット末尾。読取専用は無視。 */
  startEdit(value?: any, caretEnd?: boolean): void;
  /** アクティブセルを左上に、2次元配列を貼り付け（はみ出しは pasteOverflow ポリシー・1 undo）。 */
  pasteGrid(grid: any[][]): void;

  // ---- 並べ替え / フィルタ -------------------------------------------------
  /** 列で並べ替え（c は index か data キー）。 */
  sortBy(cOrKey: number | string, dir?: 'asc' | 'desc'): void;
  /** 多段（複数列）で並べ替え。specs は優先順（先頭=第1キー）。各段は sortBy と同じ比較規則。 */
  sortByCols(specs: Array<{ col: number | string; dir?: 'asc' | 'desc' }>): void;
  /** 比較関数で並べ替え。 */
  sortRows(cmp: (a: any[], b: any[]) => number): void;
  /** 並べ替え解除（入力順に戻す）。 */
  clearSort(): void;
  isSorted(): boolean;
  /** 編集中か（セルに打っている途中・プルダウンや部品の小窓が開いている時に `true`）。 */
  isEditing(): boolean;
  /** 打ちかけの値を確定して、開いている部品を閉じる（選ぶ前の小窓は値を変えずに閉じる）。編集中でなければ何もしない。確定・閉じたら `true`。
   *  表の外のボタン（保存など）を押した時に、打ちかけのセルを入れてから読む、などに。フォーカスは動かさない。 */
  commitEdit(): boolean;
  /** 打ちかけを捨てて、開いている部品を閉じる（Esc と同じ・値は変わらない）。編集中でなければ何もしない。閉じたら `true`。フォーカスは動かさない。 */
  cancelEdit(): boolean;
  /** 今の並べ替え（先頭が第1キー）。並べ替えていない時と `sortRows`（比べ方を渡した並べ替え）の時は `[]`。Undo / Redo で行の順番と一緒に戻る。
   *  自前の ▲▼ は `onHeaderRender` の中でこれを読む（自分で状態を持つと Undo とずれる）。 */
  getSortState(): { col: number; key: string | null; dir: 'asc' | 'desc' }[];
  /** 非破壊フィルタ。pred(ctx)=>boolean（ctx = { row, index〔全部の行の中の番号〕, src, grid }）、または { 列: 値 | (値, ctx)=>boolean }。
   *  minSpareRows の末尾の空の入力行は条件に関係なく残る（絞り込んだまま打てる・打てば次の空の行が足される・打った行／貼って増えた行はその場では消さない）。 */
  filter(pred: ((ctx: { row: any[]; index: number; src: any; grid: TssGrid }) => boolean) | Record<string, any>): void;
  /** フィルタ解除（フィルタ中に編集/追加した行も含め全部戻る）。 */
  clearFilter(): void;
  isFiltered(): boolean;
  /** フィルタ中でも全行（マスタ）を取得（`{ typed: true }` は getRows と同じ）。 */
  getAllRows(opts?: GetRowsOptions): Record<string, any>[];
  /** 行 r の元のレコード（オブジェクトの data の時。関数の `ctx.src` と同じ物）。配列の data の表では `null`、範囲の外と読み込み中の行は `undefined`。
   *  渡すのはその物。列に出していない値（行の番号やサーバの版など）は書き換えてよく、`getRows` の出力にも残る。列に出している値は `setValue` で書く。 */
  getSourceRow(r: number): Record<string, any> | null | undefined;
  /** 中でした変更を Undo の1段にまとめ、描くのも最後に1回にする。`fn` の戻り値を返す。知らせ（`onAfterChange` など）は中の操作ごとに出る。
   *  中で履歴が消える操作（`setData` など）をすると、それより前の変更は戻せない。 */
  batch<T>(fn: () => T): T;

  // ---- 選択 / カーソル ----------------------------------------------------
  /** カーソルを (r, c) へ。c は列番号か data キー。 */
  setActive(r: number, c: number | string): void;
  setExtent(r: number, c: number): void;
  selectRect(r0: number, c0: number, r1: number, c1: number): void;
  selectRow(r: number): void;
  /** 列を丸ごと選ぶ（c は列番号か data キー）。 */
  selectColumn(c: number | string): void;
  selectAll(): void;
  /**
   * 指定行までスクロール（HTML の `#` アンカー相当・選択は変えない）。
   * `align` は `'start'`（既定＝その行を先頭＝sticky ヘッダ直下へ）/ `'center'` / `'end'` / `'nearest'`（可視ならそのまま）。
   * 仮想スクロールでも非仮想でも、行ごとに高さが違っても動く。範囲外の `r` は自動でクランプ。
   */
  scrollToRow(r: number, align?: 'start' | 'center' | 'end' | 'nearest'): void;
  /** 選択中の列インデックス（Ctrl+ヘッダクリックの飛び飛び選択に対応・昇順）。列選択モードでなければ `[]`。 */
  getSelectedColumns(): number[];
  /** 選択中の行インデックス（Ctrl+行ヘッダクリックの飛び飛び選択に対応・昇順）。行選択モードでなければ `[]`。 */
  getSelectedRows(): number[];
  /** 現在の選択範囲（矩形＋active/extent）を取得。 */
  getSelection(): { r0: number; c0: number; r1: number; c1: number; active: { r: number; c: number }; extent: { r: number; c: number } };
  /** 現在の選択矩形 `{r0,c0,r1,c1}`（active↔extent を小さい順に並べ直したもの）。 */
  getSelectedRange(): SelectionRange;

  // ---- 行 / 列 構造 -------------------------------------------------------
  insertRow(ri: number, where?: 'above' | 'below'): void;
  /** count 行を1回の再描画・1つの undo コマンドで挿入（大量挿入を O(N) に）。maxRows 上限でクランプ。既定 count=1 は insertRow と等価。 */
  insertRows(ri: number, count?: number, where?: 'above' | 'below'): void;
  /** r0〜r1 行を削除（r1 省略で1行）。 */
  deleteRows(r0: number, r1?: number): void;
  /** 飛び飛びの行をまとめて削除（右クリック「N 行を削除」と同じ・1 undo・onBeforeStructureChange はまとめて1回）。 */
  deleteRows(rows: number[]): void;
  /** 行 r の中身を空にする（行自体は残す・readOnly はスキップ・1 undo）。rowDelete の🗑を最後の1行で押した時の実体。 */
  clearRow(r: number): void;
  /** 列を足す（ci の左か右）。 */
  insertColumn(ci: number, where?: 'left' | 'right'): void;
  /** c0〜c1 列を削除（c1 省略で1列）。 */
  deleteColumns(c0: number, c1?: number): void;
  /** 飛び飛びの列をまとめて削除（右クリック「N 列を削除」と同じ・1 undo・onBeforeStructureChange はまとめて1回）。 */
  deleteColumns(cols: number[]): void;
  /** 1行を移動（Undo 対応）。 */
  moveRow(from: number, to: number): void;
  /** 複数行をまとめて移動（Undo 対応）。 */
  moveRows(r0: number, r1: number, to: number): void;

  // ---- 列の表示 / 幅 / 固定 / 行高 ---------------------------------------
  /** 列を隠す（c は列番号か data キー。最低1列は残る）。 */
  hideColumn(c: number | string): void;
  showColumn(c: number | string): void;
  toggleColumn(c: number | string): void;
  isColumnHidden(c: number | string): boolean;
  getHiddenColumns(): number[];
  /** 列の定義（columns[c]・無ければ空のオブジェクト）。c は列番号か data キー。値は getColumn。 */
  getColumnDef(c: number | string): ColumnDef;
  /** 列の型（'text'|'dropdown'|'checkbox'|'date'|'time'|'number'）。c は列番号か data キー。 */
  getColumnType(c: number | string): CellType;
  /** checkbox 列を全 ON/OFF（readOnly 行はスキップ・1 undo）。c は列番号か data キー。 */
  setColumnChecked(c: number | string, flag: boolean): void;
  /** 列の幅(px)を変える（minWidth〜maxWidth に収める）。c は列番号か data キー。 */
  setColumnWidth(c: number | string, px: number): void;
  /** 実際に描いている列幅（stretchH / flex の配分込み・隠し列は 0）。 */
  getColumnWidths(): number[];
  autoSizeColumn(c: number): void;
  autoSizeAllColumns(): void;
  /** 左から n 列を固定（frozenCols と同じ）。 */
  freezeColumns(n: number): void;
  /** 上から n 行を固定（frozenRows と同じ）。 */
  freezeRows(n: number): void;
  setRowHeight(r: number, px: number): void;

  // ---- セル状態 / 検証 ----------------------------------------------------
  /** 整列を変える（range 省略で今の選択範囲・Undo なし）。横か縦の1つ、{h, v} で両方、'reset' で列の既定に戻す。 */
  setAlignment(align: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'reset' | { h?: 'left' | 'center' | 'right'; v?: 'top' | 'middle' | 'bottom' }, range?: SelectionRange): void;
  /** セルの整列（セルに付けたもの > 列の align / valign。無ければ null）。 */
  getAlignment(r: number, c: number): { h: 'left' | 'center' | 'right' | null; v: 'top' | 'middle' | 'bottom' | null };
  setCellReadOnly(flag: boolean, range?: SelectionRange): void;
  /** 今の全セルを検証し、NG を一覧で返す（保存前チェック等）。 */
  getInvalidCells(): Rejection[];
  /** セルに誤りを付ける（赤＋ホバーの理由）。保存時のチェックやサーバーから返った誤りに。
   *  行に紐づくので並べ替え・行の移動でも同じセルに付いたまま。描き直しても消えず、そのセルの値が変わると消える。invalidMode に依らない。付けたセル数を返す。 */
  setInvalid(cells: { r: number; c: number | string; message?: string; level?: 'error' | 'warning' | string }[]): number;
  /** 付けた誤りを消す（引数なし＝全部／[{r,c}]＝そのセルだけ）。 */
  clearInvalid(cells?: { r: number; c: number | string }[]): void;
  /** 全セルを検証し、誤りのセルに赤＋理由を付ける（触っていないセルも）。返り値は getInvalidCells() と同じ。前回の validateAll の印は付け直し、setInvalid の誤りは残す。 */
  validateAll(): Rejection[];
  /** 保存していない直しがあるか（trackChanges）。 */
  isDirty(): boolean;
  /** 変えたセル（足した行のセルも）。 */
  getChanges(): CellChangeRecord[];
  /** 変えた行（足した行・消した行も）。r は今の表示の行番号（絞り込みで隠れている・消した行は null）。 */
  getChangedRows(): ChangedRow[];
  /** 保存が済んだ＝今の値を「元」にして印を消す。引数なし＝全部／行番号か getChangedRows の要素＝その行だけ。 */
  commitChanges(rows?: Array<number | ChangedRow>): void;
  /** 直しを全部捨てて、最後に commitChanges / setData した時の状態に戻す（足した行は消え、消した行は戻る）。 */
  revertChanges(): void;

  // ---- 出力 / 再描画 / 破棄 ----------------------------------------------
  toCSV(opts?: CsvOptions): string;
  downloadCSV(filename: string, opts?: CsvOptions): void;
  /** 列定義変更後などの再描画（データ・選択は保持）。 */
  redraw(): void;
  /** セル1つだけ表示を描き直す（テキスト/HTML・条件付き書式・無効表示を最新データで）。全体 redraw より軽い。
   *  format が外部状態に依存する／セル内ボタンの状態を更新した等に。`c` は列 index か data キー。窓外/非表示は no-op。 */
  renderCell(r: number, cOrKey: number | string): void;
  /** 画像/フォント等の遅延レイアウト後に幾何キャッシュを再構築する保険。 */
  refreshGeometry(): void;
  /** グリッドを破棄（リスナ除去・DOM 撤去・idempotent）。フレームワークの teardown で呼ぶ。 */
  destroy(): void;

  // ---- 拡張 ---------------------------------------------------------------
  addShortcut(s: Shortcut): void;
  removeShortcut(name: string): void;
  /** プラグインを付ける（作った後でも可）。戻り値はプラグインのコントローラ。その destroy() を呼ぶと、表の一覧からも外れる（getPlugin が返さなくなる）。 */
  usePlugin(plugin: TssGridPlugin, opts?: any): any;
  /** 知らせを付ける（何本でも）。名前は on を取った形（'afterChange' など）。戻り値の関数を呼ぶと外れる。
   *  オプションの onAfterChange などと同じ info を受け取り、オプション・代入の物より先に呼ばれる（利用者の物はプラグインが計算し直した後の値を見る）。「前」の知らせは全部呼び、どれか1つでも false なら取り消し。 */
  on<N extends TssGridEventName>(name: N, fn: TssGridEventHandler<N>): () => void;
  /** プラグインを名前で登録（plugins: ['名前'] / usePlugin('名前') で使える）。 */
  static registerPlugin(name: string, factory: TssGridPlugin): void;
  /** この表の色のテーマを変える（null で外す）。テーマを付けると選択中・hover・アイコン・小窓の色が元の色から自動になる。 */
  setTheme(theme: string | TssTheme | null): this;
  /** ページ全体（html）の色のテーマを変える（null で外す）。表の外に開く小窓（カレンダー・プルダウン等）にも届く。el を渡すとその要素に。 */
  static setTheme(theme: string | TssTheme | null, el?: HTMLElement): typeof TssGrid;
  /** 付いているプラグインのコントローラを名前で（無ければ null・同じ名前が2つなら後から付けた方）。 */
  getPlugin(name: string): any;

  // ---- 低レベル（公開はするが通常は上位APIを推奨） -----------------------
  /** 選択範囲（または range）をクリア。※通常は値消去なら setValue('') を推奨。一括の低レベル手段。 */
  clearRange(): void;
  /** 選択範囲をクリップボードへ。cut=true で切り取り。 */
  copy(cut?: boolean): void;
  /** テーブルDOMを再構築（低レベル）。※通常は redraw() を推奨。主にプラグイン拡張者向け。 */
  buildTable(): void;
  /** セルの DOM 要素を返す（低レベル・内部DOM構造に依存）。結合セルはアンカーに解決。 */
  cellEl(r: number, c: number): HTMLTableCellElement | null;
  /** 表の外側の要素（.tssgrid・低レベル）。 */
  readonly root: HTMLElement;
  /** スクロールする枠（.tg-frame・低レベル）。 */
  readonly wrap: HTMLElement;
  /** 表そのもの（table.tg-table・低レベル）。 */
  readonly table: HTMLTableElement;
  /** 今の編集欄（1行の input か複数行の textarea・低レベル）。 */
  readonly editor: HTMLInputElement | HTMLTextAreaElement;

  /** 遅延ロード: 未取得行を表す sentinel。setRowCount が未取得ぶんを data[r] に入れ、fillRows で実データへ差し替える。 */
  static readonly PENDING: unique symbol;

  /** 全角→半角（数字・符号・小数点・カンマ・%・¥・空白＋日付/時刻の区切り ／：）。IME 誤入力対策のユーティリティ。
   *  number/date/time の組込 parse で使うほか、カスタム `parse`/`format` から `TssGrid.zen2han(v)` として呼べる。 */
  static zen2han(s: string): string;
  /** 列の打てる文字（`allowChars`）で text を絞った結果。セルの編集・貼り付け・setValue も中でこれを通る＝表の外の欄（カード・ダイアログ）で同じ規則を使える。
   *  1文字ずつ: そのまま合えば残す → 半角にして合えば半角で残す → 合わなければ落とす。`allowChars` が無い列は text をそのまま返す。桁数（maxLength）は切らない。
   *  例 `input.addEventListener('input', () => { input.value = TssGrid.allowCharsFilter(col, input.value); })` */
  static allowCharsFilter(col: ColumnDef | null | undefined, text: any): string;
  /** メニューのアイコン（組込キー → SVG 文字列）。差し替え・追加は `TssGrid.MENU_ICONS.copy = '<svg …>'`。 */
  static MENU_ICONS: Record<string, string>;

  /** HTML エスケープ（`&` `<` `>` `"` `'`）。`format` で HTML/属性を組む時などに（属性値も安全）。 */
  static esc(s: any): string;
  // ※ 任意キーの受け皿（[k: string]: any）は 0.2.0 で外した＝メソッド名の書き間違い（getColumDef 等）を型エラーで気づけるように。
  //   内部の物に触る時は `(grid as any)._xxx` と書く（内部は予告なく変わる）。
}

/** new したあとに代入して差し替えられるコールバック（`grid.onAfterChange = …`）。オプションの on〜 と同じ形。 */
export type TssGridCallbacks = { [K in keyof TssGridOptions as K extends `on${string}` ? K : never]: TssGridOptions[K] | null };
export interface TssGrid extends TssGridCallbacks {}
/** grid.on(name, fn) の名前（on を取った形: 'afterChange' など）。 */
export type TssGridEventName = { [K in keyof TssGridCallbacks]-?: K extends `on${infer N}` ? Uncapitalize<N> : never }[keyof TssGridCallbacks];
export type TssGridEventHandler<N extends TssGridEventName> = NonNullable<TssGridCallbacks[`on${Capitalize<N>}` & keyof TssGridCallbacks]>;

// グローバル（<script> 読み込み時の window.TssGrid / window.HistoryManager）にも型を付ける。
declare global {
  interface Window {
    TssGrid: typeof TssGrid;
    HistoryManager: typeof HistoryManager;
  }
}
