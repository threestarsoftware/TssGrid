/*!
 * TssGrid — 軽量・ノービルド・日本語IME堅牢な編集グリッド (vanilla JS)
 * UMD: <script src> なら window.TssGrid / window.HistoryManager、Node なら require で取得。
 * License: MIT
 */
(function (root) {
  'use strict';
  // 古い書き方などの [TssGrid] のエラーは、投げる前に Console にも出す（呼ぶ側の try/catch に捨てられると、何も出ないまま効かなくなるため）。
  // 同じ文は1回だけ（filter の関数のように行ごとに呼ばれても Console が埋まらない）。プラグインも TssGrid._loud を使う
  const _loudSeen = new Set();
  function _tgLoud(msg) { if (!_loudSeen.has(msg)) { _loudSeen.add(msg); try { console.error(msg); } catch (_) {} } return new Error(msg); }

  // 全 TssGrid 共有の内部クリップボード（file:// でもグリッド間コピペが効くように）
  let sharedClip = null;

  // ============================================================
  // HistoryManager — グリッドから独立。1個を複数グリッドで共有できる。
  //   command = { apply(), revert(), label }
  // ============================================================
  class HistoryManager {
    constructor(max = 200) { this.undoStack = []; this.redoStack = []; this.max = max; this.onChange = null; }
    push(cmd) {
      this.undoStack.push(cmd);
      if (this.undoStack.length > this.max) this.undoStack.shift();
      this.redoStack.length = 0;
      this._fire();
    }
    canUndo() { return this.undoStack.length > 0; }
    canRedo() { return this.redoStack.length > 0; }
    undo() { const c = this.undoStack.pop(); if (!c) return; c.revert(); this.redoStack.push(c); this._fire(); }
    redo() { const c = this.redoStack.pop(); if (!c) return; c.apply(); this.undoStack.push(c); this._fire(); }
    clear() { this.undoStack.length = 0; this.redoStack.length = 0; this._fire(); }
    _fire() { if (this.onChange) this.onChange(this); }
  }

  // ============================================================
  // TssGrid
  //   new TssGrid(container, { data, columns, … })
  //   オプション・コールバック（知らせは info 1つ）・メソッドの正本は src/tssgrid.d.ts。決まりは docs/naming.md、約束の範囲は docs/promise.md。
  // ============================================================
  class TssGrid {
    constructor(container, opts = {}) {
      this.name = opts.name || 'grid';
      if (opts.cellClass || opts.cellStyle) {   // 0.1.x の表全体版。黙って無視すると色が消えるだけになるので、作る時に止めて移り先を出す
        throw _tgLoud('[TssGrid] 表全体の ' + (opts.cellClass ? 'cellClass' : 'cellStyle') + ' は 0.2.0 でなくなりました。' +
          'columnDefaults: { ' + (opts.cellClass ? 'cellClass' : 'cellStyle') + ': (value, { r, c, row, src }) => … } に書いてください（引数の順番が列版と同じになります）');
      }
      this.columns = opts.columns || [];
      // 全列の既定（columnDefaults）: 列に無い設定はここから補う（窓口は getColumnDef）。data・title・hidden は列ごとの物なので補わない。
      this._colDefaults = (opts.columnDefaults && typeof opts.columnDefaults === 'object') ? TssGrid._colDefPick(opts.columnDefaults) : null;   // 作る時の値を写す
      this._colProxies = this._colDefaults ? new WeakMap() : null;
      TssGrid._warnColumnTypes(this.columns);
      TssGrid._warnOptionNames(opts);
      // 見出し: 明示 headers > columns の title/data 由来 > 既定 A,B,C
      // 見出しの決定: 明示 title（'' 含む）を最優先で尊重。checkbox 列は「ヘッダ＝全選択チェック」なので
      // title 未設定でも data 名（'checked' 等）を出さない（空）。それ以外は title 未設定なら data 名→無ければ列ラベル。
      this.headers = this._deriveHeaders(opts.headers);
      this.COLS = this.headers.length;
      // データ取り込み: 配列(string[][]) と オブジェクト配列(object[]) を自動判別。
      // オブジェクト時は columns[c].data をキーに 2次元へ展開し、元オブジェクトは _src に保持（非表示フィールド維持）。
      // 0件の時に空の行を1行補うか（既定 true＝今まで）。false＝見出しだけ（見るだけの一覧で中身の無い行を出さない）。minRows/minSpareRows は別で効く
      this.emptyRow = opts.emptyRow !== false;
      this._ingest(opts.data);   // → this.data(2D) / this._src / this.ROWS / this._objectMode
      this.history = opts.history || new HistoryManager();
      this.showDump = !!opts.showDump;
      // コールバック（on〜）。受け口は prototype の set＝名前と形（引数は info 1つ）をそこで確かめる。grid.on(name, fn) でも付けられる
      this._cbs = {}; this._subs = {}; this._sortState = [];
      for (const k of TssGrid.CALLBACKS.concat(Object.keys(TssGrid.RENAMED_CALLBACKS))) if (opts[k] != null) this[k] = opts[k];
      // 確定キーの移動方向（実行時変更可）。'down'|'up'|'right'|'left'|'none'
      this.enterMoves = opts.enterMoves || 'down';
      this.tabMoves = opts.tabMoves || 'right';
      // 部品（プルダウン・TssCascade・TssCalendar 等）の一覧をクリックして選んだ時も enterMoves の向きへ進む（既定 false＝そのセルに残る）。
      // Enter・Tab で決めた時は、これに関わらず enterMoves・tabMoves へ進む。外側を押して閉じた・Esc は動かない。
      this.pickMoves = opts.pickMoves === true;
      // 初期カーソル位置。[r,c] か {r,c}（c は index か data キー）。未指定は [0,0]。
      this.initialCell = opts.initialCell || null;
      // 入力フロー制御: Enter/Tab の移動先を上書き。({r,c,key,shift})=>{r,c}|null（null で既定方向）。
      // 例: 出勤→退勤→所定外休→備考→次行の出勤、のように入力セルだけ巡れる（業務フォーム向け）。
      this.nextCell = opts.nextCell || null;
      // 列定義（任意）: columns[c] = { type, options, validator, checked, unchecked, parse, format, picker }
      //   type: 'text'(既定) | 'dropdown' | 'checkbox' | 'date' | 'time' | 'number'
      //   ── CellFormat（表示書式。保存値は正規・表示だけ整形・getData は保存値のまま）──
      //   number: decimals(小数桁/四捨五入) | thousands(true でカンマ区切り) | prefix/suffix(前後綴り '¥' '%' 等)。
      //           入力はグルーピングや前後綴り混じりでも parse で正規化（'1,234.50'→'1234.5'）。非数値は拒否。編集時は素の数値を表示。
      //           全角数字・符号は既定で半角化（'１２３'→'123'）。zenkaku:false で無効化。
      //   date:   format に**文字列パターン**を渡すと宣言的に表示（'yyyy/mm/dd' / 'yyyy年m月d日'）。トークン yyyy/yy/mm/m/dd/d。parse は組込。
      //           unit: 'day'(既定) | 'month'（値 'yyyy-mm'）| 'year'（値 'yyyy'）。fiscalStart: 1〜12＝年度の始まりの月（month/year・今日の値とカレンダーが年度で数える）。
      //   options: dropdown の選択肢。string[] または {value,label}[]（保存値=value・表示=label＝内部コードと表示名を分離）。
      //            クリア用の空オプションは自動で先頭に付く＝'' を入れない。getData/getRows は value で返る。
      //   allowEmpty: dropdown で空(クリア)を許すか（既定 true）。false＝空オプションを出さず空値も検証で弾く＝ラジオ的な必須選択
      //   validator: (value, {r,c}) => true|undefined(許可) | false|string(拒否, 文字列はエラー文)
      //   maxLength: 桁数(文字数)上限。編集中はそれ以上**打てない**＋貼り付け/setValue は超過分を**切り詰め**（無制限を避ける）
      //   checked/unchecked: checkbox の ON/OFF 保存値（既定 '1' / ''）
      //   parse:  (input, {r,c}) => 保存値 | false/null(不正)。入力文字列→保存値の正規化。
      //   format: (stored, {r,c}) => 表示文字列。保存値→セル表示の整形（getData は保存値のまま）。
      //   picker: date/time でネイティブピッカーを使うか（既定 true）。false でテキスト入力＋parse。
      //   hour12: time で 12時間制(AM/PM)表示・入力。保存値は常に 24h 'HH:MM'。実行時に切替→redraw()。
      //   readOnly: true（または (value,{r,c})=>bool）で読み取り専用。編集不可＋全経路で変更を拒否し old へ戻す。
      //   html: true で表示だけ生HTML（値 or format の戻りを innerHTML。画像/SVG/バッジ等）。値はテキスト保存のまま＝
      //         getData/コピペは無傷。エスケープを外す＝XSS責任は format/値の提供側（外部入力をそのまま埋めない）。表示用途は readOnly 推奨。
      //   cellClass: (value,{r,c,row,src}) => クラス文字列/配列。条件付き書式（見た目は業務側CSS）。全体版は opts.cellClass(r,c,value,row,src)。
      //             src=元レコード（オブジェクトデータ時。非表示フィールドも参照可＝休日区分など隠し列基準の色付けに）。
      //   headerClass: 'xxx' で見出し（th）にクラスを付ける（見出しの文字は変えない）。
      //   ※ date は parse 既定で yyyymmdd / yyyy-mm-dd / yyyy/mm/dd を yyyy-mm-dd に正規化。
      //     parse/format を付けるか picker:false にするとテキスト入力（並び順を自分で決められる）。
      //     data: オブジェクト配列で渡す時の**バインド先キー**（例 {data:'品番'}）。getRows/getValue(r,'品番') で使う。
      this.flashInvalid = opts.flashInvalid;   // 既定 undefined=点滅ON（不正で巻き戻した時にセルを短く赤く）。false で無効
      // 読み取り専用: グリッド全体（opts.readOnly）/ 列単位（columns[c].readOnly）。編集と全変更経路を拒否。
      this.readOnly = !!opts.readOnly;
      // 右クリックメニュー。true=既定項目 / false=無効 / 配列 or {items:[...]}=構成（組込キー＋カスタム項目）。
      const _cm = opts.contextMenu;
      this.contextMenu = _cm !== false;
      this._menuConfig = Array.isArray(_cm) ? _cm : (_cm && Array.isArray(_cm.items)) ? _cm.items : null;
      this.contextMenuIcons = opts.contextMenuIcons !== false;   // メニュー項目のアイコン（右クリック=左に・タッチの丸のバー=上に）。false で文字だけ
      this._menuCtx = null;          // 直近の右クリック対象 { on:'col'|'row'|'cell'|'corner', r, c }（メニュー項目へ渡す）
      this.allowInsertRows = opts.allowInsertRows !== false;
      this.allowDeleteRows = opts.allowDeleteRows !== false;
      this.allowInsertCols = opts.allowInsertCols !== false;
      this.allowDeleteCols = opts.allowDeleteCols !== false;
      // 検証 NG 時の挙動: 'revert'(既定)=元の値に戻す / 'keep'=入力値を残してセルを赤く警告
      this.invalidMode = opts.invalidMode || 'revert';
      this._marksInvalid = this.invalidMode === 'keep';
      // keep モードの赤セルに validator メッセージを title= で出す（ホバーで理由）。false で無効。
      // 全エラーをまとめて出したい時は getInvalidCells() で [{r,c,value,message}] を取得（プログラム側で集計表示）。
      this.invalidTitle = opts.invalidTitle !== false;
      // メッセージカタログ（システム共通メッセージの別管理）: { code: 'text' | {level,text} } or (code,ctx)=>text。
      // validator が { code, params?, level? } を返すと、ここから本文を解決（{label}/{value}/params を差込）。本文を外部JSON/CSV/XMLに置ける。
      this.messages = opts.messages || null;
      // 貼り付けがグリッド範囲を超えた時: 'clip'(既定, はみ出し分を切り捨て) | 'error'(貼り付け中止)
      this.pasteOverflow = opts.pasteOverflow || 'clip';
      // 貼り付け元の行数がグリッド行数を超える時、先に不足分を insertRows で一括生成してから貼る（既定 false=従来のクランプ）。
      // 行生成＋値貼付を1つの history にまとめる（1回の undo で両方戻る）。maxRows 上限内・超過分は pasteOverflow に従う。
      this.pasteAutoGrow = !!opts.pasteAutoGrow;

      this.active = { r: 0, c: 0 }; this.extent = { r: 0, c: 0 };
      this.mode = 'nav'; this.dragging = false; this.filling = null;
      this._asRAF = 0; this._dragDir = 0; this._fillRow = null;   // ドラッグ/フィルの端自動スクロール状態
      this.pendingCut = null;
      this.headerDrag = null; this._colAnchor = 0; this._rowAnchor = 0;  // 行/列ヘッダ選択
      this._headerSel = null;   // 'col'/'row'/'all'=列/行/全選択モード（結合に拡張せず実列/行にクランプ＝Excel流）。null=通常セル選択
      this._selCols = new Set(); // 飛び飛びの列選択（Ctrl+ヘッダクリック）。_headerSel==='col' の時だけ有効。連続選択は矩形と一致
      this._selRows = new Set(); // 飛び飛びの行選択（Ctrl+行ヘッダクリック）。_headerSel==='row' の時だけ有効
      this._inlineEd = null; this._inlineCtx = null; this._inlineEl = null;   // inline エディタ（editor.inline=true）: 共有 input に乗るエディタ。_inlineEl=補助ポップアップ参照
      this.disjointSelect = opts.disjointSelect !== false;   // Ctrl+ヘッダで行/列を飛び飛び複数選択（false で無効＝Ctrl+クリックは単一選択に戻る）
      // リサイズ（列幅・行高）
      // 列幅 colW[c]=px（未指定は既定）。指定方法は3通り、優先度＝実行時リサイズ/明示colW > columns[c].width > 既定:
      //  1) colWidths: [px, …]            … 位置指定（従来）
      //  2) colWidths: { dataキー: px, … } … 列ID（data キー）指定＝列を入れ替えても幅が追従する
      //  3) columns[c].width: px          … 列定義に同居（並べ替え・コピペしても幅が一緒に動く＝最も壊れにくい）
      this.colW = [];
      const _cw = opts.colWidths;
      if (Array.isArray(_cw)) this.colW = _cw.slice();
      else if (_cw && typeof _cw === 'object') for (const k in _cw) { const ci = this._resolveCol(k); if (ci >= 0) this.colW[ci] = _cw[k]; }
      for (let c = 0; c < this.COLS; c++) if (this.colW[c] == null && this.getColumnDef(c).width != null) this.colW[c] = this.getColumnDef(c).width;
      // rowH[r] = px（未指定は既定）。配列（位置指定）でも { 行番号: px } のオブジェクトでも可（d.ts/README の約束どおり）。
      const _rh = opts.rowHeights;
      this.rowH = Array.isArray(_rh) ? _rh.slice() : [];
      if (_rh && !Array.isArray(_rh) && typeof _rh === 'object') for (const k of Object.keys(_rh)) { const r = +k, h = +_rh[k]; if (Number.isInteger(r) && r >= 0 && h > 0) this.rowH[r] = h; }
      this.defColW = opts.defaultColWidth || 120;
      this.defRowH = opts.defaultRowHeight || 28;
      this.minColW = opts.minColWidth || 30;
      this.minRowH = opts.minRowHeight || 18;
      this.resizing = null;
      // リサイズの見せ方: 'preview'(既定, Excel風に線でプレビュー→離して確定) | 'live'(即時反映)
      this.resizeMode = opts.resizeMode || 'preview';
      // 列固定: 左から frozenCols 列を横スクロールしても固定（行ヘッダの sticky と同じ仕組み）
      this.frozenCols = opts.frozenCols || 0;
      // 行固定: 上から frozenRows 行を縦スクロールしても固定（ヘッダ行の sticky と同じ仕組み・行版）
      this.frozenRows = opts.frozenRows || 0;
      // ネストヘッダ（ヘッダセル結合）: 複数段の見出し行。各段は配列で、要素は文字列 or {label,colspan}。
      // 最終段がリーフ（実列に対応＝並べ替え/全選択チェック等が効く）。例:
      //   nestedHeaders: [ ['基本', {label:'住所', colspan:2}], ['氏名','都道府県','市区町村'] ]
      this.nestedHeaders = (Array.isArray(opts.nestedHeaders) && opts.nestedHeaders.length) ? opts.nestedHeaders : null;
      // wrap の幅/高さ。固定列・縦スクロールのため指定推奨（数値=px / 文字列=そのまま）
      this.width = opts.width != null ? (typeof opts.width === 'number' ? opts.width + 'px' : opts.width) : null;
      this.height = opts.height != null ? (typeof opts.height === 'number' ? opts.height + 'px' : opts.height) : null;
      // リサイズ可否。列は columns[c].resizable:false で個別ロックも可（幅固定）
      this.resizeCols = opts.resizeCols !== false;
      this.resizeRows = opts.resizeRows !== false;
      // 行/列ヘッダの表示（false で行番号列・ヘッダ行を隠す）
      this.rowHeaders = opts.rowHeaders !== false;
      this.rowHeaderW = (opts.rowHeaderWidth | 0) || 40;   // 行番号列の幅(px)。大量行で桁数が増える時に広げる
      this._rhAuto = !((opts.rowHeaderWidth | 0) > 0);     // 幅を明示しない時は番号の桁数に合わせる（4桁までは 40px＝今までどおり）
      this.rowHeaderLabel = opts.rowHeaderLabel;   // 行ヘッダ表示: 未指定=行番号(r+1) / false=数字なし(空) / (r)=>文字列=カスタム
      this.colHeaders = opts.colHeaders !== false;
      // 行ヘッダの「つまみ」をドラッグして行を並べ替える（行番号列が必要）
      this.rowReorder = !!opts.rowReorder;
      this.rowReorderWhole = opts.rowReorder === 'header';   // 'header'=行ヘッダーセル全体が移動ハンドル（クリック=選択/ドラッグ=移動）／true=⠿アイコンのみ
      this.rowReorderMark = opts.rowReorderMark === undefined ? 'before' : opts.rowReorderMark;   // ⠿の位置: 'before'(番号の前/既定) | 'after'(番号の後) | false(出さない)
      // 右端に非データの「削除列」（🗑）を1列出す。クリックで deleteRows（既存の remove_row と同一経路・1 history・undo で戻せる）。
      // 非データ・非編集・非選択・幅固定・並べ替え/リサイズ対象外＝getRows/toCSV/列インデックスに現れない。allowDeleteRows:false なら出さない。
      this.rowDelete = !!opts.rowDelete;
      this.rowDeleteW = (opts.rowDeleteWidth | 0) || 36;   // 削除列の幅(px)
      // 選択カーソル（緑の選択枠・範囲・セルハイライト・フィルハンドル）を表示するか。
      // false で表示専用グリッド向けに非表示（内部の選択は保持＝コピーは可）。
      this.cursor = opts.cursor !== false;
      this.headerWrap = !!opts.headerWrap;   // 見出しの折り返し（既定 false＝1行で切る）
      // 列ストレッチ: 'none'(既定) | 'last'(余白を最終列へ) | 'all'(全列で配分)。枠幅まで伸ばす。
      this.stretchH = opts.stretchH || 'none';
      this.trackChanges = !!opts.trackChanges;   // 変えたセルを覚える（最後に commitChanges / setData した時の値と比べる）＝印＋getChanges／getChangedRows   // (widths) 実際に描く列幅が変わった時（ドラッグ・setColWidth・stretchH・flex の伸び縮み・列の表示切替）
      // セル内折り返し（既定 nowrap）。grid 全体 or columns[c].wordWrap。
      this.wordWrap = !!opts.wordWrap;
      // 溢れた文字を … で省略（既定は切るだけ）。grid 全体 or columns[c].ellipsis。ホバーで全文を title 表示（見え方だけ・値/コピー/編集は不変）。
      this.ellipsis = !!opts.ellipsis;
      // 読取専用セルのピッカー▾/アイコンを消す。既定は表示（グレーで「押せない」は分かるが「選ぶ欄」の情報は残す）。
      // grid 全体 or columns[c].hidePickerOnReadOnly（ellipsis と同じ形）。
      this.hidePickerOnReadOnly = !!opts.hidePickerOnReadOnly;
      // 複数行(改行)編集の Enter 挙動: 'commit'(既定・Excel風: Enter=確定 / Alt+Enter=改行) | 'newline'(メモ帳風: Enter=改行 / Ctrl+Enter=確定)。列は columns[c].multiline:true で有効化。
      this.multilineEnter = opts.multilineEnter === 'newline' ? 'newline' : 'commit';
      // multiline セル右上の「複数行」ヒント（既定 ON）。色は CSS 変数 --tg-multiline-mark で。false で消す。
      this.multilineMark = opts.multilineMark !== false;
      // multiline 編集時に伸びる箱の最大行数（既定 10）。超えた分はボックス内スクロール。
      this.multilineEditMaxLines = opts.multilineEditMaxLines > 0 ? opts.multilineEditMaxLines : 10;
      // 空セルのヒント表示（grid 全体 or columns[c].placeholder）。getData には入らない。
      this.placeholder = opts.placeholder != null ? String(opts.placeholder) : null;
      // crosshair: カーソルの行・列に薄い背景（true＝行と列／'row'＝行だけ／'col'＝列だけ・既定 false）。長い表で今の行・列を見失わない用。
      this.crosshair = opts.crosshair === true ? 'both' : (opts.crosshair === 'row' || opts.crosshair === 'col' ? opts.crosshair : false);
      // 機能トグル
      // fillHandle: false で無効 / true で既定 / {direction,autoInsertRow} で詳細指定
      const _fh = opts.fillHandle;
      this.fillHandle = _fh !== false;
      this.fillDirection = (_fh && _fh.direction) || 'both';   // 'both'|'vertical'|'horizontal'
      this.fillAutoInsertRow = !!(_fh && _fh.autoInsertRow);   // 下へドラッグで行を自動追加
      this.touchSelect = TssGrid._normTouchSelect(opts.touchSelect);   // タッチの選択ハンドル: 'both'|'vertical'|'horizontal'|false
      this.touchSelectEdge = opts.touchSelectEdge === 'hide' ? 'hide' : 'keep';   // 表の端に接した丸: 'keep'=残す(端側から縮める用)/'hide'=隠す
      this.touchDropdown = opts.touchDropdown === 'secondTap' ? 'secondTap' : 'tap';   // タッチでのドロップダウンの開き方（列 columns[c].touchDropdown で上書き可）
      // タッチでのドロップダウンの一覧: 'list'（既定）＝表が出す自前の一覧（iOS 純正ピッカーの「閉じるタップが飲まれる/タップ直後しか開けない/キーボードの揺れで閉じる」を避ける）／'native'＝<select> の純正ピッカー
      this.touchPicker = opts.touchPicker === 'native' ? 'native' : 'list';
      this.copyPaste = opts.copyPaste !== false;     // false でコピー/カット/ペースト無効
      // 共有エディタへのブラウザ自動入力(Chrome のポイントカード/住所/支払い等)を強めに抑止する。
      // 既定 false（name+autocomplete=off の通常抑止のみ）。true で autocomplete='new-password' に切替＝
      // Chrome の loyalty/payment autofill を確実に止める（'off' は無視される）。副作用として環境により鍵アイコンや
      // 生成PW提案が出ることがあるため opt-in。周囲に自前のラベル付き input（フォーム塊）を並べる埋め込みで有効。
      this.suppressAutofill = !!opts.suppressAutofill;
      // 列幅オートフィット（内容に合わせて自動調整）。境界ダブルクリック / autoSizeColumn でも。
      // true=内容に合わせる／数値=合わせる＋その px を上限（!! で潰すと上限が消えるので数値は数値のまま持つ）
      this.autoColumnSize = typeof opts.autoColumnSize === 'number' && opts.autoColumnSize > 0 ? opts.autoColumnSize : !!opts.autoColumnSize;
      // データ入力支援
      this.minSpareRows = opts.minSpareRows | 0;     // 末尾に常に確保する空行数
      this.autoWrapRow = !!opts.autoWrapRow;         // Tab で行末→次行頭に折り返し
      this.autoWrapCol = !!opts.autoWrapCol;         // Enter で列末→次列頭に折り返し
      this.navSkipReadOnly = !!opts.navSkipReadOnly; // Tab/Enter 送りで readonly セルを飛ばす（伝票入力向け＝編集する所だけ移動）
      // 仮想スクロール（簡易版・固定行高ウィンドウイング）: 大量行で「可視窓＋バッファ」だけ描画。
      // 全行は data に保持・行座標は絶対のまま、tbody は窓ぶん＋上下スペーサ行のみ。幾何はモデル（行ごとの高さを積み上げた表 _vTopsArr）。
      // 制約: セル結合・固定行列・折り返し非対応。指定時は無効化して警告。OFF時は一切作動せず従来通り。
      this.virtual = !!opts.virtual;
      this._vBuf = (opts.virtual && typeof opts.virtual === 'object' && opts.virtual.buffer) || 6;  // 窓の上下バッファ行数
      this._vStart = 0; this._vEnd = 0; this._vRAF = 0; this._vRendered = false;
      this._vpStart = -1; this._vpEnd = -1;   // onViewportChange の最後に通知した範囲（同一範囲の再発火を抑止）
      this.dataComplete = true;   // 遅延ロード(push): false のとき data に PENDING 行が混じる（setRowCount）。sort/filter/spare の判定に使う
      this._pendingCount = 0;     // PENDING 行数（fillRows で減らし 0 で dataComplete=true へ）
      if (this.virtual && (this.frozenRows || this.frozenCols || this.wordWrap)) {
        try { console.warn('[TssGrid] virtual:true は固定行列/折り返し非対応のため、それらを無効化しました'); } catch (_) {}
        this.frozenRows = 0; this.frozenCols = 0; this.wordWrap = false;
      }
      // 行/列数の下限・上限（挿入/削除の境界。min は初期パディングにも使う）
      this.minRows = opts.minRows | 0; this.maxRows = opts.maxRows | 0;
      this.minCols = opts.minCols | 0; this.maxCols = opts.maxCols | 0;
      this.className = opts.className || null;        // コンテナ(.tssgrid)へ付ける任意クラス
      // 条件付き書式は列の cellClass / cellStyle（全列に効かせるなら columnDefaults）。表全体版は 0.2.0 でなくした。
      // 行ごとに <tr> へ付けるクラス（行の色付け向け）。rowClass(r, row, src)→クラス文字列/配列。
      // 全体版 cellClass でも代用できるが（全 td に付く）、行単位はこちらが素直。編集で再描画時に追従（_applyRowClass）。
      this.rowClass = opts.rowClass || null;
      // 列の非表示（描画で畳む＋移動/幅/コピーは隠し列をスキップ）。実行時は hideColumn/showColumn。
      // 列番号でも data キーでも可。列定義側の columns[c].hidden:true でも隠せる（列の設定は列に同居＝並べ替えても追従）。
      this.hiddenCols = new Set((opts.hiddenColumns || []).map(k => this._resolveCol(typeof k === 'string' && /^\d+$/.test(k) ? +k : k)).filter(c => c >= 0));
      this.columns.forEach((cfg, c) => { if (cfg && cfg.hidden === true) this.hiddenCols.add(c); });
      // セル単位の可変状態（キー "r,c"）。整列 / 実行時 readOnly。構造変更で _structCmd がキー追従。
      this._align = new Map();      // "r,c" → { h?, v? }（列既定は columns[c].align/valign）
      this._cellRO = new Set();     // "r,c"（セル単位の読み取り専用）
      // キーボード: グリッドより先に渡すフック / カスタムショートカット登録 / プラグイン
      this._shortcuts = [];         // { keys, sig, handler, context, name }
      this._plugins = [];           // { name, handle }（handle.destroy で後始末）
      this._merges = null;          // セル結合（横）: [{r,c,colspan}] or null。null=結合なし＝全経路ゼロコスト
      this._listeners = [];         // destroy() 用に登録した document/window リスナを記録
      this._destroyed = false;
      // Excel 入力ショートカット（組込・既定 ON・opt-out 可・未バインドキーなので追加的）。
      this.dateShortcuts = opts.dateShortcuts !== false;   // Ctrl+;=今日の日付 / Ctrl+:=現在時刻（文字で判定＝JIS の Ctrl+: も US の Ctrl+Shift+; も拾う）
      this.fillShortcuts = opts.fillShortcuts !== false;   // Ctrl+D=上のセルをコピー(fill down) / Ctrl+R=左のセルをコピー(fill right)
      // Ctrl+; / Ctrl+: が「テキスト等（date/time 型でない）」列に入れる形式（文字列トークン YYYY/MM/DD・HH/mm、または関数）。
      // date/time 型の列はこの設定に関係なく列の仕組み（ISO 保存＋列 format 表示）に従う。
      this.todayFormat = opts.todayFormat || 'YYYY-MM-DD';
      this.nowFormat = opts.nowFormat || 'HH:MM';
      (opts.shortcuts || []).forEach(s => this.addShortcut(s));

      TssGrid._checkFnShapes(this);   // 設定の関数の形（0.3.0 より前の「引数を並べる」書き方は作る時に止める）
      this._padToMin();        // minRows/minCols まで空行・空列を補う
      this._build(container);
      this._onTheme = () => { if (this._destroyed) return; this._selhdrFg = null; if (this.table && this.table.rows.length) this.updateSelectionUI(); };
      if (typeof document !== 'undefined') document.addEventListener('tssgrid:theme', this._onTheme);
      TssGrid._checkOldNames();   // ページの CSS に 0.3.0 より前の名前が残っていないか（ページで1回だけ）
      if (opts.theme) TssGrid._applyTheme(this.root, opts.theme);   // 色のテーマ（'navy' 等の名前か { headerBg:'#1f3a5f', ... }）。まだ描く前＝色を付けるだけ
      this._bind();
      this.buildTable();
      { const ic = this._resolveInitialCell(); this.setActive(ic[0], ic[1]); }   // 初期カーソル
      this._ensureSpare();     // minSpareRows を確保
      if (this.autoColumnSize) this.autoSizeAllColumns();
      (opts.plugins || []).forEach(p => this.usePlugin(p));   // プラグイン初期化（全構築後）
      this._tcReset();         // 変更の追跡: 今の行をすべて「元」に（プラグインが初期化で書いた計算列も元に含める）
      if (this._tc) this._tcRepaint();
    }

    // ---- データモデル（配列 / オブジェクト配列の両対応） ----
    _key(c) { const d = this.getColumnDef(c).data; return d != null ? d : null; }   // 列 c のバインド先キー（'a' / 'a.b.c' のネストパス可）
    _cellStr(v) { return v == null ? '' : String(v); }
    // 設定に渡す関数の ctx（決まり: セルの関数は (値, ctx)、行・列の単位の関数は (ctx)）。あれば必ず r / c / key / row / src / grid。
    _ctx(r, c) { return { r, c, key: this._key(c), row: this.data[r], src: this._src ? this._src[r] : null, grid: this }; }
    // 行の単位の関数（rowClass / rowHeaderLabel / options）の ctx。0.3.0 より前の「行番号を数として受ける」書き方は、数として使った所でエラー
    _rowCtx(r, c) {
      const x = Object.create(TssGrid._ROW_CTX);
      x.r = r; if (c != null) { x.c = c; x.key = this._key(c); }
      x.row = r != null ? this.data[r] : undefined; x.src = (r != null && this._src) ? this._src[r] : null; x.grid = this;
      return x;
    }
    // 右クリックメニューの項目に渡す info（name / disabled / hidden / callback 共通）。item＝項目の key、key＝その列の data キー
    _menuInfo(entry, s, ctx) {
      const c = ctx && ctx.c != null ? ctx.c : null;
      return { item: entry.key != null ? entry.key : null, range: { ...s }, on: ctx ? ctx.on : 'cell', r: ctx ? ctx.r : null, c, key: c != null ? this._key(c) : null, grid: this };
    }
    _colByKey(key) { for (let c = 0; c < this.COLS; c++) if (this._key(c) === key) return c; return -1; }
    // 列指定を index に解決（数値はそのまま / 文字列は data キーとして探す）
    _resolveCol(c) { return typeof c === 'number' ? c : this._colByKey(c); }
    // ネストパス取得 'name.last' → o.name.last（途中が無ければ undefined）
    _getPath(o, path) {
      if (o == null) return undefined;
      if (path.indexOf('.') < 0) return o[path];
      const ks = path.split('.'); let v = o;
      for (let i = 0; i < ks.length; i++) { if (v == null) return undefined; v = v[ks[i]]; }
      return v;
    }
    // ネストパス設定（途中の階層を copy-on-write でクローンしつつ書く＝元オブジェクトを汚さない）
    _setPathCOW(o, path, val) {
      if (path.indexOf('.') < 0) { o[path] = val; return; }
      const ks = path.split('.'); let t = o;
      for (let i = 0; i < ks.length - 1; i++) {
        const cur = t[ks[i]];
        t[ks[i]] = (cur && typeof cur === 'object') ? (Array.isArray(cur) ? cur.slice() : Object.assign({}, cur)) : {};
        t = t[ks[i]];
      }
      t[ks[ks.length - 1]] = val;
    }
    // オブジェクト1件 → 行配列（キーのある列だけ値を引く。無キー列は ''。ネストパス対応）
    _objToRow(o) { const row = []; for (let c = 0; c < this.COLS; c++) { const k = this._key(c); row.push(k != null ? this._cellStr(this._getPath(o, k)) : ''); } return row; }
    // 入力の取り込み。配列 or オブジェクト配列を自動判別し this.data(2D文字列) を作る。
    _ingest(rows) {
      rows = rows || [];
      const isObj = rows.length > 0 && !Array.isArray(rows[0]) && typeof rows[0] === 'object';
      this._objectMode = isObj;
      if (isObj) {
        this._src = rows.map(o => Object.assign({}, o));         // 非表示フィールドも保持
        this.data = rows.map(o => this._objToRow(o));
      } else {
        this._src = null;
        // 列より短い行は空の文字で埋める（列を足した表に元の幅のデータを setData すると、足りない所が undefined のまま残っていた）
        this.data = (rows.length || !this.emptyRow ? rows : [new Array(this.COLS).fill('')]).map(r => { const x = r.slice(); while (x.length < this.COLS) x.push(''); return x; });
      }
      this.ROWS = this.data.length;
      // 0件の時に出す空の行（emptyRow）は「仮の行」。まだ誰も触っていなければ、setRowCount / appendRows が来た時に外す
      this._phRow = (!rows.length && this.emptyRow && this.data.length === 1) ? this.data[0] : null;
    }
    // 仮の空の行を外す（遅延ロードの setRowCount・appendRows の前）。外したら true
    _takePlaceholder() {
      const ph = this._phRow; this._phRow = null;
      if (!ph || this.ROWS !== 1 || this.data[0] !== ph || !ph.every(v => v === '')) return false;
      if (this.isEditing() || this._imeOn) return false;   // 仮の行に打っている最中＝もう触った行（外すと打ちかけの行が無くなり、確定で例外になっていた）
      this.data.length = 0; this.rowH.length = 0; if (this._src) this._src.length = 0; this.ROWS = 0;
      if (this._allRows) { const i = this._allRows.indexOf(ph); if (i >= 0) { this._allRows.splice(i, 1); if (this._allSrc) this._allSrc.splice(i, 1); } }   // 絞り込み中は全部の行からも外す（残すと解除した時に仮の行が出てきた）
      if (this._tc) this._tcReset();
      return true;
    }

    // ---- 取得用 API ----
    // 常に 2次元配列（後方互換）。遅延ロード中は「ロード済みのみ」返す（未取得 PENDING 行は除外＝AG Grid の as-rendered ポリシー。
    // 全件が要る export はプラグインが全件 fillRows してから呼ぶ＝dataComplete で通常経路）。
    getData() { if (this.dataComplete) return this.data.map(row => row.slice()); const P = TssGrid.PENDING; return this.data.filter(row => row !== P).map(row => row.slice()); }
    // オブジェクト配列で取り出す。_src（元の非表示フィールド）にキー列の現在値を上書きして返す。遅延ロード中はロード済みのみ。
    // opts.typed=true: 値は既定で入力欄と同じ文字列。typed なら number 列→数値（空欄は null・数にならない値は文字列のまま）、
    // checkbox 列→true/false に変換して返す（保存・計算用）。表の中の値は変えない。
    getRows(opts) {
      const P = TssGrid.PENDING, out = [], typed = !!(opts && opts.typed);
      for (let r = 0; r < this.ROWS; r++) {
        const row = this.data[r]; if (row === P) continue;   // 未取得行は除外
        const o = this._src ? Object.assign({}, this._src[r]) : {};
        for (let c = 0; c < this.COLS; c++) { const k = this._key(c); if (k != null) this._setPathCOW(o, k, typed ? this._typedVal(c, row[c]) : row[c]); }
        out.push(o);
      }
      return out;
    }
    getRow(r, opts) { return this.getRows(opts)[r]; }
    // 行 r の元のレコード（オブジェクトの data で渡した物。関数の ctx.src と同じ物）。配列の data の表では null、範囲の外は undefined。
    // 渡すのはその物＝列に出していない値（行の番号やサーバの版など）は書き換えてよく、getRows / getData の出力にも残る。列に出している値は setValue で（ここに書いても表には出ない）。
    getSourceRow(r) {
      if (!this._src) return null;
      if (!(r >= 0 && r < this.ROWS) || this.data[r] === TssGrid.PENDING) return undefined;
      if (!this._src[r]) this._src[r] = {};
      return this._src[r];
    }
    _typedVal(c, v) {
      const t = this.getColumnType(c);
      if (t === 'number') {
        if (v === '' || v == null) return null;
        if (typeof v === 'number') return v;
        const n = Number(String(v).replace(/,/g, '').trim());   // 貼り付け等で "1,200" が来ても数に
        return Number.isFinite(n) ? n : v;
      }
      if (t === 'checkbox') return this._isCheckedVal(c, v);
      return v;
    }
    // getRow の対（行→列）。1列分の値を全行ぶん配列で。列は index か data キー。
    getColumn(c) { const ci = this._resolveCol(c); if (ci < 0) return undefined; const rows = this.dataComplete ? this.data : this.data.filter(row => row !== TssGrid.PENDING); return rows.map(row => row[ci]); }
    // 全列を「列ごとの値配列」で。見出しキーは data キー > headers。getRows の列方向版。遅延ロード中はロード済みのみ。
    getColumns() {
      const out = {}, rows = this.dataComplete ? this.data : this.data.filter(row => row !== TssGrid.PENDING);
      for (let c = 0; c < this.COLS; c++) { const k = this._key(c); out[k != null ? k : this.headers[c]] = rows.map(row => row[c]); }
      return out;
    }
    setData(rows, opts) { this._align.clear(); this._cellRO.clear(); this._extErr = null; this._unsortedData = null; this._sortState = []; this._allRows = this._allSrc = this._meta = this._filterFn = null; this._sortWait = null; this.dataComplete = true; this._pendingCount = 0; if (this.history) this.history.clear(); this._ingest(rows); this._padToMin(); this._tcReset(); if (opts && opts.original) this._tcApplyOriginal(opts.original); this.buildTable(); const ic = this._resolveInitialCell(); this.setActive(ic[0], ic[1]); this._ensureSpare(); this._dataChanged('setData'); }
    // 見出し導出（constructor / setColumns で共用）: 明示 headers > columns の title/data 由来 > A,B,C。
    _deriveHeaders(headersOpt) {
      if (headersOpt) return headersOpt.slice();
      if (!this.columns.length) return ['A', 'B', 'C'];
      return this.columns.map((c, i) => {
        if (!c) return undefined;
        if (c.title != null) return c.title;
        if (c.type === 'checkbox') return '';                 // checkbox は data 名を見出しに出さない
        return c.data || TssGrid._colLabel(i);
      });
    }
    // 実行時に列定義を差し替える（Vue の :columns 変更等）。headers 省略時は columns から再導出。
    // データは object モードなら _src から新 columns で再展開、配列モードは各行を新 COLS に合わせて詰める。
    // 列構造が変わるので per-cell 状態（整列/セル readOnly）はクリア、frozen/選択は範囲内へクランプ。
    setColumns(columns, headers) {
      this.columns = columns || [];
      if (this._colDefaults) this._colProxies = new WeakMap();
      TssGrid._warnColumnTypes(this.columns);
      this.headers = this._deriveHeaders(headers);
      this.COLS = this.headers.length;
      if (this._src) {
        this.data = this.data.map((row, r) => row === TssGrid.PENDING ? row : this._objToRow(this._src[r] || {}));
      } else {
        this.data = this.data.map(row => { const a = (Array.isArray(row) ? row : []).slice(0, this.COLS); while (a.length < this.COLS) a.push(''); return a; });
      }
      this._align.clear(); this._cellRO.clear();              // 旧列 index を指す状態は破棄
      // 隠し列: 範囲外の番号を捨て、新しい列定義の hidden(true/false) を反映（定義が真実＝:columns 差し替えで追従）
      this.hiddenCols = new Set([...this.hiddenCols].filter(c => c < this.COLS));
      this.columns.forEach((cfg, c) => { if (cfg && cfg.hidden === true) this.hiddenCols.add(c); else if (cfg && cfg.hidden === false) this.hiddenCols.delete(c); });
      if (this.hiddenCols.size >= this.COLS && this.COLS > 0) this.hiddenCols.delete(Math.min(...this.hiddenCols));   // 最低1列は見せる
      if (this.frozenCols > this.COLS) this.frozenCols = this.COLS;
      this.active = { r: this.clampR(this.active.r), c: this.clampC(this.active.c) };
      this.extent = { r: this.active.r, c: this.active.c };
      TssGrid._checkFnShapes(this); this.buildTable(); this.setActive(this.active.r, this.active.c);
    }
    // グリッド全体の読み取り専用を実行時に切替（Vue の :readonly 等）。
    // 全列の既定を後から差し替える（null で外す）。写し取って使う＝渡した後にオブジェクトを書き換えても効かない（変えたらもう一度呼ぶ）。
    // 列幅（width）は作る時・setColumns の時に決まるので、ここでは変えない（setColumnWidth で）。
    setColumnDefaults(defaults) {
      if (this.mode === 'edit') this._commitActive();
      this._colDefaults = (defaults && typeof defaults === 'object') ? TssGrid._colDefPick(defaults) : null;
      this._colProxies = this._colDefaults ? new WeakMap() : null;
      TssGrid._checkFnShapes(this); this.buildTable(); this.setActive(this.active.r, this.active.c);
    }
    setReadOnly(flag) { this.readOnly = !!flag; this._applyViewClass(); this.buildTable(); this.setActive(this.active.r, this.active.c); }
    // 見せるだけの表（cursor:false かつ全体 readOnly）は「編集できない灰色」を付けない＝普通の表の色で読みやすく。
    // 列/セル単位の readOnly だけの表は従来どおり灰色（編集できる所とできない所の区別が要るため）。
    _applyViewClass() { if (this.root) this.root.classList.toggle('tg-view-only', !this.cursor && !!this.readOnly); }
    // 現在の選択範囲を取得（矩形＋active/extent）。getSelectedRange に active・extent を足したもの。
    getSelection() { const g = this.getSelectedRange(); return { r0: g.r0, c0: g.c0, r1: g.r1, c1: g.c1, active: { ...this.active }, extent: { ...this.extent } }; }
    // 背景で"育てる"追記（progressive）: data 末尾へ rows を足し ROWS を更新、可視窓＋上下スペーサだけ再描画する。
    // buildTable 全再描画をしない＝スクロール位置・アクティブセル・フォーカス・選択範囲・編集中のエディタと値を保つ。
    // history には積まない（背景成長は undo 対象外）。既存の setData/insertRows 経路は不変＝完全 opt-in。
    // 用途: プラグインが「先頭ページを描く→残りを idle で appendRows」して first-paint を早める土台。
    // rows は現在のデータと同形（オブジェクトモードならオブジェクト配列／配列モードなら行配列）。opts は将来用（keepScroll/noHistory は
    // 実装が tbody 差し替えのみ＝スクロール保持・履歴不変を常に満たすため現状は指定不要）。
    // 絞り込み中は、全部の行に足したうえで、今の条件に合う行だけを見える行に入れる（onFilter で件数も知らせる）。
    //       非virtual＋minSpareRows では追記行が末尾スペア行の後ろに入る（育成は主に virtual 用途）。
    appendRows(rows, opts = {}) {
      if (!Array.isArray(rows) || !rows.length) return;
      const rowsBefore = this.data.slice();   // セル単位の状態を同じ行に付け直す用（空行を外して戻す・仮の行を外す）
      if (this._takePlaceholder()) this.buildTable();   // 空の表に足す時、仮の空の行を残さない
      // 末尾の空行（minSpareRows＝次に打ち込む行）は表の最後のまま＝読み込んだ行はその手前に足す
      // （後ろに足すと空行が途中に挟まり、最後の行に空行が無くなっていた）
      const tail = [];
      const selA = this.ROWS ? this.data[this.active.r] : null, selE = this.ROWS ? this.data[this.extent.r] : null;   // カーソルと選択の端の行（空行を外して戻すと「何行目」がずれる＝行で覚える）
      if (this.minSpareRows) {
        // 動かすのは本体が足した入力用の空行（_spareRows・まだ誰も打っていない）だけ。利用者が足した行や打った行は履歴に「何行目」で入っている＝動かすと Undo が別の行に当たる
        const sp = this._spareRows;
        while (this.data.length && sp && sp.has(this.data[this.data.length - 1]) && this._rowEmpty(this.data.length - 1) && (!this._allRows || this._allRows[this._allRows.length - 1] === this.data[this.data.length - 1])) {
          const i = this.data.length - 1;
          tail.unshift({ row: this.data.pop(), h: this.rowH.pop(), src: this._src ? this._src.pop() : null, asrc: this._allSrc ? this._allSrc.pop() : null });
          if (this._allRows) this._allRows.pop();
          this.ROWS = i;
        }
      }
      const n0 = this.ROWS;
      // 0件（emptyRow:false の data:[]）から最初にオブジェクトを足す時は、オブジェクトの表として持つ（隠しフィールドを落とさない）
      if (!n0 && !this._src && rows[0] && !Array.isArray(rows[0]) && typeof rows[0] === 'object') { this._src = []; this._objectMode = true; }
      const added = [];
      for (const src of rows) {
        const srcIsObj = src && !Array.isArray(src) && typeof src === 'object';
        const srcObj = srcIsObj ? Object.assign({}, src) : {};
        let rowArr;
        if (srcIsObj) rowArr = this._objToRow(src);                                  // オブジェクト→キー列で行配列化
        else { rowArr = Array.isArray(src) ? src.slice(0, this.COLS) : []; while (rowArr.length < this.COLS) rowArr.push(''); }  // 配列は COLS 長に整える
        added.push(rowArr);
        if (this._unsortedData) this._unsortedData.push(rowArr);   // 並べ替えを解除した時は、読み込んだ順に最後へ
        if (this._tc) this._tcAddOrig(rowArr, srcObj);   // 読み込んだ行＝「元」（足した行ではない）
        if (this._meta) this._meta.set(rowArr, { a: new Map(), ro: new Set(), h: undefined });   // フィルタが張った per-row メタも用意
        if (this._allRows) {   // 絞り込み中: 全部の行には必ず足し、見える行には今の条件に合う行だけを入れる（読み込みの途中で絞っても、後から届いた行が絞られずに並ばない）
          const mi = this._allRows.length;
          this._allRows.push(rowArr); if (this._allSrc) this._allSrc.push(srcObj);
          if (this._filterFn && !this._filterFn(TssGrid._filterCtx(this, rowArr, mi, this._allSrc ? srcObj : undefined))) continue;
        }
        this.data.push(rowArr);
        this.rowH.push(undefined);
        if (this._src) this._src.push(srcObj);
      }
      for (const t of tail) {   // 外した末尾の空行を最後に戻す（同じ行＝Undo の覚えと一致する）
        this.data.push(t.row); this.rowH.push(t.h); if (this._src) this._src.push(t.src || {});
        if (this._allRows) { this._allRows.push(t.row); if (this._allSrc) this._allSrc.push(t.asrc || {}); }
      }
      this.ROWS = this.data.length;
      if (tail.length || !rowsBefore.length || this.data[0] !== rowsBefore[0]) this._rekeyCellState(rowsBefore);
      if (tail.length && selA) {   // カーソル・選択を同じ行に付け直す（空行にいたのに、届いた行に移っていた）
        const a = this.data.indexOf(selA), e = this.data.indexOf(selE);
        if (a >= 0) this.active = { r: a, c: this.active.c };
        if (e >= 0) this.extent = { r: e, c: this.extent.c };
      }
      // 知らせ（onDataChange・絞り込み中は onFilter の件数）は描き直した後に出す＝中で行の並びや画面を読んでも、入れた後の状態が見える
      const done = () => { this._dataChanged('appendRows'); if (this._allRows && this._filterFn) this._emit('filter', { count: this.ROWS, total: this._allRows.length }); };
      if (this._appendIntoSort(added)) { this._syncRowHeaderW(true); this._syncPaneVars(); done(); return; }
      if (tail.length && this.table) {
        this._syncRowHeaderW(true); this.buildTable(); this.updateSelectionUI();
        if (this.mode === 'edit') this.place(this.editor, this.activeTd());   // 打ちかけの入力欄も同じセルの上へ
        this._syncPaneVars(); done(); return;
      }   // 空行の手前に入れた＝作り直す（足した分だけ末尾に描く近道は使えない）
      if (!this.table) return;   // 未マウントなら次の buildTable が拾う
      this._syncRowHeaderW(true);   // 桁が上がったら行番号列を広げる（9999→10000 など）
      if (this.virtual) {
        // 窓＋上下スペーサを作り直す（force）。下スペーサ高が ROWS で再計算され新行までスクロール可能に。
        // 窓が末尾に無い（新行が可視外）時も安全＝可視 ~33 行の innerHTML 差し替えのみ・scrollTop 不変・
        // エディタは tbody 外のオーバーレイなので値も維持。
        this._renderWindow(this._vWindow(), true);
      } else {
        const tbody = this.table.querySelector('tbody');
        if (tbody) { let html = ''; for (let r = n0; r < this.ROWS; r++) html += this._rowHTML(r); tbody.insertAdjacentHTML('beforeend', html); }
      }
      // 追記前が floor 以下（最後の1行=クリア／minRows>1 ロック）だった時だけ、既存行の🗑 状態を再描画せず更新
      // （appendRows は既存行を描き直さないため title/disabled が古いまま残るのを消す。floor 超過後は常態＝更新不要）。
      if (this._hasDelCol() && n0 <= Math.max(1, this.minRows)) this._refreshRowDel();
      this._syncPaneVars();   // 固定行の数まで行が増えた時など、固定部分の高さが変わる
      done();
    }
    // 並べ替え中に appendRows で足した行を、今の並べ替えの位置へ入れる（よく使われる表の部品と同じ）。動かしたら true。
    // 今の行は動かさず、足した行だけを差し込む（見ている行が跳ねない）。空の行は空の行の所（下）へ。比べ方は sortBy / sortByCols と同じ。
    // Undo は行そのもので覚えている＝途中に入れても、前の Undo はそのまま同じ行に当たる（履歴は消さない）。
    // 編集中（日本語の変換中も）は行を動かさない＝いったん最後に付けて、編集が終わってから並べ直す（打ちかけを勝手に確定しない・変換を切らない）。
    _appendIntoSort(added) {
      if (!added.length || !this.dataComplete) return false;
      const keys = (this._sortState || []).filter(k => k.c >= 0 && k.c < this.COLS);
      if (!keys.length) return false;   // 並べ替えていない・sortRows（比べ方を渡した並べ替え）の時は最後のまま
      if (this.isEditing() || this._imeOn) { (this._sortWait || (this._sortWait = [])).push(...added); return false; }
      const master = this._allRows || this.data, newSet = new Set(added);
      let end = master.length; const sp = this._spareRows;
      while (end > 0 && sp && sp.has(master[end - 1]) && master[end - 1].every(v => v === '' || v == null)) end--;   // 末尾の入力用の空行はそのまま最後
      const empty = (row) => row.every(v => v === '' || v == null);
      const msrc = this._allRows ? this._allSrc : this._src; let mpos = null, vpos = null;   // 行の位置の表は sortValue を呼ぶ時だけ作る
      const mAt = row => (mpos || (mpos = new Map(master.map((x, i) => [x, i])))).get(row);
      const vAt = row => { if (!this._allRows) return mAt(row); if (!vpos) vpos = new Map(this.data.map((x, r) => [x, r])); return vpos.has(row) ? vpos.get(row) : -1; };
      const kv = this._sortKeyFn(keys.map(k => k.c), row => row, row => msrc ? msrc[mAt(row)] || null : null, vAt);
      const cmp = (a, b) => { for (const k of keys) { const d = TssGrid._cmpSort(kv ? kv(a, k.c) : a[k.c], kv ? kv(b, k.c) : b[k.c], k.dir === 'desc' ? -1 : 1); if (d) return d; } return 0; };
      const seq = [];
      for (let i = 0; i < end; i++) if (!newSet.has(master[i])) seq.push(master[i]);
      let lim = seq.length; while (lim > 0 && empty(seq[lim - 1])) lim--;   // 空の行（並べ替えで下に集めた行）の手前まで
      // 位置を決める時の比べる相手は、並びどおりの行だけ（並べ替えの後に値を書き換えた行は、並びから外れている＝当たると反対側へ進んでずれた所に入っていた）。
      // 並びどおりに残せる行を最も多く残す（最長の昇順の並び）＝外れるのはほぼ書き換えた行だけ。O(n log n)
      // 途中の空の行（並べ替えの後に利用者が足した行）は並びに入っていない＝比べる相手にしない
      const cand = []; for (let i = 0; i < lim; i++) if (!empty(seq[i])) cand.push(seq[i]);
      const tails = [], prev = new Array(cand.length);
      for (let i = 0; i < cand.length; i++) {
        let lo = 0, hi = tails.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (cmp(cand[tails[m]], cand[i]) <= 0) lo = m + 1; else hi = m; }
        prev[i] = lo ? tails[lo - 1] : -1; tails[lo] = i;
      }
      const clean = [];
      for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) clean.push(cand[i]);
      clean.reverse();
      for (const row of added) {
        if (empty(row)) { seq.push(row); continue; }
        let lo = 0, hi = clean.length;   // 同じ値の行の後ろ（安定）
        while (lo < hi) { const mid = (lo + hi) >> 1; if (cmp(clean[mid], row) <= 0) lo = mid + 1; else hi = mid; }
        const at = lo > 0 ? seq.indexOf(clean[lo - 1]) + 1 : 0;   // 並びどおりの行のすぐ後ろ（先頭より前なら一番上）
        seq.splice(at, 0, row); clean.splice(lo, 0, row);
      }
      for (let i = end; i < master.length; i++) seq.push(master[i]);
      const idx = new Map(master.map((row, i) => [row, i])), order = seq.map(row => idx.get(row));
      if (order.every((o, i) => o === i)) return false;   // 全部が最後に入った＝今までどおり
      if (this._allRows) this._applyMasterOrder(order, true); else this._applyRowOrder(order, true);   // Undo は行そのもので覚えている＝履歴は消さない
      return true;
    }
    // 編集の間に待たせた行を、編集が終わってから並べ替えの位置へ（編集の締め＝toNav・部品を閉じた時に呼ぶ。続けて次の編集に入っていたらまた待つ）
    _sortWaitLater() {
      if (!this._sortWait || this._sortWaitT) return;
      this._sortWaitT = setTimeout(() => {
        this._sortWaitT = 0;
        if (!this._sortWait) return;
        if (this.isEditing() || this._imeOn) return;   // まだ編集中＝次の締めで
        const master = new Set(this._allRows || this.data), rows = this._sortWait.filter(r => master.has(r));
        this._sortWait = null;
        if (!this.table || !this._appendIntoSort(rows)) return;
        this._syncPaneVars(); this._dataChanged('appendRows');
        if (this._allRows && this._filterFn) this._emit('filter', { count: this.ROWS, total: this._allRows.length });
      }, 0);
    }
    // 遅延ロード(push・Phase B): 総行数を total に確保する。現行の行はそのまま・不足分を PENDING 行で埋め、超過は切る。
    // dataComplete=false になり、この間 minSpareRows は自動無効（末尾スペアと PENDING tail は両立不可）。
    // virtual 前提（PENDING 領域はスペーサに畳まれ描画されない＝軽い）。プラグインは onViewportChange→fillRows で実データを流し込む。
    // setData で解除（実データに差し替わり dataComplete=true）。
    setRowCount(total) {
      total = Math.max(0, total | 0);
      this._takePlaceholder();   // data:[] で作った時の仮の空の行を、読み込み中の行に置き換える（0行目だけ空の本物の行として残っていた）
      const cur = this.ROWS;
      if (total > cur) { for (let r = cur; r < total; r++) { this.data.push(TssGrid.PENDING); this.rowH.push(undefined); if (this._src) this._src.push({}); } }
      else if (total < cur) { this.data.length = total; this.rowH.length = total; if (this._src) this._src.length = total; }
      this.ROWS = total;
      let pend = 0; for (let r = 0; r < this.ROWS; r++) if (this.data[r] === TssGrid.PENDING) pend++;   // 確保時の一度きり O(N)。以降 fillRows が差分で維持
      this._pendingCount = pend; this.dataComplete = pend === 0;
      if (this.active.r >= this.ROWS) this.active = { r: Math.max(0, this.ROWS - 1), c: this.active.c };   // アクティブが範囲外なら詰める
      if (this.table) { if (this.virtual) this._renderWindow(this._vWindow(), true); else this.buildTable(); }
      this._dataChanged('setRowCount');
    }
    // 遅延ロード(push・Phase B): PENDING 行 [start, start+rows.length) を実データに差し替える（onViewportChange への応答）。
    // 塗り替え範囲が可視窓に重なる時だけ窓を再描画（buildTable しない）＝スクロール/選択/アクティブは不変。窓外は data 差し替えのみ。
    // rows は現在のデータと同形（オブジェクトモードはオブジェクト配列／配列モードは行配列）。範囲外(>=ROWS)は無視。
    fillRows(start, rows) {
      if (!Array.isArray(rows) || !rows.length) return;
      start = Math.max(0, start | 0);
      for (let i = 0; i < rows.length; i++) {
        const r = start + i; if (r >= this.ROWS) break;
        const src = rows[i];
        const srcIsObj = src && !Array.isArray(src) && typeof src === 'object';
        // data:[] で始めて setRowCount→fillRows でオブジェクトを流す遅延ロード時、_src が未作成だとここで作る
        // （src＝元レコードを保持＝rowClass/cellClass の src・非表示フィールドが見える）。
        if (srcIsObj && !this._src) { this._objectMode = true; this._src = new Array(this.ROWS); for (let k = 0; k < this.ROWS; k++) this._src[k] = {}; }
        const srcObj = srcIsObj ? Object.assign({}, src) : {};
        let rowArr;
        if (srcIsObj) rowArr = this._objToRow(src);
        else { rowArr = Array.isArray(src) ? src.slice(0, this.COLS) : []; while (rowArr.length < this.COLS) rowArr.push(''); }
        if (this.data[r] === TssGrid.PENDING) this._pendingCount--;   // PENDING→実データ（既に実データの再fill は count 不変）
        this.data[r] = rowArr;
        if (this._src) this._src[r] = srcObj;
        if (this._tc) this._tcAddOrig(rowArr, srcObj);   // 読み込んだ行＝「元」
        if (this._meta) this._meta.set(rowArr, { a: new Map(), ro: new Set(), h: undefined });
      }
      if (this._pendingCount < 0) this._pendingCount = 0;
      this.dataComplete = this._pendingCount === 0;
      if (!this.table) return;
      if (this.virtual) {
        if (start < this._vEnd && start + rows.length > this._vStart) this._renderWindow(this._vWindow(), true);   // 可視窓に重なる時だけ再描画
      } else this.buildTable();
      this._dataChanged('fillRows');
    }
    // 初期カーソル位置を [r,c] に解決（c は index か data キー）。範囲内へクランプ。
    _resolveInitialCell() {
      const ic = this.initialCell; if (!ic) return [0, 0];
      let r, c;
      if (Array.isArray(ic)) { r = ic[0] | 0; c = ic[1]; } else { r = ic.r | 0; c = ic.c; }
      c = (typeof c === 'string') ? this._resolveCol(c) : (c | 0);
      return [this.clampR(r), this.clampC(c < 0 ? 0 : c)];
    }
    // Enter/Tab 確定後の移動。nextCell フックがセルを返せばそこへ、無ければ既定方向（_moveBy）。
    _advance(key, reverse) {
      if (typeof this.nextCell === 'function') {
        let nx; try { nx = this.nextCell({ r: this.active.r, c: this.active.c, key: this._key(this.active.c), by: key === 'enter' ? 'Enter' : key === 'tab' ? 'Tab' : key, shift: !!reverse, grid: this }); } catch (e) { TssGrid._fnError('nextCell', this.nextCell, e); }   // by＝押したキー（DOM の event.key と同じ 'Enter' / 'Tab'）。key は決まりどおり列の data キー
        if (nx && nx.r != null && nx.c != null) {
          const c = (typeof nx.c === 'string') ? this._resolveCol(nx.c) : nx.c;
          this.setActive(this.clampR(nx.r), this.clampC(c < 0 ? 0 : c)); return;
        }
      }
      this._moveBy(key === 'tab' ? this.tabMoves : this.enterMoves, reverse);
    }
    // CSV 文字列を返す（RFC4180 準拠のクォート）。opts: headers(既定true) / formatted(既定false=素の値, trueで表示形)
    //   / skipEmpty(既定true=空行除外) / eol(既定 '\r\n'=Excel向け)
    //   / sanitizeFormula(既定true=数式インジェクション無害化。生値が要る用途は false でオプトアウト)。
    // JSON は getRows()+JSON.stringify で足りるので非内蔵。
    toCSV(opts) {
      const o = Object.assign({ headers: true, formatted: false, skipEmpty: true, eol: '\r\n', sanitizeFormula: true }, opts);
      const esc = s => {
        s = s == null ? '' : String(s);
        // CSV数式インジェクション対策: 先頭 = @ タブ/CR は常に、+ - は「全体が普通の数値でない」時だけ ' で無害化。
        //   -100/-3.14 等の正当な数値は数値のまま／ =1+2・+1+HYPERLINK(..) 等の式ペイロードだけ Excel/Sheets で式解釈されないようにする。
        if (o.sanitizeFormula !== false &&
            (/^[=@\t\r]/.test(s) || (/^[+\-]/.test(s) && !/^[+\-]?\d+(\.\d+)?$/.test(s)))) s = "'" + s;
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      };
      const lines = [];
      if (o.headers && this.headers) lines.push(this.headers.slice(0, this.COLS).map(esc).join(','));
      for (let r = 0; r < this.ROWS; r++) {
        if (this.data[r] === TssGrid.PENDING) continue;   // 遅延ロード: 未取得行は出さない（loaded-only）
        if (o.skipEmpty && this._rowEmpty(r)) continue;
        const cells = [];
        for (let c = 0; c < this.COLS; c++) cells.push(esc(o.formatted ? this._displayValue(r, c) : this.data[r][c]));
        lines.push(cells.join(','));
      }
      return lines.join(o.eol);
    }
    // CSV を即ダウンロード（UTF-8 BOM 付きで Excel(日本語)が文字化けしない）。
    downloadCSV(filename, opts) {
      const blob = new Blob(['\uFEFF' + this.toCSV(opts)], { type: 'text/csv;charset=utf-8;' });   // 先頭BOMでExcel(日本語)の文字化けを防ぐ
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = filename || 'export.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    getValue(r, c) { const ci = this._resolveCol(c); return ci < 0 ? undefined : this.data[r][ci]; }
    // 値を1セット（列は index か data キー）。履歴に積まれ undo 可。検証は通常経路どおり。
    // force=true で読み取り専用セルにも書ける（計算列など、プログラムからの確定的な書き込み用）。
    setValue(r, c, val, force) {
      const ci = this._resolveCol(c); if (ci < 0) return;
      const before = this.snapSel(), changes = [];
      this.setCell(r, ci, this._cellStr(val), changes);
      this.pushCmd(changes, before, this.snapSel(), 'api', !!force);   // プログラムからの変更＝source 'api'（利用者の入力 'edit' と見分ける）
    }
    // 複数セルをまとめて書き込み、1 undo にする。cells = [{ r, c, value }]（c は index か data キー）。
    // 「値コピー→再計算」等の batch 書き込み向け＝raw な setCell/pushCmd を外から触らずに済む公開プリミティブ。
    // opts.force=true で読み取り専用も書く（setValue の force と同じ。マスタからの転記先など）。知らせは source 'api' で、on() の物にも届く。
    setCells(cells, opts) {
      if (!Array.isArray(cells) || !cells.length) return;
      const before = this.snapSel(), changes = [];
      for (const it of cells) {
        if (!it) continue;
        const ci = this._resolveCol(it.c);
        if (ci < 0 || it.r < 0 || it.r >= this.ROWS) continue;
        this.setCell(it.r, ci, this._cellStr(it.value), changes);
      }
      if (changes.length) this.pushCmd(changes, before, this.snapSel(), 'api', !!(opts && opts.force));
    }
    // 履歴に積まず・検証も通さず値を直接セット（readOnly も貫通）。表示書式は描画時に適用。
    // 計算列など「入力から導く派生値」向け。undo/redo では入力セルが履歴復元され、onAfterChange で
    // これを呼んで再計算する流儀にする＝派生値が独立した undo ステップにならず入力に追従する。
    setValueRaw(r, c, val) {
      const ci = this._resolveCol(c); if (ci < 0 || r < 0 || r >= this.ROWS) return;
      const v = this._cellStr(val);
      if (this.data[r][ci] === v) return;
      this.data[r][ci] = v;
      this._renderCell(r, ci);   // onDataChange は出さない＝計算列など入力から導く値の書き込み用（入力の変更で知らせ済み）
    }
    // 列定義(format/hour12 等)を変えた後の再描画。データと選択は保持。
    redraw() { this.buildTable(); this.setActive(this.active.r, this.active.c); }
    // セル1つだけ表示を描き直す（テキスト/HTML・条件付き書式〔cellClass/cellStyle/rowClass〕・無効表示を最新データで）。
    // 全体 redraw() より軽い。format が外部状態に依存する／セル内ボタンの状態を更新した等で「このセルだけ」を描き直す用。
    // c は列 index か data キー。非表示・仮想で窓外のセルは安全に no-op（描画対象の DOM が無いだけ）。
    renderCell(r, c) {
      const ci = this._resolveCol(c); if (ci < 0 || r < 0 || r >= this.ROWS) return;
      this._renderCell(r, ci);
    }

    // ---- 並べ替え（A方式: データ実体を並べ替え。Undo には積まない／状態は行に追従） ----
    // 行を order(=新しい並びの「元index配列」)で再配置。data/rowH/_src と セル状態(整列/cellRO)も行ごと追従。
    _applyRowOrder(order, keep) {   // keep: カーソルを動かさない（選択は同じ行に付いて動く・フォーカスも取らない）＝背景の appendRows 用
      // 覚えた並び順より行が多い＝その後に appendRows（履歴に積まない・末尾に足す）で増えた。増えた行は末尾のまま（並べ替え・行の移動の Undo で行が消えていた）
      if (order.length < this.data.length) { order = order.slice(); for (let r = order.length; r < this.data.length; r++) order.push(r); }
      this.data = order.map(r => this.data[r]);
      this.rowH = order.map(r => this.rowH[r]);
      if (this._src) this._src = order.map(r => this._src[r]);
      const pos = new Map(); order.forEach((oldR, newR) => pos.set(oldR, newR));
      this._align = this._mapCellKeys(this._align, (r, c) => pos.has(r) ? [pos.get(r), c] : null);
      this._cellRO = this._mapCellKeys(this._cellRO, (r, c) => pos.has(r) ? [pos.get(r), c] : null);
      if (this._merges && !this._hasVMerge()) this._merges.forEach(m => { m.r = pos.get(m.r); });   // 横結合のみ行順追従（縦結合時はそもそも move/sort をロック済み）
      if (keep) { this._keepSelRows(pos.get(this.active.r), pos.get(this.extent.r)); return; }
      this.buildTable(); this.setActive(0, 0);
    }
    // 行の並びが変わった後も、カーソルと選択を同じ行に付けたまま描き直す（フォーカスを取らない・見ている所へ飛ばない）
    _keepSelRows(ra, re) {   // ra / re: カーソルと選択の端の行の、新しい位置（見つからない時は undefined＝今の位置のまま）
      const mv = (p, r) => ({ r: r == null ? Math.min(p.r, Math.max(0, this.ROWS - 1)) : r, c: p.c });
      this.active = mv(this.active, ra); this.extent = mv(this.extent, re);
      this.buildTable(); this.updateSelectionUI();
    }
    // 未入力（空）行はソート対象外＝最下部へ固定。[並べ替える行index, 末尾固定する空行index]
    _sortBuckets() {
      const all = this.data.map((_, r) => r);
      return [all.filter(r => !this._rowEmpty(r)), all.filter(r => this._rowEmpty(r))];
    }
    // 初回ソート時に「入力順（行参照の並び）」を記録。編集ではズレず、clearSort() で戻せる。
    _rememberOrder() { if (!this._unsortedData) this._unsortedData = (this._allRows || this.data).slice(); }   // 絞り込み中は全部の行の順番
    // 行 index a,b を列 ci の値で比較（sgn: 1=昇順 / -1=降順）。sortBy / sortByCols / appendRows の位置で共有＝並び規則を完全一致させる。
    _cmpCell(a, b, ci, sgn, kv) { return TssGrid._cmpSort(kv ? kv(a, ci) : this.data[a][ci], kv ? kv(b, ci) : this.data[b][ci], sgn); }
    // 列の sortValue（並べ替えに使う値）。cols の中に sortValue の列が無ければ null＝セルの値そのもので比べる。
    // 有る時は (i, ci) → 値 を返す関数。1行1列につき1回だけ呼ぶ（比べるたびに呼ばない）。Date は時刻の数に直す。
    // rowOf(i)＝行の配列・srcOf(i)＝元のオブジェクト・rOf(i)＝今の行番号（絞り込みで隠れた行は -1）
    _sortKeyFn(cols, rowOf, srcOf, rOf) {
      const fns = new Map();
      for (const ci of cols) { const f = this.getColumnDef(ci).sortValue; if (f != null && typeof f !== 'function') throw _tgLoud('[TssGrid] columns の sortValue は関数です（例: sortValue: (v, { src }) => src.createdAt）。受け取った値: ' + JSON.stringify(f)); if (f) fns.set(ci, f); }
      if (!fns.size) return null;
      const memo = new Map();
      return (i, ci) => {
        const f = fns.get(ci), row = rowOf(i);
        if (!f) return row[ci];
        let m = memo.get(row); if (!m) memo.set(row, m = new Map());
        if (m.has(ci)) return m.get(ci);
        let v; try { v = f(row[ci], { r: rOf(i), c: ci, key: this._key(ci), row, src: srcOf(i), grid: this }); } catch (e) { TssGrid._fnError('sortValue', f, e); v = row[ci]; }
        if (v instanceof Date) v = isNaN(v.getTime()) ? '' : v.getTime();
        if (v == null) v = '';
        m.set(ci, v); return v;
      };
    }
    // 見えている行（data の行番号）で比べる時の _sortKeyFn
    _viewKeyFn(cols) { return this._sortKeyFn(cols, r => this.data[r], r => this._src ? this._src[r] : null, r => r); }
    // 遅延ロード(push): sort/filter は「グリッドが計算しない・サーバ再フェッチ」(AG Grid ポリシー)。
    // 状態を onSortFilterChange で通知し、ロード済みを PENDING へ戻す(パージ)＝プラグインが新順で取り直す。
    // 通知先が未設定なら破壊せず no-op（パージで画面を空にしない安全側）。呼び側は !dataComplete で本メソッドを使う。
    _lazySortFilter(state) {
      if (this._has('sortFilterChange')) {
        const before = JSON.stringify(this._sortState);
        if (state.type === 'sort') this._sortState = Array.isArray(state.sort) ? state.sort.map(x => ({ c: this._resolveCol(x && x.col), dir: x && x.dir === 'desc' ? 'desc' : 'asc' })).filter(x => x.c >= 0) : [];   // 並べ替えの状態は本体が持つ（見出しの ▲▼ 用）
        this._emit('sortFilterChange', Object.assign({}, state));
        this._purgeToPending();   // 窓再描画で onViewportChange も発火＝プラグインが可視域を新順で取り直す
        if (this.virtual && this.table && before !== JSON.stringify(this._sortState)) this.buildTable();   // 見出しを描き直す（仮想は窓だけ描き直すため）
      } else {
        try { console.warn('[TssGrid] 遅延ロード中の sort/filter はサーバ側で解決してください（onSortFilterChange 未設定のため no-op）'); } catch (_) {}
      }
    }
    // ロード済み行を全て PENDING に戻す（sort/filter 変更でブロックが陳腐化＝AG Grid の cache purge 相当）。
    _purgeToPending() {
      for (let r = 0; r < this.ROWS; r++) { this.data[r] = TssGrid.PENDING; if (this._src) this._src[r] = {}; }
      this._pendingCount = this.ROWS; this.dataComplete = false;
      this._vpStart = -1; this._vpEnd = -1;   // 次の窓通知を必ず出す（新順の取り直しを促す）
      if (this.table) { if (this.virtual) this._renderWindow(this._vWindow(), true); else this.buildTable(); }
    }
    // 列 c（index か data キー）で並べ替え。dir='asc'(既定)|'desc'。数値っぽければ数値比較、でなければ文字列比較。
    sortBy(c, dir) {
      if (!this.dataComplete) return this._lazySortFilter({ type: 'sort', sort: [{ col: c, dir: dir || 'asc' }] });   // 遅延ロード中はサーバ委譲
      if (this._sortLocked()) return;   // 結合中はソート禁止（値による組み替えで結合帯が散らばる）
      const ci = this._resolveCol(c); if (ci < 0) return;
      const sgn = dir === 'desc' ? -1 : 1;
      this._sortCmd('sortBy', () => { const [full, empty] = this._sortBuckets(), kv = this._viewKeyFn([ci]); full.sort((a, b) => this._cmpCell(a, b, ci, sgn, kv)); return full.concat(empty); }, [{ c: ci, dir: sgn < 0 ? 'desc' : 'asc' }]);
    }
    // 多段（複数列）ソート。specs=[{col, dir}] を優先順（先頭=第1キー）に。col=index か data キー、dir='asc'(既定)|'desc'。
    // 各段は sortBy と同じセル比較。前段が同値のときだけ次段で決める（安定ソート＝残った同値は現在の並びを保つ）。空行は最下部固定。
    sortByCols(specs) {
      if (!this.dataComplete) return this._lazySortFilter({ type: 'sort', sort: specs });   // 遅延ロード中はサーバ委譲
      if (this._sortLocked()) return;   // 結合中はソート禁止
      const keys = (specs || [])
        .map(s => ({ ci: this._resolveCol(s && s.col), sgn: (s && s.dir === 'desc') ? -1 : 1 }))
        .filter(k => k.ci >= 0);
      if (!keys.length) return;
      this._sortCmd('sortByCols', () => {
        const [full, empty] = this._sortBuckets(), kv = this._viewKeyFn(keys.map(k => k.ci));
        full.sort((a, b) => {
          for (const k of keys) { const d = this._cmpCell(a, b, k.ci, k.sgn, kv); if (d) return d; }
          return 0;
        });
        return full.concat(empty);
      }, keys.map(k => ({ c: k.ci, dir: k.sgn < 0 ? 'desc' : 'asc' })));
    }
    // 任意比較で並べ替え。cmp(rowA, rowB) は行（配列 or オブジェクト）を受ける。空行は最下部固定。
    sortRows(cmp) {
      if (!this.dataComplete) return this._lazySortFilter({ type: 'sort', sort: 'custom' });   // 遅延ロード中はサーバ委譲（JS比較子はサーバへ渡せない＝custom 通知のみ）
      if (this._sortLocked()) return;   // 結合中はソート禁止
      this._sortCmd('sortRows', () => { const rows = this._src ? this.getRows() : this.data; const [full, empty] = this._sortBuckets(); full.sort((a, b) => cmp(rows[a], rows[b])); return full.concat(empty); }, []);
    }
    // 並べ替えを解除して初期状態（入力順）に戻す。戻したら true。未ソートなら false。
    // 行参照ベースなので、ソート後に追加した行は末尾へ、削除済みの行は無視（堅牢）。
    clearSort() {
      if (!this._unsortedData) return false;
      this._sortCmd('clearSort', () => {
        const idxOf = new Map(this.data.map((row, i) => [row, i])), order = [];
        for (const ref of this._unsortedData) { const i = idxOf.get(ref); if (i !== undefined) { order.push(i); idxOf.delete(ref); } }
        this.data.forEach((row, i) => { if (idxOf.has(row)) order.push(i); });   // 後から増えた行は末尾へ
        return order;
      }, []);
      return true;
    }
    // 並べ替えを Undo できる1つの操作にする（行の移動と同じ「順番の入れ替え」）。前後の並びは行そのもので覚える（_reorderTo）。
    // 並べ替えの状態（どの列をどの向きで）も本体が持つ＝Undo / Redo で行の順番と一緒に戻る（見出しの ▲▼ が行とずれない）。
    _sortCmd(name, computeOrder, spec) {
      if (this.mode === 'edit') this._commitActive();
      const uBefore = this._unsortedData, sBefore = this._sortState;
      if (name !== 'clearSort') this._rememberOrder();
      const uAfter = name === 'clearSort' ? null : this._unsortedData, sAfter = spec;
      // 絞り込み中は全部の行（解除した時に戻る順番）を並べ替え、見えている行はその順に並べる。見えている行だけ並べると、解除で並びが崩れていた
      const master = this._allRows, order = master ? this._onMaster(computeOrder) : computeOrder();
      const applyOrder = master ? (o) => this._applyMasterOrder(o) : (o) => this._applyRowOrder(o);
      if (order.every((o, i) => o === i)) {   // 行の順番が変わらない
        this._unsortedData = uAfter;
        if (JSON.stringify(sBefore) === JSON.stringify(sAfter)) return;   // 状態も同じ＝何もしない（履歴にも積まない）
        // 並べ替えの状態だけ変わった（元から昇順の列で昇順など）＝見出しを描き直し（onHeaderRender で ▲▼ が点く）、Undo の1段にする（Excel と同じ）
        const grid = this, setState = (st, u) => { grid._sortState = st; grid._unsortedData = u; if (grid.table) { grid.buildTable(); grid.setActive(grid.active.r, grid.active.c); } };
        setState(sAfter, uAfter);
        this.history.push({ label: this.name, apply() { setState(sAfter, uAfter); }, revert() { setState(sBefore, uBefore); } });
        return;
      }
      const grid = this, selBefore = this._selRef(), rowsBefore = (master || this.data).slice();
      this._sortState = sAfter; this._unsortedData = uAfter; applyOrder(order);
      const rowsAfter = (this._allRows || this.data).slice();
      this.history.push({
        label: this.name,
        apply() { grid._sortState = sAfter; grid._unsortedData = uAfter; grid._reorderTo(rowsAfter); grid._dataChanged('redo'); },
        revert() { grid._sortState = sBefore; grid._unsortedData = uBefore; grid._reorderTo(rowsBefore); grid.focusAndSelect(grid._selAt(selBefore)); grid._dataChanged('undo'); },
      });
      this._dataChanged(name);
    }
    // 絞り込み中: 全部の行を this.data に据えて fn を呼ぶ（並べ替えの順番を全部の行で計算する）。終わったら見えている行に戻す
    _onMaster(fn) {
      const sv = [this.data, this._src, this.ROWS];
      this.data = this._allRows; this._src = this._allSrc; this.ROWS = this._allRows.length;
      try { return fn(); } finally { [this.data, this._src, this.ROWS] = sv; }
    }
    // 絞り込み中に全部の行の順番を変える。見えている行は同じ行のまま、新しい順番に並ぶ（行の高さ・整列などは行に付いて動く）
    _applyMasterOrder(order, keep) {
      const all = this._allRows;
      if (order.length < all.length) { order = order.slice(); for (let r = order.length; r < all.length; r++) order.push(r); }   // 後から appendRows で増えた行は末尾のまま
      this._metaSyncFromView();
      const shown = new Set(this.data), refA = this.data[this.active.r], refE = this.data[this.extent.r];
      this._allRows = order.map(i => all[i]);
      if (this._allSrc) { const src = this._allSrc; this._allSrc = order.map(i => src[i]); }
      const view = [], vsrc = this._allSrc ? [] : null;
      this._allRows.forEach((row, i) => { if (shown.has(row)) { view.push(row); if (vsrc) vsrc.push(this._allSrc[i]); } });
      this._src = vsrc; this._metaApply(view);
      if (keep) { const at = new Map(view.map((row, i) => [row, i])); this._keepSelRows(at.get(refA), at.get(refE)); return; }
      this.buildTable(); this.setActive(0, 0);
    }
    isSorted() { return !!this._unsortedData; }
    // 今の並べ替え: [{ col, key, dir }]（先頭が第1キー）。並べ替えていない時・sortRows（比べ方を渡した並べ替え）の時は []。
    getSortState() { return this._sortState.map(s => ({ col: s.c, key: this._key(s.c), dir: s.dir })); }

    // ---- 非破壊フィルタ（行インデックスマッパ） ----
    // フィルタ中も全行は _allRows に保持。this.data は可視部分集合（同じ行参照）＝編集は参照共有でマスタへ自動反映。
    // 選択/ナビ/結合/幾何は this.data(ビュー)と ROWS のまま無改変＝フィルタ未使用なら _allRows===null でゼロコスト。
    // 行ごとの可変状態(rowH/整列/セルRO)は行参照キーの _meta に退避して非破壊に往復。
    // フィルタ中も「行の挿入削除」は可（_allRows をマスタ追従＋Undo・同一フィルタ内）。filter/clearFilter をはさんでも Undo できる（行そのもので覚える）
    // （ビューindex基準の履歴が境界跨ぎで不整合になるため）。制限: 列の挿入削除・行移動・セル結合はロック。
    isFiltered() { return !!this._allRows; }
    // pred を関数化。関数はそのまま / {col: value|fn} は AND 条件（col は index か data キー） / falsy は解除。
    _normFilter(pred) {
      if (!pred) return null;
      if (typeof pred === 'function') { TssGrid._checkArity('filter の関数', pred, 1, '1つ（ctx: { row, index, src, grid }）'); return pred; }
      if (typeof pred === 'object') {
        const conds = Object.keys(pred).map(k => {
          let ci = this._resolveCol(k); if (ci < 0) ci = this.headers.indexOf(k);   // data キー → 見出し名でも解決
          if (ci < 0 && /^\d+$/.test(k) && +k < this.COLS) ci = +k;   // 数値文字列キー {0:…} は列 index として解決（Object.keys が数値キーを文字列化するため。data キー優先＝上で未解決の時だけ）
          const want = pred[k]; return { ci, test: typeof want === 'function' ? want : (v => String(v) === String(want)) };
        }).filter(x => x.ci >= 0);
        return ctx => conds.every(cd => cd.test(ctx.row[cd.ci], ctx));   // 列ごとの関数は (値, ctx)
      }
      return null;
    }
    // 現ビュー(this.data)の rowH/整列/セルRO を行参照キー(_meta)へ退避（ビューでの編集を保全）。
    _metaSyncFromView() {
      if (!this._meta) return;
      for (let r = 0; r < this.data.length; r++) this._meta.set(this.data[r], { a: new Map(), ro: new Set(), h: this.rowH[r] });
      this._align.forEach((v, k) => { const i = k.indexOf(','), ref = this.data[+k.slice(0, i)], m = ref && this._meta.get(ref); if (m) m.a.set(+k.slice(i + 1), v); });
      this._cellRO.forEach(k => { const i = k.indexOf(','), ref = this.data[+k.slice(0, i)], m = ref && this._meta.get(ref); if (m) m.ro.add(+k.slice(i + 1)); });
    }
    // 行参照列を this.data に据え、rowH/整列/RO を _meta から復元（ビューindex へ展開）。
    _metaApply(rows) {
      this.data = rows; this.ROWS = rows.length;
      this.rowH = rows.map(ref => { const m = this._meta.get(ref); return m ? m.h : undefined; });
      this._align = new Map(); this._cellRO = new Set();
      rows.forEach((ref, r) => { const m = this._meta.get(ref); if (!m) return; m.a.forEach((v, c) => this._align.set(r + ',' + c, v)); m.ro.forEach(c => this._cellRO.add(r + ',' + c)); });
    }
    // 絞り込み。pred=(row, masterIndex, src)=>bool / {col:value|fn} / falsy=解除。非破壊（編集は参照でマスタへ反映）。
    filter(pred) {
      if (!this.dataComplete) { this._lazySortFilter({ type: 'filter', filter: pred }); return false; }   // 遅延ロード中はサーバ委譲（JS述語はサーバへ渡せない＝通知のみ）
      if (this._merges && this._merges.length) return false;   // v1: 結合中は不可
      const fn = this._normFilter(pred);
      if (!fn) return this.clearFilter();
      if (this.mode === 'edit') this._commitActive();
      if (!this._allRows) { this._allRows = this.data.slice(); this._allSrc = this._src ? this._src.slice() : null; this._meta = new Map(); }
      this._metaSyncFromView();   // 既存ビューの編集(rowH/整列/RO)を ref へ退避
      this._filterFn = fn;
      const view = [], vsrc = this._allSrc ? [] : null;
      // minSpareRows の末尾の空の入力行は条件に関係なく残す（絞り込み中も新しい行を打てる）。途中の空の行は今までどおり条件で振り分ける。
      let tail = this._allRows.length;
      if (this.minSpareRows) while (tail > 0 && this._allRows[tail - 1].every(v => v === '')) tail--;
      for (let i = 0; i < this._allRows.length; i++) { const row = this._allRows[i], src = this._allSrc ? this._allSrc[i] : undefined; if (i >= tail || fn(TssGrid._filterCtx(this, row, i, src))) { view.push(row); if (vsrc) vsrc.push(src); } }
      this._src = vsrc; this._metaApply(view);   // 並べ替えの状態と入力順は残す（全部の行は並べ替えた順のまま）
      this.buildTable();
      this._afterFilterSelect();
      this._emit('filter', { count: view.length, total: this._allRows.length });
      return true;
    }
    // フィルタ解除＝全行を master 順で復元（フィルタ中に編集/値変更した分も含め非破壊に戻る）。
    clearFilter() {
      if (!this._allRows) return false;
      if (this.mode === 'edit') this._commitActive();
      this._metaSyncFromView();
      this._src = this._allSrc ? this._allSrc.slice() : null;
      this._metaApply(this._allRows.slice());
      this._allRows = this._allSrc = this._meta = this._filterFn = null;   // 並べ替えの状態と入力順は残す
      this._padToMin(); this.buildTable(); this._ensureSpare();
      this._afterFilterSelect();
      this._emit('filter', { count: this.ROWS, total: this.ROWS, cleared: true });
      return true;
    }
    _afterFilterSelect() {
      if (this.ROWS > 0) this.setActive(Math.min(this.active.r, this.ROWS - 1), this._snapVisCol(this.active.c));
      else { this.active = { r: 0, c: 0 }; this.extent = { r: 0, c: 0 }; this.selbox.style.display = this.selrange.style.display = this.fillhandle.style.display = this.selhTL.style.display = this.selhBR.style.display = 'none'; this.place(this.editor, null); }   // 隠し入力欄も見出しの中へ（1行目の位置に残すと枠に縦スクロールが出る）
    }
    // マスタ(全行)を getRows 形式で取得（フィルタ中でも全件）。未フィルタなら getRows と同じ。
    getAllRows(opts) {
      const rows = this._allRows || this.data, src = this._allRows ? this._allSrc : this._src, typed = !!(opts && opts.typed);
      return rows.map((row, r) => { const o = src ? Object.assign({}, src[r]) : {}; for (let c = 0; c < this.COLS; c++) { const k = this._key(c); if (k != null) this._setPathCOW(o, k, typed ? this._typedVal(c, row[c]) : row[c]); } return o; });
    }

    // ---- リスナ登録（destroy() 用に記録） / 後始末 ----
    _on(target, type, fn, opts) { target.addEventListener(type, fn, opts); this._listeners.push({ target, type, fn, opts }); }
    // グリッドを破棄: document/window リスナと ResizeObserver を外し、プラグインを destroy、DOM を空に。
    destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      if (this._onTheme && typeof document !== 'undefined') document.removeEventListener('tssgrid:theme', this._onTheme);
      if (this._vRAF) { try { cancelAnimationFrame(this._vRAF); } catch (_) {} this._vRAF = 0; }   // 仮想スクロールの保留フレームを破棄
      this._stopAutoScroll();   // ドラッグ自動スクロールの保留フレームを破棄
      for (const p of this._plugins.slice()) { if (p.handle && typeof p.handle.destroy === 'function') { try { p.handle.destroy(); } catch (_) {} } }   // 写しを回す（destroy が一覧から自分を外すため）
      this._plugins = [];
      if (this._ro) { try { this._ro.disconnect(); } catch (_) {} this._ro = null; }
      for (const l of this._listeners) { try { l.target.removeEventListener(l.type, l.fn, l.opts); } catch (_) {} }
      this._listeners = [];
      if (this._customEditor && this._customEditor.close) { try { this._customEditor.close(); } catch (_) {} }
      try { if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root); } catch (_) {}
    }

    // ---- カスタムショートカット（軽量 shortcut-manager / context） ----
    // keys: 'Ctrl+S' 等の文字列 or 配列。context: 'grid'(ナビ) | 'editor'(編集中) | 'all'(既定)。
    addShortcut(s) {
      TssGrid._checkArity('addShortcut の handler', s && s.handler, 1, '1つ（info: { event, context, grid }）');
      const keys = Array.isArray(s.keys) ? s.keys : [s.keys];
      this._shortcuts.push({ name: s.name, context: s.context || 'all', handler: s.handler, sigs: keys.map(k => this._normSig(k)) });
    }
    removeShortcut(name) { this._shortcuts = this._shortcuts.filter(s => s.name !== name); }
    // 'Ctrl+Shift+K' → 正規シグネチャ。meta/cmd は Ctrl 扱い。1文字キーは小文字化。
    _normSig(str) {
      const parts = String(str).split('+').map(p => p.trim()).filter(Boolean);
      let ctrl = false, shift = false, alt = false, key = '';
      for (const p of parts) {
        const lp = p.toLowerCase();
        if (lp === 'ctrl' || lp === 'control' || lp === 'cmd' || lp === 'meta') ctrl = true;
        else if (lp === 'shift') shift = true;
        else if (lp === 'alt' || lp === 'option') alt = true;
        else key = p.length === 1 ? lp : p;
      }
      return (ctrl ? 'c' : '') + (shift ? 's' : '') + (alt ? 'a' : '') + ':' + key;
    }
    _evSig(e) {
      const key = e.key && e.key.length === 1 ? e.key.toLowerCase() : e.key;
      return ((e.ctrlKey || e.metaKey) ? 'c' : '') + (e.shiftKey ? 's' : '') + (e.altKey ? 'a' : '') + ':' + key;
    }
    // 登録ショートカットを照合。実行したら true（＝グリッド既定を抑止）。
    _runShortcuts(e) {
      if (!this._shortcuts.length) return false;
      const ctx = this.mode === 'edit' ? 'editor' : 'grid', sig = this._evSig(e);
      for (const sc of this._shortcuts) {
        if (sc.context !== 'all' && sc.context !== ctx) continue;
        if (sc.sigs.includes(sig)) {
          e.preventDefault();
          let ret; try { ret = sc.handler({ event: e, context: ctx, grid: this }); } catch (err) { TssGrid._cbError('shortcut "' + sc.name + '"', err); }
          if (ret !== true) return true;   // handler が true を返した時だけ既定を続行
        }
      }
      return false;
    }

    // ---- プラグイン（軽量 base-plugin。init(grid)→任意の {destroy} を返す薄い契約） ----
    usePlugin(plugin, opts) {
      let factory = plugin, name;
      if (typeof plugin === 'string') { factory = TssGrid._plugins && TssGrid._plugins[plugin]; name = plugin; }
      if (!factory) return null;
      const handle = (typeof factory === 'function') ? factory(this, opts) : (typeof factory.init === 'function' ? factory.init(this, opts) : null);
      const entry = { name: name || (handle && handle.name) || (factory && factory.pluginName), handle: handle || {} };
      this._plugins.push(entry);
      // プラグインの destroy() で、表の一覧からも外す（付け直した時に getPlugin が外した物を返さない・一覧が溜まらない）
      const h = entry.handle, grid = this;
      if (h && typeof h.destroy === 'function') {
        const orig = h.destroy;
        try { h.destroy = function () { const i = grid._plugins.indexOf(entry); if (i >= 0) grid._plugins.splice(i, 1); return orig.apply(this, arguments); }; } catch (_) {}   // 凍結した戻り値は包めない＝今までどおり
      }
      return entry.handle;
    }
    getPlugin(name) { for (let i = this._plugins.length - 1; i >= 0; i--) if (this._plugins[i].name === name) return this._plugins[i].handle; return null; }   // 同じ名前が2つなら後から付けた方
    static registerPlugin(name, factory) { (TssGrid._plugins || (TssGrid._plugins = {}))[name] = factory; }

    // ---- 色のテーマ（tssgrid.css の「色の決め方（3段）」を JS から） ----
    // theme: 'navy' 等の名前（themes/tss-theme-navy.css を読み込んでおく）／{ headerBg:'#1f3a5f', accent:'#f59f00', ... }
    //        （名前と色を一緒に { name:'navy', accent:'#e8590c' } も可）／null で外す。
    // 色のキーは CSS 変数の名前の --tg- を取って camelCase（--tg-header-bg → headerBg）。'--tg-xxx' のまま書いても可。
    // テーマを付けると ② 作る色（選択中・hover・アイコン等）が ① から自動になる。headerBg / cellBg / accent だけ渡して
    // 文字色（headerFg / fg / accentFg）を省いた時は、背景の明るさから白か黒を選ぶ。
    setTheme(theme) { TssGrid._applyTheme(this.root, theme); return this; }   // 描き直しは _themeChanged の知らせで
    static setTheme(theme, el) { TssGrid._applyTheme(el || document.documentElement, theme); return TssGrid; }
    static _applyTheme(el, theme) {
      if (!el) return;
      TssGrid._themeSeq = (TssGrid._themeSeq | 0) + 1;   // 各表の「選択中ヘッダの文字色」の覚えを捨てる合図
      // ページ全体（html）に付ける時、② 作る色は表・小窓の側で決まる（html に書いても .tssgrid の自動の式に隠れる）＝<style> で表・小窓へ書く。
      const isDoc = typeof document !== 'undefined' && el === document.documentElement;
      (el._tgThemeVars || []).forEach(n => el.style.removeProperty(n)); el._tgThemeVars = [];
      let tag = isDoc ? document.getElementById('tg-theme-derived') : null;
      if (tag) tag.textContent = '';
      if (theme == null || theme === false) { el.removeAttribute('data-tg-theme'); TssGrid._themeChanged(); return; }
      if (typeof theme === 'string') theme = { name: theme };
      const vars = {};
      for (const k of Object.keys(theme)) {
        if (k === 'name' || theme[k] == null || theme[k] === '') continue;
        const n = k.startsWith('--') ? k : '--tg-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
        const old = n.startsWith('--tg-') && TssGrid.RENAMED_VARS[n.slice(5)];
        if (old) {   // 0.3.0 で変えた名前。黙って飛ばすと色が戻るだけになるので止めて移り先を出す
          const nn = '--tg-' + old, nk = k.startsWith('--') ? nn : old.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
          throw _tgLoud('[TssGrid] setTheme: "' + k + '" は 0.3.0 で "' + nk + '" に変わりました（docs/naming.md）');
        }
        const v = String(theme[k]).trim();
        // 名前は CSS 変数の形だけ、値は色/寸法として普通の文字だけ（<style> に書くことがある＝規則を抜け出す記号・url( は受け付けない）
        if (!/^--[a-z0-9-]+$/i.test(n) || /[\\;{}<>"'`]|url\(/i.test(v)) { try { console.warn('[TssGrid] setTheme: 使えない名前か値なので飛ばしました "' + k + '"'); } catch (_) {} continue; }
        if (!TssGrid.THEME_VARS.includes(n) && !k.startsWith('--')) { try { console.warn('[TssGrid] setTheme: 知らない色の名前 "' + k + '"（' + n + '）。tssgrid.css の変数名を確かめてください'); } catch (_) {} }
        vars[n] = v;
      }
      const auto = (bg, fg) => { if (vars[bg] && !vars[fg]) { const c = TssGrid._readableOn(vars[bg], '#222222'); if (c) vars[fg] = c === '#ffffff' ? '#fff' : c; } };
      auto('--tg-header-bg', '--tg-header-fg'); auto('--tg-cell-bg', '--tg-fg'); auto('--tg-accent', '--tg-accent-fg');
      let der = '';
      for (const n of Object.keys(vars)) {
        if (isDoc && !TssGrid.THEME_BASE.includes(n)) { der += n + ':' + vars[n] + ';'; continue; }
        el.style.setProperty(n, vars[n]); el._tgThemeVars.push(n);
      }
      if (der) {
        if (!tag) { tag = document.createElement('style'); tag.id = 'tg-theme-derived'; document.head.appendChild(tag); }
        // 層 tssgrid-set＝テーマのファイル・自動の色より後ろ（読み込み順に関係なく勝つ）。層の順番の1行は tssgrid.css と同じ
        tag.textContent = '@layer tssgrid-base, tssgrid-auto, tssgrid-theme, tssgrid-set; @layer tssgrid-set { :where([data-tg-theme]) :where(' + TssGrid.THEME_HOSTS + ') {' + der + '} }';
      }
      el.setAttribute('data-tg-theme', theme.name || 'custom');
      TssGrid._themeChanged();
    }
    // ① 元の色（tssgrid.css の :root）。これ以外は ② 作る色＝表・小窓の側で決まる
    static get THEME_BASE() {
      return TssGrid._themeBase || (TssGrid._themeBase = 'cell-bg fg border frame-border header-bg header-fg accent accent-fg edit-accent invalid-fg changed radius font-size box-width'.split(' ').map(s => '--tg-' + s));
    }
    // ② 作る色を持つ要素（表と同梱プラグインの小窓）
    static get THEME_HOSTS() { return '.tssgrid, .tg-calendar, .tg-time, .tg-datetime, .tg-autocomplete, .tg-cascade, .tg-combo, .tg-filter-popup, .tg-comment-editor'; }
    // setTheme で書ける色の名前（tssgrid.css と同梱プラグインの --tg-*。打ち間違いの警告用）
    static get THEME_VARS() {
      return TssGrid._themeVars || (TssGrid._themeVars = (
        'accent accent-fg autocomplete-accent autocomplete-border autocomplete-hover-bg autocomplete-input-border border box-color box-width calendar-accent ' +
        'calendar-accent-fg calendar-bg calendar-border calendar-faint-fg calendar-fg calendar-font calendar-holiday-bg calendar-hover-bg calendar-radius ' +
        'calendar-saturday-fg calendar-sunday-fg calendar-weekday-fg cell-bg cell-fg changed col-header-bg comment-accent comment-bg comment-border ' +
        'comment-bubble-bg comment-bubble-border comment-bubble-fg comment-button-bg comment-danger comment-danger-bg comment-fg comment-hover-bg comment-mark ' +
        'copy-box-color crosshair-col-bg crosshair-row-bg danger datetime-accent datetime-accent-fg datetime-bg datetime-border datetime-danger datetime-fg ' +
        'datetime-font datetime-hover-bg datetime-radius datetime-secondary-fg disabled-fg edit-accent edit-bg edit-fg edit-invalid edit-invalid-bg fg ' +
        'fill-preview-color filter-hover-bg filter-hover-fg filter-icon filtered-bg font-size frame-bg frame-border frozen-edge-color header-accent header-bg ' +
        'header-fg header-icon icon-fg input-bg invalid-bg invalid-fg invalid-selected-bg loading-bg loading-shine menu-bg menu-fg menu-separator ' +
        'multiline-mark placeholder-fg popup-accent popup-accent-fg popup-bg popup-border popup-button-bg popup-danger popup-danger-bg popup-edit-accent ' +
        'popup-faint-fg popup-fg popup-holiday-bg popup-hover-bg popup-line popup-saturday-fg popup-secondary-fg popup-shadow radius readonly-bg readonly-fg ' +
        'readonly-selected-bg resize-guide-color row-delete-bg row-header-bg row-header-fg selected-bg selected-header-bg selected-header-fg selection-blur ' +
        'sort-accent sort-dim sort-hover-fg sort-off time-accent time-accent-fg time-bg time-border time-fg time-font time-hover-bg time-radius toggle-accent ' +
        'toggle-border toggle-fg toggle-hover-bg').split(' ').map(s => '--tg-' + s));
    }
    // 0.3.0 で名前を変えた CSS 変数・クラス（旧:新。頭の --tg- / tg- は省く）。古い名前は黙って効かなくなる＝見つけたら知らせる
    static get RENAMED_VARS() {
      return TssGrid._renamedVars || (TssGrid._renamedVars = Object.fromEntries((
        'ac-accent:autocomplete-accent ac-border:autocomplete-border ac-hover:autocomplete-hover-bg ac-input-border:autocomplete-input-border ' +
        'blur-sel:selection-blur cal-accent:calendar-accent cal-accent-fg:calendar-accent-fg cal-bg:calendar-bg cal-border:calendar-border cal-fg:calendar-fg ' +
        'cal-font:calendar-font cal-holiday-bg:calendar-holiday-bg cal-hover:calendar-hover-bg cal-muted:calendar-faint-fg cal-radius:calendar-radius ' +
        'cal-sat:calendar-saturday-fg cal-sun:calendar-sunday-fg cal-weekday:calendar-weekday-fg cmt-accent:comment-accent cmt-bg:comment-bg ' +
        'cmt-border:comment-border cmt-bubble-bg:comment-bubble-bg cmt-bubble-border:comment-bubble-border cmt-bubble-fg:comment-bubble-fg ' +
        'cmt-danger:comment-danger cmt-danger-bg:comment-danger-bg cmt-fg:comment-fg cmt-hover:comment-hover-bg cmt-mark:comment-mark ' +
        'cmt-soft:comment-button-bg colheader-bg:col-header-bg copy:copy-box-color cross-col-bg:crosshair-col-bg cross-row-bg:crosshair-row-bg ' +
        'dt-accent:datetime-accent dt-accent-fg:datetime-accent-fg dt-bg:datetime-bg dt-border:datetime-border dt-danger:datetime-danger dt-fg:datetime-fg ' +
        'dt-font:datetime-font dt-hover:datetime-hover-bg dt-muted:datetime-secondary-fg dt-radius:datetime-radius editor-fg:edit-fg ' +
        'editor-invalid:edit-invalid editor-invalid-bg:edit-invalid-bg fill-preview:fill-preview-color filter-hover:filter-hover-fg filter-ico:filter-icon ' +
        'filter-on-bg:filtered-bg frozen-edge:frozen-edge-color invalid-sel-bg:invalid-selected-bg menu-sep:menu-separator ml-mark:multiline-mark ' +
        'muted:disabled-fg pane-h:frozen-height pane-w:frozen-width pending-a:loading-bg pending-b:loading-shine pop-accent:popup-accent ' +
        'pop-accent-fg:popup-accent-fg pop-bg:popup-bg pop-border:popup-border pop-danger:popup-danger pop-danger-bg:popup-danger-bg pop-faint:popup-faint-fg ' +
        'pop-fg:popup-fg pop-holiday-bg:popup-holiday-bg pop-hover:popup-hover-bg pop-line:popup-line pop-muted:popup-secondary-fg pop-pick:popup-edit-accent ' +
        'pop-sat:popup-saturday-fg pop-shadow:popup-shadow pop-soft:popup-button-bg readonly-sel-bg:readonly-selected-bg resize:resize-guide-color ' +
        'rowdel-bg:row-delete-bg rowhead-bg:row-header-bg rowhead-fg:row-header-fg sel-bg:selected-bg selhdr-bg:selected-header-bg selhdr-fg:selected-header-fg ' +
        'selhdr-fg-auto:selected-header-fg-auto sort-hover:sort-hover-fg thead-h:header-height time-hover:time-hover-bg toggle-hover:toggle-hover-bg ' +
        'wrap-bg:frame-bg wrap-border:frame-border').split(' ').map(p => p.split(':'))));
    }
    static get RENAMED_CLASSES() {
      return TssGrid._renamedClasses || (TssGrid._renamedClasses = Object.fromEntries((
        'ac:autocomplete ac-input:autocomplete-input ac-item:autocomplete-item ac-list:autocomplete-list cal:calendar cal-day:calendar-day ' +
        'cal-disabled:calendar-disabled cal-focus:active cal-grid:calendar-grid cal-grid-u:calendar-grid-wide cal-head:calendar-head cal-hol-:calendar-holiday- ' +
        'cal-holiday:calendar-holiday cal-inrange:calendar-in-range cal-mon:calendar-month cal-nav:calendar-prev-next cal-other:calendar-other-month ' +
        'cal-range:calendar-range cal-range-cb:calendar-range-checkbox cal-range-end:calendar-range-end cal-range-start:calendar-range-start ' +
        'cal-sat:calendar-saturday cal-sel:selected cal-sel-mon:calendar-month-select cal-sel-yr:calendar-year-select cal-sels:calendar-selects ' +
        'cal-sun:calendar-sunday cal-title:calendar-title cal-today:calendar-today cal-toggle:calendar-toggle cal-wl:calendar-weekday cal-yr:calendar-year ' +
        'casc-actions:cascade-actions casc-arrow:cascade-arrow casc-back:cascade-back casc-cur:cascade-other-text casc-dback:cascade-drill-back ' +
        'casc-drill:cascade-drill casc-input:cascade-input casc-inputpop:cascade-input-popup casc-inputwrap:cascade-input-box casc-item:cascade-item ' +
        'casc-label:cascade-label casc-ok:cascade-ok casc-other:cascade-other cb:checkbox colgrip:col-grip combo-inputwrap:combo-input-box ' +
        'combo-sep:combo-separator comment-btn:comment-button comment-btns:comment-buttons comment-ta:comment-textarea copybox:copy-box cross-col:crosshair-col ' +
        'cross-row:crosshair-row ddl-empty:dropdown-empty ddl-item:dropdown-item ddlist:dropdown-list dt:datetime dt-body:datetime-body ' +
        'dt-btns:datetime-buttons dt-cal:datetime-calendar dt-clear:datetime-clear dt-now:datetime-now dt-ok:datetime-ok dt-readout:datetime-readout ' +
        'dt-ro-empty:datetime-readout-empty dt-ro-wd:datetime-readout-weekday dt-spacer:datetime-spacer dt-time:datetime-time dt-time-lbl:datetime-time-label ' +
        'edit:editing editor-multi:editor-multiline ellip-cell:ellipsis fillhandle:fill-handle fillpreview:fill-preview filter-bad:filter-no-match ' +
        'filter-btn:filter-button filter-btns:filter-buttons filter-ico:filter-icon filter-pop:filter-popup grouphdr:group-header h-center:align-center ' +
        'h-left:align-left h-right:align-right has-sub:has-submenu haspicker:has-picker head-cb:header-checkbox head-cb-solo:header-checkbox-only ' +
        'head-wrap:header-wrap hi:active hide-ro-pick-cell:hide-picker-on-readonly hide-ro-picker:hide-picker-on-readonly lastvis:last-visible ' +
        'mark-after:row-move-mark-after mark-only:row-move-mark-only mi:menu-item mi-ico:menu-item-icon mi-label:menu-item-label ml-clip:multiline-clip ' +
        'multiline-cell:multiline nav:navigating navsent:focus-sentinel navsent-next:focus-sentinel-next navsent-prev:focus-sentinel-prev ' +
        'no-ml-mark:no-multiline-mark num:number on:selected pending-cell:loading-cell pending-dots:loading-dots pending-row:loading-row ' +
        'pending-shimmer:loading-shimmer resizeguide:resize-guide rowdel:row-delete rowdel-cell:row-delete-cell rowdel-col:row-delete-col ' +
        'rowdel-hdr:row-delete-header rowgrip:row-grip rowhead:row-header rowmove:row-move rowmove-cell:row-move-cell seg:toggle-option sel:selected ' +
        'selbox:selection-box select:native-select selh:selection-handle selh-br:selection-handle-end selh-tl:selection-handle-start selhdr:selected-header ' +
        'selrange:selection-fill sep:menu-separator sort-dn:sort-desc sort-icononly:sort-icon-only sort-ind:sort-indicator sort-up:sort-asc time-ap:time-ampm ' +
        'time-btns:time-buttons time-h:time-hour time-m:time-minute time-sep:time-separator v-bottom:align-bottom v-middle:align-middle v-top:align-top ' +
        'view:view-only vspace:virtual-spacer wordwrap:word-wrap wrap:frame wrap-cell:word-wrap').split(' ').map(p => p.split(':'))));
    }
    // ページの CSS（読める物だけ）に古い名前があれば console.error で知らせる。CSS の名前は変わっても何も言わずに効かなくなるだけなので。
    // 0.2.0 の前（0.1）の名前も見る: 頭に tg- の無い名前（th.rowhead・td.sel・.tss-ac-*・--cal-* など）。0.2.0 で tg- を付け、0.3.0 で語を直した＝今の名前へ直通で案内する。
    // 頭の無い短い名前（.sel・.on など）は、表の物と分かる所（.tssgrid・.tg-〜・.tss-〜 と同じ並び、または th.rowhead など）だけ。
    // 最初の表を作った時に1回だけ（読み込みが後の CSS は見ない）。別のサイトから読んだ CSS は中を読めないので飛ばす。
    static _checkOldNames() {
      if (TssGrid._oldNamesChecked || typeof document === 'undefined' || !document.styleSheets) return;
      TssGrid._oldNamesChecked = true;
      const RC = TssGrid.RENAMED_CLASSES, RV = TssGrid.RENAMED_VARS, found = new Map();
      const cls = k => RC[k] || (k.startsWith('cal-hol-') ? 'calendar-holiday-' + k.slice(8) : null);   // 0.2 の名前（tg- の後）→ 今の名前。変わっていなければ null
      const OLD01 = new Set('sel selhdr rowhead corner nav edit'.split(' '));   // 0.1 で頭の無かった表のクラス（.tssgrid の中・th.rowhead などの時だけ）
      const STATE01 = new Set('invalid active on hi danger asc desc'.split(' '));   // 0.1 で頭の無かった状態（0.1 にあった部品のクラスと並べて書いた時だけ＝自分の部品の .danger などと区別する）
      const BASE01 = new Set('editor ac-item casc-item combo-item seg filter-btn comment-btn sort-ind'.split(' '));   // 0.1 で状態を並べていた部品（tg-〜 / tss-〜 の後）
      // 部品によって行き先が違う状態（今の部品の名前.状態 → 今の状態）。ほかは状態の名前の決まりどおり（on → selected・hi → active）
      const PAIR = { 'toggle-option.active': 'selected', 'filter-button.on': 'filtered' };
      const walk = (rules) => {
        for (const r of Array.from(rules)) {
          if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }   // @media など
          const text = r.cssText || '';
          for (const m of text.matchAll(/--tg-([a-z0-9-]+)|(?:^|[^a-z0-9_-])--((?:cal|dt|time|ac|cmt)-[a-z0-9-]+)/g)) {
            if (m[1]) { if (RV[m[1]]) found.set('--tg-' + m[1], '--tg-' + RV[m[1]]); }
            else found.set('--' + m[2], '--tg-' + (RV[m[2]] || m[2]));   // 0.1: --cal-bg → --tg-calendar-bg
          }
          if (!r.selectorText) continue;
          for (const part of r.selectorText.split(',')) {
            const ctx01 = /\.tssgrid|\.tg-|\.tss-|\b(td|th)\.(sel|selhdr|rowhead|corner)\b/.test(part);
            // 1つの要素に並べたクラス（.tg-seg.active など）ごとに見る
            for (const cm of part.matchAll(/(?:^|[^a-z0-9_.-])([a-z]*)((?:\.[a-z][a-z0-9_-]*)+)/g)) {
              const names = cm[2].slice(1).split('.');
              const base = names.find(n => /^(tg|tss)-/.test(n)), baseNow = base ? (cls(base.slice(base.indexOf('-') + 1)) || base.slice(base.indexOf('-') + 1)) : null;
              for (const n of names) {
                if (n.startsWith('tss-')) {   // 0.1: .tss-ac-item → .tg-autocomplete-item。0.1 に実際にあった頭（ac・cal・dt・time・link）だけ＝利用者の .tss-host などは見ない
                  const k = n.slice(4);
                  if (/^(ac|cal|dt|time)(-|$)|^link$/.test(k)) found.set('.' + n, '.tg-' + (cls(k) || k));
                  continue;
                }
                const pre = n.startsWith('tg-'), k = pre ? n.slice(3) : n;
                const base01 = base && (BASE01.has(base.slice(base.indexOf('-') + 1)) || BASE01.has(baseNow) || Object.keys(PAIR).some(p => p.startsWith(baseNow + '.')));
                if (base && n !== base && ((STATE01.has(k) && base01) || (pre && cls(k)))) {   // 部品に並べた状態
                  const st = PAIR[baseNow + '.' + k] || PAIR[baseNow + '.' + (cls(k) || k)];
                  if (st) { found.set('.' + base + '.' + n, '.tg-' + baseNow + '.tg-' + st); continue; }
                  if (!pre) { found.set('.' + n, '.tg-' + (cls(k) || k)); continue; }
                }
                if (pre) { const to = cls(k); if (to) found.set('.' + n, '.tg-' + to); continue; }
                if (ctx01 && OLD01.has(n)) found.set('.' + n, '.tg-' + (cls(n) || n));   // 0.1: th.rowhead → th.tg-row-header
                else if (n === 'on' && cm[1] === 'a' && /\.tg-filter-(mode|level)\b/.test(part)) found.set('a.on', 'a.tg-selected');   // 0.1 の絞り込みの小窓のタブ
              }
            }
          }
        }
      };
      for (const sh of Array.from(document.styleSheets)) {
        let rules; try { rules = sh.cssRules; } catch (_) { continue; }
        if (rules) walk(rules);
      }
      if (found.size) try {
        console.error('[TssGrid] ページの CSS に古い名前（0.1・0.2 の名前）があります（そのままでは効きません。docs/naming.md・CHANGELOG の 0.3.0「0.1 からの対応表」）:\n' +
          Array.from(found, ([a, b]) => '  ' + a + ' → ' + b).join('\n'));
      } catch (_) {}
    }
    // テーマが変わったら、ページ上の表に選択中ヘッダの文字色を決め直させる（表示中の選択も描き直す）
    static _themeChanged() { try { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('tssgrid:theme')); } catch (_) {} }
    // 色の明るさ（WCAG の相対輝度 0=黒〜1=白）。読めない色は null。
    static _luma(color) {
      let s = String(color).trim(), m, r, g, b;
      if (!/^#|^rgb/i.test(s) && typeof document !== 'undefined' && document.body) {   // 名前・hsl 等はブラウザに rgb へ直してもらう
        const t = document.createElement('span'); t.style.color = s; t.style.display = 'none'; document.body.appendChild(t);
        s = getComputedStyle(t).color; t.remove();
      }
      if (m = s.match(/^#([0-9a-f]{3})$/i)) { r = parseInt(m[1][0] + m[1][0], 16); g = parseInt(m[1][1] + m[1][1], 16); b = parseInt(m[1][2] + m[1][2], 16); }
      else if (m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i)) { r = parseInt(m[1].slice(0, 2), 16); g = parseInt(m[1].slice(2, 4), 16); b = parseInt(m[1].slice(4, 6), 16); }
      else if (m = s.match(/rgba?\(([^)]+)\)/i)) { const p = m[1].split(/[\s,\/]+/).map(parseFloat); r = p[0]; g = p[1]; b = p[2]; }
      else if (m = s.match(/color\(srgb\s+([^)]+)\)/i)) { const p = m[1].split(/[\s\/]+/).map(parseFloat); r = p[0] * 255; g = p[1] * 255; b = p[2] * 255; }
      if (r == null || isNaN(r)) return null;
      const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    // 背景 bg の上で読みやすい文字色。prefer が 4.5:1 以上取れればそれ、取れなければ prefer・白・黒で一番コントラストが高い色。読めない色は null。
    static _readableOn(bg, prefer) {
      const B = TssGrid._luma(bg); if (B == null) return null;
      const cr = c => { const F = TssGrid._luma(c); return (Math.max(F, B) + 0.05) / (Math.min(F, B) + 0.05); };
      if (cr(prefer) >= 4.5) return prefer;
      return [prefer, '#ffffff', '#000000'].reduce((a, c) => cr(c) > cr(a) ? c : a);
    }

    _build(container) {
      container.innerHTML =
        '<div class="tssgrid"><div class="tg-frame">' +
        '<table class="tg-table"></table>' +
        '<div class="tg-selection-fill"></div><div class="tg-selection-box"></div>' +
        '<div class="tg-copy-box"></div><div class="tg-fill-preview"></div>' +
        '<div class="tg-resize-guide"></div>' +
        (this.cursor ? '<input class="tg-focus-sentinel tg-focus-sentinel-prev" type="text" autocomplete="off" aria-hidden="true">' : '') +
        '<input class="tg-editor tg-navigating" type="text" autocomplete="off" spellcheck="false">' +
        '<textarea class="tg-editor tg-editor-multiline tg-navigating" autocomplete="off" spellcheck="false" style="display:none"></textarea>' +
        '<select class="tg-native-select" style="display:none"></select>' +
        (this.cursor ? '<input class="tg-focus-sentinel tg-focus-sentinel-next" type="text" autocomplete="off" aria-hidden="true">' : '') +
        '</div>' +
        // つまみの層（フィル■・タッチの選択の丸）: スクロールする枠の外に置く＝表の端で外へはみ出しても枠にスクロールバーが出ない
        '<div class="tg-handles"><div class="tg-fill-handle"></div><div class="tg-selection-handle tg-selection-handle-start"></div><div class="tg-selection-handle tg-selection-handle-end"></div></div>' +
        (this.showDump ? '<pre class="tg-dump"></pre>' : '') +
        '<div class="tg-menu" style="display:none"></div></div>';
      const q = s => container.querySelector(s);
      this.wrap = q('.tg-frame'); this.table = q('.tg-table');
      this.selrange = q('.tg-selection-fill'); this.selbox = q('.tg-selection-box');
      this.copybox = q('.tg-copy-box'); this.fillhandle = q('.tg-fill-handle'); this.fillpreview = q('.tg-fill-preview');
      this.handles = q('.tg-handles');
      this.selhTL = q('.tg-selection-handle-start'); this.selhBR = q('.tg-selection-handle-end');   // タッチの選択の丸（左上・右下の角）
      this._coarse = (typeof matchMedia !== 'undefined') ? matchMedia('(pointer: coarse)').matches : false;   // タッチ端末でのみ選択ハンドルを出す
      this.resizeGuide = q('.tg-resize-guide');
      this._edInput = q('input.tg-editor'); this._edMulti = q('.tg-editor-multiline'); this.editor = this._edInput;
      // ブラウザ/拡張の自動入力（Chrome の「ポイントカード/住所/支払い」等）抑止。
      // name 無しだとブラウザが周囲のラベルからフィールド種別をML推論して誤爆する（会員番号扱い等）ため、
      // 非意味的で一意な name を付けて種別マッチと入力記憶を避ける。autocomplete=off に加え各PWマネージャの無視属性も。
      // ※Chrome のポイントカード/支払い系は autocomplete=off を無視することがあり100%ではない（確実に切るならブラウザ設定側）。
      // suppressAutofill:true は autocomplete を 'new-password' に（Chrome の loyalty/payment は 'off' を無視するため）。
      // 公式なフィールド無効化 API が将来出たら、この1行の値を差し替えれば全 TssGrid に波及する。
      const _acVal = this.suppressAutofill ? 'new-password' : 'off';
      const _eduid = 'tg-ed-' + (TssGrid._edSeq = (TssGrid._edSeq | 0) + 1);
      [this._edInput, this._edMulti].forEach((el, i) => {
        el.name = _eduid + '-' + i;
        el.setAttribute('autocomplete', _acVal);
        el.setAttribute('autocapitalize', 'off');
        // スマホのキーボードの Enter を「次へ（→）」に変えさせない＝Enter はいつも Enter（確定して enterMoves の向きへ）。
        // Android の Chrome は後ろに入力欄があると Enter を「次の入力欄へ」に変えることがある（iPhone の ＜ ＞ 用の番兵もその対象になり得る）
        el.setAttribute('enterkeyhint', 'enter');
        el.setAttribute('data-lpignore', 'true');    // LastPass
        el.setAttribute('data-1p-ignore', 'true');   // 1Password
        el.setAttribute('data-bwignore', 'true');    // Bitwarden
        el.setAttribute('data-form-type', 'other');  // 一部ヒューリスティック向けヒント
      });
      // 選べない表（cursor:false）: 隠れた入力欄を Tab や iPhone のキーボードの ＜ ＞ で渡り歩く順に入れない（入っても居場所が見えない）
      if (!this.cursor) { this._edInput.tabIndex = -1; this._edMulti.tabIndex = -1; }
      // iPhone のキーボードの ＜ ＞（前後の入力欄へ）: 入力欄の前後に見えない番兵を置き、そこへ来たら表の中で隣のセルへ動いて入力を続ける。
      // ＜ ＞ はキーを出さず「次の入力欄へフォーカス」するだけなので、番兵で受けて動きに読み替える。
      this._navSentPrev = q('.tg-focus-sentinel-prev'); this._navSentNext = q('.tg-focus-sentinel-next');
      [[this._navSentPrev, -1], [this._navSentNext, 1]].forEach(([el, dir]) => {
        if (!el) return;
        el.setAttribute('autocapitalize', 'off'); el.setAttribute('data-lpignore', 'true'); el.setAttribute('data-1p-ignore', 'true');
        el.addEventListener('focus', () => this._onNavSentinel(dir));
      });
      this.select = q('.tg-native-select'); this.dumpEl = q('.tg-dump');
      this.menuEl = q('.tg-menu');
      this.root = q('.tssgrid');
      if (this.className) this.root.className += ' ' + this.className;  // 任意クラス（テーマ付け）
      if (this.wordWrap) this.root.classList.add('tg-word-wrap');        // グリッド全体の折り返し
      if (this.ellipsis) this.root.classList.add('tg-ellipsis');        // グリッド全体の … 省略
      if (this.hidePickerOnReadOnly) this.root.classList.add('tg-hide-picker-on-readonly');  // 読取専用セルのピッカー▾を消す（表全体）
      if (!this.multilineMark) this.root.classList.add('tg-no-multiline-mark'); // multiline の右上ヒントを消す
      if (!this.cursor) this.root.classList.add('tg-no-cursor');        // 表示専用（選択枠なし＋セルカーソル既定）
      if (this.headerWrap) this.root.classList.add('tg-header-wrap');     // 長い見出しを折り返す（ヘッダ行が伸びる）
      this._applyViewClass();
      if (this.width) {
        this.wrap.style.width = this.width;                      // 幅制約（横スクロール／固定列用）
        if (this.dumpEl) this.dumpEl.style.width = this.width;   // ダンプ欄も枠幅に揃える
      }
      if (this.height) this.wrap.style.maxHeight = this.height;  // 高さ制約（縦スクロール用）
    }

    static esc(s) { return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
    // rowClass/cellClass が返す値を「CSS クラス名として安全なトークン配列」に。class 属性へ生で入る＋classList.add
    // するため、空白や " ' < > & を含むトークンは捨てる＝属性抜け(XSS)や classList.add の例外を防ぐ。
    static _clsSafe(x) {
      if (!x) return [];
      const toks = (Array.isArray(x) ? x : [x]).filter(Boolean).map(String).join(' ').split(/\s+/);
      return toks.filter(t => t && /^[^\s"'<>&]+$/.test(t));
    }
    cellEl(r, c) { if (this._merges) { const a = this._anchorOf(r, c); r = a.r; c = a.c; } return this.table.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]'); }
    activeTd() { return this.cellEl(this.active.r, this.active.c); }
    clampR(r) { return Math.max(0, Math.min(this.ROWS - 1, r)); }
    clampC(c) { return Math.max(0, Math.min(this.COLS - 1, c)); }
    renderDump() { if (this._renderPaused) { this._renderDirty = true; return; } if (this.dumpEl) this.dumpEl.textContent = JSON.stringify(this.data); }

    // ---- 列定義（セルタイプ / バリデータ） ----
    getColumnDef(c) {
      if (typeof c !== 'number') c = this._resolveCol(c);
      const t = this.columns[c];
      if (!this._colDefaults) return t || {};
      const key = t || TssGrid._BLANK_COL;   // 定義の無い列も既定は効く（書き込みは今までどおり捨てる）
      let p = this._colProxies.get(key);
      if (!p) { p = TssGrid._colDefView(key, this._colDefaults); this._colProxies.set(key, p); }
      return p;
    }
    getColumnType(c) { return this.getColumnDef(c).type || 'text'; }
    // 読み取り専用判定（グリッド全体 / 列 readOnly: bool/関数 / セル単位 setCellReadOnly）。
    _isReadOnly(r, c) {
      if (!this.data[r]) return true;   // 行が無い（0件で打った等）＝編集に入らない
      if (this.data[r] === TssGrid.PENDING) return true;   // 遅延ロード: 未取得セルは「読込中」＝編集不可（fillRows で実データが来たら普通に編集可）
      if (this.readOnly) return true;
      if (this._merges && this._isCovered(r, c)) return true;   // 結合の従属セルは編集不可（貼付/フィルは既存の readOnly 経路で巻戻し）
      if (this._cellRO.has(r + ',' + c)) return true;   // セル単位の実行時トグル
      const ro = this.getColumnDef(c).readOnly;
      if (typeof ro === 'function') { try { return !!ro(this.data[r][c], this._ctx(r, c)); } catch (e) { TssGrid._fnError('readOnly', ro, e); return false; } }
      return !!ro;
    }
    // 範囲 r0..r1 × c0..c1 が全部読み取り専用か（フィルハンドルを出すかの判定）。大きい範囲は列の readOnly:true だけで見る＝スクロール毎に呼んでも軽い。
    _allReadOnly(r0, c0, r1, c1) {
      if (this.readOnly) return true;
      if (!this._hasReadOnly()) return false;
      if ((r1 - r0 + 1) * (c1 - c0 + 1) > 2000) { for (let c = c0; c <= c1; c++) if (this.getColumnDef(c).readOnly !== true) return false; return true; }
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!this._isReadOnly(r, c)) return false;
      return true;
    }
    _hasReadOnly() { return this.readOnly || (this._merges && this._merges.length > 0) || this._cellRO.size > 0 || this.columns.some(cfg => cfg && cfg.readOnly) || !!(this._colDefaults && this._colDefaults.readOnly); }
    // ---- セル単位の可変状態（整列 / 実行時 readOnly）。キーは "r,c"。 ----
    _ck(r, c) { return r + ',' + c; }
    // 列既定(align/valign) ＋ セル上書きを合成した実効整列。
    _cellAlign(r, c) {
      const cell = this._align.get(this._ck(r, c)) || {}, col = this.getColumnDef(c);
      // 決まった値だけ通す（クラス名 tg-align-* としてセルの HTML に入る＝ほかの値は属性の外に抜け出せる）
      const H = x => (x === 'left' || x === 'center' || x === 'right') ? x : null, V = x => (x === 'top' || x === 'middle' || x === 'bottom') ? x : null;
      return { h: H(cell.h) || H(col.align), v: V(cell.v) || V(col.valign) };
    }
    _parseAlign(a) {
      if (a && typeof a === 'object') return { h: a.h || null, v: a.v || null };
      if (a === 'left' || a === 'center' || a === 'right') return { h: a };
      if (a === 'top' || a === 'middle' || a === 'bottom') return { v: a };
      return {};
    }
    getAlignment(r, c) { return this._cellAlign(r, c); }
    // 整列を設定（range 省略時は現在の選択範囲）。align='left|center|right|top|middle|bottom'|{h,v}|'reset'。非 Undo。
    setAlignment(align, range) {
      range = range || this.getSelectedRange();
      const reset = align === 'reset' || align === 'none' || align == null;
      const { h, v } = reset ? {} : this._parseAlign(align);
      for (let r = range.r0; r <= range.r1; r++) for (let c = range.c0; c <= range.c1; c++) {
        const k = this._ck(r, c);
        if (reset) { this._align.delete(k); continue; }
        const cur = this._align.get(k) || {};
        if (h) cur.h = h; if (v) cur.v = v;
        this._align.set(k, cur);
      }
      this.buildTable(); this.setActive(this.active.r, this.active.c);
    }
    // セル単位の読み取り専用を設定（range 省略時は選択範囲）。非 Undo。
    setCellReadOnly(flag, range) {
      range = range || this.getSelectedRange();
      for (let r = range.r0; r <= range.r1; r++) for (let c = range.c0; c <= range.c1; c++) {
        const k = this._ck(r, c);
        if (flag) this._cellRO.add(k); else this._cellRO.delete(k);
      }
      this.buildTable(); this.setActive(this.active.r, this.active.c);
    }
    // 構造変更でセル状態のキー("r,c")を追従。fn(r,c)→[r,c] | null(削除)。
    _mapCellKeys(coll, fn) {
      const isMap = coll instanceof Map, out = isMap ? new Map() : new Set();
      for (const e of coll) {
        const key = isMap ? e[0] : e, val = isMap ? e[1] : true;
        const [r, c] = key.split(',').map(Number), nk = fn(r, c);
        if (nk) { const k = nk[0] + ',' + nk[1]; isMap ? out.set(k, val) : out.add(k); }
      }
      return out;
    }
    // セル単位の状態（整列・読み取り専用）の Undo 用の覚え: 行そのもの＋列（行の並びや数が変わっても同じ行に戻す）
    _cloneCellState() {
      const s = { align: [], ro: [] }, rowOf = (k) => { const j = k.indexOf(','); return [this.data[+k.slice(0, j)], +k.slice(j + 1)]; };
      this._align.forEach((v, k) => { const [row, c] = rowOf(k); if (row) s.align.push([row, c, { ...v }]); });
      this._cellRO.forEach(k => { const [row, c] = rowOf(k); if (row) s.ro.push([row, c]); });
      return s;
    }
    _restoreCellState(s) {
      const pos = new Map(this.data.map((row, i) => [row, i]));
      this._align = new Map(); this._cellRO = new Set();
      for (const [row, c, v] of s.align) { const i = pos.get(row); if (i !== undefined) this._align.set(i + ',' + c, { ...v }); else this._cellMeta(row, m => m.a.set(c, { ...v })); }
      for (const [row, c] of s.ro) { const i = pos.get(row); if (i !== undefined) this._cellRO.add(i + ',' + c); else this._cellMeta(row, m => m.ro.add(c)); }
    }
    // 絞り込み中に、隠れている行を見えるようにする（全部の行の順番のまま）。行の高さ・セル単位の状態は行ごとの覚え（_meta）から
    _revealRows(rows) {
      if (!this._allRows || !rows.length) return;
      const before = this.data.slice(), vis = new Set(this.data), add = new Set(rows), hOf = new Map(), srcOf = new Map();
      for (const row of rows) vis.add(row);
      this.data.forEach((row, i) => { hOf.set(row, this.rowH[i]); if (this._src) srcOf.set(row, this._src[i]); });
      if (this._allSrc) this._allRows.forEach((row, i) => { if (!srcOf.has(row)) srcOf.set(row, this._allSrc[i]); });
      const meta = (row) => this._meta && this._meta.get(row);
      this.data = this._allRows.filter(row => vis.has(row));
      this.rowH = this.data.map(row => hOf.has(row) ? hOf.get(row) : (meta(row) ? meta(row).h : undefined));
      if (this._src) this._src = this.data.map(row => srcOf.get(row) || {});
      this.ROWS = this.data.length;
      this._rekeyCellState(before);
      this.data.forEach((row, i) => { if (!add.has(row)) return; const m = meta(row); if (!m) return; m.a.forEach((v, c) => this._align.set(i + ',' + c, v)); m.ro.forEach(c => this._cellRO.add(i + ',' + c)); });
      if (this.table) this.buildTable();
    }
    // 絞り込みで隠れている行の状態は行ごとの覚え（_meta）へ（解除した時に戻る）
    _cellMeta(row, fn) {
      if (!row || !this._meta || !this._allRows || !this._allRows.includes(row)) return;
      let m = this._meta.get(row); if (!m) this._meta.set(row, m = { a: new Map(), ro: new Set(), h: undefined });
      fn(m);
    }
    // 行の並びや数が変わった後に、セル単位の状態を同じ行に付け直す（before: 変わる前の見えている行）。見えなくなった行の分は _meta へ
    // 全部の行から外れた行（消した行・Undo で外した行）の状態は、その行に付けて取っておく（Undo / Redo で戻った時に付け直す）
    _rekeyCellState(before) {
      const gone = this._goneCell || (this._goneCell = new WeakMap());
      const pos = new Map(this.data.map((row, i) => [row, i])), na = new Map(), nro = new Set();
      const M = this._allRows ? new Set(this._allRows) : null;
      const stash = (row) => { let x = gone.get(row); if (!x) gone.set(row, x = { a: new Map(), ro: new Set() }); return x; };
      const lost = (row, put) => { if (M && M.has(row)) this._cellMeta(row, put); else if (row && !(M ? M.has(row) : pos.has(row))) put(stash(row)); };
      if (this._align.size || this._cellRO.size) {
        const at = (k) => { const j = k.indexOf(','), row = before[+k.slice(0, j)]; return [row, +k.slice(j + 1), row ? pos.get(row) : undefined]; };
        this._align.forEach((v, k) => { const [row, c, i] = at(k); if (i !== undefined) na.set(i + ',' + c, v); else lost(row, m => m.a.set(c, v)); });
        this._cellRO.forEach(k => { const [row, c, i] = at(k); if (i !== undefined) nro.add(i + ',' + c); else lost(row, m => m.ro.add(c)); });
      }
      const was = new Set(before);
      this.data.forEach((row, i) => {   // 戻ってきた行: 取っておいた状態を付け直す
        if (was.has(row)) return; const x = gone.get(row); if (!x) return;
        x.a.forEach((v, c) => na.set(i + ',' + c, v)); x.ro.forEach(c => nro.add(i + ',' + c)); gone.delete(row);
      });
      this._align = na; this._cellRO = nro;
    }
    _remapCellState(fn) { this._align = this._mapCellKeys(this._align, fn); this._cellRO = this._mapCellKeys(this._cellRO, fn); }
    // info.type → キー追従関数（行/列の挿入・削除）。
    _structRemapFn(info) {
      switch (info.type) {
        case 'insertRow': { const at = info.at; return (r, c) => [r >= at ? r + 1 : r, c]; }
        case 'insertRows': { const { at, count } = info; return (r, c) => [r >= at ? r + count : r, c]; }
        case 'deleteRows': { const { r0, r1 } = info, n = r1 - r0 + 1; return (r, c) => (r >= r0 && r <= r1) ? null : [r > r1 ? r - n : r, c]; }
        case 'insertColumn': { const at = info.at; return (r, c) => [r, c >= at ? c + 1 : c]; }
        case 'deleteColumns': { const { c0, c1 } = info, m = c1 - c0 + 1; return (r, c) => (c >= c0 && c <= c1) ? null : [r, c > c1 ? c - m : c]; }
        default: return null;
      }
    }
    // 構造変更で結合(矩形)の座標を追従。行/列の挿入削除を縦横対称に処理: 結合範囲の外なら平行移動、
    // 内側に挿入なら span 拡張、削除が範囲に重なれば縮小（端も削れたらアンカーを削除境界へ）、全消去なら解除。
    // 1x1 に縮んだ結合は解除。
    _remapMerges(info) {
      if (!this._merges || !this._merges.length) return;
      const out = [];
      for (const m of this._merges) {
        let { r, c, colspan } = m, rowspan = m.rowspan || 1;
        if (info.type === 'insertRow') { const at = info.at; if (at <= r) r++; else if (at < r + rowspan) rowspan++; }
        else if (info.type === 'insertRows') { const { at, count } = info; if (at <= r) r += count; else if (at < r + rowspan) rowspan += count; }
        else if (info.type === 'deleteRows') {
          const { r0, r1 } = info, n = r1 - r0 + 1, top = r, bot = r + rowspan - 1;
          if (r0 <= top && r1 >= bot) continue;                          // 縦方向すべて消える
          if (r1 < top) r -= n;                                          // 全て上で削除=上シフト
          else if (r0 > bot) { /* 全て下で削除=影響なし */ }
          else { rowspan -= (Math.min(r1, bot) - Math.max(r0, top) + 1); if (r0 < top) r = r0; }   // 部分重なり=縮小
        }
        else if (info.type === 'insertColumn') { const at = info.at; if (at <= c) c++; else if (at < c + colspan) colspan++; }
        else if (info.type === 'deleteColumns') {
          const { c0, c1 } = info, n = c1 - c0 + 1, left = c, right = c + colspan - 1;
          if (c0 <= left && c1 >= right) continue;                       // 横方向すべて消える
          if (c1 < left) c -= n;                                         // 全て左で削除=左シフト
          else if (c0 > right) { /* 全て右で削除=影響なし */ }
          else { colspan -= (Math.min(c1, right) - Math.max(c0, left) + 1); if (c0 < left) c = c0; }   // 部分重なり=縮小
        }
        if (colspan >= 2 || rowspan >= 2) out.push({ r, c, colspan, rowspan });   // 1x1 に縮んだら結合解除
      }
      this._merges = out.length ? out : null;
    }
    _cbChecked(c) { const cfg = this.getColumnDef(c); return 'checked' in cfg ? String(cfg.checked) : '1'; }
    _cbUnchecked(c) { const cfg = this.getColumnDef(c); return 'unchecked' in cfg ? String(cfg.unchecked) : ''; }
    _isCheckedVal(c, v) {
      const cfg = this.getColumnDef(c);
      if ('checked' in cfg) return v === String(cfg.checked);
      return v === '1' || v === 'true' || v === 'TRUE' || v === 'yes' || v === '✓';
    }
    _hasColRules() { const rule = cfg => cfg && ((cfg.type && cfg.type !== 'text') || typeof cfg.validator === 'function' || typeof cfg.parse === 'function' || cfg.maxLength > 0 || cfg.allowChars); return this.columns.some(rule) || !!rule(this._colDefaults); }
    static _isISODate(s) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
      const [y, m, d] = s.split('-').map(Number);
      if (m < 1 || m > 12 || d < 1 || d > 31) return false;
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    }
    static _isTime(s) {
      const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
      if (!m) return false;
      return +m[1] <= 23 && +m[2] <= 59 && (m[3] == null || +m[3] <= 59);
    }
    static _pad2(n) { return String(n).padStart(2, '0'); }
    // 列の既定見出し（Excel 風 A,B,…,Z,AA）。列挿入時の新規見出しに使う。
    static _colLabel(n) { let s = ''; n = n | 0; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; }
    // 入力文字列 → 保存値（不正は null）。unit（列の unit）で持つ細かさが変わる:
    //   'day'（既定） → 'yyyy-mm-dd'。yyyymmdd / yyyy-mm-dd / yyyy/mm/dd / yyyy.mm.dd / yyyy年m月d日。
    //   'month'      → 'yyyy-mm'。   yyyymm / yyyy-m / yyyy/m / yyyy.m / yyyy年m月（日まであれば日は捨てる＝日付の貼り付けも受ける）。
    //   'year'       → 'yyyy'。      yyyy / yyyy年 / yyyy年度（年度の列も値は始まりの年）。
    //   全角（IME ON の ２０２６／０１ 等）も半角化して受理。年・月・日の字は区切りとして読む＝表示の形（format）のまま確定しても通る。
    static _parseDate(s, unit) {
      s = TssGrid.zen2han(String(s).trim());
      if (s === '') return null;
      s = s.replace(/\s+/g, '').replace(/年度$/, '').replace(/[年月]/g, '/').replace(/日$/, '').replace(/\/$/, '');
      if (unit === 'year') return /^\d{4}$/.test(s) ? s : null;
      let y, m, d;
      const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
      if (ymd) { y = +ymd[1]; m = +ymd[2]; d = +ymd[3]; }
      else if (/^\d{8}$/.test(s)) { y = +s.slice(0, 4); m = +s.slice(4, 6); d = +s.slice(6, 8); }
      else if (unit === 'month') {
        const ym = /^(\d{4})[-/.](\d{1,2})$/.exec(s) || /^(\d{4})(\d{2})$/.exec(s);
        if (!ym) return null;
        y = +ym[1]; m = +ym[2];
        return m >= 1 && m <= 12 ? y + '-' + TssGrid._pad2(m) : null;
      }
      else return null;
      const iso = y + '-' + TssGrid._pad2(m) + '-' + TssGrid._pad2(d);
      if (!TssGrid._isISODate(iso)) return null;
      return unit === 'month' ? iso.slice(0, 7) : iso;
    }
    // 日付の列の細かさ（columns[c].unit）: 'day'（既定）| 'month' | 'year'。date 型でない列は null。
    _dateUnit(c) { const cfg = this.getColumnDef(c); if ((cfg.type || 'text') !== 'date') return null; return cfg.unit === 'month' || cfg.unit === 'year' ? cfg.unit : 'day'; }
    // 年度の始まりの月（columns[c].fiscalStart・1〜12・既定 1＝暦の年）。年度は始まりの年で数える（4月始まりなら 2027年2月＝2026年度）。
    _fiscalStart(c) { const v = this.getColumnDef(c).fiscalStart; return (v | 0) === v && v >= 1 && v <= 12 ? v : 1; }
    static _fiscalYear(d, fs) { return d.getMonth() + 1 >= (fs || 1) ? d.getFullYear() : d.getFullYear() - 1; }
    // エディタに渡す日付の列の情報（カレンダー等が列と同じ細かさ・年度で開く）。date 型でない列は空。
    _dateCtx(c) { const u = this._dateUnit(c); return u ? { unit: u, fiscalStart: this._fiscalStart(c) } : {}; }
    // 入力文字列 → 24時間制 'HH:MM' / 'HH:MM:SS'（不正は null）。24h と 12h(AM/PM) の両方を受理。
    static _parseTime(s) {
      // IME ON の全角（９：３０ 等）も半角化して受理
      const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][.]?[Mm][.]?)?$/.exec(TssGrid.zen2han(String(s).trim()));
      if (!m) return null;
      let h = +m[1]; const mi = +m[2], se = m[3] == null ? null : +m[3];
      const ap = m[4] ? m[4][0].toLowerCase() : null;  // 'a' | 'p' | null
      if (ap) { if (h < 1 || h > 12) return null; h = ap === 'a' ? (h === 12 ? 0 : h) : (h === 12 ? 12 : h + 12); }
      if (h > 23 || mi > 59 || (se != null && se > 59)) return null;
      return TssGrid._pad2(h) + ':' + TssGrid._pad2(mi) + (se != null ? ':' + TssGrid._pad2(se) : '');
    }
    // 24時間制 'HH:MM[:SS]' → 12時間制 'h:MM[:SS] AM/PM' 表示。
    static _fmtTime12(s) {
      const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s));
      if (!m) return s;
      let h = +m[1]; const ap = h < 12 ? 'AM' : 'PM';
      h = h % 12; if (h === 0) h = 12;
      return h + ':' + m[2] + (m[3] != null ? ':' + m[3] : '') + ' ' + ap;
    }
    // CellFormat: 入力(グルーピング/前後綴り混じり) → 正規化した数値文字列（保存値）。不正は null。
    // 全角→半角（公開 static ユーティリティ）。数字・符号・小数点・カンマ・%・¥・空白＋日付/時刻の区切り（／：）を半角化。
    // 業務フォームの IME 誤入力対策（IME ON のまま「２０２６／０１／０１」「９：３０」等を打っても弾かず半角で受理）。
    // 内部（number/date/time の parse）で使うほか、カスタム parse/format から TssGrid.zen2han(v) として呼べる。
    static zen2han(s) {
      return String(s)
        .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .replace(/＋/g, '+').replace(/[－−ー―]/g, '-')
        .replace(/．/g, '.').replace(/，/g, ',')
        .replace(/／/g, '/').replace(/：/g, ':')
        .replace(/％/g, '%').replace(/￥/g, '¥').replace(/　/g, ' ');
    }
    // 打てる文字の規則（columns[c].allowChars）で text を絞る。表の外の欄（カード・ダイアログ）からも同じ規則で使える。
    //   allowChars: 1文字に当てる正規表現（/[0-9]/ 等・g/y が付いていても1文字ずつ新しく照らす）か (ch) => boolean。無ければ text をそのまま返す。
    //   1文字ずつ: そのまま合えば残す → 合わなければ半角にして（zen2han）合えば半角で残す → それでも合わなければ落とす。
    //   （全体を zen2han しない＝カナの列の「ー」が「-」に化けて落ちるのを避ける）。zenkaku:false で半角にして見るのをやめる。
    //   複数行（multiline）の列は改行を残す。桁数（maxLength）はここでは切らない（欄の maxlength / セルは _coerceCell で別に切る）。
    static allowCharsFilter(col, text) {
      const s = text == null ? '' : String(text);
      const rule = col && col.allowChars;
      if (!rule) return s;
      let ok;
      if (typeof rule === 'function') ok = ch => { try { return !!rule(ch); } catch (_) { return false; } };
      else if (rule instanceof RegExp) { const re = new RegExp(rule.source, rule.flags.replace(/[gy]/g, '')); ok = ch => re.test(ch); }
      else return s;
      const zen = col.zenkaku !== false, keepNl = !!col.multiline;
      let out = '';
      for (const ch of s) {   // for-of＝サロゲートペア（絵文字など）も1文字
        if (ok(ch) || (keepNl && (ch === '\n' || ch === '\r'))) { out += ch; continue; }
        if (zen) { const h = TssGrid.zen2han(ch); if (h !== ch && ok(h)) out += h; }
      }
      return out;
    }
    // 編集中の欄を allowChars で絞る（変わった時だけ書き戻す・カーソルは前にあった文字の数で保つ）
    _filterEditorChars() {
      const cfg = this.getColumnDef(this.active.c), ed = this.editor;
      if (!cfg.allowChars || !ed) return;
      const v = ed.value, nv = TssGrid.allowCharsFilter(cfg, v);
      if (nv === v) return;
      let pos = null; try { pos = ed.selectionStart; } catch (_) {}
      ed.value = nv;
      if (pos != null) { const p = TssGrid.allowCharsFilter(cfg, v.slice(0, pos)).length; try { ed.setSelectionRange(p, p); } catch (_) {} }
      if (ed === this._edMulti) this._growMultiEditor();
    }
    static _parseNumber(v, cfg) {
      let s = String(v).trim();
      if (cfg.zenkaku !== false) s = TssGrid.zen2han(s);   // 既定で全角→半角（cfg.zenkaku:false で無効化）
      if (cfg.prefix) s = s.split(cfg.prefix).join('');
      if (cfg.suffix) s = s.split(cfg.suffix).join('');
      s = s.replace(/,/g, '').replace(/\s/g, '');
      if (s === '') return null;
      if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
      const n = Number(s);
      return Number.isFinite(n) ? String(n) : null;   // 正規（'1,234.50' → '1234.5'）
    }
    // CellFormat: 正規化数値文字列 → 表示（decimals/thousands/prefix/suffix）。getData は保存値のまま。
    static _formatNumber(v, cfg) {
      const n = Number(String(v).replace(/,/g, '').trim());
      if (!Number.isFinite(n)) return v;
      let s = cfg.decimals != null ? Math.abs(n).toFixed(cfg.decimals) : String(Math.abs(n));
      let [int, frac = ''] = s.split('.');
      if (cfg.thousands) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      const body = int + (frac ? '.' + frac : '');
      return (n < 0 ? '-' : '') + (cfg.prefix || '') + body + (cfg.suffix || '');
    }
    // CellFormat: 保存値 'yyyy-mm-dd' / 'yyyy-mm' / 'yyyy' をパターン表示。トークン: yyyy/yy/mm/m/dd/d（パターン文字は数字に置換＝衝突しない）。
    //   値に無い部分（年月の値の日・年の値の月日）のトークンは置き換えない（'yyyy年度' の様に要る分だけ書く）。
    static _applyDatePattern(iso, pattern) {
      const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(String(iso));
      if (!m) return iso;   // 形が違えばそのまま（誤用時の保険）
      const y = m[1], mo = m[2], d = m[3];
      let out = String(pattern).replace(/yyyy/g, y).replace(/yy/g, y.slice(2));
      if (mo) out = out.replace(/mm/g, mo).replace(/m/g, String(+mo));
      if (d) out = out.replace(/dd/g, d).replace(/d/g, String(+d));
      return out;
    }
    // 1セルの型強制 / 検証。{ ok, value, message } を返す。入力→保存値の正規化(parse)もここで。
    // 入力文字列 → 保存値。解釈できなければ null（＝この列はその文字を受け付けない）。
    // 「この列が入力をどう読むか」の唯一の定義。_coerceCell（確定の関所）と ctx.parseCell（inline エディタ）が
    // ここを共有する＝エディタ側が独自パーサを持って本体と食い違う事故を構造的に防ぐ。
    _parseInput(r, c, v) {
      const cfg = this.getColumnDef(c), t = cfg.type || 'text';
      if (v === '') return '';
      if (typeof cfg.parse === 'function') {   // カスタム parse 優先
        let p; try { p = cfg.parse(v, this._ctx(r, c)); } catch (e) { TssGrid._fnError('parse', cfg.parse, e); p = null; }
        return (p == null || p === false) ? null : String(p);
      }
      if (t === 'date') return TssGrid._parseDate(v, this._dateUnit(c));     // parse を書かない列は型ごとの組込パーサに落ちる（unit で細かさが変わる）
      if (t === 'time') return TssGrid._parseTime(v);
      if (t === 'number') return TssGrid._parseNumber(v, cfg);
      return v;
    }
    _coerceCell(r, c, value) {
      const cfg = this.getColumnDef(c); let v = value;
      const t = cfg.type || 'text';
      // 打てる文字（allowChars）: 貼り付け・setValue・編集の確定のどれもここを通る（parse の前＝入力の文字を絞ってから解釈）
      if (cfg.allowChars && (typeof v === 'string' || typeof v === 'number')) v = TssGrid.allowCharsFilter(cfg, v);
      // parse: 入力文字列 → 保存値（カスタム優先 / 無ければ date・time の組込）
      if (v !== '') {
        const p = this._parseInput(r, c, v);
        if (p == null) return { ok: false };
        v = p;
      }
      if (t === 'dropdown') {
        if (v === '') { if (cfg.allowEmpty === false) return { ok: false }; }   // allowEmpty:false＝必須選択（空は不可）
        else if (!this._optList(c, r).some(o => o.value === v)) return { ok: false };   // 保存値は option の value と照合（行依存 options も r で解決）
      } else if (t === 'checkbox') {
        v = this._isCheckedVal(c, v) ? this._cbChecked(c) : this._cbUnchecked(c);
      }
      // 桁数(文字数)制限: maxLength 超過分を切り詰め（貼り付け/setValue もここで効く。入力中の打鍵は editor の maxlength でブロック）
      if (cfg.maxLength > 0 && typeof v === 'string' && v.length > cfg.maxLength) v = v.slice(0, cfg.maxLength);
      if (typeof cfg.validator === 'function') {
        let res; try { res = cfg.validator(v, this._ctx(r, c)); } catch (e) { TssGrid._fnError('validator', cfg.validator, e); res = true; }
        if (res === false) return { ok: false, level: 'error' };
        if (typeof res === 'string') return { ok: false, level: 'error', message: res };   // 文字列＝そのまま本文（従来互換）
        if (res && typeof res === 'object') {   // { code, params?, level?, message? }＝コード管理。本文は messages から解決
          const m = this._resolveMessage(res.code, res.params, r, c, v);
          return { ok: false, code: res.code || null, level: res.level || m.level || 'error', message: res.message || m.message };
        }
      }
      return { ok: true, value: v };
    }
    // メッセージカタログ解決: code → { level, message }（{label}/{value}/params を差込）。カタログ未設定/未登録は code をそのまま。
    _resolveMessage(code, params, r, c, v) {
      const ctx = Object.assign({ label: (this.getColumnDef(c).title || this._key(c) || ''), value: v }, params || {});
      const interp = t => String(t).replace(/\{(\w+)\}/g, (_, k) => (ctx[k] != null ? ctx[k] : '{' + k + '}'));
      const cat = this.messages;
      if (typeof cat === 'function') { let t; try { t = cat(code, ctx); } catch (_) {} return { level: 'error', message: t != null ? String(t) : (code || '') }; }
      if (cat && typeof cat === 'object' && code != null) {
        const e = cat[code];
        if (e == null) return { level: 'error', message: String(code) };
        if (typeof e === 'object') return { level: e.level || 'error', message: interp(e.text != null ? e.text : (e.message != null ? e.message : code)) };
        return { level: 'error', message: interp(e) };
      }
      return { level: 'error', message: code || '' };
    }
    // 現在の全セルを検証し、NG セルを [{r,c,value,message}] で返す（空セルは検証対象＝必須dropdown等のみ拾う）。
    // 複数エラーをプログラム側でまとめて表示したい時に。invalidMode に依存せず「今の値」を判定する。
    getInvalidCells() {
      const out = [];
      for (let r = 0; r < this.ROWS; r++) for (let c = 0; c < this.COLS; c++) {
        if (this._isHidden(c)) continue;
        const v = this.data[r][c];
        const res = this._coerceCell(r, c, v);
        if (!res.ok) out.push({ r, c, key: this._key(c), value: v, code: res.code || null, level: res.level || 'error', message: res.message || null });
      }
      return out;
    }
    // ---- 変更の追跡（trackChanges）----
    // 「最後に commitChanges / setData した時の値」と今の値を比べる（イベントで覚えない＝Undo・同じ値に戻した・
    // codeField 等の別経路の書き込みも自然に正しい）。控えは行ごと・その行を初めて変える直前にだけ取る＝変えた行の分だけ。
    // 行に紐づく（番号でなく行そのもの）＝並べ替え・行の移動・絞り込み・行の挿入削除でもずれない。
    // setValueRaw（計算列などの派生値）だけでは控えを作らない＝読み込み直後の再計算で「変えた」にならない。
    _tcReset() {
      if (!this.trackChanges) { this._tc = null; return; }
      const P = TssGrid.PENDING, master = this._allRows || this.data, msrc = this._allRows ? this._allSrc : this._src;
      const orig = new Set(), list = [], src = new Map();
      for (let i = 0; i < master.length; i++) {
        const row = master[i], so = msrc ? msrc[i] : null; if (row === P) continue;
        if (TssGrid._tcBlank(row, so)) continue;   // 空の行（minSpareRows / minRows の行）は「元」に数えない＝打ったら「足した行」
        orig.add(row); list.push(row); if (so) src.set(row, so);
      }
      this._tc = { orig, list, src, snap: new Map() };
    }
    // setData(rows, { original }) : original[i] ＝ rows[i] の元の値（オブジェクト／配列）。null ＝ 足した行。
    // まだ保存していない直しを持ったまま入れ直す用（日の切り替え等）。履歴には積まない・onAfterChange も呼ばない。
    _tcApplyOriginal(original) {
      const t = this._tc; if (!t || !Array.isArray(original)) return;
      const tok = this._tcCols().tok, n = Math.min(original.length, this.data.length);
      for (let i = 0; i < n; i++) {
        const row = this.data[i], o = original[i];
        if (o == null) {   // 足した行（まだ保存していない新しい行）
          if (t.orig.has(row)) { t.orig.delete(row); t.src.delete(row); t.list = t.list.filter(x => x !== row); }
          continue;
        }
        const vals = Array.isArray(o) ? o : this._objToRow(o);
        if (!t.orig.has(row)) { t.orig.add(row); t.list.push(row); if (this._src && this._src[i]) t.src.set(row, this._src[i]); }   // 今は空でも元があった行
        let diff = false;
        for (let c = 0; c < this.COLS; c++) if (!TssGrid._tcEq(vals[c], row[c])) { diff = true; break; }
        if (!diff) continue;   // 同じなら控えは作らない（変えた行の分だけ）
        const m = new Map(); for (let c = 0; c < this.COLS; c++) m.set(tok[c], vals[c] == null ? '' : vals[c]);
        t.snap.set(row, m);
      }
    }
    static _tcBlank(row, so) {   // 値が全部空で、元のレコード（id 等の隠れた項目）も無い行
      for (let c = 0; c < row.length; c++) if (row[c] !== '' && row[c] != null) return false;
      return !(so && Object.keys(so).length);
    }
    _tcAddOrig(row, srcObj) {
      const t = this._tc; if (!t || !row || row === TssGrid.PENDING || t.orig.has(row)) return;
      t.orig.add(row); t.list.push(row); if (srcObj) t.src.set(row, srcObj);
    }
    _tcCols() {   // 列の目印と「比べない列」をまとめて控える（描くたびにセルごとに作らない）。列の差し替え・挿入削除で作り直す
      const k = this._tcColsK;
      if (k && k.cols === this.columns && k.n === this.COLS) return k;
      const tok = [], skip = [];
      for (let c = 0; c < this.COLS; c++) { tok.push(this._colTok(c)); skip.push(this.getColumnDef(c).trackChanges === false); }
      return (this._tcColsK = { cols: this.columns, n: this.COLS, tok, skip });
    }
    _tcTouch(row) {
      const t = this._tc; if (!t || !row || t.snap.has(row) || !t.orig.has(row)) return;   // 足した行は控え不要（全部が新しい）
      const tok = this._tcCols().tok, m = new Map(); for (let c = 0; c < this.COLS; c++) m.set(tok[c], row[c]);
      t.snap.set(row, m);
    }
    static _tcEq(a, b) { return (a == null ? '' : String(a)) === (b == null ? '' : String(b)); }
    _tcOld(row, c, m) {
      const t = this._tc; if (m === undefined) m = t.snap.get(row);
      if (!m) return t.orig.has(row) ? row[c] : '';
      const k = this._tcCols().tok[c]; return m.has(k) ? m.get(k) : '';
    }
    _tcMaybeDirty(row) { const t = this._tc; return !!(t && row && row !== TssGrid.PENDING && (t.snap.has(row) || !t.orig.has(row))); }
    _tcCellDirtyRow(row, c) {
      if (this._tcCols().skip[c]) return false;   // 計算で出す列などは比べない
      return !TssGrid._tcEq(this._tcOld(row, c), row[c]);
    }
    _rowDirtyRow(row) { return !!this._tcDirtyCols(row); }
    // 行のどの列が変わったか（1回でまとめて比べる）→ 真偽の配列。1つも無ければ null。
    _tcDirtyCols(row) {
      const t = this._tc, K = this._tcCols(), m = t.snap.get(row), added = !t.orig.has(row);
      let out = null;
      for (let c = 0; c < this.COLS; c++) {
        if (K.skip[c]) continue;
        const old = m ? (m.has(K.tok[c]) ? m.get(K.tok[c]) : '') : (added ? '' : row[c]);
        if (!TssGrid._tcEq(old, row[c])) { if (!out) out = new Array(this.COLS).fill(false); out[c] = true; }
      }
      return out;
    }
    _tcRowObj(row, srcObj, vals) {
      const o = srcObj ? Object.assign({}, srcObj) : {};
      for (let c = 0; c < this.COLS; c++) { const k = this._key(c); if (k != null) this._setPathCOW(o, k, vals ? vals(c) : row[c]); }
      return o;
    }
    // 変えた行: [{ type:'updated'|'added'|'removed', r, row, old, src, changes:[{c,key,oldValue,newValue}] }]
    //  r＝今の表示の行番号（絞り込みで隠れている・消した行は null）。row＝今の値（オブジェクト）・old＝元の値・src＝元のレコード。
    getChangedRows() {
      const t = this._tc; if (!t) return [];
      const P = TssGrid.PENDING, master = this._allRows || this.data, view = new Map(), cur = new Set(), out = [];
      for (let r = 0; r < this.data.length; r++) view.set(this.data[r], r);
      const ms = this._allRows ? this._allSrc : this._src;
      const mk = (type, row, changes, i) => {
        const src = t.src.get(row) || (ms && i != null ? ms[i] : null) || null;
        const e = { type, r: view.has(row) ? view.get(row) : null, row: type === 'removed' ? null : this._tcRowObj(row, src),
          old: type === 'added' ? null : this._tcRowObj(row, src, c => this._tcOld(row, c)), src, changes };
        Object.defineProperty(e, '_ref', { value: row });   // commitChanges([entry]) 用（列挙されない）
        return e;
      };
      for (let i = 0; i < master.length; i++) {
        const row = master[i]; if (row === P) continue; cur.add(row);
        const added = !t.orig.has(row);
        if (!added && !t.snap.has(row)) continue;   // 控えが無い＝一度も変えていない
        const ch = [], d = this._tcDirtyCols(row);
        if (d) for (let c = 0; c < this.COLS; c++) if (d[c]) ch.push({ c, key: this._key(c), oldValue: added ? '' : this._tcOld(row, c), newValue: row[c] });
        if (!ch.length) { if (!added) t.snap.delete(row); continue; }   // 元に戻った（控えも捨てる）／空の足した行（minSpareRows 等）は数えない
        out.push(mk(added ? 'added' : 'updated', row, ch, i));
      }
      for (const row of t.list) if (!cur.has(row)) out.push(mk('removed', row, [], null));
      return out;
    }
    // 変えたセル（足した行のセルも）: [{ type, r, c, key, oldValue, newValue }]
    getChanges() {
      const out = [];
      for (const e of this.getChangedRows()) for (const ch of e.changes) out.push({ type: e.type, r: e.r, c: ch.c, key: ch.key, oldValue: ch.oldValue, newValue: ch.newValue });
      return out;
    }
    isDirty() {
      const t = this._tc; if (!t) return false;
      for (const row of t.snap.keys()) if (this._tcDirtyCols(row)) return true;   // 速い道: 控えのある行で値が違えば即 true（大半はここで決まる）
      const P = TssGrid.PENDING, master = this._allRows || this.data, cur = new Set();
      for (const row of master) { if (row === P) continue; cur.add(row); if (!t.orig.has(row) && this._tcDirtyCols(row)) return true; }   // 足した行
      for (const row of t.list) if (!cur.has(row)) return true;   // 消した行
      return false;
    }
    // 保存が済んだ: 今の値を「元」にして印を消す。引数なし＝全部／[行番号 or getChangedRows の要素]＝その行だけ（一部だけ保存できた時）。
    commitChanges(rows) {
      const t = this._tc; if (!t) return;
      if (rows == null) { this._tcReset(); this._tcRepaint(); return; }
      const listDel = new Set();
      for (const it of rows) {
        const row = (typeof it === 'number') ? this.data[it] : (it && it._ref);
        if (!row || row === TssGrid.PENDING) continue;
        t.snap.delete(row);
        if (it && it.type === 'removed') { t.orig.delete(row); t.src.delete(row); listDel.add(row); }
        else this._tcAddOrig(row, (typeof it === 'number') ? (this._src ? this._src[it] : null) : (it.src || null));
      }
      if (listDel.size) t.list = t.list.filter(row => !listDel.has(row));
      this._tcRepaint();
    }
    // 直しを全部捨てて、最後に commitChanges / setData した時の状態に戻す（足した行は消え、消した行は戻る・並びも元に）。
    revertChanges() {
      const t = this._tc; if (!t) return;
      const rows = t.list.map(row => {
        if (this._objectMode) return this._tcRowObj(row, t.src.get(row) || null, c => this._tcOld(row, c));
        const a = []; for (let c = 0; c < this.COLS; c++) a.push(this._tcOld(row, c)); return a;
      });
      this.setData(rows);
    }
    _tcRepaint() {   // 描いている行の印だけ付け直す（値は描き直さない）
      if (!this.table) return;
      this.table.querySelectorAll('tbody tr[data-r]').forEach(tr => {
        const r = +tr.dataset.r, row = this.data[r], maybe = !!this._tc && this._tcMaybeDirty(row);
        tr.classList.toggle('tg-row-changed', maybe && this._rowDirtyRow(row));
        tr.querySelectorAll('td[data-c]').forEach(td => td.classList.toggle('tg-changed', maybe && this._tcCellDirtyRow(row, +td.dataset.c)));
      });
    }

    // ---- 外から渡す誤り（保存時のチェック・サーバーの誤り）----
    // 行（data の行配列）に紐づけて持つ＝並べ替え・行の移動・絞り込み・行の挿入削除でも同じセルに付いたまま。
    // 描き直しても消えない。そのセルの値が変わったら（打ち直し・貼り付け等）そのセルの誤りは消える。invalidMode に依らず効く。
    _colTok(c) { const cfg = this.columns[c]; if (cfg && cfg.data != null) return 'k:' + cfg.data; return cfg || ('#' + c); }   // 列の目印（data キー優先＝setColumns・列の挿入でもずれない）
    _extErrAt(r, c) {
      if (!this._extErr) return null;
      const m = this._extErr.get(this.data[r]);
      return m ? (m.get(this._colTok(c)) || null) : null;
    }
    _cellErr(r, c) {   // 赤＋理由を出すべきか（外から付けた誤りが優先）→ { message, level } | null
      const e = this._extErrAt(r, c); if (e) return e;
      if (this._marksInvalid) { const iv = this._coerceCell(r, c, this.data[r][c]); if (!iv.ok) return { message: iv.message || '入力値が不正です', level: iv.level || 'error' }; }
      return null;
    }
    _dropExtErr(r, c) {
      if (!this._extErr) return false;
      const row = this.data[r], m = this._extErr.get(row); if (!m || !m.delete(this._colTok(c))) return false;
      if (!m.size) this._extErr.delete(row);
      if (!this._extErr.size) this._extErr = null;
      return true;
    }
    // 誤りを付ける: [{ r, c(列番号 or data キー), message?, level? }]。赤＋ホバーの理由。付けたセル数を返す。
    setInvalid(list, _origin) {
      let n = 0; const touched = [];
      for (const it of (list || [])) {
        const r = it && it.r, c = it ? this._resolveCol(it.c) : -1;
        if (!(r >= 0 && r < this.ROWS) || !(c >= 0 && c < this.COLS)) continue;
        if (!this._extErr) this._extErr = new Map();
        const row = this.data[r]; let m = this._extErr.get(row); if (!m) { m = new Map(); this._extErr.set(row, m); }
        m.set(this._colTok(c), { message: it.message || '入力値が不正です', level: it.level || 'error', origin: _origin || 'set' });
        touched.push([r, c]); n++;
      }
      touched.forEach(([r, c]) => this._renderCell(r, c));
      return n;
    }
    // 誤りを消す: 引数なし＝全部／[{ r, c }]＝そのセルだけ。
    clearInvalid(cells) {
      if (!this._extErr) return;
      if (!cells) { this._extErr = null; this.buildTable(); this.setActive(this.active.r, this.active.c); return; }
      for (const it of cells) { const c = this._resolveCol(it.c); if (it.r >= 0 && it.r < this.ROWS && c >= 0 && this._dropExtErr(it.r, c)) this._renderCell(it.r, c); }
    }
    // 全セルを validator 等で検証して、誤りのセルに赤＋理由を付ける（触っていないセルも）。結果は getInvalidCells() と同じ形で返す。
    // 前回の validateAll の印は付け直す（setInvalid で付けた誤り＝サーバーの誤り等は残す）。
    validateAll() {
      if (this._extErr) for (const [row, m] of [...this._extErr]) {
        for (const [k, e] of [...m]) if (e.origin === 'validate') m.delete(k);
        if (!m.size) this._extErr.delete(row);
      }
      if (this._extErr && !this._extErr.size) this._extErr = null;
      const list = this.getInvalidCells();
      this.setInvalid(list.map(e => ({ r: e.r, c: e.c, message: e.message, level: e.level })), 'validate');
      this.buildTable(); this.setActive(this.active.r, this.active.c);   // 消えた印も描き直す
      return list;
    }
    // ネイティブ入力(date/time ピッカー)を使う列か。使わない=テキスト入力。
    _nativeInputType(c) {
      const cfg = this.getColumnDef(c), t = cfg.type;
      // カスタム editor を付けた列は、そのエディタが入力/表示を握る＝ネイティブ picker を重ねない
      // （重ねるとブラウザのロケールで AM/PM 等が出て、セル表示と食い違う）。picker:false を書き忘れても破綻しない。
      if ((t === 'date' || t === 'time') && cfg.picker !== false && !cfg.format && typeof cfg.parse !== 'function' && !cfg.hour12 && !cfg.editor) {
        if (t === 'date') { const u = this._dateUnit(c); return u === 'month' ? 'month' : u === 'year' ? null : 'date'; }   // 年月＝<input type="month">（値も 'yyyy-mm'）／年＝ブラウザに無い＝文字で打つ
        return t;
      }
      return null;
    }
    _usesTextEditor(c) {
      const ed = this.getColumnDef(c).editor;
      // カスタムエディタは共有 input を使わない（multiline は textarea を優先）。
      // ただし editor.inline=true は「入力は本体の IME 堅牢な共有 input に任せ、エディタは候補を描くだけ」＝共有 input に乗る。
      if (ed && !ed.inline && !this.getColumnDef(c).multiline) return false;
      const t = this.getColumnType(c);
      return t !== 'checkbox' && t !== 'dropdown' && !this._nativeInputType(c);   // inline でも dropdown/checkbox/ネイティブ日付は対象外
    }
    // 保存値 → セル表示文字列（format 適用）。getData は保存値のまま。
    _displayValue(r, c) {
      const cfg = this.getColumnDef(c), v = this.data[r][c];
      if (v === '') {
        // formatEmpty:true = 空でも関数 format を呼ぶ（値を持たず行から計算して見せる列＝数量×単価 など）。既定は空を素通し＝既存の '¥'+v 等が空行に '¥0' を出さない。
        if (cfg.formatEmpty && typeof cfg.format === 'function') { try { const out = cfg.format(v, this._ctx(r, c)); return out == null ? '' : String(out); } catch (e) { TssGrid._fnError('format', cfg.format, e); return v; } }
        return v;
      }
      if (typeof cfg.format === 'function') {
        try { const out = cfg.format(v, this._ctx(r, c)); return out == null ? '' : String(out); } catch (e) { TssGrid._fnError('format', cfg.format, e); return v; }   // ctx.row＝その行の値配列
      }
      if (typeof cfg.format === 'string') return TssGrid._applyDatePattern(v, cfg.format);  // 日付パターン表示
      if (cfg.type === 'number') return TssGrid._formatNumber(v, cfg);  // 数値書式（カンマ/小数/前後綴り）
      if (cfg.type === 'time' && cfg.hour12) return TssGrid._fmtTime12(v);  // 組込 12時間表示
      if (cfg.type === 'dropdown') return this._optLabel(r, c, v);  // options が {value,label} なら表示はラベル（行依存 options も r で解決）
      return v;
    }
    // dropdown の options を [{value,label}] に正規化（文字列なら value=label）。値↔表示を分けられる。
    // options が関数なら (ctx)=>[…] で行依存（依存ドロップダウン）。ctx.row はその行の値配列（this.data[r]）。静的配列はそのまま。
    _optList(c, r) {
      let opts = this.getColumnDef(c).options;
      if (typeof opts === 'function') { const fn = opts; try { opts = fn(this._rowCtx(r, c)) || []; } catch (e) { TssGrid._fnError('options', fn, e); opts = []; } }
      return (opts || []).map(o =>
        (o && typeof o === 'object') ? { value: String(o.value), label: String(o.label != null ? o.label : o.value) }
                                     : { value: String(o), label: String(o) });
    }
    _optLabel(r, c, value) { const o = this._optList(c, r).find(x => x.value === value); return o ? o.label : value; }
    // 編集開始時にエディタへ入れる文字列。number は Excel風に「素の数値」を出す（書式は表示専用）。
    // ネイティブ(date/time picker)は保存値、それ以外のテキスト編集は表示形。
    _editText(r, c) {
      if (this._nativeInputType(c)) return this.data[r][c];
      if (this.getColumnType(c) === 'number') return this.data[r][c];
      // html:true は format の出力が markup（<a>/<span> 等）＝編集対象は生の値。整形後を入れるとタグを編集して崩れる。
      if (this.getColumnDef(c).html) return this.data[r][c];
      return this._displayValue(r, c);
    }
    // td の中身を型に応じて描画。data は確定済み前提。空セルは placeholder（あれば）を表示。
    _cellHTML(r, c) {
      if (this.getColumnType(c) === 'checkbox')
        return '<input type="' + (this.getColumnDef(c).radio ? 'radio" class="tg-checkbox tg-radio' : 'checkbox" class="tg-checkbox') + '" tabindex="-1"' + (this._isReadOnly(r, c) ? ' disabled' : '') + (this._isCheckedVal(c, this.data[r][c]) ? ' checked' : '') + '>';
      if (this.data[r][c] === '' && this._placeholder(c) != null) return TssGrid.esc(this._placeholder(c));
      // html:true の列は表示だけ生HTML（値はテキスト保存のまま）。エスケープを外す＝XSS責任は format/値の提供側。
      // 空セルでも format を走らせる＝ボタン/アイコン等の"飾り"を全行に描ける（_displayValue は空を素通しするので html+関数formatだけ特別扱い）。
      if (this.getColumnDef(c).html) {
        const fmt = this.getColumnDef(c).format;
        if (typeof fmt === 'function' && this.data[r][c] === '') { try { const o = fmt('', this._ctx(r, c)); return o == null ? '' : String(o); } catch (e) { TssGrid._fnError('format', fmt, e); return ''; } }
        return this._displayValue(r, c);
      }
      const _h = TssGrid.esc(this._displayValue(r, c));
      // 複数行セルは絶対配置のクリップ箱で包む＝行を押し広げない（行高一定・仮想スクロール維持／行高ぶんだけ表示）
      if (this.getColumnDef(c).multiline) return '<div class="tg-multiline-clip">' + _h + '</div>';
      return _h;
    }
    // 条件付き書式: 列の cellClass(value,{r,c,row,src})（columnDefaults の既定も getColumnDef 経由で効く）。
    // src = 元レコード（オブジェクトデータ時。非表示フィールドも見える＝休日区分など隠し列基準の色付けに）。
    _cellClasses(r, c) {
      const out = [], v = this.data[r][c], src = this._src ? this._src[r] : null;
      const push = x => { if (x) out.push(...(Array.isArray(x) ? x : String(x).split(/\s+/))); };
      const cc = this.getColumnDef(c).cellClass;
      if (typeof cc === 'function') { try { push(cc(v, this._ctx(r, c))); } catch (e) { TssGrid._fnError('cellClass', cc, e); } }
      return TssGrid._clsSafe(out);   // クラス名として安全なトークンのみ（class 属性/classList.add へ生で入るため）
    }
    // 条件付きクラスをセルに反映（前回分 data-ccls を外してから付け直す＝値変更で追従）。
    _applyCellClass(td, r, c) {
      const prev = td.dataset.ccls ? td.dataset.ccls.split(' ') : [];
      for (const k of prev) if (k) td.classList.remove(k);
      const next = this._cellClasses(r, c);
      for (const k of next) td.classList.add(k);
      if (next.length) td.dataset.ccls = next.join(' '); else delete td.dataset.ccls;
    }
    // 行クラス: rowClass(r, row, src) → 空白区切り文字列（配列は join）。無効/例外は ''。
    _rowClassStr(r) {
      if (typeof this.rowClass !== 'function') return '';
      let x; try { x = this.rowClass(this._rowCtx(r)); } catch (e) { TssGrid._fnError('rowClass', this.rowClass, e); return ''; }
      return TssGrid._clsSafe(x).join(' ');   // クラス名として安全なトークンのみ（<tr class>/classList.add へ生で入るため）
    }
    // <tr> の行クラスを反映（前回分 data-rcls を外して付け直す＝セル再描画で追従）。
    _applyRowClass(r) {
      const tr = this.table && this.table.querySelector('tbody tr[data-r="' + r + '"]');
      if (!tr) return;
      const prev = tr.dataset.rcls ? tr.dataset.rcls.split(/\s+/) : [];
      for (const k of prev) if (k) tr.classList.remove(k);
      const next = this._rowClassStr(r);
      if (next) { for (const k of next.split(/\s+/)) if (k) tr.classList.add(k); tr.dataset.rcls = next; }
      else delete tr.dataset.rcls;
    }
    // セル単位のインラインスタイル: 列の cellStyle(value,{r,c,row,src})（columnDefaults の既定も効く）。
    // 返り値は CSSプロパティのオブジェクト {'background':'#fde','--pct':'42%'} か文字列 'background:#fde;--pct:42%'。
    // cellClass（クラス＝離散）では出せない**連続値の背景色・データバー幅（CSS変数）**などに（プロパティ名は kebab/標準名 or --var）。
    _cellStyleObj(r, c) {
      const out = {}, v = this.data[r][c], src = this._src ? this._src[r] : null;
      const merge = res => {
        if (!res) return;
        if (typeof res === 'string') res.split(';').forEach(d => { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
        else if (typeof res === 'object') for (const k in res) out[k] = res[k];
      };
      const cs = this.getColumnDef(c).cellStyle;
      if (typeof cs === 'function') { try { merge(cs(v, this._ctx(r, c))); } catch (e) { TssGrid._fnError('cellStyle', cs, e); } }
      return out;
    }
    // インラインスタイルをセルに反映（前回分 data-cstyle のプロパティを消してから付け直す＝値変更で追従）。
    _applyCellStyle(td, r, c) {
      const prev = td.dataset.cstyle ? td.dataset.cstyle.split(' ') : [];
      for (const k of prev) if (k) td.style.removeProperty(k);
      const obj = this._cellStyleObj(r, c), keys = Object.keys(obj);
      for (const k of keys) td.style.setProperty(k, obj[k]);
      if (keys.length) td.dataset.cstyle = keys.join(' '); else delete td.dataset.cstyle;
    }
    _renderCell(r, c) {
      if (this._renderPaused) { this._renderDirty = true; return; }   // バッチ描画中は最後の buildTable が全セルを一括で描く
      if (this._merges && this._isCovered(r, c)) return;   // 従属セルは描画対象なし（cellEl はアンカーへ解決＝誤って上書きしない）
      const td = this.cellEl(r, c); if (!td) return;
      const ph = (this.data[r][c] === '' && this.getColumnType(c) !== 'checkbox') ? this._placeholder(c) : null;
      if (this.getColumnType(c) === 'checkbox' || ((this.getColumnDef(c).html || this.getColumnDef(c).multiline) && ph == null)) td.innerHTML = this._cellHTML(r, c);
      else td.textContent = ph != null ? ph : this._displayValue(r, c);
      td.classList.toggle('tg-placeholder', ph != null);
      if (this._marksInvalid || this._extErr || td.classList.contains('tg-invalid')) {   // keep モードの検証結果 ／ setInvalid・validateAll で外から付けた誤り
        const err = this._cellErr(r, c);
        td.classList.toggle('tg-invalid', !!err);
        if (err) td.dataset.errLevel = err.level; else delete td.dataset.errLevel;   // CSS で level 別トーン可
        if (this.invalidTitle) { if (err) td.title = err.message; else td.removeAttribute('title'); }
      }
      if (this.getColumnDef(c).cellClass) this._applyCellClass(td, r, c);   // 条件付き書式
      if (this.getColumnDef(c).cellStyle) this._applyCellStyle(td, r, c);   // セル単位インラインスタイル
      if (this.rowClass) this._applyRowClass(r);   // 行クラス（編集で行の色付けが即追従）
      if (this._tc) {   // 変更の追跡: セルの印と行の印
        const row = this.data[r], maybe = this._tcMaybeDirty(row);
        td.classList.toggle('tg-changed', maybe && this._tcCellDirtyRow(row, c));
        const tr = td.parentElement; if (tr) tr.classList.toggle('tg-row-changed', maybe && this._rowDirtyRow(row));
      }
    }

    _colWidth(c) { return this.colW[c] != null ? this.colW[c] : this.defColW; }
    _rowHeight(r) { return this.rowH[r] != null ? this.rowH[r] : this.defRowH; }
    _rhW() { return this.rowHeaders ? this.rowHeaderW : 0; }
    // 行番号の桁数に合わせて行番号列の幅を決め直す（rowHeaderWidth を明示した時・番号を出さない/関数の時は触らない）。
    // 4桁までは 40px（既定の見た目のまま）。5桁からは「桁数×数字1つの幅＋左右の余白」（行番号のフォントで測る）。
    // apply=true なら作ってある表にも貼り直す（colgroup・合計幅・固定列の left）。幅が変わった時 true を返す。
    _syncRowHeaderW(apply) {
      if (!this._rhAuto || !this.rowHeaders || this.rowHeaderLabel === false || typeof this.rowHeaderLabel === 'function') return false;
      const digits = String(Math.max(1, this.ROWS)).length;
      let w = 40;
      if (digits > 4) {
        let m = this._rhDigitW;
        if (!m) {
          const el = this.table && this.table.querySelector('th.tg-row-header[data-r]');
          let font = '600 13px sans-serif', pad = 12;
          if (el) {
            const cs = (this.table.ownerDocument.defaultView || window).getComputedStyle(el);
            font = (cs.fontWeight || '400') + ' ' + (cs.fontSize || '13px') + ' ' + (cs.fontFamily || 'sans-serif');
            pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
          }
          m = { dw: this._measureText('0000000000', font) / 10, pad };
          if (el) this._rhDigitW = m;   // 実物で測れた時だけ覚える（まだ表が無い時は概算・描いた後に測り直す）
        }
        w = Math.max(40, Math.ceil(digits * m.dw + m.pad + 4));
      }
      if (w === this.rowHeaderW) return false;
      this.rowHeaderW = w;
      if (apply && this.table) {
        const col = this.table.querySelector('colgroup > col:first-child');
        if (col && !col.hasAttribute('data-c')) col.style.width = w + 'px';
        this._applyTableWidth(); this._applyStretch(); this._applyFrozen(); this._reflow();
        this._emit('columnWidthsChange', { widths: this.getColumnWidths() });   // 行番号の幅も「描く幅」＝合計の表（tss-sum）などが写し直せるように
      }
      return true;
    }   // 行ヘッダ列の幅（非表示なら 0）
    _hasDelCol() { return this.rowDelete && this.allowDeleteRows; }   // 右端削除列を出すか（allowDeleteRows:false なら出さない）
    _delW() { return this._hasDelCol() ? this.rowDeleteW : 0; }        // 削除列の幅（非表示なら 0）
    // 行末の削除セル（🗑）。data-r/data-c を持たない＝各種 td[data-r] 探索に引っかからない（行番号は closest('tr[data-r]') から取る）。
    _delCellHTML(r) {
      if (!this._hasDelCol()) return '';
      const floor = Math.max(1, this.minRows);
      const canDelete = this.ROWS > floor;
      const soleClear = !canDelete && this.ROWS === 1;   // 最後の1行＝削除でなく「中身クリア」（行は残す）＝🗑 は有効のまま
      const dis = (!canDelete && !soleClear) ? ' tg-disabled' : '';   // minRows>1 のロック時だけ無効（クリアもしない）
      const title = soleClear ? '内容をクリア' : '行を削除';   // 最後の1行は動作が「クリア」なのでツールチップも変える
      return '<td class="tg-row-delete-cell"><span class="tg-row-delete' + dis + '" title="' + title + '">🗑</span></td>';
    }
    // 🗑 の title/disabled は ROWS 依存（最後の1行=「内容をクリア」／minRows>1 ロック=無効）で全行一律。
    // 行数だけ変えて既存行を再描画しない経路（appendRows の非virtual）用に、描画済み🗑を現在の ROWS へ揃える。
    _refreshRowDel() {
      if (!this._hasDelCol() || !this.table) return;
      const canDelete = this.ROWS > Math.max(1, this.minRows);
      const soleClear = !canDelete && this.ROWS === 1;
      const dis = !canDelete && !soleClear, title = soleClear ? '内容をクリア' : '行を削除';
      this.table.querySelectorAll('tbody .tg-row-delete').forEach(el => { el.classList.toggle('tg-disabled', dis); el.setAttribute('title', title); });
    }
    // 行ヘッダの表示内容: false=空（数字なし）/ 関数=カスタム（エスケープ）/ 既定=行番号(r+1)。
    _rowHeadLabel(r) {
      const L = this.rowHeaderLabel;
      if (L === false) return '';
      if (typeof L === 'function') { let v; try { v = L(this._rowCtx(r)); } catch (e) { TssGrid._fnError('rowHeaderLabel', L, e); } return TssGrid.esc(v == null ? '' : v); }
      return (r + 1);
    }
    // ---- 列の非表示 ----
    _isHidden(c) { return this.hiddenCols.has(c); }
    // 見えている一番右の列（右の罫線を描かない＝外枠と二重にしない）。右端に削除列がある時は -1（削除列が一番右）。
    // 隠した列が右端にあると :last-child はその幅0の列に当たるので、CSS だけでは決められない＝描画の時にクラス tg-last-visible を付ける。
    _borderLastCol() { return this._hasDelCol() ? -1 : this._lastVisCol(); }
    _visCols() { const a = []; for (let c = 0; c < this.COLS; c++) if (!this.hiddenCols.has(c)) a.push(c); return a; }
    _firstVisCol() { for (let c = 0; c < this.COLS; c++) if (!this.hiddenCols.has(c)) return c; return 0; }
    _lastVisCol() { for (let c = this.COLS - 1; c >= 0; c--) if (!this.hiddenCols.has(c)) return c; return this.COLS - 1; }
    // c から方向 dir(+1/-1) の次の可視列。無ければ c のまま（端）。
    _stepVisCol(c, dir) { for (let n = c + dir; n >= 0 && n < this.COLS; n += dir) if (!this.hiddenCols.has(n)) return n; return c; }
    // c が隠れていれば最寄りの可視列へスナップ。
    _snapVisCol(c) {
      if (!this.hiddenCols.has(c)) return c;
      for (let d = 1; d < this.COLS; d++) {
        if (c + d < this.COLS && !this.hiddenCols.has(c + d)) return c + d;
        if (c - d >= 0 && !this.hiddenCols.has(c - d)) return c - d;
      }
      return c;
    }
    // ---- セル結合（矩形: colspan×rowspan）。アンカー=(r,c)=左上が値・編集・選択の対象。覆われたセルは描画スキップ＋読取専用。
    // 解決ヘルパは描画/ナビ/選択で共有。実際の merge/unmerge API と値クリア意味論は plugins/tss-merge が担う。
    // _merges が null の間は全分岐をショートサーキット＝結合未使用なら一切コスト無し。横結合は rowspan=1。
    _mergeAt(r, c) {   // (r,c) を覆う結合（アンカー自身も含む）。無ければ null
      if (!this._merges) return null;
      for (const m of this._merges) { const rs = m.rowspan || 1; if (r >= m.r && r < m.r + rs && c >= m.c && c < m.c + m.colspan) return m; }
      return null;
    }
    _isCovered(r, c) { const m = this._mergeAt(r, c); return !!m && !(m.r === r && m.c === c); }  // アンカー以外＝従属セル
    _anchorOf(r, c) { const m = this._mergeAt(r, c); return m ? { r: m.r, c: m.c } : { r, c }; }
    _colspanAt(r, c) { const m = this._mergeAt(r, c); return (m && m.r === r && m.c === c) ? m.colspan : 1; }
    _rowspanAt(r, c) { const m = this._mergeAt(r, c); return (m && m.r === r && m.c === c) ? (m.rowspan || 1) : 1; }
    // c から方向 dir の次セル（結合幅を跨ぐ）。アンカー/従属なら結合の端から踏み出す＝merge 内で詰まらない。
    _stepColM(r, c, dir) {
      if (!this._merges) return this._stepVisCol(c, dir);
      const m = this._mergeAt(r, c);
      return this._stepVisCol(m ? (dir > 0 ? m.c + m.colspan - 1 : m.c) : c, dir);
    }
    // 矢印・Tab・Enter の横移動: columns[c].skipNav の列を飛ばす（クリックでは選べる）。先が全部 skipNav なら c のまま。
    _navSkip(c) { return !!this.getColumnDef(c).skipNav; }
    _stepNavCol(r, c, dir) {
      for (let n = c; ;) { const s = this._stepColM(r, n, dir); if (s === n) return c; n = s; if (!this._navSkip(n)) return n; }
    }
    // Ctrl+矢印の行き先（Excel と同じ）: 値のある塊の中なら塊の端へ。塊の端・空のセルからは次の値のあるセルへ。無ければ表の端へ。
    // 横は隠し列・skipNav の列を飛ばす（_stepNavCol）。フィルタ中は見えている行だけ（data＝見えている行）。
    _jumpEdge(r, c, dr, dc) {
      const filled = (rr, cc) => { const row = this.data[rr]; if (row === TssGrid.PENDING) return true; const v = row && row[cc]; return v != null && v !== ''; };
      const step = (rr, cc) => dr ? [this._stepRowM(rr, cc, dr), cc] : [rr, this._stepNavCol(rr, cc, dc)];
      const inside = (rr, cc) => rr >= 0 && rr < this.ROWS && cc >= 0 && cc < this.COLS;
      let [nr, nc] = step(r, c);
      if (!inside(nr, nc) || (nr === r && nc === c)) return { r, c };   // もう端
      if (filled(r, c) && filled(nr, nc)) {   // 塊の中＝塊の最後まで
        for (;;) { const [xr, xc] = step(nr, nc); if (!inside(xr, xc) || (xr === nr && xc === nc) || !filled(xr, xc)) return { r: nr, c: nc }; nr = xr; nc = xc; }
      }
      for (;;) {   // 次の値のあるセルまで。無ければ端
        if (filled(nr, nc)) return { r: nr, c: nc };
        const [xr, xc] = step(nr, nc); if (!inside(xr, xc) || (xr === nr && xc === nc)) return { r: nr, c: nc };
        nr = xr; nc = xc;
      }
    }
    // Ctrl+End の行き先: 値のある最後の行 × 値のある最後の列（Excel の「最後のセル」）。何も無ければ左上。
    _lastDataCell() {
      let lr = -1, lc = -1;
      for (let r = 0; r < this.ROWS; r++) {
        const row = this.data[r]; if (!row || row === TssGrid.PENDING) { if (row === TssGrid.PENDING) lr = r; continue; }
        for (let c = 0; c < this.COLS; c++) { if (this.hiddenCols.has(c) || this._navSkip(c)) continue; const v = row[c]; if (v != null && v !== '') { lr = r; if (c > lc) lc = c; } }
      }
      return { r: Math.max(0, lr), c: lc < 0 ? this._edgeNavCol(1) : lc };
    }
    // PageUp / PageDown の行き先: 行 r から「見えている高さ（見出しと固定の行を除く）」1つ分の行。表も同じだけスクロールする
    // （Excel と同じく、画面の中での位置はそのまま）。少なくとも1行は動く。端では端の行。
    _pageRow(r, dir) {
      const w = this.wrap; if (!w) return r;
      const head = this.colHeaders ? (this._theadH || 0) : 0;
      // 1ページ＝画面に見えている行の高さ。表の中でスクロールする表は枠の高さ（見出しと固定の行を除く）。
      // 表の中でスクロールしない表（ページごとスクロールする表）は、ブラウザの画面に見えている表の部分（枠の高さだと表全体＝画面の外まで飛んでいた）
      const inner = w.scrollHeight > w.clientHeight + 1, wr = w.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight || 0;
      let viewH = inner ? (w.clientHeight || 400) - head - this._frozenPaneH() : (vh || 400) - head;   // ページごとは画面の高さ（表の位置によらない＝上下で同じ行数）
      if (inner && vh) viewH = Math.min(viewH, Math.min(wr.bottom, vh) - Math.max(wr.top + head + this._frozenPaneH(), 0));   // 枠が画面より高い時も、見えている所まで
      const page = Math.max(this.defRowH, viewH);
      let top, rowAt;
      if (this.virtual) { top = (i) => this._vTop(i); rowAt = (y) => this._vRowAt(y); }
      else {
        const trs = []; for (const tr of this.table.querySelectorAll('tbody tr[data-r]')) trs[+tr.dataset.r] = tr;
        const base = trs[0] ? trs[0].offsetTop : 0;
        top = (i) => (trs[i] ? trs[i].offsetTop - base : i * this.defRowH);
        rowAt = (y) => { let i = 0; while (i + 1 < this.ROWS && top(i + 1) <= y) i++; return i; };
      }
      const y0 = top(r), y = Math.max(0, y0 + dir * page);
      let to = rowAt(y);
      if (dir < 0 && top(to) < y && to + 1 < r) to++;   // 上へは「その高さより下で始まる行」＝下へ動く時と同じ行数（端の切れた行まで進むと、行き来で1行ずれていた）
      if (to === r) to = r + dir;
      to = Math.max(0, Math.min(this.ROWS - 1, to));
      if (inner) w.scrollTop += top(to) - y0;   // 端ではブラウザが止める。ページごとスクロールする表は、動いた後に _pageKeep でページを動かす
      if (this.virtual) this._renderWindow(this._vWindow(), false);
      return to;
    }
    // ページごとスクロールする表の PageUp / PageDown: 動いた先のセルが、動く前のセルと同じ画面の高さに来るようにページをスクロール（Excel と同じ）
    _pageKeep(to, keepTop) {
      const w = this.wrap; if (!w || w.scrollHeight > w.clientHeight + 1) return;   // 表の中でスクロールする表は _pageRow で済んでいる
      const td = this.cellEl(to.r, to.c); if (!td) return;
      const dy = td.getBoundingClientRect().top - keepTop;
      if (dy) try { window.scrollBy(0, dy); } catch (_) {}
    }
    _edgeNavCol(dir) {   // dir>0=左端から最初の / dir<0=右端から最初の、可視で skipNav でない列
      for (let c = dir > 0 ? 0 : this.COLS - 1; c >= 0 && c < this.COLS; c += dir) if (!this.hiddenCols.has(c) && !this._navSkip(c)) return c;
      return dir > 0 ? this._firstVisCol() : this._lastVisCol();
    }
    // r から方向 dir の次行（結合高を跨ぐ）。行は非表示概念が無いので素直に ±1（端は setActive の clampR 任せ）。
    _stepRowM(r, c, dir) {
      if (!this._merges) return r + dir;
      const m = this._mergeAt(r, c);
      return (m ? (dir > 0 ? m.r + (m.rowspan || 1) - 1 : m.r) : r) + dir;
    }
    // ソートは結合中ロック（値で行順を組み替えると結合帯が散らばり分かりにくい＝既定の方針）。
    _sortLocked() { return !!(this._merges && this._merges.length); }
    // 縦結合(rowspan>1)が在ると行移動は禁止（行順を崩すと結合が分断＝Handsontable の auto-split 相当を避ける）。
    // 横結合のみなら _applyRowOrder が座標追従するので移動可。
    _hasVMerge() { return !!(this._merges && this._merges.some(m => (m.rowspan || 1) > 1)); }
    // 列の表示切替。c は列番号でも data キーでも可（getValue 等と同じ）。存在しないキーは何もしない。
    _visArg(c) { const ci = this._resolveCol(c); return ci < 0 ? -1 : this.clampC(ci); }
    isColumnHidden(c) { const ci = this._visArg(c); return ci >= 0 && this.hiddenCols.has(ci); }
    getHiddenColumns() { return [...this.hiddenCols].sort((a, b) => a - b); }
    hideColumn(c) {
      c = this._visArg(c); if (c < 0) return;
      if (this.hiddenCols.has(c) || this._visCols().length <= 1) return;   // 最低1列は残す
      this.hiddenCols.add(c);
      this.buildTable(); this.setActive(this.active.r, this._snapVisCol(this.active.c));
    }
    showColumn(c) {
      c = this._visArg(c); if (c < 0) return;
      if (!this.hiddenCols.has(c)) return;
      this.hiddenCols.delete(c);
      this.buildTable(); this.setActive(this.active.r, this.active.c);
    }
    toggleColumn(c) { this.isColumnHidden(c) ? this.showColumn(c) : this.hideColumn(c); }
    _placeholder(c) { const p = this.getColumnDef(c).placeholder; return p != null ? String(p) : this.placeholder; }
    _totalWidth() { let w = this._rhW(); for (let c = 0; c < this.COLS; c++) if (!this._isHidden(c)) w += this._colWidth(c); return w + this._delW(); }
    // テーブルに合計幅を明示。これが無いと狭い枠で fixed レイアウトが列を比例圧縮し、
    // 保存値(colW)と実描画幅がズレてリサイズのプレビュー線が外れる。
    _applyTableWidth() { this.table.style.width = this._totalWidth() + 'px'; }
    // 固定列の sticky left オフセットを設定（rowhead 40px + 先行列幅の累積）。幅変更後も呼ぶ。
    _applyFrozen() {
      this._syncPaneVars();
      if (!this.frozenCols) return;
      const leftOf = [];
      let left = this._rhW();
      for (let c = 0; c < this.COLS; c++) {
        leftOf[c] = left;                  // 列 c の sticky-left オフセット
        if (this._isHidden(c)) continue;   // 隠し列は幅0・固定対象外
        if (c < this.frozenCols) {
          const th = this.table.querySelector('thead th[data-c="' + c + '"]');
          if (th) th.style.left = left + 'px';
          this.table.querySelectorAll('td[data-c="' + c + '"]').forEach(td => td.style.left = left + 'px');
        }
        left += this._effColW(c);   // stretchH / flex で配った後の実際の幅
      }
      // ネストヘッダ: 固定範囲のグループ見出しも先頭列のオフセットで sticky-left に
      this.table.querySelectorAll('thead th.tg-group-header.tg-frozen').forEach(th => {
        const c0 = +th.dataset.c0;
        if (c0 >= 0 && leftOf[c0] != null) th.style.left = leftOf[c0] + 'px';
      });
    }
    // 左から n 列を固定（実行時変更可）
    freezeColumns(n) { this.frozenCols = Math.max(0, Math.min(this.COLS, n | 0)); this.buildTable(); this.setActive(this.active.r, this.active.c); }
    // 行固定: 上から frozenRows 行を sticky top で固定。top はヘッダ高＋上の固定行高の累積。
    _applyFrozenRows() {
      this._syncPaneVars();
      if (!this.frozenRows) return;
      let top = this.colHeaders ? (this._theadH || 0) : 0;
      for (let r = 0; r < this.frozenRows && r < this.ROWS; r++) {
        const tr = this.table.querySelector('tr[data-r="' + r + '"]');
        if (tr) tr.querySelectorAll('th,td').forEach(cell => cell.style.top = top + 'px');
        top += this._rowHeight(r);
      }
    }
    // 上から n 行を固定（実行時変更可）
    freezeRows(n) { this.frozenRows = Math.max(0, Math.min(this.ROWS, n | 0)); this.buildTable(); this.setActive(this.active.r, this.active.c); }
    // リーフ（実列に対応する）ヘッダ行を生成。labels 指定時はその文字列/ {label} を見出しに使う。
    _leafHeaderTr(withCorner, labels, delHdr) {
      let html = '<tr>' + (withCorner ? '<th class="tg-row-header tg-corner"></th>' : '');
      const lastV = this._borderLastCol();
      for (let c = 0; c < this.COLS; c++) {
        const cls = [];
        if (c < this.frozenCols) { cls.push('tg-frozen'); if (c === this.frozenCols - 1) cls.push('tg-frozen-edge'); }
        if (this._isHidden(c)) cls.push('tg-hidden');
        else if (c === lastV) cls.push('tg-last-visible');
        cls.push(...TssGrid._clsSafe(this.getColumnDef(c).headerClass));   // 列の headerClass＝見出し th に付けるクラス（見出しの文字は変えない＝CSV の見出し等に混ざらない）
        const a = cls.length ? ' class="' + cls.join(' ') + '"' : '';
        const grip = (this.resizeCols && this.getColumnDef(c).resizable !== false) ? '<div class="tg-col-grip"></div>' : '';
        let lbl = labels ? labels[c] : this.headers[c];
        if (lbl && typeof lbl === 'object') lbl = lbl.label != null ? lbl.label : '';
        const lblStr = lbl != null ? String(lbl) : '';
        // 見出しチェック: 見出し文字が無い（単独）なら中央寄せ＝本体セルの中央チェックと揃える。文字がある時だけ右 4px で間隔。
        const headCb = this._hasHeadCb(c)
          ?'<input type="checkbox" class="tg-checkbox tg-header-checkbox' + (lblStr === '' ? ' tg-header-checkbox-only' : '') + '" tabindex="-1">' : '';
        html += '<th data-c="' + c + '"' + a + '>' + headCb + TssGrid.esc(lblStr) + grip + '</th>';
      }
      if (delHdr) html += '<th class="tg-row-delete-header"></th>';   // 右端削除列の見出し（無地・非データ）。ネストヘッダ時は角を rowspan で出すのでここでは出さない
      return html + '</tr>';
    }
    // ネストヘッダ: 各ヘッダ行を異なる top で sticky（段が重ならないように積む）。
    _applyHeaderSticky() {
      if (!this.nestedHeaders) return;
      let top = 0;
      this.table.querySelectorAll('thead tr').forEach(tr => {
        tr.querySelectorAll('th').forEach(th => { th.style.top = top + 'px'; });
        top += tr.offsetHeight;
      });
    }
    // 1行ぶんの <tr>…</tr> を生成（buildTable の本体ループと、仮想スクロールの窓再描画 _renderWindow で共用）。
    // 遅延ロード: 未取得(PENDING)行は data[r][c] を一切読まず「読込中」プレースホルダ行を描く。
    _pendingRowHTML(r) {
      const rh = this.rowHeaders;
      const head = rh ? '<th class="tg-row-header" data-r="' + r + '">' + this._rowHeadLabel(r) + '</th>' : '';
      const cell = '<td class="tg-loading-cell" colspan="' + this.COLS + '" data-r="' + r + '" data-c="0"><span class="tg-loading-dots"></span></td>';
      const del = this._hasDelCol() ? '<td class="tg-row-delete-cell"></td>' : '';   // 読込中行は🗑を出さない（値未取得）＝列合わせの空セルのみ
      return '<tr data-r="' + r + '" class="tg-row tg-loading-row" style="height:' + this._rowHeight(r) + 'px">' + head + cell + del + '</tr>';
    }
    _rowHTML(r) {
      if (this.data[r] === TssGrid.PENDING) return this._pendingRowHTML(r);   // 未取得行＝読込中プレースホルダ（値は読まない）
      const rh = this.rowHeaders;
      const rgrip = (rh && this.resizeRows) ? '<div class="tg-row-grip"></div>' : '';
      const canMove = rh && this.rowReorder && !this._hasVMerge();
      const lbl = this._rowHeadLabel(r);
      const after = this.rowReorderMark === 'after' && lbl !== '';   // 番号が無いなら「前/後」は無意味＝中央に固定（マージンも消す）
      const markCls = 'tg-row-move' + (lbl === '' ? ' tg-row-move-mark-only' : (after ? ' tg-row-move-mark-after' : ''));
      const mark = (canMove && this.rowReorderMark !== false) ? '<span class="' + markCls + '" title="ドラッグで行を移動">⠿</span>' : '';
      const inner = after ? (lbl + mark) : (mark + lbl);   // ⠿ を番号の前/後に（rowReorderMark）。番号なしは前後どちらでも中央
      const rhCls = (canMove && this.rowReorderWhole) ? ' tg-row-move-cell' : '';   // 'header'=行ヘッダーセル全体を掴み手に（grab カーソル）。番号/⠿の表示は独立
      const rcls = (r < this.frozenRows) ? (' tg-frozen-row' + (r === this.frozenRows - 1 ? ' tg-frozen-row-edge' : '')) : '';   // 行固定
      const rowc = this.rowClass ? this._rowClassStr(r) : '';   // 行クラス（rowClass）＝<tr> に付与
      const _tcD = (this._tc && this._tcMaybeDirty(this.data[r])) ? this._tcDirtyCols(this.data[r]) : null;   // 変更の追跡（控えがある／足した行だけ・1回で比べる）
      const tcc = _tcD ? ' tg-row-changed' : '';
      const lastV = this._borderLastCol();   // 見えている一番右の列（右の罫線を描かない）
      let html = '<tr data-r="' + r + '" class="tg-row' + rcls + tcc + (rowc ? ' ' + rowc : '') + '"' + (rowc ? ' data-rcls="' + TssGrid.esc(rowc) + '"' : '') + ' style="height:' + this._rowHeight(r) + 'px">' + (rh ? '<th class="tg-row-header' + rhCls + '" data-r="' + r + '">' + inner + rgrip + '</th>' : '');
      for (let c = 0; c < this.COLS; c++) {
        if (this._merges && this._isCovered(r, c)) continue;   // 結合に覆われた従属セルは td を出さない（アンカーが colspan で覆う）
        const cs = this._merges ? this._colspanAt(r, c) : 1;   // 結合アンカーは colspan で従属列ぶんを覆う
        const rs = this._merges ? this._rowspanAt(r, c) : 1;   // 縦結合は rowspan で従属行ぶんを覆う
        const cls = [];
        if (cs > 1 || rs > 1) cls.push('tg-merged');   // 結合アンカー（CSS で中央寄せ等のフック）
        if (c < this.frozenCols) { cls.push('tg-frozen'); if (c === this.frozenCols - 1) cls.push('tg-frozen-edge'); }
        if (this._isHidden(c)) cls.push('tg-hidden');   // 非表示列
        else if (c <= lastV && c + cs - 1 >= lastV) cls.push('tg-last-visible');   // 見えている一番右の列（結合はその列を覆うアンカー）
        if (this.getColumnType(c) === 'dropdown') cls.push('tg-dropdown');  // ▾ キャレット表示用
        if (this.getColumnType(c) === 'number') cls.push('tg-number');  // 数値は右寄せ
        if (!this._inputBgCol(c)) cls.push('tg-no-input-bg');   // --tg-input-bg（入れる所の色）を塗らない列（チェック・ラジオ／inputBg:false）
        if (_tcD && _tcD[c]) cls.push('tg-changed');   // 変更の追跡: 保存していない直し
        if (this._isReadOnly(r, c)) cls.push('tg-readonly');  // 読み取り専用（淡色＋カーソル既定）
        if (this.getColumnDef(c).wordWrap) cls.push('tg-word-wrap');  // 列単位の折り返し
        if (this.getColumnDef(c).ellipsis) cls.push('tg-ellipsis');  // 列単位の … 省略
        if (this.getColumnDef(c).hidePickerOnReadOnly) cls.push('tg-hide-picker-on-readonly');  // 列単位: 読取専用セルのピッカー▾を消す
        if (this.getColumnDef(c).multiline) cls.push('tg-multiline');  // 複数行（改行保持＝pre-wrap）
        if (this.data[r][c] === '' && this._placeholder(c) != null) cls.push('tg-placeholder');  // 空セルのヒント
        const al = this._cellAlign(r, c);   // 整列（列既定＋セル上書き）
        if (al.h) cls.push('tg-align-' + al.h); if (al.v) cls.push('tg-align-' + al.v);
        let titleAttr = '';
        if (this._marksInvalid || this._extErr) { const _iv = this._cellErr(r, c); if (_iv) { cls.push('tg-invalid'); titleAttr = ' data-err-level="' + TssGrid.esc(_iv.level) + '"'; if (this.invalidTitle) titleAttr += ' title="' + TssGrid.esc(_iv.message) + '"'; } }
        const ed = this.getColumnDef(c).editor;   // カスタムエディタが icon を申告していれば右端に表示
        const ico = (ed && ed.icon) ? ' data-ico="' + TssGrid.esc(ed.icon) + '"' : '';
        if (ico) cls.push('tg-has-picker');
        const ccls = this.getColumnDef(c).cellClass ? this._cellClasses(r, c) : [];   // 条件付き書式
        for (const k of ccls) cls.push(k);
        const dccls = ccls.length ? ' data-ccls="' + TssGrid.esc(ccls.join(' ')) + '"' : '';
        let sty = '';   // セル単位インラインスタイル（連続色・データバー幅などCSS変数も）
        if (this.getColumnDef(c).cellStyle) {
          const so = this._cellStyleObj(r, c), sk = Object.keys(so);
          if (sk.length) { let css = ''; for (const k of sk) css += k + ':' + so[k] + ';'; sty = ' style="' + TssGrid.esc(css) + '" data-cstyle="' + TssGrid.esc(sk.join(' ')) + '"'; }
        }
        const a = cls.length ? ' class="' + cls.join(' ') + '"' : '';
        const csAttr = (cs > 1 ? ' colspan="' + cs + '"' : '') + (rs > 1 ? ' rowspan="' + rs + '"' : '');
        html += '<td' + a + ico + dccls + sty + titleAttr + csAttr + ' data-r="' + r + '" data-c="' + c + '">' + this._cellHTML(r, c) + '</td>';
      }
      return html + this._delCellHTML(r) + '</tr>';
    }
    // 仮想スクロール: 各行の上端（tbody の先頭からの距離）の表。行ごとの高さ（行の高さの変更・rowHeights）を積み上げる。
    // null＝全行が標準の高さ（掛け算で足りる＝ふつうの表はこちら）。行数が変わった・rowH が差し替わった（並べ替え）・
    // setRowHeight・描き直し（buildTable / 窓の作り直し）で作り直す。
    _vTopsArr() {
      const H = this.rowH, n = this.ROWS, k = this._vTopsK, d = this.defRowH;
      if (k && k.n === n && k.H === H && k.d === d) return k.t;
      let t = null;
      for (let r = 0; r < n; r++) { const h = H[r]; if (h != null && h !== d) { t = new Float64Array(n + 1); break; } }
      if (t) { let y = 0; for (let r = 0; r < n; r++) { t[r] = y; y += this._rowHeight(r); } t[n] = y; }
      this._vTopsK = { n, H, d, t };
      return t;
    }
    _vTop(r) { const t = this._vTopsArr(); r = Math.max(0, Math.min(r, this.ROWS)); return t ? t[r] : r * this.defRowH; }
    // tbody の先頭からの距離 y にある行（範囲外は端の行）
    _vRowAt(y) {
      const t = this._vTopsArr(), n = this.ROWS;
      let r;
      if (!t) r = Math.floor(y / this.defRowH);
      else { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t[m] <= y) lo = m; else hi = m - 1; } r = lo; }
      return Math.max(0, Math.min(n - 1, r));
    }
    // 仮想スクロール: 現在の scrollTop から描画すべき窓 [start,end)（絶対行）を算出。バッファ込み。
    _vWindow() {
      const viewH = (this.wrap && this.wrap.clientHeight) || parseInt(this.height, 10) || 400;
      const scrollTop = this.wrap ? this.wrap.scrollTop : 0;
      let start = this._vRowAt(scrollTop) - this._vBuf;
      if (start < 0) start = 0;
      let end = this._vRowAt(scrollTop + viewH) + 2 + this._vBuf;
      if (end > this.ROWS) end = this.ROWS;
      return { start, end };
    }
    // 仮想スクロール: tbody を窓ぶん＋上下スペーサ行に差し替え（buildTable せず軽量再描画）。
    _renderWindow(win, force) {
      if (!force && this._vRendered && win.start === this._vStart && win.end === this._vEnd) return false;
      if (force) { this._syncRowHeaderW(true); this._vTopsK = null; }   // 行数が変わった描き直し（setRowCount など）で桁が変われば行番号列の幅も
      const tbody = this.table && this.table.querySelector('tbody');
      if (!tbody) return false;
      const rh = this.rowHeaders, colsSpan = this.COLS + (rh ? 1 : 0) + (this._hasDelCol() ? 1 : 0);
      const topH = this._vTop(win.start), botH = this._vTop(this.ROWS) - this._vTop(win.end);   // 行ごとの高さを積み上げ
      let html = '';
      if (topH > 0) html += '<tr class="tg-virtual-spacer" aria-hidden="true" style="height:' + topH + 'px"><td colspan="' + colsSpan + '"></td></tr>';
      for (let r = win.start; r < win.end; r++) html += this._rowHTML(r);
      if (botH > 0) html += '<tr class="tg-virtual-spacer" aria-hidden="true" style="height:' + botH + 'px"><td colspan="' + colsSpan + '"></td></tr>';
      tbody.innerHTML = html;
      this._vStart = win.start; this._vEnd = win.end; this._vRendered = true;
      this._syncHeaderCheckboxes();
      this.updateSelectionUI();   // セルが作り直されたので窓内の選択シェード/オーバーレイを再適用
      this._fireViewport(win.start, win.end);   // 遅延ロード: 窓が変わったらプラグインへ通知（PENDING を fillRows で埋めさせる）
      return true;
    }
    // 遅延ロード: 描画窓が変わった時だけ onViewportChange(start,end) を発火（同一範囲は抑止＝fillRows→再描画の再帰も止まる）。
    _fireViewport(start, end) {
      if (!this._has('viewportChange') || (start === this._vpStart && end === this._vpEnd)) return;
      this._vpStart = start; this._vpEnd = end;
      this._emit('viewportChange', { start, end });
    }
    // 仮想スクロール: スクロールで窓がずれたら再描画（rAF スロットル）。
    _vSync() {
      if (!this.virtual || this._vRAF) return;
      this._vRAF = requestAnimationFrame(() => {
        this._vRAF = 0;
        if (this._destroyed) return;
        this._renderWindow(this._vWindow(), false);
      });
    }
    // 仮想スクロール: 行 r を可視域に入れる（scrollTop 調整→窓を同期描画）。setActive/setExtent から。
    _vEnsureVisible(r) {
      if (!this.virtual || !this.wrap) return;
      const rowH = this._rowHeight(r), head = this._theadH || 0;
      const rowTop = head + this._vTop(r);
      const cur = this.wrap.scrollTop, viewH = this.wrap.clientHeight || 400;
      let st = cur;
      if (rowTop < cur + head) st = rowTop - head;                 // 上のヘッダ下に隠れてる→上端へ
      else if (rowTop + rowH > cur + viewH) st = rowTop + rowH - viewH;  // 下に隠れてる→下端へ
      if (st !== cur) this.wrap.scrollTop = st;
      this._renderWindow(this._vWindow(), false);   // 窓を即同期（place 前に DOM を確定）
    }
    // 指定行までスクロール（HTML の # アンカー相当）。align: 'start'(既定=先頭へ)/'center'/'end'/'nearest'。
    // 仮想（均一行高）でも非仮想（実DOM・可変行高）でも動く。sticky ヘッダの下にちゃんと収める。
    scrollToRow(r, align = 'start') {
      if (!this.wrap || !this.ROWS) return;
      r = Math.max(0, Math.min(this.ROWS - 1, Math.trunc(r || 0)));
      if (align === 'nearest' && this.virtual) { this._vEnsureVisible(r); return; }   // 最小移動は既存ロジックに委譲
      const head = this.colHeaders ? (this._theadH || 0) : 0;
      const viewH = this.wrap.clientHeight || 400;
      let top, rowH;
      if (this.virtual) {
        rowH = this._rowHeight(r); top = this._vTop(r);   // content-top（sticky thead 直下が基準）。行ごとの高さを積み上げ
      } else {
        const tr = this.table && this.table.querySelector('tbody tr[data-r="' + r + '"]');
        if (!tr) return;
        const t = tr.getBoundingClientRect(), w = this.wrap.getBoundingClientRect();
        rowH = t.height; top = t.top - w.top + this.wrap.scrollTop - head;   // 実DOMから測る（可変行高対応）
      }
      let st = top;   // start: 行を先頭（sticky thead 直下）へ
      if (align === 'center') st = top - Math.max(0, (viewH - head - rowH) / 2);
      else if (align === 'end') st = top - Math.max(0, viewH - head - rowH);
      else if (align === 'nearest') {   // 非仮想の nearest: 既に可視なら動かさない
        const vt = top - this.wrap.scrollTop;
        if (vt >= 0 && vt + rowH <= viewH - head) return;
        if (vt > 0) st = top - (viewH - head - rowH);   // 下にはみ出し→下端、上は top のまま
      }
      const max = this.wrap.scrollHeight - this.wrap.clientHeight;
      this.wrap.scrollTop = Math.max(0, Math.min(st, max));
      if (this.virtual) this._renderWindow(this._vWindow(), false);   // 窓を即同期
    }
    buildTable() {
      if (this._renderPaused) { this._renderDirty = true; return; }   // バッチ描画中は最後にまとめて1回（_withBatchedRender）
      if (this._customEditor && this._customCancel) this._customCancel();   // 開いているカスタムエディタを閉じる（body直下ポップアップの取り残し防止・_commitActive と同じ扱い）
      this._selhdrFg = null;   // 選択ヘッダ文字色キャッシュ破棄（テーマ変更に追従）
      this._vTopsK = null;     // 仮想スクロールの行の上端の表も作り直す（行の高さ・並びが変わっているかもしれない）
      const rh = this.rowHeaders;
      this._syncRowHeaderW(false);   // 行番号の桁数に合わせた幅（下の colgroup で使う）
      let html = '<colgroup>' + (rh ? '<col style="width:' + this.rowHeaderW + 'px">' : '');
      for (let c = 0; c < this.COLS; c++) html += '<col data-c="' + c + '"' + (this._isHidden(c) ? ' class="tg-hidden"' : '') + ' style="width:' + (this._isHidden(c) ? 0 : this._colWidth(c)) + 'px">';
      if (this._hasDelCol()) html += '<col class="tg-row-delete-col" style="width:' + this.rowDeleteW + 'px">';   // 右端削除列（固定幅・システム列）
      html += '</colgroup>';
      if (this.colHeaders) {
        html += '<thead>';
        if (this.nestedHeaders) {
          const nRows = this.nestedHeaders.length, leaf = this.nestedHeaders[nRows - 1];
          this.nestedHeaders.slice(0, -1).forEach((row, ri) => {   // 上段グループ行（colspan）
            html += '<tr class="tg-group-row">' + (rh && ri === 0 ? '<th class="tg-row-header tg-corner" rowspan="' + nRows + '"></th>' : '');
            let c = 0;
            for (const spec of row) {
              const isObj = spec && typeof spec === 'object';
              const span = Math.max(1, (isObj && spec.colspan) ? spec.colspan : 1);
              const label = isObj ? (spec.label != null ? spec.label : '') : (spec != null ? spec : '');
              const c1 = c + span - 1;
              // 固定列の範囲に収まるグループ見出しは固定列に追従（left は _applyFrozen が設定）。境界をまたぐ群は固定しない。
              const froz = (c1 < this.frozenCols) ? (' tg-frozen' + (c1 === this.frozenCols - 1 ? ' tg-frozen-edge' : '')) : '';
              const lastV = this._borderLastCol(), lv = (c <= lastV && c1 >= lastV) ? ' tg-last-visible' : '';   // 見えている一番右の列を含むグループ
              html += '<th class="tg-group-header' + froz + lv + '" colspan="' + span + '" data-c0="' + c + '" data-c1="' + c1 + '">' + TssGrid.esc(label) + '</th>';
              c += span;
            }
            if (this._hasDelCol() && ri === 0) html += '<th class="tg-row-delete-header tg-corner" rowspan="' + nRows + '"></th>';   // 右端削除列の角（全ヘッダ段を rowspan で覆う）
            html += '</tr>';
          });
          html += this._leafHeaderTr(false, leaf, false);     // リーフ段（左角も右削除角も上段で rowspan 済み）
        } else {
          html += this._leafHeaderTr(rh, null, this._hasDelCol());
        }
        html += '</thead>';
      }
      html += '<tbody>';
      if (this.virtual) {
        const win = this._vWindow(); this._vStart = win.start; this._vEnd = win.end; this._vRendered = true;
        const colsSpan = this.COLS + (rh ? 1 : 0) + (this._hasDelCol() ? 1 : 0);
        const topH = this._vTop(win.start), botH = this._vTop(this.ROWS) - this._vTop(win.end);   // 行ごとの高さを積み上げ
        if (topH > 0) html += '<tr class="tg-virtual-spacer" aria-hidden="true" style="height:' + topH + 'px"><td colspan="' + colsSpan + '"></td></tr>';
        for (let r = win.start; r < win.end; r++) html += this._rowHTML(r);
        if (botH > 0) html += '<tr class="tg-virtual-spacer" aria-hidden="true" style="height:' + botH + 'px"><td colspan="' + colsSpan + '"></td></tr>';
      } else {
        for (let r = 0; r < this.ROWS; r++) html += this._rowHTML(r);
      }
      html += '</tbody>';
      this.table.innerHTML = html;
      if (!this._rhDigitW && this.ROWS > 9999 && this._syncRowHeaderW(false)) { const col = this.table.querySelector('colgroup > col:first-child'); if (col && !col.hasAttribute('data-c')) col.style.width = this.rowHeaderW + 'px'; }   // 初回は表が無く概算＝描いた行番号で測り直す
      if (this._has('headerRender') && this.colHeaders) this._applyHeaderRender();   // 外部がヘッダthを装飾（ソートアイコン等）。高さ確定前に走らせて幾何へ反映
      const thd = this.table.querySelector('thead');
      this._theadH = (this.colHeaders && thd) ? thd.offsetHeight : 0;   // ヘッダ高をキャッシュ（クリップ計算用）
      this.wrap.style.setProperty('--tg-header-height', this._theadH + 'px');   // scrollIntoView が sticky ヘッダに潜らないよう td の scroll-margin-top に使う（動的ヘッダ高に追従）
      this._applyTableWidth();
      this._applyStretch();
      this._applyHeaderSticky();
      this._applyFrozen();
      this._applyFrozenRows();
      this._syncHeaderCheckboxes();
      this._buildGeomCache();   // 実測幾何キャッシュ（全 _apply 後＝幅高が確定してから）
      this.renderDump();
      if (this.virtual) this._fireViewport(this._vStart, this._vEnd);   // 遅延ロード: 初期/再構築後の窓もプラグインへ通知（table 確定後に発火）
    }
    // 各リーフ列ヘッダth（data-c 付き）を生成後に onHeaderRender へ渡す。ソートアイコン等の差し込み用。
    _applyHeaderRender() {
      for (let c = 0; c < this.COLS; c++) {
        const th = this.table.querySelector('thead th[data-c="' + c + '"]');
        if (th) this._emit('headerRender', { th, c, key: this._key(c) });
      }
    }
    // ---- checkbox 列の全選択（ヘッダ） ----
    // c 以外の列が全部空＝「追加用の空行」。全選択や状態判定はこの行を対象外にする
    // （在庫だけ ON にして空行が中身ありに化け、空行が増殖するのを防ぐ）。
    _rowBlankExcept(r, c) {
      for (let cc = 0; cc < this.COLS; cc++) { if (cc === c) continue; if (this.data[r][cc] !== '') return false; }
      return true;
    }
    _columnCheckState(c) {
      let checked = 0, total = 0;
      for (let r = 0; r < this.ROWS; r++) {
        // 全選択は readOnly をスキップする（setColumnChecked と同じ）ので、状態判定も「操作できる行」だけで数える。
        // これを入れないと「選べる行は全部 ON なのに、押せない行のせいで − 表示」になる。
        if (this._rowBlankExcept(r, c) || this._isReadOnly(r, c)) continue;
        total++; if (this._isCheckedVal(c, this.data[r][c])) checked++;
      }
      return total === 0 ? 'none' : (checked === total ? 'all' : (checked === 0 ? 'none' : 'some'));
    }
    // 非空セルが1つ以上あり、その全部が readOnly ＝ 全選択で操作できるセルが無い（＝ヘッダは無効化）。
    _columnAllReadOnly(c) {
      let nonBlank = 0, togglable = 0;
      for (let r = 0; r < this.ROWS; r++) {
        if (this._rowBlankExcept(r, c)) continue;
        nonBlank++; if (!this._isReadOnly(r, c)) togglable++;
      }
      return nonBlank > 0 && togglable === 0;
    }
    // ヘッダの全選択チェックボックスの見た目を現在の列状態に同期（some は indeterminate）。
    _syncHeaderCheckboxes() {
      if (!this.colHeaders) return;
      for (let c = 0; c < this.COLS; c++) {
        if (!this._hasHeadCb(c)) continue;
        const cb =this.table.querySelector('thead th[data-c="' + c + '"] .tg-header-checkbox');
        if (!cb) continue;
        if (this._columnAllReadOnly(c)) {   // 全 readOnly＝操作不可。安定して「− かつ無効（押せない）」に
          cb.disabled = true; cb.checked = false; cb.indeterminate = true;
        } else {
          const st = this._columnCheckState(c);
          cb.disabled = false; cb.checked = st === 'all'; cb.indeterminate = st === 'some';
        }
      }
    }
    // ヘッダに全選択チェックを出す列か（checkbox 列・headerCheckbox:false でない・radio でない＝1つしか選べない列に全選択は無い）
    // 入れる所の色（--tg-input-bg）を塗る列か: columns[c].inputBg があればそれ、無ければチェック・ラジオの列（行を選ぶ列＝入力欄ではない）以外
    _inputBgCol(c) { const v = this.getColumnDef(c).inputBg; return v != null ? !!v : this.getColumnType(c) !== 'checkbox'; }
    _hasHeadCb(c) { const cfg = this.getColumnDef(c); return this.getColumnType(c) === 'checkbox' && cfg.headerCheckbox !== false && !cfg.radio; }
    // radio 列（checkbox 列の radio:true）: 行 r にチェックが入ったら、ほかの行のチェックを外す（同じ changes に積む＝Undo 一発で戻る）。
    // フィルタで隠れている行は表に無い（r で書けない）ので直接外す（その分は Undo・onAfterChange に出ない）。
    _radioExclusive(r, c, changes) {
      const off = this._cbUnchecked(c);
      for (let r2 = 0; r2 < this.ROWS; r2++) {
        if (r2 === r || !this._isCheckedVal(c, this.data[r2][c])) continue;
        // 同じ操作の中で先に入れたセル（貼り付けで複数行に入れた等）は、記録を書き換える（2件になると Undo が前から戻して最後に入れた値が残る）
        const i = changes.findIndex(ch => ch.r === r2 && ch.c === c);
        if (i < 0) { this.setCell(r2, c, off, changes); continue; }
        this.data[r2][c] = off; this._renderCell(r2, c);
        if (changes[i].old === off) changes.splice(i, 1); else changes[i].neu = off;
      }
      if (this._allRows) {
        const shown = new Set(this.data);
        for (const row of this._allRows) if (!shown.has(row) && this._isCheckedVal(c, row[c])) { if (this._tc) this._tcTouch(row); row[c] = off; }
      }
    }
    // 列 c の checkbox を全 ON/OFF（readOnly はスキップ）。1コマンドで履歴に積む＝Undo 一発。radio 列は全 ON にしない（全 OFF だけ）。
    setColumnChecked(c, flag, _source) {   // _source: 中から（ヘッダのチェック・メニュー）は 'edit'、外から呼べば 'api'
      if (typeof c !== 'number') { c = this._resolveCol(c); if (c < 0) return; }
      if (this.getColumnType(c) !== 'checkbox') return;
      if (flag && this.getColumnDef(c).radio) return;
      const val = flag ? this._cbChecked(c) : this._cbUnchecked(c);
      const before = this.snapSel(), changes = [];
      for (let r = 0; r < this.ROWS; r++) { if (this._isReadOnly(r, c) || this._rowBlankExcept(r, c)) continue; this.setCell(r, c, val, changes); }
      this.pushCmd(changes, before, this.snapSel(), _source || 'api');
      this._syncHeaderCheckboxes();
    }
    // ヘッダのチェックボックスクリック: 全 ON or 全 OFF をトグル（全部 ON なら OFF、それ以外は ON）。
    _toggleColumnAll(c) {
      if (this.getColumnType(c) !== 'checkbox') return;
      if (this._columnAllReadOnly(c)) return;   // 全 readOnly＝ヘッダは無効（押しても何もしない）
      this.setColumnChecked(c, this._columnCheckState(c) !== 'all', 'edit');
    }
    // 列ストレッチ: 余白を埋めるよう col 幅を伸ばす（枠に幅制約がある時だけ効く）。colW は変えない。
    // 列幅の配り直し（stretchH の余白配分 ／ flex 列の伸び縮み）。実際に描く幅を this._effW に持ち、変わったら onColumnWidthsChange で知らせる。
    // flex 列がある表は flex を優先: 置き場との差（足りなくても）を flex 列が minWidth〜maxWidth の範囲で吸収し、吸収しきれない分は横スクロール。
    _hasFlex() { for (let c = 0; c < this.COLS; c++) if (!this._isHidden(c) && this.getColumnDef(c).flex) return true; return false; }
    _flexAvail() {   // flex が使える幅（置き場の内寸）。width 指定あり=枠の内寸／無し=親要素(root)の幅から枠の罫線・縦スクロールバーぶんを引く
      if (!this.wrap) return 0;
      if (this.width) return this.wrap.clientWidth;
      const rw = this.root ? this.root.clientWidth : 0; if (!rw) return 0;
      return rw - (this.wrap.offsetWidth - this.wrap.clientWidth);
    }
    _colMin(c) { const m = this.getColumnDef(c).minWidth; return Math.max(this.minColW, m > 0 ? m : 0); }
    _colMax(c) { const m = this.getColumnDef(c).maxWidth; return m > 0 ? m : Infinity; }
    _applyStretch() {
      const base = this._rhW() + this._delW(), widths = [];   // 削除列は固定幅＝配分対象外
      // 隠し列は幅0のまま＝配分の対象にも合計にも入れない（入れると隠した列が空の列として現れる）。
      const vis = this._visCols();
      let sum = 0;
      for (let c = 0; c < this.COLS; c++) { const wd = this._isHidden(c) ? 0 : this._colWidth(c); widths.push(wd); sum += wd; }
      const flex = vis.filter(c => this.getColumnDef(c).flex);
      let tableW = null;
      if (flex.length && this.table) {
        if (!this.width && this.wrap) { this.wrap.style.maxWidth = '100%'; this.wrap.style.boxSizing = 'border-box'; }   // 縮めて最小に達したら枠の中で横スクロール（罫線込みで置き場に収める＝ページをはみ出さない）
        const avail = this._flexAvail();
        if (avail > 0) {
          let rem = avail - base - sum, act = flex.slice();
          for (let it = 0; it < 8 && act.length && Math.abs(rem) >= 1; it++) {
            const wt = c => { const f = this.getColumnDef(c).flex; return typeof f === 'number' && f > 0 ? f : 1; };   // flex: 数値=配分の重み
            const tw = act.reduce((a, c) => a + wt(c), 0), next = [];
            let used = 0, given = 0;
            act.forEach((c, i) => {
              const share = i === act.length - 1 ? Math.round(rem) - given : Math.round(rem * wt(c) / tw);
              given += share;
              const want = widths[c] + share, got = Math.min(this._colMax(c), Math.max(this._colMin(c), want));
              used += got - widths[c]; widths[c] = got;
              if (got === want) next.push(c);   // 上限/下限に当たった列は次の配分から外す
            });
            rem -= used;
            if (next.length === act.length) break;
            act = next;
          }
          // flex 列が全部 maxWidth に当たって余った幅は stretchH へ（flex でない見えている列に 'last'=最後の列／'all'=均等）。
          // 以前は捨てていた＝width:'100%' の枠の右に余りが空いた（利用者の相談: 列の flex・maxWidth 90 ＋ stretchH:'last'）
          if (rem >= 1 && this.stretchH && this.stretchH !== 'none') {
            const rest = vis.filter(c => !this.getColumnDef(c).flex), ex = Math.floor(rem);
            if (rest.length) {
              const last = rest[rest.length - 1];
              if (this.stretchH === 'last') widths[last] += ex;
              else { const add = Math.floor(ex / rest.length); for (const c of rest) widths[c] += add; widths[last] += ex - add * rest.length; }
            }
          }
          tableW = base + widths.reduce((a, b) => a + b, 0);
        }
      } else if (this.stretchH && this.stretchH !== 'none' && vis.length && this.table) {
        const avail = this.wrap ? this.wrap.clientWidth : 0;
        const extra = avail - base - sum;
        if (avail && extra > 0) {
          const last = vis[vis.length - 1];
          if (this.stretchH === 'last') widths[last] += extra;
          else { // 'all': 見えている列へほぼ均等に配分し、端数は最後の表示列へ
            const add = Math.floor(extra / vis.length);
            for (const c of vis) widths[c] += add;
            widths[last] += extra - add * vis.length;
          }
          tableW = avail;
        } else if (this._effW && this._effW.some((w, c) => w !== widths[c])) tableW = base + sum;   // 余白が無くなった＝配った幅を元へ戻す
      }
      if (tableW != null) {
        for (let c = 0; c < this.COLS; c++) { const col = this.table.querySelector('colgroup col[data-c="' + c + '"]'); if (col) col.style.width = widths[c] + 'px'; }
        this.table.style.width = tableW + 'px';
      }
      const key = widths.join(','), changed = key !== this._effKey;
      this._effW = widths; this._effKey = key;
      if (changed) {
        if (tableW != null) this._applyFrozen();   // 固定列の left は実際の幅で
        this._emit('columnWidthsChange', { widths: widths.slice() });
      }
    }
    // 実際に描いている列幅（stretchH / flex の配分込み・隠し列は 0）。
    getColumnWidths() { if (!this._effW || this._effW.length !== this.COLS) this._applyStretch(); return this._effW.slice(); }
    _effColW(c) { return (this._effW && this._effW.length === this.COLS) ? this._effW[c] : (this._isHidden(c) ? 0 : this._colWidth(c)); }

    // セル(r,c)の幾何を「overlay 座標系（wrap padding box 基準・スクロール込みの content 座標）」で返す唯一の窓口。
    // place/placeRect/コピー枠/フィル枠 すべてここを通す＝座標変換式を一元化（散らばると frozen/overlay のズレ温床）。
    // 現状は DOM 実測（getBoundingClientRect）。border 分(clientLeft/Top)を引いて枠に正確に合わせる
    // （引かないと罫線の太さ分だけ右下にズレ、最終列/行で 1px はみ出してスクロールバーが出る）。
    // 将来 step2: ビルド時に実測キャッシュした幾何へ切替（DOM非依存＝仮想スクロールの土台。stretch/wordWrap/border で
    // 純モデルは合わないので "一から計算" でなく "実測キャッシュ"。切替時は実Chrome で現状とのピクセル一致を確認）。
    _cellRect(r, c, td) {
      const w = this.wrap.getBoundingClientRect(), t = (td || this.cellEl(r, c)).getBoundingClientRect();
      const left = t.left - w.left - this.wrap.clientLeft + this.wrap.scrollLeft;
      const top = t.top - w.top - this.wrap.clientTop + this.wrap.scrollTop;
      return { left, top, width: t.width, height: t.height };
    }
    // ハイブリッド: 固定セル(frozen行/列)は常に描画されている＝DOM実測（sticky×スクロールをタダで正しく処理）。
    // 非固定セルはモデル(キャッシュ)＝DOM非依存（画面外でも座標が出る＝仮想スクロールの土台）。
    // 非固定セルは静止時もスクロール中も model==DOM を実機実証済み（temp/hybrid-test.js）＝全DOMとピクセル不変。
    _cellRectAuto(r, c) {
      // 固定の列でも、仮想スクロールで画面の外の行は描かれていない＝描かれていなければモデルで（null を測って落ちていた）
      const td = (r < this.frozenRows || c < this.frozenCols) ? this.cellEl(r, c) : null;
      return td ? this._cellRect(r, c, td) : this._cellRectModel(r, c);
    }
    // 明示的に幾何キャッシュを取り直す公開API（画像/フォント等の遅延レイアウト後に呼ぶ保険。
    // 通常は buildTable/_reflow（ResizeObserver が table/wrap を監視）で自動更新される）。
    refreshGeometry() { this._buildGeomCache(); this.updateSelectionUI(); }
    place(elem, td) {
      // 仮想スクロールで active が窓外だと td=null。その場合は active 座標＋モデル幾何で配置（窓外なら overflow で隠れる）。
      const r = td ? +td.dataset.r : this.active.r, c = td ? +td.dataset.c : this.active.c, R = this._cellRectAuto(r, c);
      if (!this.ROWS) {   // 0件（フィルタで全部隠れた・最後の行を消した）: 1行目の位置（見出しの下）に置くと枠に縦スクロールが出る＝見出しの中に収める
        const h = Math.min(R.height, this._theadH || 0);
        elem.style.left = R.left + 'px'; elem.style.top = '0px'; elem.style.width = R.width + 'px'; elem.style.height = h + 'px';
        if (elem === this.editor && this._navSentNext) for (const s of [this._navSentPrev, this._navSentNext]) { s.style.left = R.left + 'px'; s.style.top = '0px'; }   // 番兵も見出しの中へ
        return;
      }
      elem.style.left = R.left + 'px'; elem.style.top = R.top + 'px';
      elem.style.width = R.width + 'px'; elem.style.height = R.height + 'px';
      this._clipOverlay(elem, R.left, R.top, c, r);
      if (elem === this.editor && this._navSentNext) {   // 番兵は入力欄と同じ所に＝フォーカスが来ても枠がスクロールしない
        for (const s of [this._navSentPrev, this._navSentNext]) { s.style.left = R.left + 'px'; s.style.top = R.top + 'px'; }
      }
      // multiline を編集中に置き直した時は grow をやり直す（_reflow/ResizeObserver が高さを戻すのを打ち消す）
      if (elem === this._edMulti && this.mode === 'edit') this._growMultiEditor();
    }
    placeRect(elem, r0, c0, r1, c1) {
      const L = this._colLefts, T = this._rowTops;
      let left, top, w, h;
      if (!this.ROWS) {   // 0件: place() と同じく見出しの中に収める（行が無い＝セルの実測ができない）
        const A = this._cellRectModel(0, Math.min(c0, c1)), B = this._cellRectModel(0, Math.max(c0, c1));
        elem.style.left = A.left + 'px'; elem.style.top = '0px'; elem.style.width = (B.left + B.width - A.left) + 'px'; elem.style.height = Math.min(A.height, this._theadH || 0) + 'px';
        return;
      }
      // 列/行/全選択(_headerSel)時は、角セルの結合アンカー解決で枠が範囲外へ膨らむのを避け、
      // 列左/行上の累積で「実列/行ピッタリ」にクランプ（非固定領域のみ。固定行列が絡む場合は従来へフォールバック）。
      if (this._headerSel && L && T && r0 >= this.frozenRows && c0 >= this.frozenCols) {
        left = L[c0]; top = T[r0];
        w = L[Math.min(c1 + 1, this.COLS)] - left; h = T[Math.min(r1 + 1, this.ROWS)] - top;
      } else {
        const A = this._cellRectAuto(r0, c0), B = this._cellRectAuto(r1, c1);
        left = A.left; top = A.top; w = B.left + B.width - A.left; h = B.top + B.height - A.top;
      }
      elem.style.left = left + 'px'; elem.style.top = top + 'px';
      elem.style.width = w + 'px'; elem.style.height = h + 'px';
      this._clipOverlay(elem, left, top, c0, r0);
    }
    // ---- 幾何キャッシュ（step2: DOM非依存幾何の土台）----
    // buildTable / _reflow で1回だけ実測して列左・行上の累積を作る。
    // 重要: sticky(ヘッダ/固定行列)はスクロール時に実位置がズレるので「位置」を実測しない。
    // 代わりに「行高・列幅（スクロール不変）」を実測し、原点(_theadH / _rhW)から累積＝スクロール非依存。
    // 行高は wordWrap で、列幅は stretch の DOM 改変で可変なので、モデル計算でなく実測が要る。
    _buildGeomCache() {
      if (!this.wrap || !this.table) { this._rowTops = this._colLefts = null; return; }
      const RT = new Array(this.ROWS + 1);
      if (this.virtual) {
        const base = this._theadH || 0;   // 仮想モードはモデルで全行（窓外も算出可）。行ごとの高さを積み上げ
        for (let r = 0; r <= this.ROWS; r++) RT[r] = base + this._vTop(r);
      } else {
        const trs = this.table.querySelectorAll('tbody tr');
        RT[0] = this._theadH || 0;
        for (let r = 0; r < this.ROWS; r++) { const tr = trs[r]; RT[r + 1] = RT[r] + (tr ? tr.getBoundingClientRect().height : this._rowHeight(r)); }
      }
      this._rowTops = RT;
      // 列幅: リーフヘッダ th（マージ無しで確実）→ 無ければ colgroup col。stretch 後の実幅を拾う。
      const colEl = c => (this.colHeaders ? this.table.querySelector('thead th[data-c="' + c + '"]') : null) || this.table.querySelector('colgroup col[data-c="' + c + '"]');
      const CL = new Array(this.COLS + 1); CL[0] = this._rhW();
      for (let c = 0; c < this.COLS; c++) { const el = colEl(c); CL[c + 1] = CL[c] + (el ? el.getBoundingClientRect().width : (this._isHidden(c) ? 0 : this._colWidth(c))); }
      this._colLefts = CL;
    }
    // キャッシュからセル幾何を返す（_cellRect と同座標系・DOM非依存）。covered はアンカーの矩形に解決。
    _cellRectModel(r, c) {
      const L = this._colLefts, T = this._rowTops;
      if (!L || !T) { const td = this.cellEl(r, c); return td ? this._cellRect(r, c, td) : { left: 0, top: 0, width: 0, height: 0 }; }   // 未構築なら DOM 実測へフォールバック（描かれていなければ大きさ0）
      const a = this._merges ? this._anchorOf(r, c) : { r, c };
      const cs = this._merges ? this._colspanAt(a.r, a.c) : 1, rs = this._merges ? this._rowspanAt(a.r, a.c) : 1;
      const left = L[a.c], top = T[a.r];
      return { left, top, width: L[Math.min(a.c + cs, this.COLS)] - left, height: T[Math.min(a.r + rs, this.ROWS)] - top };
    }
    // 開発用検証: モデル幾何(キャッシュ) vs DOM実測 の最大ズレ(px)と最悪セル。
    // 実Chrome で grid._geomDelta() を各デモ（frozen / nestedHeaders / merge / wordWrap）で実行し max≈0 を確認 →
    // place/placeRect を _cellRectModel へ切替（border-collapse 由来のズレが出たら補正項を入れる）。
    _geomDelta() {
      let max = 0, worst = null;
      for (let r = 0; r < this.ROWS; r++) for (let c = 0; c < this.COLS; c++) {
        if (this._merges && this._isCovered(r, c)) continue;
        if (!this.cellEl(r, c)) continue;   // 仮想スクロール: 窓外の未描画セルは DOM 実測なし＝スキップ（仮想でも _geomDelta を回せる）
        const d = this._cellRect(r, c), m = this._cellRectModel(r, c);
        const e = Math.max(Math.abs(d.left - m.left), Math.abs(d.top - m.top), Math.abs(d.width - m.width), Math.abs(d.height - m.height));
        if (e > max) { max = e; worst = { r, c, dom: d, model: m }; }
      }
      return { max, worst };
    }
    // 固定ペイン: 左幅(行ヘッダ+frozenCols) と 上高(ヘッダ行+frozenRows)。上は buildTable でキャッシュした
    // ヘッダ高(_theadH)を使う（スクロール毎の offsetHeight 再読込を避ける）。
    _frozenPaneW() { let w = this._rhW(); for (let c = 0; c < this.frozenCols && c < this.COLS; c++) if (!this._isHidden(c)) w += this._colWidth(c); return w; }
    _frozenPaneH() { let h = this.colHeaders ? (this._theadH || 0) : 0; for (let r = 0; r < this.frozenRows && r < this.ROWS; r++) h += this._rowHeight(r); return h; }
    // 非固定セルのオーバーレイが固定領域の下に潜った分をクリップ（枠の漏れ防止）。
    // 左の固定領域＝行番号列＋固定列（_frozenPaneW）／上の固定領域＝ヘッダ行＋固定行（_frozenPaneH）。
    // どちらも「常時 sticky な行番号列/ヘッダ」を含むので、frozenCols/frozenRows が 0 でもクリップが効く（縦横対称）。
    // 固定セル自身（c0<frozenCols / r0<frozenRows）はその辺をクリップしない＝枠を見せる従来挙動を維持。
    _clipOverlay(elem, left, top, c0, r0) {
      let cl = 0, ct = 0;
      const leftFixed = this._frozenPaneW();    // 行番号列 + 固定列
      if (leftFixed > 0 && c0 >= this.frozenCols) cl = Math.max(0, (this.wrap.scrollLeft + leftFixed) - left);
      const topFixed = this._frozenPaneH();     // ヘッダ行 + 固定行
      if (topFixed > 0 && r0 >= this.frozenRows) ct = Math.max(0, (this.wrap.scrollTop + topFixed) - top);
      elem.style.clipPath = (cl || ct) ? ('inset(' + ct + 'px 0 0 ' + cl + 'px)') : '';
    }
    getSelectedRange() {
      if (!this.ROWS) return { r0: 0, r1: -1, c0: Math.min(this.active.c, this.extent.c), c1: Math.max(this.active.c, this.extent.c) };   // 0件（emptyRow:false・フィルタで全部隠れた）＝行の範囲は空（for (r0..r1) が回らない）
      return {
        r0: Math.min(this.active.r, this.extent.r), r1: Math.max(this.active.r, this.extent.r),
        c0: Math.min(this.active.c, this.extent.c), c1: Math.max(this.active.c, this.extent.c),
      };
    }
    highlightRange() {
      this.table.querySelectorAll('td.tg-selected, th.tg-selected-header').forEach(el => el.classList.remove('tg-selected', 'tg-selected-header'));
      const { r0, r1, c0, c1 } = this.getSelectedRange();
      // 選択範囲が及ぶ行/列ヘッダをハイライト（Excel 風のアフォーダンス）。仮想時は行ヘッダを窓内にクランプ（大量行で querySelector を無駄打ちしない）。
      const hlo = this.virtual ? Math.max(r0, this._vStart) : r0;
      const hhi = this.virtual ? Math.min(r1, this._vEnd - 1) : r1;
      // 巨大選択（大量貼付/全選択など）は per-cell の背景シェードと行ヘッダ塗りを省き、selrange アウトライン（O(1)・
      // スクロール追従）に任せる＝O(行×列) の DOM 変異を回避（1000行貼付で updateSelectionUI ~175ms→~1ms）。
      // 画面に収まる通常選択（~2000セル未満）は従来どおり全セルをシェード＝見た目不変。
      const rows = hhi - hlo + 1, bigSel = rows > 300 || rows * (c1 - c0 + 1) > 2000;
      for (let c = c0; c <= c1; c++) { const th = this.table.querySelector('thead th[data-c="' + c + '"]'); if (th) th.classList.add('tg-selected-header'); }
      if (!bigSel) for (let r = hlo; r <= hhi; r++) { const th = this.table.querySelector('th.tg-row-header[data-r="' + r + '"]'); if (th) th.classList.add('tg-selected-header'); }
      { const fg = this._selhdrTextColor(); if (fg) this.wrap.style.setProperty('--tg-selected-header-fg-auto', fg); else this.wrap.style.removeProperty('--tg-selected-header-fg-auto'); }   // 選択ヘッダ文字色を背景輝度から自動（暗背景→白）。--tg-selected-header-fg（テーマ・業務 CSS）があればそちらが勝つ
      if (this.crosshair || this._crossOn) this._applyCross();   // カーソルの行・列の薄い背景（crosshair）
      if (r0 === r1 && c0 === c1) return;
      const clampMerge = this._headerSel && this._merges;   // 列/行選択では「範囲に収まらない結合」は塗らない（帯を塗り広げない）
      // 仮想スクロール: 窓内の行だけシェード（範囲枠 selrange は placeRect がモデル幾何で全域を描く）。
      if (!bigSel) for (let r = hlo; r <= hhi; r++) for (let c = c0; c <= c1; c++) {
        if (clampMerge) {
          const a = this._anchorOf(r, c), mc1 = a.c + this._colspanAt(a.r, a.c) - 1, mr1 = a.r + this._rowspanAt(a.r, a.c) - 1;
          if (a.r < r0 || mr1 > r1 || a.c < c0 || mc1 > c1) continue;   // 結合が選択範囲に収まらない＝塗らない
        }
        const el = this.cellEl(r, c); if (el) el.classList.add('tg-selected');
      }
      // 飛び飛びの列選択（Ctrl+ヘッダクリック）: 集合の各列をヘッダ＋セルまでハイライト（連続選択は矩形と重複＝無害）
      if (this._headerSel === 'col' && this._selCols && this._selCols.size > 1) {
        for (const sc of this._selCols) {
          const th = this.table.querySelector('thead th[data-c="' + sc + '"]'); if (th) th.classList.add('tg-selected-header');
          for (let r = hlo; r <= hhi; r++) { const el = this.cellEl(r, sc); if (el) el.classList.add('tg-selected'); }
        }
      }
      // 飛び飛びの行選択（Ctrl+行ヘッダクリック）: 集合の各行を行ヘッダ＋セルまでハイライト
      if (this._headerSel === 'row' && this._selRows && this._selRows.size > 1) {
        for (const sr of this._selRows) {
          if (this.virtual && (sr < this._vStart || sr >= this._vEnd)) continue;   // 仮想: 窓外は描かない
          const th = this.table.querySelector('th.tg-row-header[data-r="' + sr + '"]'); if (th) th.classList.add('tg-selected-header');
          for (let c = c0; c <= c1; c++) { const el = this.cellEl(sr, c); if (el) el.classList.add('tg-selected'); }
        }
      }
    }
    // crosshair: カーソル（active）の行の <tr> に tg-crosshair-row、列のセルに tg-crosshair-col。範囲選択中も active の行・列だけ。
    // 色は CSS（--tg-crosshair-row-bg / --tg-crosshair-col-bg）で、cellClass・rowClass・読み取り専用・選択・検証NG の色より下（tssgrid.css）。
    // 行と列は別々に見る＝縦に動いた時は <tr> 2つの付け替えだけ（列のセルは触らない）。描き直し（スクロールの窓・buildTable）で
    // 要素が替わった時は、覚えた要素が表から外れているので付け直す。
    _applyCross() {
      const t = this.table; if (!t) return;
      const m = this.crosshair, r = m && m !== 'col' ? this.active.r : -1, c = m && m !== 'row' ? this.active.c : -1;
      // 行
      const tr = r >= 0 ? t.querySelector('tbody tr[data-r="' + r + '"]') : null;
      if (tr !== this._crossTr || (tr && !tr.classList.contains('tg-crosshair-row'))) {
        if (this._crossTr) this._crossTr.classList.remove('tg-crosshair-row');
        if (tr) tr.classList.add('tg-crosshair-row');
        this._crossTr = tr;
      }
      // 列（同じ列で、覚えたセルがまだ表にあり、行数も同じなら触らない）
      const cs = this._crossCells, body = t.tBodies[0], nRows = body ? body.rows.length : 0;
      if (c === this._crossC && cs && nRows === this._crossNR && (!cs.length || (cs[0].isConnected && cs[cs.length - 1].isConnected))) { this._crossOn = !!m; return; }
      if (cs) for (const td of cs) td.classList.remove('tg-crosshair-col');
      const cells = c >= 0 ? Array.from(t.querySelectorAll('tbody td[data-c="' + c + '"]')) : [];
      for (const td of cells) td.classList.add('tg-crosshair-col');
      this._crossCells = cells; this._crossC = c; this._crossNR = nRows; this._crossOn = !!m;
    }
    // 選択ヘッダの文字色を --tg-selected-header-bg の輝度から自動決定（暗背景→白／明背景→濃紺）。
    // 既定の明るい選択色は従来どおり濃紺、暗い選択ヘッダ（slate等）でも文字が読める。buildTable でキャッシュ破棄。
    _selhdrTextColor() {
      // 業務側・テーマのファイルが --tg-selected-header-fg を決めている時は何もしない＝'' を返す（CSS の側でそちらが勝つ）。テーマの自動の選択色（color-mix）もここで明るさを見る。
      // テーマを付け替えたら（どの表・ページ全体でも）覚えた色を捨てる＝ページ全体の setTheme はこの表の setTheme を通らない
      if (this._selhdrSeq !== TssGrid._themeSeq) { this._selhdrSeq = TssGrid._themeSeq; this._selhdrFg = null; }
      if (this._selhdrFg != null) return this._selhdrFg;
      let bg = '', own = '';
      try { const cs = getComputedStyle(this.root); own = cs.getPropertyValue('--tg-selected-header-fg').trim(); bg = cs.getPropertyValue('--tg-selected-header-bg').trim(); } catch (_) {}
      if (own) return (this._selhdrFg = '');
      return (this._selhdrFg = TssGrid._readableOn(bg, '#1a3a6b') || '#1a3a6b');   // 濃紺で読めればそのまま（既定）、読めなければ白か黒
    }
    updateSelectionUI() {
      if (this._renderPaused) return;   // バッチ描画中は選択枠の位置決めを保留（resume 後に1回）
      if (!this.cursor) {   // 表示専用: カーソル（1セルの枠）・フィルハンドルは出さない。2セル以上の範囲（Shift+クリック・ドラッグ・Ctrl+A）だけ見せる＝コピーされる所が見える
        const { r0, r1, c0, c1 } = this.getSelectedRange();
        // コピーの点線枠: 表示専用は貼り付け先を選ぶ表ではない＝選択が変わったら消す（Excel のように Esc まで残さない）
        const k = this._copyRect;
        if (k && this.copybox.style.display !== 'none' && (k.r0 !== r0 || k.r1 !== r1 || k.c0 !== c0 || k.c1 !== c1)) this.clearCopyMarquee();
        if (r0 !== r1 || c0 !== c1) this.highlightRange();
        else this.table.querySelectorAll('td.tg-selected, th.tg-selected-header').forEach(el => el.classList.remove('tg-selected', 'tg-selected-header'));
        this._placeOverlays();
        return;
      }
      this.highlightRange(); this._placeOverlays();
    }
    // コピーの点線枠（copybox）を、覚えた範囲で置き直す（列幅・行高・スクロール・描き直しの後も範囲に付いていく）。
    _placeCopyBox() {
      const k = this._copyRect, b = this.copybox;
      if (!k || !b || b.style.display === 'none') return;
      if (k.r1 >= this.ROWS || k.c1 >= this.COLS) { b.style.display = 'none'; this._copyRect = null; return; }   // 行・列が減って範囲が無くなった
      this.placeRect(b, k.r0, k.c0, k.r1, k.c1);
    }
    // 枠の位置合わせだけ（クラス操作なし）。スクロール時はこちらだけ呼ぶ＝ちらつかない。
    _placeOverlays() {
      this._placeCopyBox();
      const { r0, r1, c0, c1 } = this.getSelectedRange();
      if (!this.cursor) {   // 表示専用: 範囲の枠だけ（1セルなら何も出さない）。スクロールの時もここを通る＝updateSelectionUI と同じ見え方
        if (r0 !== r1 || c0 !== c1) { this.placeRect(this.selrange, r0, c0, r1, c1); this.selrange.style.display = 'block'; }
        else this.selrange.style.display = 'none';
        this.selbox.style.display = 'none'; this.fillhandle.style.display = 'none';
        this.selhTL.style.display = 'none'; this.selhBR.style.display = 'none';
        return;
      }
      this.placeRect(this.selrange, r0, c0, r1, c1); this.selrange.style.display = 'block';
      this.place(this.selbox, this.activeTd()); this.selbox.style.display = 'block';
      this._placeHandles();
    }
    // つまみ（フィル■・タッチの選択の丸）の位置合わせ。つまみは枠の外の層（.tg-handles）にある＝表の座標から枠のスクロールを引いて置く。
    // 見えている所（固定の部分の内側〜枠の内寸）から角が外れたら隠す（枠で切れない層なので、自分で隠す）。
    _placeHandles() {
      if (!this.handles) return;
      if (!this.ROWS) { this.fillhandle.style.display = 'none'; this.selhTL.style.display = 'none'; this.selhBR.style.display = 'none'; return; }   // 0件＝引ける角が無い
      const { r0, r1, c0, c1 } = this.getSelectedRange(), w = this.wrap;
      const bx = w.offsetLeft + w.clientLeft - w.scrollLeft, by = w.offsetTop + w.clientTop - w.scrollTop;   // 表の座標 → 層の座標
      const sTop = w.scrollTop, sLeft = w.scrollLeft, vBottom = sTop + w.clientHeight, vRight = sLeft + w.clientWidth;
      const inView = (x, y, r, c) => {   // 角 (x,y) が見えている所にあるか（r/c が固定の部分なら固定の内側も見える）
        const vTop = sTop + (r >= this.frozenRows ? this._frozenPaneH() : 0), vLeft = sLeft + (c >= this.frozenCols ? this._frozenPaneW() : 0);
        return x >= vLeft - 0.5 && x <= vRight + 0.5 && y >= vTop - 0.5 && y <= vBottom + 0.5;
      };
      const selOpen = this.select && this.select.style.display !== 'none';
      const touchUI = !!(this._coarse && this.touchSelect && this.cursor);   // タッチ: 角の丸で選ぶ。フィル■はメニューの「フィル」を選んだ時だけ
      // フィルを選んだ後に選択が変わった（引き終わった・ほかをタップした）＝丸に戻す
      if (this._touchFill && !this.filling && this._touchFill !== r0 + ',' + c0 + ',' + r1 + ',' + c1) this._touchFill = null;
      // フィルハンドルは nav か、ドロップダウンを開いている時に表示（テキスト等の編集中は隠す）。選択が全部読み取り専用なら出さない（引いても書き込めない）
      let fhOn = false;
      if (this.fillHandle && this.cursor && (this.mode === 'nav' || selOpen || (this._customEditor && this._customKeepHandle)) && (!touchUI || this._touchFill) && !this._allReadOnly(r0, c0, r1, c1)) {
        const R = this._cellRectAuto(r1, c1);   // 選択末尾セルの右下角（ハイブリッド経由）
        const cx = R.left + R.width, cy = R.top + R.height;
        if (inView(cx, cy, r1, c1)) {
          const fhL = cx - 5, fhT = cy - 5;   // 角に半分はみ出す（表の端でも押し込まない＝層が枠の外なのでスクロールバーは出ない）
          this.fillhandle.style.left = (bx + fhL) + 'px'; this.fillhandle.style.top = (by + fhT) + 'px';
          this.fillhandle.style.display = 'block'; fhOn = true;
          this._clipOverlay(this.fillhandle, fhL, fhT, c1, r1);   // 固定の部分に半分潜ったら、その分を切る
        }
      }
      if (!fhOn) this.fillhandle.style.display = 'none';
      // 選択の丸（タッチ端末のみ）: 左上と右下の角。引けば反対の角を起点に範囲を伸縮・タップでメニュー（コピー等・フィル）。
      // ドロップダウンを開いている間も出す（タップ1回で開く手軽さは保ったまま、丸を引けば範囲選択へ移れる）。
      const tl = this.selhTL, br = this.selhBR;
      // 列の touchSelect:false＝選んだセルが全部その列なら丸を出さない（メニュー・フィル■も出ない）。引いている最中は消さない（戻れなくなる）
      let colOff = !this._selDrag;
      for (let c = c0; colOff && c <= c1; c++) if (this.getColumnDef(c).touchSelect !== false) colOff = false;
      if (touchUI && !colOff && !this._touchFill && (this.mode === 'nav' || selOpen || (this._customEditor && this._customEditor._tgTouchList))) {
        const V = this.touchSelect !== 'horizontal', H = this.touchSelect !== 'vertical';   // 縦・横どちらへ伸ばせるか
        const TL = this._cellRectAuto(r0, c0), BR = this._cellRectAuto(r1, c1);
        // 表の端に接した丸: 'hide'＝隠す（もう外へは伸ばせない）／'keep'＝端側から縮める用に残す。
        // ただし端で、伸ばせる向きがどれも1マス幅なら、伸ばすも縮めるも出来ない＝設定に関係なく隠す。
        const fc = this._firstVisCol(), lc = this._lastVisCol(), lr = this.ROWS - 1, edgeHide = this.touchSelectEdge === 'hide';
        const dragging = this._selDrag && this._selDrag.which;   // 掴んで引いている最中の丸は消さない（指の下の丸が消えると戻れない様に見える）
        const atEdgeTL = (!V || r0 <= 0) && (!H || c0 <= fc), atEdgeBR = (!V || r1 >= lr) && (!H || c1 >= lc);
        const span1 = (!V || r0 === r1) && (!H || c0 === c1);
        const put = (el, which, atEdge, x, y, r, c) => {
          if ((which !== dragging && atEdge && (edgeHide || span1)) || !inView(x, y, r, c)) { el.style.display = 'none'; return; }
          el.style.display = 'block';
          const sz = el.offsetWidth || 18;
          el.style.left = (bx + x - sz / 2) + 'px'; el.style.top = (by + y - sz / 2) + 'px';
        };
        put(tl, 'tl', atEdgeTL, TL.left, TL.top, r0, c0);
        put(br, 'br', atEdgeBR, BR.left + BR.width, BR.top + BR.height, r1, c1);
      } else { tl.style.display = 'none'; br.style.display = 'none'; }
    }
    // 選択の丸をタップした時のメニュー（Excel のスマホ版と同じ）: 切り取り・コピー・貼り付け・クリア・フィル。
    // 「フィル」を選ぶと右下の丸がフィル■に替わり、引けばフィル。引き終わる・ほかをタップすると丸に戻る。
    // 横一列のバーを選択の上に出す（入らなければ下）＝選択や丸に被せない（被せると次に丸を掴もうとしてメニューを押す）。
    _showHandleMenu() {
      const s = this.getSelectedRange(), items = [];
      ['cut', 'copy', 'paste', 'clear'].forEach(k => { const it = this._builtinItem(k, s); if (it) { it.icon = TssGrid.MENU_ICONS[k]; items.push(k === 'clear' ? Object.assign(it, { label: 'クリア' }) : it); } });   // 横一列は短く（スマホの幅に収める）
      if (this.fillHandle && !this._allReadOnly(s.r0, s.c0, s.r1, s.c1)) {
        items.push({ sep: true }, { label: 'フィル', icon: TssGrid.MENU_ICONS.fill, act: () => { this._touchFill = s.r0 + ',' + s.c0 + ',' + s.r1 + ',' + s.c1; this._placeHandles(); } });
      }
      this._menuCtx = { on: 'cell', r: s.r0, c: s.c0 };
      this.menuEl.classList.add('tg-menu-bar');
      this._showMenuItems(items, 0, 0);
      if (this.menuEl.style.display !== 'block') return;
      // 選択の見えている部分（枠の内側に切った矩形）の上へ。上に入らなければ下、どちらも無理なら枠の上端に重ねる
      const w = this.wrap.getBoundingClientRect(), sr = this.selrange.getBoundingClientRect();
      const top = Math.max(sr.top, w.top), bottom = Math.min(sr.bottom, w.bottom), left = Math.max(sr.left, w.left), right = Math.min(sr.right, w.right);
      const mw = this.menuEl.offsetWidth, mh = this.menuEl.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, gap = 12;
      let y = top - mh - gap;
      if (y < 4) y = bottom + gap + 10 + mh <= vh ? bottom + gap + 10 : Math.max(4, w.top + 4);   // 下は右下の丸（はみ出し約10px）を避ける
      const x = Math.min(Math.max(4, (left + right) / 2 - mw / 2), vw - mw - 4);
      this.menuEl.style.left = x + 'px'; this.menuEl.style.top = y + 'px';
    }
    // 選択ハンドルのドラッグ中: 指の「行・列」まで範囲を伸縮＝縦・横・斜め(矩形)すべて可。まっすぐ下なら縦のまま。
    // 重要: setExtent(scrollIntoView付き)は使わない。横スクロールする幅だと「extentを見せる→内容が指の下で動く→さらに右の列→…」
    // と自己増幅して全列を飲み込む。_dragMoveAt と同じく _extendTo(スクロールしない)＋端だけ _edgeAutoScroll(上限付き)に揃える。
    _selMoveAt(clientX, clientY) {
      const d = this._selDrag; if (!d) return;
      if (!d.moved) { if (Math.abs(clientX - d.x) < 8 && Math.abs(clientY - d.y) < 8) return; d.moved = true; }   // 指のブレはタップのうち（離せばメニュー）
      const pt = { clientX, clientY };
      const td = this._tdAtPoint(pt);
      if (td) { this._stopAutoScroll(); this._selApply(+td.dataset.r, +td.dataset.c); }
      else this._edgeAutoScroll(pt, 'sel');   // 窓外/端＝上限付き自動スクロールしながらポインタの行/列へ
    }
    // 掴んだ辺だけを指へ動かす（天地=行の辺／左右=列の辺）。もう片方の軸は掴んだ時の幅を保持し、
    // 指がその外へ出た時だけ広げる＝横に広げた後に縦を伸ばしても横幅が消えない（逆も）。斜めに引けば矩形も可。
    _selApply(pr, pc) {
      const d = this._selDrag; if (!d || !d.s) return;
      const s = d.s; pr = this.clampR(pr); pc = this.clampC(pc);
      // 掴んだ丸の反対の角を起点に、指のセルまでの四角。'vertical' は列を、'horizontal' は行を掴んだ時のまま（斜めに引いても片方だけ伸びる）。
      const fr = d.which === 'br' ? s.r0 : s.r1, fc = d.which === 'br' ? s.c0 : s.c1;
      const V = this.touchSelect !== 'horizontal', H = this.touchSelect !== 'vertical';
      const r0 = V ? Math.min(fr, pr) : s.r0, r1 = V ? Math.max(fr, pr) : s.r1;
      const c0 = H ? Math.min(fc, pc) : s.c0, c1 = H ? Math.max(fc, pc) : s.c1;
      const a = { r: r0, c: c0 }, e = { r: r1, c: c1 };
      if (!this._beforeSel(a, e)) return;
      this._headerSel = null; this.active = a; this.extent = e;
      this.updateSelectionUI(); this._fireSelection();
    }
    _endSelDrag() {
      const d = this._selDrag; this._selDrag = null; this._stopAutoScroll(); this._placeOverlays();
      if (d) this._showHandleMenu();   // 丸をタップした・引いて離した＝メニュー（Excel のスマホ版と同じ）
    }
    // 番兵にフォーカスが来た: 入力中の欄から（＝iPhone の ＜ ＞）なら、表の中で隣の「打てるセル」へ動いて入力を続ける
    // （＞＝右・行の終わりは次の行の頭／＜＝左・行の頭は前の行の終わり。読み取り専用・チェック・プルダウン等は飛ばす）。
    // 外から Tab で入って来た時は入力欄へ渡すだけ（動かない）。
    _onNavSentinel(dir) {
      const fromEditor = this._edBlurAt && Date.now() - this._edBlurAt < 600 && this._edBlurMode === 'edit';
      this._edBlurAt = 0;
      if (!fromEditor) { this._navFocusEditor(); return; }
      if (this.mode === 'edit') this._commitActive();
      let r = this.active.r, c = this.active.c, found = null;
      for (let n = 0, lim = this.ROWS * this.COLS; n < lim; n++) {
        const nc = this._stepNavCol(r, c, dir);
        if (nc !== c) c = nc;
        else { r += dir; if (r < 0 || r >= this.ROWS) break; c = this._edgeNavCol(dir); }
        if (!this._isReadOnly(r, c) && this._usesTextEditor(c) && !this._isCovered(r, c)) { found = { r, c }; break; }
      }
      const t = found || this.active;   // 先が無い（表の端）＝今のセルで入力を続ける
      this.setActive(t.r, t.c);
      this._beginEdit(t.r, t.c);
    }
    _navFocusEditor() { try { this.editor.focus({ preventScroll: true }); } catch (_) { this.editor.focus(); } }
    _isMultiline(c) { return !!this.getColumnDef(c).multiline; }
    // アクティブ列に応じて this.editor を input↔textarea に張り替える（非アクティブ側は隠す）。
    _pickEditor(c) {
      const next = this._isMultiline(c) ? this._edMulti : this._edInput;
      if (next === this.editor) return;
      this.editor.style.display = 'none'; this.editor.value = '';
      this.editor = next; next.style.display = '';
    }
    // 「アクティブ editor を貼り直して nav へ」= 各選択メソッド共通の choke point（張り替えを place より前に）。
    _syncEditorNav() { this._pickEditor(this.active.c); this.place(this.editor, this.activeTd()); this.toNav(); this._syncNavKeyboard(); }
    // タッチ: 選んだだけのセルで出すキーボード。読み取り専用・チェックのセルは打てない＝キーボードを出さない（inputmode=none）。
    // フォーカスは外さない（iPad の外付けキーボードの矢印でセルを動けるように）。打てるセルは列の inputMode（数字のキーボード等）。
    // 出す/出さないが変わる時は、付いているフォーカスを一度外す（iOS は付いたままの inputmode の変更をキーボードに映さないことがある）。
    // パソコン: 読み取り専用・チェックのセルでは隠れた入力欄を readonly に＝IME がオンのまま打っても変換の候補が出ない（打てる様に見えない）。
    // 矢印・Ctrl+C/X（keydown で受ける）・Ctrl+V（readonly でも paste イベントは来る）は今までどおり。編集を始める時は startEdit で外す。
    // タッチは inputmode=none で足りている＝readonly は足さない（iPad の入力欄は挙動が変わりやすい）。
    _syncNavKeyboard() {
      const r = this.active.r, c = this.active.c, el = this.editor;
      const lock = (this._isReadOnly(r, c) || this.getColumnType(c) === 'checkbox');
      if (!this._coarse) { this._edInput.readOnly = lock; this._edMulti.readOnly = lock; return; }
      const want = lock ? 'none' : (this.getColumnDef(c).inputMode || null);
      const cur = el.getAttribute('inputmode');
      if (want === cur) return;
      if ((want === 'none') !== (cur === 'none') && document.activeElement === el) { try { el.blur(); } catch (_) {} }
      if (want) el.setAttribute('inputmode', want); else el.removeAttribute('inputmode');
    }
    // カーソル位置に文字列を差し込む（multiline の改行挿入用）。
    _insertText(s) {
      const el = this.editor, st = el.selectionStart, en = el.selectionEnd, v = el.value;
      el.value = v.slice(0, st) + s + v.slice(en);
      const p = st + s.length; el.setSelectionRange(p, p);
      if (this.editor === this._edMulti) this._growMultiEditor();
    }
    // multiline 編集中: textarea を内容ぶん下へ伸ばす（浮いてる箱だけ＝行高/スクロールには不干渉・確定で元に戻る）。
    _growMultiEditor() {
      const el = this._edMulti;
      if (this.editor !== el || this.mode !== 'edit' || !this.wrap) return;
      const td = this.activeTd(); if (!td) return;
      const tdRect = td.getBoundingClientRect(), cellH = Math.round(tdRect.height);
      el.style.height = 'auto';                                   // 一旦リセットして内容高さを測る
      const content = el.scrollHeight;
      // 行数上限（既定 multilineEditMaxLines）→ px。超えた分はボックス内スクロール。
      const cs = getComputedStyle(el);
      let lineH = parseFloat(cs.lineHeight); if (!lineH || isNaN(lineH)) lineH = (parseFloat(cs.fontSize) || 13) * 1.35;
      const vpad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + 4;
      const capByLines = Math.round(this.multilineEditMaxLines * lineH + vpad);
      // 収める枠 = wrap の可視域 ∩ ビューポート（下優先／足りなければ上へフリップ／それでも足りなければ広い方＋内部スクロール）＝ブラウザからはみ出さない
      const wr = this.wrap.getBoundingClientRect(), vh = (typeof window !== 'undefined' && window.innerHeight) || 800, m = 6;
      const boundTop = Math.max(wr.top, 0), boundBot = Math.min(wr.bottom, vh);
      const spaceDown = boundBot - tdRect.top - m, spaceUp = tdRect.bottom - boundTop - m;
      let want = Math.max(cellH, Math.min(content, capByLines)), h, up = false;
      if (want <= spaceDown) h = want;                           // 下にそのまま収まる
      else if (want <= spaceUp) { h = want; up = true; }         // 上に開けば収まる
      else if (spaceDown >= spaceUp) h = Math.max(cellH, spaceDown);   // 下が広い→下＋内部スクロール
      else { h = Math.max(cellH, spaceUp); up = true; }          // 上が広い→上＋内部スクロール
      el.style.height = h + 'px';
      el.style.overflowY = content > h ? 'auto' : 'hidden';
      const baseTop = parseFloat(el.style.top) || 0;             // place がセル上端(content座標)を入れている
      el.style.top = (up ? baseTop + cellH - h : baseTop) + 'px';   // up なら下端をセル下端に合わせて上へ伸ばす
    }
    // inline エディタ（editor.inline=true）を開く。入力は共有 input のまま＝打鍵の1文字目も IME 直打ちも殺さない。
    // エディタはフォーカスを持たない前提（ポップアップ側は mousedown を preventDefault すること）。
    // 確定は本体 commit＝関所を通るので検証/整形/readOnly/履歴はそのまま効く。
    _openInlineEditor() {
      const r = this.active.r, c = this.active.c, def = this.getColumnDef(c).editor;
      if (!def || !def.inline || this._inlineEd) return;
      const ed = typeof def === 'function' ? def() : def;
      if (!ed || typeof ed.open !== 'function') return;
      const grid = this;
      const ctx = {
        grid, r, c, key: grid._key(c), row: grid.data[r], src: grid._src ? grid._src[r] : null, inline: true, ...this._dateCtx(c),   // date 列は unit / fiscalStart（列が決める＝カレンダーが同じ細かさで開く）
        value: this.data[r][c],
        td: this.cellEl(r, c),
        input: this.editor,                                     // 打鍵/IME が入る共有 input（読み取り・listen 用）
        // 打たれた文字を「この列の保存値」に解釈する＝セルの確定と同じ読み方（col.parse があればそれ、無ければ型の組込）。
        // 解釈できなければ null（打ちかけ等）。エディタが独自パーサを持つと本体と食い違うので、必ずこれを使うこと。
        parseCell(val) { return grid._parseInput(r, c, val); },
        setValue(v) { grid.editor.value = grid._cellStr(v); },  // 候補で置き換える用（確定はしない）
        commit(v) { if (v != null) grid.editor.value = grid._cellStr(v); grid.commit(); grid.toNav(); grid.updateSelectionUI(); grid._afterPick(r, c, true); },
        cancel() { grid.setActive(r, c); },                     // 元値に戻して nav（Esc 相当）
        // inline 補助ポップアップ（<select> 等 focus を奪う要素を含む）を登録＝その中へフォーカスが移っても編集を閉じない。
        setPopup(el) { grid._inlineEl = el || null; },
      };
      this._inlineEd = ed; this._inlineCtx = ctx;
      try { ed.open(ctx); } catch (e) { TssGrid._cbError('editor.open', e); this._inlineEd = null; this._inlineCtx = null; }
    }
    _closeInlineEditor() {
      const ed = this._inlineEd;
      this._inlineEl = null;   // 登録された補助ポップアップ参照を解除
      if (!ed) return;
      this._inlineEd = null; this._inlineCtx = null;
      if (ed.close) { try { ed.close(); } catch (_) {} }
    }
    toNav() {
      this._closeInlineEditor();   // 編集終了の締めどころ（commit/Esc/blur/選択移動＝全経路がここを通る）
      this.mode = 'nav';
      if (!this.cursor && this._coarse) { this._edInput.disabled = true; this._edMulti.disabled = true; }   // 選べない表（タッチ）: ＜ ＞ で止まらない（編集に入る時に戻す）
      this.editor.className = (this.editor === this._edMulti) ? 'tg-editor tg-editor-multiline tg-navigating' : 'tg-editor tg-navigating';
      if (this.editor === this._edInput) this.editor.type = 'text';   // type は input 専用（textarea は readonly で throw する）
      this.editor.value = '';
      if (this.select) this.select.style.display = 'none';
      if (this._sortWait) this._sortWaitLater();
    }
    // 読み取り専用セルで「変えようとした」操作（打鍵・F2・ダブルクリック・チェックのトグル）を onReadOnly で知らせる。
    // 値は変わらない＝通知だけ。打鍵は beforeinput と compositionstart の両方から来るので同じセルの連続は1回に畳む。
    _roAttempt(r, c, value) {
      if (!this._has('readOnly') || !this.data[r]) return;   // 行が無い（0件）時は知らせない
      const now = Date.now(), last = this._roLast;
      if (last && last.r === r && last.c === c && now - last.t < 300) return;
      this._roLast = { r, c, t: now };
      this._emit('readOnly', { cells: [{ r, c, key: this._key(c), value: value != null ? value : this.data[r][c] }], source: 'edit' });
    }
    // クリックで開いた（openOnClick）編集で、まだ1文字も打っていない＝利用者には「セルを選んだだけ」
    // 開いたプルダウン（<select>・ポップアップ型のカスタムエディタ）で選ぶ前の貼り付け＝開く前の値のまま閉じて、表へ貼る
    // （nav の Ctrl+V と同じ＝何行でも・pasteAutoGrow も効く）。選ぶと即確定して閉じる型なので、開いている＝まだ選んでいない。
    _pasteOverPicker(e) {
      e.preventDefault(); e.stopPropagation();
      if (this.select && this.select.style.display !== 'none') this._cancelSelect();
      else if (this._customEditor && this._customCancel) this._customCancel();
      if (!this.copyPaste) return;
      const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      const g = text ? TssGrid.parseTSV(text) : sharedClip;
      if (g && g.length) this.pasteGrid(g);
    }
    // 開いた一覧（<select>・TssCombo 等の小窓）にフォーカスがある時の Ctrl+C / Ctrl+X: 一覧を閉じて、セルをコピー（切り取り）。
    // キーは表の入力欄に来ない（keydown の Ctrl+C 処理を通らない）ので、copy / cut イベントで受ける。書き込みはそのイベントの clipboardData へ。
    _copyOverPicker(e) {
      e.preventDefault(); e.stopPropagation();
      if (this.select && this.select.style.display !== 'none') this._cancelSelect();
      else if (this._customEditor && this._customCancel) this._customCancel();
      if (!this.copyPaste) return;
      this._clipEv = e;
      try { this.copy(e.type === 'cut'); } finally { this._clipEv = null; }
    }
    // 編集中か: セルに打っている途中・プルダウンや部品の小窓が開いている時に true。
    isEditing() { return this.mode === 'edit' || !!this._customEditor || !!(this.select && this.select.style.display !== 'none'); }
    // 打ちかけの値を確定して、開いている部品を閉じる（選ぶ前の小窓は値を変えずに閉じる）。編集中でなければ何もしない。確定・閉じたら true。
    // 表の外のボタン（保存など）を押した時に、打ちかけのセルを入れてから読む、などに。フォーカスは動かさない
    commitEdit() {
      if (!this.isEditing()) return false;
      this._commitActive();
      if (this.mode === 'edit') { this.toNav(); this.updateSelectionUI(); }
      return true;
    }
    // 打ちかけを捨てて、開いている部品を閉じる（Esc と同じ・値は変わらない）。編集中でなければ何もしない。閉じたら true。フォーカスは動かさない
    cancelEdit() {
      if (!this.isEditing()) return false;
      if (this._customEditor) { if (this._customCancel) this._customCancel(); }
      else if (this.select && this.select.style.display !== 'none') this._closeSelectQuiet();
      else {
        const r = this.active.r, c = this.active.c, v = this.data[r][c];
        this._emit('editEnd', { r, c, key: this._key(c), oldValue: v, newValue: v, canceled: true });
      }
      if (this.mode === 'edit') { this.toNav(); this.updateSelectionUI(); }
      return true;
    }
    _clickOpenUntouched(ed) { return this.mode === 'edit' && !!this._editByClick && ed === this.editor && this.editor.value === this._editOpenValue; }
    startEdit(value, caretEnd) {
      if (this._isReadOnly(this.active.r, this.active.c)) { this._roAttempt(this.active.r, this.active.c, value); return; }  // 読み取り専用は編集モードに入らない（知らせだけ）
      const starting = this.mode !== 'edit';
      if (this._edInput.disabled) { this._edInput.disabled = false; this._edMulti.disabled = false; }
      if (this._edInput.readOnly || this._edMulti.readOnly) { this._edInput.readOnly = false; this._edMulti.readOnly = false; }   // 読み取り専用・チェックのセルで付けた readonly（_syncNavKeyboard）を外す
      this._editByClick = false;   // クリックで開いた印（openOnClick の所で立て直す）。キー/F2 で始めた編集は立たない
      if (starting && !this._keepMarquee) this.clearCopyMarquee();   // 編集開始でコピー/カットのマーキー（点線）を消す（Excel 流）。クリックで開いた時は残す（_beginEdit の quiet）
      this.mode = 'edit';
      this.editor.className = (this.editor === this._edMulti) ? 'tg-editor tg-editor-multiline tg-editing' : 'tg-editor tg-editing';
      this.fillhandle.style.display = 'none';
      if (this.editor === this._edInput) this.editor.type = this._nativeInputType(this.active.c) || 'text';   // type は input 専用
      const _ml = this.getColumnDef(this.active.c).maxLength;   // 桁数(文字数)上限＝打鍵をブロック（貼付/投入は _coerceCell で切り詰め）
      if (typeof _ml === 'number' && _ml > 0) this.editor.maxLength = _ml; else this.editor.removeAttribute('maxlength');
      const _im = this.getColumnDef(this.active.c).inputMode;   // スマホのキーボードの種類（'numeric' で数字のキーボード）
      if (_im) this.editor.setAttribute('inputmode', _im); else this.editor.removeAttribute('inputmode');
      if (value != null) this.editor.value = value;
      if (value != null && !this._imeOn) this._filterEditorChars();   // 打ち始めの1文字・F2 で入れた値も allowChars で絞る（変換中は触らない＝確定で絞る）
      this.editor.focus();
      // setSelectionRange は text / textarea のみ（date/month/time/number input は例外を投げる）
      const _t = this.editor.type;
      if (caretEnd && (_t === 'text' || _t === 'textarea')) { const l = this.editor.value.length; this.editor.setSelectionRange(l, l); }
      if (this.editor === this._edMulti) this._growMultiEditor();   // multiline は編集開始時に内容ぶん伸ばす
      if (starting) this._openInlineEditor();   // inline エディタ列なら ed.open(ctx)（共有 input はそのまま＝打鍵/IME を維持）
      if (starting) this._emit('editStart', { r: this.active.r, c: this.active.c, key: this._key(this.active.c), value: this.editor.value });
    }
    _fireSelection() {
      if (!this._has('afterSelectionChange')) return;
      this._emit('afterSelectionChange', { range: this.getSelectedRange(), active: { ...this.active }, extent: { ...this.extent } });
    }
    // 選択変更の「前」フック。false を返すと選択を変えない（ナビゲーション/クリック/範囲拡張に効く）。
    _beforeSel(a, e) {
      if (!this._has('beforeSelectionChange')) return true;
      const range = { r0: Math.min(a.r, e.r), c0: Math.min(a.c, e.c), r1: Math.max(a.r, e.r), c1: Math.max(a.c, e.c) };
      return this._emit('beforeSelectionChange', { range, active: { ...a }, extent: { ...e } });
    }
    // ナビ用（ヘッダ/範囲選択）フォーカス: PC は共有 input にフォーカスして打鍵を拾う。
    // タッチ端末では input にフォーカスするとソフトキーボードが出てしまうので出さない（むしろ blur で閉じる）。
    // ※ セルのタップ編集（setActive / toEdit）は別経路で、スマホの文字入力に必要なのでここでは触らない。
    // タッチの選択ハンドルの ON/OFF・向き。true/未指定='both'（四辺）/ 'vertical'（天地だけ）/ 'horizontal'（左右だけ）/ false（出さない）。
    // 他ライブラリの癖などで書きがちな「本体が読まない名前」を警告（動作は変えない＝その指定は効かない）。
    // 例: rowHeight は本体に無い（正しくは defaultRowHeight）＝以前はサンプル自身がこれを書いていて黙って無視されていた。
    static _warnOptionNames(opts) {
      const alias = { rowHeight: 'defaultRowHeight', colWidth: 'defaultColWidth', columnWidth: 'defaultColWidth', readonly: 'readOnly',
        hiddenCols: 'hiddenColumns', frozenColumns: 'frozenCols', fixedColumnsLeft: 'frozenCols', fixedRowsTop: 'frozenRows', rowHeader: 'rowHeaders', colHeader: 'colHeaders' };
      Object.keys(opts || {}).forEach(k => {
        if (alias[k] && !(alias[k] in opts)) { try { console.warn('[TssGrid] オプション "' + k + '" は TssGrid にはありません（効きません）。"' + alias[k] + '" のことですか？'); } catch (_) {} }
      });
    }
    // columns[c].type の書き間違い（'numeric' 等）は黙って text 扱いになり気づけないので、コンソールに警告だけ出す（動作は変えない）。
    static _warnColumnTypes(columns) {
      const ok = TssGrid.CELL_TYPES;
      (columns || []).forEach((cfg, c) => {
        const t = cfg && cfg.type;
        if (cfg && cfg.unit != null && !(t === 'date' && ['day', 'month', 'year'].includes(cfg.unit))) { try { console.warn('[TssGrid] columns[' + c + '].unit="' + cfg.unit + '" は効きません（type:\'date\' の列で \'day\' / \'month\' / \'year\'）'); } catch (_) {} }
        if (cfg && cfg.fiscalStart != null && !((cfg.fiscalStart | 0) === cfg.fiscalStart && cfg.fiscalStart >= 1 && cfg.fiscalStart <= 12 && t === 'date' && (cfg.unit === 'month' || cfg.unit === 'year'))) { try { console.warn('[TssGrid] columns[' + c + '].fiscalStart は type:\'date\'・unit:\'month\' か \'year\' の列に 1〜12 の数で書きます（それ以外は 1＝暦の年として扱います）'); } catch (_) {} }
        if (t == null || t === '' || ok.includes(t)) return;
        const hint = { numeric: 'number', num: 'number', int: 'number', integer: 'number', select: 'dropdown', list: 'dropdown', bool: 'checkbox', boolean: 'checkbox', check: 'checkbox', datetime: 'date', string: 'text' }[String(t).toLowerCase()];
        try { console.warn('[TssGrid] columns[' + c + '].type="' + t + '" は未知の型のため text として扱います（使える型: ' + ok.join(' / ') + '）' + (hint ? '。もしかして "' + hint + '"？' : '')); } catch (_) {}
      });
    }
    static _normTouchSelect(v) { return v === false ? false : (v === 'vertical' || v === 'horizontal') ? v : 'both'; }
    // タッチでのドロップダウンの開き方: 'tap'＝タップ1回で開く（既定）／'secondTap'＝1回目は選択・同じセルの2回目で開く。列指定が優先。
    _touchDropdown(c) { const v = this.getColumnDef(c).touchDropdown; return v === 'secondTap' || v === 'tap' ? v : this.touchDropdown; }
    _touchPicker(c) { const v = this.getColumnDef(c).touchPicker; return v === 'native' || v === 'list' ? v : this.touchPicker; }
    setTouchSelect(v, edge) {
      this.touchSelect = TssGrid._normTouchSelect(v);
      if (edge !== undefined) this.touchSelectEdge = edge === 'hide' ? 'hide' : 'keep';
      if (this.handles) this._placeHandles();
    }
    _navFocus() { if (this._coarse) { try { this.editor.blur(); } catch (_) {} } else this.editor.focus(); }
    setActive(r, c) {
      if (typeof c === 'string') { const ci = this._resolveCol(c); if (ci < 0) return; c = ci; }   // 列は data キーでも可（getValue 等と同じ）
      const a ={ r: this.clampR(r), c: this._snapVisCol(this.clampC(c)) };   // 隠し列にはカーソルを置かない
      if (this._merges) { const an = this._anchorOf(a.r, a.c); a.r = an.r; a.c = an.c; }   // 結合内はアンカーへ
      if (!this._beforeSel(a, a)) return;
      this._headerSel = null;
      this.active = a; this.extent = { ...a };
      if (this.virtual) this._vEnsureVisible(a.r);   // 窓に入れてから placement（窓外なら activeTd=null になるため）
      // _noEditorFocus: 指でドロップダウンをタップした時は文字入力欄にフォーカスしない
      // （iOS は入力欄フォーカスでキーボード分ページを持ち上げ→select へ移ると戻す＝その揺れで一覧が閉じる/離れた位置に残る）
      this._syncEditorNav(); if (!this._noEditorFocus) this.editor.focus(); this.updateSelectionUI();
      if (!this.virtual) this._revealCell(this.activeTd());   // 仮想は _vEnsureVisible が可視化済み
      this._fireSelection();
    }
    // セルを見える所へ（キー移動の最小スクロール）。固定の部分（左＝行番号＋固定列・上＝見出し＋固定行）は sticky で上に重なるだけなので、
    // ブラウザは「その下も見えている」と考えて戻しきらない（固定の右隣の列へ ← で戻ると左が隠れたまま）。
    // 固定でないセルの scroll-margin（tssgrid.css）に、その時の固定の幅・高さを入れてから呼ぶ（列幅・行高・見出し高の変化にも付いていく）。
    _revealCell(td) {
      if (!td) return;
      this._syncPaneVars();
      td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    setExtent(r, c) {
      const e = { r: this.clampR(r), c: this.clampC(c) };
      if (!this._beforeSel(this.active, e)) return;
      this.extent = e;
      if (this.virtual) this._vEnsureVisible(e.r);
      this.updateSelectionUI();
      if (!this.virtual) this._revealCell(this.cellEl(this.extent.r, this.extent.c));
      this._fireSelection();
    }
    selectRect(r0, c0, r1, c1) {
      const a = { r: r0, c: c0 }, e = { r: r1, c: c1 };
      if (!this._beforeSel(a, e)) return;
      this._headerSel = null;
      this.active = a; this.extent = e;
      this._syncEditorNav(); this._navFocus(); this.updateSelectionUI();
      this._fireSelection();
    }
    focusAndSelect(sel) {
      this.active = { ...sel.active }; this.extent = { ...sel.extent };
      if (this._renderPaused) { this._pendingSel = sel; return; }   // バッチ描画中は選択を記録だけ→resume で1回反映
      if (this.virtual) this._vEnsureVisible(this.active.r);
      this._syncEditorNav(); this.editor.focus(); this.updateSelectionUI();
      if (!this.virtual) this._revealCell(this.activeTd());
      this._fireSelection();
    }

    // ---- 行 / 列 / 全体 の選択（ヘッダクリック） ----
    selectColumn(c) { c = this.clampC(this._resolveCol(c)); this._colAnchor = c; this.selectRect(0, c, this.ROWS - 1, c); this._headerSel = 'col'; this._selCols = new Set([c]); this.updateSelectionUI(); }
    selectRow(r) { r = this.clampR(r); this._rowAnchor = r; this.selectRect(r, 0, r, this.COLS - 1); this._headerSel = 'row'; this._selRows = new Set([r]); this.updateSelectionUI(); }
    selectAll() { this._colAnchor = 0; this._rowAnchor = 0; this.selectRect(0, 0, this.ROWS - 1, this.COLS - 1); this._headerSel = 'all'; this.updateSelectionUI(); }
    _extendCol(c) { const a = { r: 0, c: this._colAnchor }, e = { r: this.ROWS - 1, c: this.clampC(c) }; if (!this._beforeSel(a, e)) return; this._headerSel = 'col'; this.active = a; this.extent = e;
      this._selCols = new Set(); for (let x = Math.min(this._colAnchor, a.c, e.c), hi = Math.max(this._colAnchor, e.c); x <= hi; x++) this._selCols.add(x);
      this._syncEditorNav(); this.updateSelectionUI(); this._fireSelection(); }
    // Ctrl+ヘッダクリック: 列を飛び飛びに足す/外す。列モード外から入ると新規集合。
    _colSel(a, e) { if (!this._beforeSel(a, e)) return false; this._headerSel = 'col'; this.active = a; this.extent = e; this._syncEditorNav(); this.updateSelectionUI(); this._fireSelection(); return true; }
    _toggleCol(c) {
      c = this.clampC(c);
      if (this._headerSel !== 'col') this._selCols = new Set();
      const removed = this._selCols.has(c);
      if (removed) this._selCols.delete(c); else this._selCols.add(c);
      this._colAnchor = c;
      if (this._selCols.size === 0) { this.setActive(0, c); return; }   // 全部外れた＝列選択解除（アクティブだけ残す）
      const ac = removed ? Math.max.apply(null, [...this._selCols]) : c;   // アクティブは必ず集合内の列（外した列を指さない）
      this._colSel({ r: 0, c: ac }, { r: this.ROWS - 1, c: ac });
    }
    _addColRange(c) {   // Ctrl+Shift+ヘッダクリック: アンカー〜cの範囲を集合に追加
      c = this.clampC(c);
      if (this._headerSel !== 'col') this._selCols = new Set([this._colAnchor]);
      for (let x = Math.min(this._colAnchor, c), hi = Math.max(this._colAnchor, c); x <= hi; x++) this._selCols.add(x);
      this._colSel({ r: 0, c }, { r: this.ROWS - 1, c });
    }
    // 選択中の列インデックス（飛び飛び対応・昇順）。列選択モードでなければ空配列。
    getSelectedColumns() { return this._headerSel === 'col' ? [...this._selCols].sort((a, b) => a - b) : []; }
    _extendRow(r) { const a = { r: this._rowAnchor, c: 0 }, e = { r: this.clampR(r), c: this.COLS - 1 }; if (!this._beforeSel(a, e)) return; this._headerSel = 'row'; this.active = a; this.extent = e;
      this._selRows = new Set(); for (let x = Math.min(this._rowAnchor, a.r, e.r), hi = Math.max(this._rowAnchor, e.r); x <= hi; x++) this._selRows.add(x);
      this._syncEditorNav(); this.updateSelectionUI(); this._fireSelection(); }
    // Ctrl+行ヘッダクリック: 行を飛び飛びに足す/外す（列と対称）。
    _rowSel(a, e) { if (!this._beforeSel(a, e)) return false; this._headerSel = 'row'; this.active = a; this.extent = e; this._syncEditorNav(); this.updateSelectionUI(); this._fireSelection(); return true; }
    _toggleRow(r) {
      r = this.clampR(r);
      if (this._headerSel !== 'row') this._selRows = new Set();
      const removed = this._selRows.has(r);
      if (removed) this._selRows.delete(r); else this._selRows.add(r);
      this._rowAnchor = r;
      if (this._selRows.size === 0) { this.setActive(r, 0); return; }
      const ar = removed ? Math.max.apply(null, [...this._selRows]) : r;   // アクティブは必ず集合内の行
      this._rowSel({ r: ar, c: 0 }, { r: ar, c: this.COLS - 1 });
    }
    _addRowRange(r) {   // Ctrl+Shift+行ヘッダクリック: アンカー〜rの範囲を集合に追加
      r = this.clampR(r);
      if (this._headerSel !== 'row') this._selRows = new Set([this._rowAnchor]);
      for (let x = Math.min(this._rowAnchor, r), hi = Math.max(this._rowAnchor, r); x <= hi; x++) this._selRows.add(x);
      this._rowSel({ r, c: 0 }, { r, c: this.COLS - 1 });
    }
    // 選択中の行インデックス（飛び飛び対応・昇順）。行選択モードでなければ空配列。
    getSelectedRows() { return this._headerSel === 'row' ? [...this._selRows].sort((a, b) => a - b) : []; }
    // ---- 列幅 / 行高 のリサイズ ----
    setColumnWidth(c, w) {
      if (typeof c !== 'number') { c = this._resolveCol(c); if (c < 0) return; }
      w = Math.min(this._colMax(c), Math.max(this._colMin(c), Math.round(w))); this.colW[c] = w;   // 列の minWidth / maxWidth（ドラッグ・自動調整でも効く）
      const col = this.table.querySelector('colgroup col[data-c="' + c + '"]');
      if (col) col.style.width = w + 'px';
      this._applyTableWidth();   // 合計幅も更新（圧縮防止）
      this._applyStretch();      // ストレッチ時は余白を再配分
      this._applyFrozen();       // 固定列の left オフセットも更新
      this._applyFrozenRows();   // 固定行の top オフセットも更新
      this._reflow();
    }
    // ---- 列幅オートフィット ----
    _measureText(text, font) {
      if (this._mctx === undefined) { const cv = document.createElement('canvas'); this._mctx = cv.getContext ? cv.getContext('2d') : null; }
      if (!this._mctx) { const m = /(\d+)px/.exec(font); return String(text).length * (m ? +m[1] : 13) * 0.6; }  // canvas 非対応(jsdom等)は概算
      this._mctx.font = font;
      return this._mctx.measureText(String(text)).width;
    }
    _colFont(bold) {
      const el = this.table.querySelector(bold ? 'thead th' : 'tbody td') || this.table;
      const view = this.table.ownerDocument.defaultView || window, cs = view.getComputedStyle(el);
      return (bold ? '600 ' : (cs.fontWeight || '400') + ' ') + (cs.fontSize || '13px') + ' ' + (cs.fontFamily || 'sans-serif');
    }
    // 列 c を内容に合わせて自動幅調整（min/max でクランプ）。checkbox は最小固定。
    autoSizeColumn(c) {
      if (this._isHidden(c) || this.getColumnDef(c).resizable === false) return;
      const cellFont = this._colFont(false), hdrFont = this._colFont(true);
      let max = (this.colHeaders && this.getColumnType(c) !== 'checkbox') ? this._measureText(this.headers[c] || '', hdrFont) : 0;
      if (this.getColumnType(c) !== 'checkbox') {
        for (let r = 0; r < this.ROWS; r++) {
          const v = this._displayValue(r, c);
          if (v) max = Math.max(max, this._measureText(v, cellFont));
        }
      }
      let extra = 14;   // padding 6+6 + slack 2
      if (this.getColumnType(c) === 'dropdown') extra += 14;   // ▾ キャレット
      const w = this.getColumnType(c) === 'checkbox' ? this.minColW : Math.max(this.minColW, Math.ceil(max + extra));
      const cap = this.autoColumnSizeMax || (typeof this.autoColumnSize === 'number' ? this.autoColumnSize : 0);
      this.setColumnWidth(c, cap ? Math.min(w, cap) : w);
    }
    autoSizeAllColumns() { for (let c = 0; c < this.COLS; c++) if (!this._isHidden(c)) this.autoSizeColumn(c); }
    setRowHeight(r, h) {
      h = Math.max(this.minRowH, Math.round(h)); this.rowH[r] = h; this._vTopsK = null;
      const tr = this.table.querySelector('tbody tr[data-r="' + r + '"]');
      if (tr) tr.style.height = h + 'px';
      else if (this.virtual && this._vRendered) this._renderWindow(this._vWindow(), true);   // 窓の外の行（API）: 上下の余白の高さを作り直す
      this._reflow();
    }
    _startColResize(e) {
      e.preventDefault(); e.stopPropagation();
      const th = e.target.closest('th[data-c]'); if (!th) return;
      const c = +th.dataset.c;
      const wr = this.wrap.getBoundingClientRect(), tr = th.getBoundingClientRect();
      const edge = tr.left - wr.left + this.wrap.scrollLeft;   // 列の左端（content 座標）
      this.resizing = { type: 'col', c, start: e.clientX, base: this._colWidth(c), edge };
      if (this.resizeMode !== 'live') this._showGuide('col', edge + this._colWidth(c));
    }
    _startRowResize(e) {
      e.preventDefault(); e.stopPropagation();
      const th = e.target.closest('th[data-r]'); if (!th) return;
      const r = +th.dataset.r;
      const wr = this.wrap.getBoundingClientRect(), tr = th.getBoundingClientRect();
      const edge = tr.top - wr.top + this.wrap.scrollTop;      // 行の上端（content 座標）
      this.resizing = { type: 'row', r, start: e.clientY, base: this._rowHeight(r), edge };
      if (this.resizeMode !== 'live') this._showGuide('row', edge + this._rowHeight(r));
    }
    // リサイズ中のポインタ移動（マウス mousemove / タッチ touchmove 共通）。
    _resizeMoveAt(clientX, clientY) {
      const rz = this.resizing; if (!rz) return;
      if (rz.type === 'col') {
        rz.size = Math.max(this.minColW, rz.base + (clientX - rz.start));
        if (this.resizeMode === 'live') this.setColumnWidth(rz.c, rz.size);
        else this._showGuide('col', rz.edge + rz.size);
      } else {
        rz.size = Math.max(this.minRowH, rz.base + (clientY - rz.start));
        if (this.resizeMode === 'live') this.setRowHeight(rz.r, rz.size);
        else this._showGuide('row', rz.edge + rz.size);
      }
    }
    // リサイズ確定（マウス mouseup / タッチ touchend 共通）。live でない時は離した寸法で確定。
    _resizeEnd() {
      const rz = this.resizing; if (!rz) return;
      this.resizing = null; this.resizeGuide.style.display = 'none';
      if (this.resizeMode !== 'live' && rz.size != null) {
        if (rz.type === 'col') this.setColumnWidth(rz.c, rz.size); else this.setRowHeight(rz.r, rz.size);
      }
      this._reflow();
    }
    // ---- 行のドラッグ移動（つまみ） ----
    _startRowMove(e) {
      e.preventDefault(); e.stopPropagation();
      const th = e.target.closest('th[data-r]'); if (!th) return;
      if (this.mode === 'edit') this._commitActive();
      const from = +th.dataset.r, sel = this.getSelectedRange();
      let r0 = from, r1 = from;
      if (sel.r1 > sel.r0 && from >= sel.r0 && from <= sel.r1) { r0 = sel.r0; r1 = sel.r1; }  // 範囲選択内を掴んだら範囲ごと
      this.rowMove = { r0, r1, to: from };
      if (typeof document !== 'undefined') document.body.style.cursor = 'grabbing';
    }
    // 行移動中のポインタ移動（マウス mousemove / タッチ touchmove 共通）。ドロップ先ガイドを更新。
    _rowMoveAt(clientX, clientY) {
      const rm = this.rowMove; if (!rm) return;
      const el = document.elementFromPoint(clientX, clientY);
      const tr = el && el.closest ? el.closest('tr[data-r]') : null;
      let to = rm.to;
      if (tr) { const r = +tr.dataset.r, b = tr.getBoundingClientRect(); to = (clientY > b.top + b.height / 2) ? r + 1 : r; }
      rm.to = to;
      if (to >= rm.r0 && to <= rm.r1 + 1) this.resizeGuide.style.display = 'none';   // 自分の中＝移動無し
      else this._showRowDropLine(to);
    }
    // 行移動の確定（マウス mouseup / タッチ touchend 共通）。
    _rowMoveEnd() {
      const rm = this.rowMove; if (!rm) return;
      this.rowMove = null;
      if (typeof document !== 'undefined') document.body.style.cursor = '';
      this.resizeGuide.style.display = 'none';
      this.moveRows(rm.r0, rm.r1, rm.to);
    }
    // ドロップ位置（行 to の上端）にガイド線を出す。to===ROWS は最下端。
    _showRowDropLine(to) {
      let pos;
      if (to >= this.ROWS) pos = this.table.offsetHeight;
      else {
        const tr = this.table.querySelector('tr[data-r="' + to + '"]');
        const wr = this.wrap.getBoundingClientRect(), b = tr.getBoundingClientRect();
        pos = b.top - wr.top + this.wrap.scrollTop;
      }
      this._showGuide('row', pos);
    }
    // 1行を to（0..ROWS の「挿入境界」）へ移動。moveRows の単一版。
    moveRow(from, to) { this.moveRows(from, from, to); }
    // 連続する複数行 [r0..r1] を to（0..ROWS の挿入境界）へまとめて移動。data/状態は _applyRowOrder が追従。
    // Undo/Redo 対応: 適用した順列の「逆順列」を履歴に積む（行移動は意図的な編集なので戻せる）。
    moveRows(r0, r1, to) {
      if (this._hasVMerge() || this._allRows) return;   // 縦結合中／フィルタ中は行移動禁止（v1）。
      r0 = Math.max(0, r0 | 0); r1 = Math.min(this.ROWS - 1, r1 | 0);   // 横結合は _applyRowOrder が座標追従
      if (r1 < r0) return;
      if (to >= r0 && to <= r1 + 1) return;                // ブロック内/直後＝何もしない
      if (this.mode === 'edit') this._commitActive();
      const block = [], rest = [];
      for (let r = 0; r < this.ROWS; r++) (r >= r0 && r <= r1 ? block : rest).push(r);
      const ins = rest.filter(r => r < to).length;         // to より前に残る行数＝挿入位置
      const order = rest.slice(); order.splice(ins, 0, ...block);            // 適用順列 order[newRow]=oldRow
      const grid = this, n = block.length, selBefore = this._selRef(), rowsBefore = this.data.slice();
      const fire = (from, to, source) => { grid._emit('rowMove', Object.assign({ from, to, count: n }, source ? { source } : null)); grid._dataChanged(source || 'moveRows'); };
      grid._applyRowOrder(order); grid.selectRect(ins, 0, ins + n - 1, grid.COLS - 1);
      const rowsAfter = this.data.slice(), first = rowsAfter[ins];   // 前後の並びは行そのもので覚える
      this.history.push({
        label: this.name,
        apply() { grid._reorderTo(rowsAfter); const i = Math.max(0, grid.data.indexOf(first)); grid.selectRect(i, 0, Math.min(grid.ROWS - 1, i + n - 1), grid.COLS - 1); fire(r0, ins, 'redo'); },   // redo
        revert() { grid._reorderTo(rowsBefore); grid.focusAndSelect(grid._selAt(selBefore)); fire(ins, r0, 'undo'); }, // undo（戻した移動も知らせる＝合計/累計/並び順の保存が追従）
      });
      fire(r0, ins);
    }
    // リサイズのプレビュー線（content 座標で配置）
    _showGuide(type, pos) {
      const g = this.resizeGuide;
      if (type === 'col') { g.style.left = pos + 'px'; g.style.top = '0px'; g.style.width = '2px'; g.style.height = this.table.offsetHeight + 'px'; }
      else { g.style.top = pos + 'px'; g.style.left = '0px'; g.style.height = '2px'; g.style.width = this.table.offsetWidth + 'px'; }
      g.style.display = 'block';
    }

    _onHeaderMouseDown(e, th) {
      // ヘッダの全選択チェックボックス: 列選択ではなく全 ON/OFF トグル
      if (e.target.classList && e.target.classList.contains('tg-header-checkbox')) { e.preventDefault(); if (th.dataset.c != null) this._toggleColumnAll(+th.dataset.c); return; }
      e.preventDefault();
      if (this.mode === 'edit') this._commitActive();
      if (th.dataset.c0 != null) {                      // ネストヘッダのグループ → 範囲列を選択
        const c0 = +th.dataset.c0, c1 = Math.min(this.COLS - 1, +th.dataset.c1);
        this.selectRect(0, c0, this.ROWS - 1, c1); this._colAnchor = c0; this._navFocus(); this.headerDrag = 'col';
        return;
      }
      if (th.dataset.c != null) {                       // 列ヘッダ
        const c = +th.dataset.c;
        if (!this._emit('beforeHeaderClick', { c, key: this._key(c), event: e })) { this._navFocus(); return; }   // 外部ソートUI等
        const ctrl = (e.ctrlKey || e.metaKey) && this.disjointSelect;   // disjointSelect:false なら Ctrl は単一選択に落ちる
        if (ctrl && e.shiftKey) this._addColRange(c);   // Ctrl+Shift=範囲を集合に追加
        else if (ctrl) this._toggleCol(c);              // Ctrl=飛び飛びトグル
        else if (e.shiftKey) this._extendCol(c);        // Shift=連続範囲
        else this.selectColumn(c);                          // 素=単一
        this._navFocus(); this.headerDrag = ctrl ? null : 'col';   // Ctrl中はドラッグ範囲選択を無効（飛び飛びを壊さない）
      } else if (th.dataset.r != null) {                // 行ヘッダ
        const r = +th.dataset.r, ctrl = (e.ctrlKey || e.metaKey) && this.disjointSelect;   // disjointSelect:false なら単一選択に落ちる
        if (ctrl && e.shiftKey) this._addRowRange(r);   // Ctrl+Shift=範囲を集合に追加
        else if (ctrl) this._toggleRow(r);              // Ctrl=飛び飛びトグル
        else if (e.shiftKey) this._extendRow(r);        // Shift=連続範囲
        else this.selectRow(r);                          // 素=単一
        this._navFocus();
        // 'header'モード: 行ヘッダーセル全体が移動ハンドル＝行を選択した上で移動を armする（クリック=選択のまま／ドラッグで移動）。縦結合/フィルタ中・Ctrl中は不可。
        if (this.rowReorderWhole && !e.shiftKey && !ctrl && !this._hasVMerge() && !this._allRows) this._startRowMove(e);
        else this.headerDrag = ctrl ? null : 'row';   // 通常: ドラッグで複数行選択（Ctrl中は無効＝飛び飛びを壊さない）
      } else {                                          // 左上の角 → 全選択
        this.selectAll(); this._navFocus();
      }
    }

    // ---- 変更 → コマンド化して history に積む ----
    snapSel() { return { active: { ...this.active }, extent: { ...this.extent } }; }
    // ---- Undo の覚え: 行は「何行目」でなく行そのもの（行の配列）で覚える ----
    // 並べ替え・絞り込み・appendRows（履歴の外）で何行目が変わっても、Undo / Redo は同じ行に当たる。履歴を消さずに済む。
    // カーソルと選択の端: 行そのもの＋見つからない時の何行目
    _selRef(sel) { const s = sel || this.snapSel(); return { a: this.data[s.active.r] || null, ac: s.active.c, ar: s.active.r, e: this.data[s.extent.r] || null, ec: s.extent.c, er: s.extent.r }; }
    _selAt(s) {
      const at = (ref, fb) => { const i = ref ? this.data.indexOf(ref) : -1; return i >= 0 ? i : Math.max(0, Math.min(fb, this.ROWS - 1)); };
      return { active: { r: at(s.a, s.ar), c: s.ac }, extent: { r: at(s.e, s.er), c: s.ec } };
    }
    // 並びを refs の順にする（並べ替え・行の移動の Undo / Redo）。refs に無い行（その後に appendRows で届いた行）は今の場所のまま、
    // refs の行だけを、その行たちが今いる場所の中で並べ替える＝Undo して Redo すると元どおり。絞り込み中は全部の行で
    _reorderTo(refs) {
      const M = this._allRows || this.data, pos = new Map(M.map((r, i) => [r, i]));
      const seq = refs.filter(r => pos.has(r)), want = new Set(seq), order = M.map((_, i) => i);
      let k = 0; for (let i = 0; i < M.length; i++) if (want.has(M[i])) order[i] = pos.get(seq[k++]);
      if (this._allRows) this._applyMasterOrder(order); else this._applyRowOrder(order);
    }
    // 行を外す（見えている行・全部の行の両方から）。戻す手がかり（全部の行の中ですぐ後ろにあった行・高さ・元のレコード）を返す
    _takeRows(refs) {
      const M = this._allRows || this.data, set = new Set(refs), mpos = new Map(M.map((r, i) => [r, i]));
      const keep = { rows: refs.filter(r => mpos.has(r)).sort((a, b) => mpos.get(a) - mpos.get(b)), next: new Map(), h: new Map(), src: new Map(), hidden: new Set() };
      if (this._allRows) { const vis = new Set(this.data); for (const row of keep.rows) if (!vis.has(row)) keep.hidden.add(row); }   // 絞り込みで隠れていた行（戻す時も隠れたまま）
      for (const row of keep.rows) { const i = mpos.get(row); keep.next.set(row, i + 1 < M.length ? M[i + 1] : null); if (this._allSrc) keep.src.set(row, this._allSrc[i]); }
      const d = [], h = [], sr = this._src ? [] : null;
      this.data.forEach((row, i) => { if (set.has(row)) { keep.h.set(row, this.rowH[i]); if (this._src && !keep.src.has(row)) keep.src.set(row, this._src[i]); } else { d.push(row); h.push(this.rowH[i]); if (sr) sr.push(this._src[i]); } });
      this.data = d; this.rowH = h; if (sr) this._src = sr; this.ROWS = d.length;
      if (this._allRows) { const m = [], ms = this._allSrc ? [] : null; this._allRows.forEach((row, i) => { if (!set.has(row)) { m.push(row); if (ms) ms.push(this._allSrc[i]); } }); this._allRows = m; if (ms) this._allSrc = ms; }
      return keep;
    }
    // _takeRows で外した行を元の場所（すぐ後ろにあった行の手前）へ戻す。外した時に見えていた行は見える・隠れていた行は隠れたまま
    _putRows(keep) {
      const back = new Set(keep.rows), before = new Map();   // すぐ後ろにあった行 → その手前に入れる行（元の順）
      for (const row of keep.rows) { let a = keep.next.get(row); while (a && back.has(a)) a = keep.next.get(a); (before.get(a) || before.set(a, []).get(a)).push(row); }
      const M = this._allRows || this.data, out = [], seen = new Set(M);
      for (const row of M) { const b = before.get(row); if (b) out.push(...b); out.push(row); }
      for (const [a, b] of before) if (a === null || !seen.has(a)) out.push(...b);   // 後ろの行が無い・もう無い＝最後
      const srcOf = new Map(), hOf = new Map();
      if (this._allRows) { if (this._allSrc) this._allRows.forEach((row, i) => srcOf.set(row, this._allSrc[i])); }
      else if (this._src) this.data.forEach((row, i) => srcOf.set(row, this._src[i]));
      this.data.forEach((row, i) => hOf.set(row, this.rowH[i]));
      for (const row of keep.rows) { if (!srcOf.has(row)) srcOf.set(row, keep.src.get(row) || {}); hOf.set(row, keep.h.get(row)); if (this._meta && !this._meta.has(row)) this._meta.set(row, { a: new Map(), ro: new Set(), h: undefined }); }
      const src = (row) => srcOf.get(row) || {};
      if (this._allRows) {
        const vis = new Set(this.data); for (const row of keep.rows) if (!keep.hidden.has(row)) vis.add(row);
        this._allRows = out; if (this._allSrc) this._allSrc = out.map(src);
        this.data = out.filter(row => vis.has(row));
      } else this.data = out;
      this.rowH = this.data.map(row => hOf.get(row)); if (this._src) this._src = this.data.map(src);
      this.ROWS = this.data.length;
    }
    setCell(r, c, val, changes) {
      if (this.data[r] === TssGrid.PENDING) return;   // 遅延ロードの読み込み中の行は書けない（「未取得のセルは編集不可」。setValue / setCells で例外になっていた）
      if (this.data[r][c] === val) return;
      if (this._phRow === this.data[r]) this._phRow = null;   // 仮の空の行に書いた＝本物の行になった
      if (this._spareRows) this._spareRows.delete(this.data[r]);   // 入力用の空行に打った＝利用者の行になった（動かさない）
      changes.push({ r, c, old: this.data[r][c], neu: val });
      if (this._extErr) this._dropExtErr(r, c);   // 値が変わったセルは外から付けた誤りを外す（打ち直した＝直したはず）
      if (this._tc) this._tcTouch(this.data[r]);   // 変更の追跡: この行を初めて変える直前に元の値を控える（変えた行の分だけ）
      this.data[r][c] = val; this._renderCell(r, c);
      // radio 列: 入れたらほかの行を外す（クリック・Space・貼り付け・フィル・setValue の全部がここを通る＝貼り付けで複数入れたら最後の行が残る）
      if (this.getColumnDef(c).radio && this.getColumnType(c) === 'checkbox' && this._isCheckedVal(c, val)) this._radioExclusive(r, c, changes);
    }
    _applyCells(changes, key, source) {
      // 大量（大きな貼り付けの Undo 等）は1セルずつ描かず、最後に表を1回描く（1セルずつ＝1万行×10列で100秒超かかっていた）
      const big = !this._renderPaused && changes.length >= 200 && changes.length * 10 >= this.ROWS;
      if (big) this._renderPaused = true;
      // 行そのもの（ch.row）で覚えた変更は、その行の今の何行目へ。絞り込みで隠れている行は見えるようにしてから戻す
      // （何が戻ったか見える・ふつうの変更と同じ一覧で知らせる＝変更の一覧で動くプラグイン〔ふりがな・共有・式〕にも届く）
      let revealed = false;
      if (this._allRows && changes.some(ch => ch.row)) {
        const vis = new Set(this.data), all = new Set(this._allRows), back = [];
        for (const ch of changes) if (ch.row && !vis.has(ch.row) && all.has(ch.row) && !back.includes(ch.row)) back.push(ch.row);
        if (back.length) { this._revealRows(back); revealed = true; }
      }
      const pos = changes.some(ch => ch.row) ? new Map(this.data.map((row, i) => [row, i])) : null, shown = [];
      let hidden = false;   // もう全部の行に無い行（値だけ書く）
      try {
        for (const ch of changes) {
          if (ch.row) { const i = pos.get(ch.row); if (i === undefined) { if (this._tc) this._tcTouch(ch.row); ch.row[ch.c] = ch[key]; hidden = true; continue; } ch.r = i; }
          if (this._tc) this._tcTouch(this.data[ch.r]); this.data[ch.r][ch.c] = ch[key]; this._renderCell(ch.r, ch.c); shown.push(ch);
        }
      }
      finally { if (big) { this._renderPaused = false; this._renderDirty = false; this.buildTable(); } }
      this._syncHeaderCheckboxes();   // undo/redo でもヘッダ全選択を同期
      this.renderDump();
      if (source) {
        const fromKey = key === 'neu' ? 'old' : 'neu';
        const pub = shown.map(ch => ({ r: ch.r, c: ch.c, key: this._key(ch.c), oldValue: ch[fromKey], newValue: ch[key] }));
        if (this._has('afterChange') && pub.length) this._emit('afterChange', { changes: pub, source });
        this._dataChanged(source, hidden ? null : pub);   // 隠れている行も変わった＝一覧を付けない（全部を見直す）
      }
      if (revealed && this._allRows) this._emit('filter', { count: this.ROWS, total: this._allRows.length });   // 見える行が増えた＝件数（○件中△件）も知らせる
    }
    // 変更の1件（公開の形）: { r, c, key, oldValue, newValue }。source は info の側に1つ
    _pubChanges(changes) { return changes.map(ch => ({ r: ch.r, c: ch.c, key: this._key(ch.c), oldValue: ch.old, newValue: ch.neu })); }
    // 値が変わった（どの経路でも）＝onDataChange。reason は変更の出どころ（'edit' / 'paste' / … / 'setData' / 'sort' / 'insertRow' 等）
    // changes: セルの値が変わった時だけ（変わったセルの一覧＝onAfterChange と同じ形）。無い時は行の並び・数・全体が変わった＝全部を見直す
    _dataChanged(reason, changes) { if (this._has('dataChange')) this._emit('dataChange', changes ? { reason, changes: changes.map(ch => ({ ...ch })) } : { reason }); }
    pushCmd(changes, selBefore, selAfter, source, force) {
      if (!changes.length) return;
      // 読み取り専用: 変更不可セルは invalidMode を問わず常に old へ巻き戻し、履歴にも積まない。
      // force=true（setValue の計算列書き込み等）は貫通させる＝ユーザー編集だけ守る。
      if (this._hasReadOnly() && !force) {
        const blocked = [];
        for (let i = changes.length - 1; i >= 0; i--) {
          const ch = changes[i];
          if (this._isReadOnly(ch.r, ch.c)) {
            blocked.push({ r: ch.r, c: ch.c, key: this._key(ch.c), value: ch.neu });
            this.data[ch.r][ch.c] = ch.old; this._renderCell(ch.r, ch.c);
            changes.splice(i, 1);
          }
        }
        if (blocked.length) this._emit('readOnly', { cells: blocked.reverse(), source });
        if (!changes.length) { this.renderDump(); this.focusAndSelect(selBefore); return; }
      }
      // 列ルール（型強制 / バリデータ）: onBeforeChange より前に効かせる。値は適用済みなので巻き戻す。
      if (this._hasColRules()) {
        const rejections = [];
        for (const ch of changes) {
          const res = this._coerceCell(ch.r, ch.c, ch.neu);
          if (!res.ok) {
            rejections.push({ r: ch.r, c: ch.c, key: this._key(ch.c), value: ch.neu, code: res.code || null, level: res.level || 'error', message: res.message });
            // 'keep': 入力値を残してセルを赤く（_renderCell が判定）。'revert': 元の値へ巻き戻す。
            if (!this._marksInvalid) { ch.neu = ch.old; this.data[ch.r][ch.c] = ch.old; }
            this._renderCell(ch.r, ch.c);
          } else if (res.value !== ch.neu) {
            ch.neu = res.value; this.data[ch.r][ch.c] = res.value; this._renderCell(ch.r, ch.c);
          }
        }
        for (let i = changes.length - 1; i >= 0; i--) if (changes[i].neu === changes[i].old) changes.splice(i, 1);
        if (rejections.length) this._emit('invalid', { rejections, source });
        if (rejections.length) this._flashInvalid(rejections);   // 不正で巻き戻した／赤くしたセルを短く点滅して「知らせる」
        if (!changes.length) { this.renderDump(); this.focusAndSelect(selBefore); return; }
      }
      // onBeforeChange: 検証 / 整形 / 取消。値は既に適用済みなので、取消は old へ巻き戻す。
      if (this._has('beforeChange')) {
        const pub = this._pubChanges(changes);
        if (!this._emit('beforeChange', { changes: pub, source })) {   // 全取消 → data/DOM を old へ戻す
          for (const ch of changes) { this.data[ch.r][ch.c] = ch.old; this._renderCell(ch.r, ch.c); }
          this.renderDump(); this.focusAndSelect(selBefore); return;
        }
        // 整形: info.changes[i].newValue を書き換えた物を反映（配列を返す形はなくした＝_emit が知らせる）
        for (let i = 0; i < changes.length; i++) {
          const nv = (pub[i] && 'newValue' in pub[i]) ? pub[i].newValue : changes[i].neu;
          if (nv !== changes[i].neu) { changes[i].neu = nv; this.data[changes[i].r][changes[i].c] = nv; this._renderCell(changes[i].r, changes[i].c); }
        }
        for (let i = changes.length - 1; i >= 0; i--) if (changes[i].neu === changes[i].old) changes.splice(i, 1); // 整形で無変更化したものは除外
        if (!changes.length) { this.focusAndSelect(selBefore); return; }
      }
      this.renderDump();
      const grid = this;
      // minSpareRows: この編集で末尾スペア行が自動追加された分を、履歴コマンドに畳み込む
      // （undo で編集値と一緒に追加行も外す／redo で戻す）＝「自動行追加が undo で消えない」不具合の解消。
      for (const ch of changes) ch.row = this.data[ch.r];   // Undo は行そのものに当てる（何行目は変わることがある）
      const selB = this._selRef(selBefore), selA = this._selRef(selAfter);
      const spareAdded = this._ensureSpare();
      let spareKept = null;
      this.history.push({
        label: this.name,
        apply() { grid._applyCells(changes, 'neu', 'redo'); grid._addSpareRows(spareAdded, spareKept); grid.focusAndSelect(grid._selAt(selA)); },
        revert() { grid._applyCells(changes, 'old', 'undo'); spareKept = grid._removeSpareRows(spareAdded); grid.focusAndSelect(grid._selAt(selB)); },
      });
      const pub = (this._has('afterChange') || this._has('dataChange')) ? this._pubChanges(changes) : null;
      if (this._has('afterChange')) this._emit('afterChange', { changes: pub, source });
      this._syncHeaderCheckboxes();   // ヘッダ全選択チェックの見た目を同期
      this._dataChanged(source, pub);
    }
    // 不正で巻き戻した（または赤くした）セルを短く点滅して利用者に知らせる。確定後のレンダ確定を待って付与。
    _flashInvalid(cells) {
      if (this.flashInvalid === false || !cells || !cells.length) return;
      const grid = this;
      setTimeout(function () {
        cells.forEach(function (rc) {
          const td = grid.cellEl(rc.r, rc.c);
          if (!td) return;
          td.classList.remove('tg-reject'); void td.offsetWidth;   // 連続でも毎回アニメを再発火
          td.classList.add('tg-reject');
          setTimeout(function () { try { td.classList.remove('tg-reject'); } catch (e) {} }, 550);
        });
      }, 0);
    }
    commit() {
      const wasEditing = this.mode === 'edit';
      const r = this.active.r, c = this.active.c, oldValue = this.data[r][c];
      const before = this.snapSel(), changes = [];
      this.setCell(r, c, this.editor.value, changes);
      this.pushCmd(changes, before, this.snapSel(), 'edit');
      if (wasEditing) this._emit('editEnd', { r, c, key: this._key(c), oldValue, newValue: this.data[r][c], canceled: false });
    }
    clearRange() {
      const before = this.snapSel(), changes = [];
      const djCol = this._headerSel === 'col' && this._selCols && this._selCols.size > 1;
      const djRow = this._headerSel === 'row' && this._selRows && this._selRows.size > 1;
      if (djCol) { for (const c of this._selCols) for (let r = 0; r < this.ROWS; r++) this.setCell(r, c, '', changes); }          // 飛び飛び列の内容クリア
      else if (djRow) { for (const r of this._selRows) for (let c = 0; c < this.COLS; c++) this.setCell(r, c, '', changes); }    // 飛び飛び行の内容クリア
      else { const { r0, r1, c0, c1 } = this.getSelectedRange(); for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.setCell(r, c, '', changes); }
      this.pushCmd(changes, before, this.snapSel(), 'delete');
    }
    // フォーマット文字列 or 関数で日時を成形。トークン: YYYY/MM/DD（日付）・HH/mm（時刻）。
    _fmtDateTime(d, spec, isTime) {
      if (typeof spec === 'function') { try { return String(spec(d)); } catch (_) { return ''; } }
      const p2 = n => String(n).padStart(2, '0');
      const map = isTime ? { HH: p2(d.getHours()), mm: p2(d.getMinutes()) }
                         : { YYYY: String(d.getFullYear()), MM: p2(d.getMonth() + 1), DD: p2(d.getDate()) };
      return String(spec).replace(/YYYY|MM|DD|HH|mm/g, t => (map[t] != null ? map[t] : t));
    }
    // Excel の Ctrl+; / Ctrl+: 相当。date/time 列は ISO ストレージ（表示は列 format）に従い、
    // テキスト等の列は todayFormat / nowFormat（既定 'YYYY-MM-DD' / 'HH:MM'）で成形。検証/Undo を通る setValue。
    _insertDateTime(isTime) {
      const r = this.active.r, c = this.active.c;
      if (this._isReadOnly(r, c)) return;
      const d = new Date(), p2 = n => String(n).padStart(2, '0');
      let val;
      if (isTime) {
        val = this.getColumnType(c) === 'time' ? (p2(d.getHours()) + ':' + p2(d.getMinutes()))   // time 列は保存形式 HH:MM
                                         : this._fmtDateTime(d, this.nowFormat, true);
      } else {
        const u = this._dateUnit(c);   // date 列は保存の形（表示は列 format）。年月＝今月・年＝今年（fiscalStart があれば今の年度）
        val = u === 'year' ? String(TssGrid._fiscalYear(d, this._fiscalStart(c)))
            : u === 'month' ? d.getFullYear() + '-' + p2(d.getMonth() + 1)
            : u === 'day' ? (d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()))
            : this._fmtDateTime(d, this.todayFormat, false);
      }
      this.setValue(r, c, val);
    }
    // Excel の Ctrl+D / Ctrl+R 相当。選択範囲を先頭行/左端列の値で埋める（単一セルなら上/左のセルをコピー）。readOnly はスキップ・1 undo。
    _fillFrom(dir) {
      const { r0, r1, c0, c1 } = this.getSelectedRange();
      const single = (r0 === r1 && c0 === c1);
      const before = this.snapSel(), changes = [];
      const put = (r, c, v) => { if (!this._isReadOnly(r, c)) this.setCell(r, c, v, changes); };
      if (dir === 'down') {
        if (single) { if (r0 > 0) put(r0, c0, this.data[r0 - 1][c0]); }
        else { for (let c = c0; c <= c1; c++) { const v = this.data[r0][c]; for (let r = r0 + 1; r <= r1; r++) put(r, c, v); } }
      } else {
        if (single) { if (c0 > 0) put(r0, c0, this.data[r0][c0 - 1]); }
        else { for (let r = r0; r <= r1; r++) { const v = this.data[r][c0]; for (let c = c0 + 1; c <= c1; c++) put(r, c, v); } }
      }
      if (changes.length) this.pushCmd(changes, before, this.snapSel(), 'edit');
    }

    // ---- 行/列の挿入・削除（構造変更。Undo に1コマンドで積む） ----
    // 並列配列（columns/colW は疎なことがある）を現在の COLS/ROWS 長に揃えてから splice する。
    _normalizeArrays() {
      while (this.columns.length < this.COLS) this.columns.push(undefined);
      while (this.colW.length < this.COLS) this.colW.push(undefined);
      while (this.rowH.length < this.ROWS) this.rowH.push(undefined);
    }
    _rowEmpty(r) { for (let c = 0; c < this.COLS; c++) if (this.data[r][c] !== '') return false; return true; }
    // minRows/minCols まで空行・空列を補う（初期化・setData 時。レンダ前提なし）。
    _padToMin() {
      while (this.ROWS < this.minRows) { this.data.push(new Array(this.COLS).fill('')); if (this._src) this._src.push({}); this.ROWS++; }
      while (this.COLS < this.minCols) {
        this.headers.push(TssGrid._colLabel(this.COLS)); this.columns.push(undefined);
        for (const row of this.data) row.push('');
        this.COLS++;
      }
    }
    // 末尾に常に minSpareRows 行の空行を確保（足りなければ追加。履歴には積まない）。
    // 追加した空行数を返す（pushCmd が履歴コマンドに畳み込んで undo/redo で戻す／足すため）。
    _ensureSpare() {
      if (this._renderPaused) { this._renderDirty = true; return []; }   // バッチ描画中は保留→resume でまとめて確保
      if (!this.minSpareRows || !this.dataComplete) return [];   // 遅延ロード中(PENDING tail)は末尾の自動空行を足さない。絞り込み中は足す（全件の最後にも足す＝_pushSpareRow）
      let empties = 0;
      for (let r = this.ROWS - 1; r >= 0; r--) { if (this._rowEmpty(r)) empties++; else break; }
      const added = [];   // 足した空行その物（数でなく）＝Undo で「末尾から N 行」でなくこの行を外す（その後 appendRows で行が増えていても、足した行を消さない）
      while (empties < this.minSpareRows && (!this.maxRows || this._masterRowCount() < this.maxRows)) { added.push(this._pushSpareRow()); empties++; }   // maxRows で天井打ち（スペア行も超えない）
      if (added.length && this.table) { this.buildTable(); this.setActive(this.active.r, this.active.c); }
      return added;
    }
    // pushCmd の undo/redo 用: minSpareRows で自動追加された末尾空行 n 行を、編集の取消/やり直しと一緒に外す/戻す。
    // Undo で外した空行は、外した時の場所（全部の行の中ですぐ後ろにあった行の手前）へ戻す。
    // 最後に付け直すと、その間に appendRows で届いた行の後ろに入り、並びが変わっていた
    _addSpareRows(rows, kept) {
      if (!rows || !rows.length) return;
      const before = this.data.slice();
      if (kept) { for (const row of kept.rows) { row.length = 0; for (let c = 0; c < this.COLS; c++) row.push(''); (this._spareRows || (this._spareRows = new WeakSet())).add(row); } this._putRows(kept); }
      else for (const row of rows) this._pushSpareRow(row);   // 同じ行（参照）を末尾に戻す
      this._rekeyCellState(before);   // 途中に戻した時、後ろの行のセル単位の状態も同じ行に
      this.buildTable();
    }
    // 外した手がかりを返す（_addSpareRows に渡す）。全部の行が1行も無くならないように（見えている行は0行になってよい＝絞り込み中）
    _removeSpareRows(rows) {
      if (!rows || !rows.length) return null;
      const M = this._allRows || this.data, has = new Set(M), take = rows.filter(r => has.has(r));
      while (take.length && M.length - take.length < 1) take.pop();
      const before = this.data.slice(), kept = take.length ? this._takeRows(take) : null;
      if (kept) this._rekeyCellState(before);
      this.buildTable();
      return kept;
    }
    // 末尾に空の入力行を1行足す（絞り込み中は全件の最後にも同じ行を足す＝外した時の並びでも最後）
    _pushSpareRow(row) {
      if (!row) row = new Array(this.COLS).fill('');
      else { row.length = 0; for (let c = 0; c < this.COLS; c++) row.push(''); }   // やり直しで戻す時は列の数を今に合わせる
      const src = this._src ? {} : null;
      (this._spareRows || (this._spareRows = new WeakSet())).add(row);   // 本体が足した入力用の空行の印（appendRows はこの行だけを最後に残す）
      this.data.push(row); this.rowH.push(undefined); if (src) this._src.push(src); this.ROWS++;
      if (this._allRows) { this._allRows.push(row); if (this._allSrc) this._allSrc.push(src || {}); }
      return row;
    }
    _masterRowCount() { return this._allRows ? this._allRows.length : this.ROWS; }
    // 構造変更を実行＋履歴に積む共通処理。doIt/undoIt は冪等（redo で再実行される）。
    _structCmd(doIt, undoIt, selAfterFn, selBefore, info) {
      // 挿入/削除の「前」フック。false で中止（履歴にも積まない）。redo では呼ばれない（確定済みの再実行）。
      if (!this._skipBeforeStruct && !this._emit('beforeStructureChange', Object.assign({}, info))) return;   // 一括(飛び飛びの deleteRows([…]) 等)は呼び出し側で1回だけ
      const grid = this, remap = this._structRemapFn(info), selB = this._selRef(selBefore);
      const cellBefore = this._cloneCellState();   // セル状態(整列/RO)の undo 用スナップショット
      const mergeBefore = this._merges ? this._merges.map(m => ({ ...m })) : null;   // 結合の undo 用スナップショット
      const rowOp = info.type === 'insertRow' || info.type === 'insertRows' || info.type === 'deleteRows';
      // 構造変更＋セル状態キー＋結合座標を追従。行の追加・削除は行そのもので付け直す（Redo で入る場所が最初と違うことがある＝何行目でずらさない）
      const run = () => { const before = grid.data.slice(); doIt(); if (rowOp) grid._rekeyCellState(before); else if (remap) grid._remapCellState(remap); grid._remapMerges(info); };
      run(); this.buildTable(); const selAfter = selAfterFn(), selA = this._selRef(selAfter);
      this.focusAndSelect(selAfter);
      // 末尾の空行確保（minSpareRows）。足した分は同じ Undo に畳む（値の変更の pushCmd と同じ）＝空行を消して Undo すると空行が2つになっていた
      const spareAdded = this._ensureSpare();
      let spareKept = null;
      // 後の知らせ。やり直し・取り消しは info.source = 'redo' / 'undo'（行の移動・値の変更と同じ）
      const after = (source) => { grid._emit('afterStructureChange', Object.assign({}, info, source ? { source } : null)); grid._dataChanged(source || info.type); };
      after();
      this.history.push({
        label: this.name,
        apply() { run(); grid.buildTable(); grid._addSpareRows(spareAdded, spareKept); grid.focusAndSelect(grid._selAt(selA)); after('redo'); },
        revert() { spareKept = grid._removeSpareRows(spareAdded); const before = grid.data.slice(); undoIt(); if (rowOp) grid._rekeyCellState(before); else grid._restoreCellState(cellBefore); grid._merges = mergeBefore ? mergeBefore.map(m => ({ ...m })) : null; grid.buildTable(); grid.focusAndSelect(grid._selAt(selB)); after('undo'); },
      });
    }
    // フィルタ中の挿入位置をマスタ(_allRows)へ写像。at=挿入後のビュー位置(data[at]=新行)。
    // 次の可視行(data[at+1])の手前へ＝「その行の上に挿入」がマスタでも自然。無ければ前の可視行の直後／末尾。
    _masterInsertIndex(at) {
      if (at + 1 < this.data.length) { const i = this._allRows.indexOf(this.data[at + 1]); if (i >= 0) return i; }
      if (at - 1 >= 0) { const i = this._allRows.indexOf(this.data[at - 1]); if (i >= 0) return i + 1; }
      return this._allRows.length;
    }
    insertRow(ri, where = 'above') { this.insertRows(ri, 1, where); }
    // 一括挿入プリミティブ: count 行を1回の buildTable・1つの history コマンドで挿入（Undo/Redo が1手で count 行まとめて戻る）。
    // 大量貼付など「まとめて足す」を O(N²)（1行ずつ insertRow）から O(N) に。既定 count=1 は insertRow と挙動等価。
    insertRows(ri, count = 1, where = 'above') {
      if (!this.allowInsertRows) return;
      count = Math.max(0, count | 0);
      if (this.maxRows) count = Math.min(count, this.maxRows - this.ROWS);   // 上限までにクランプ（超過分は足さない）
      if (count <= 0) return;
      if (this.mode === 'edit') this._commitActive();
      this._normalizeArrays();
      const at = Math.max(0, Math.min(this.ROWS, where === 'below' ? ri + 1 : ri));
      const before = this.snapSel(), grid = this, c = this.active.c, frozenBump = at < this.frozenRows;
      let refs = null, kept = null;   // 足した行そのもの・Undo で外した時の戻す手がかり（Redo は同じ行を同じ場所へ）
      const doIt = () => {
        if (kept) { grid._putRows(kept); if (frozenBump) grid.frozenRows += count; return; }   // Redo
        refs = []; const hs = [], srcs = [];
        for (let k = 0; k < count; k++) { refs.push(new Array(grid.COLS).fill('')); hs.push(undefined); srcs.push({}); }
        // マスタ挿入位置は data を splice する前の位置関係から決める（_masterInsertIndex と同じ規則をバッチ用に）
        let mi = -1;
        if (grid._allRows) {
          mi = grid._allRows.length;
          if (at < grid.data.length) { const i = grid._allRows.indexOf(grid.data[at]); if (i >= 0) mi = i; }
          else if (at - 1 >= 0) { const i = grid._allRows.indexOf(grid.data[at - 1]); if (i >= 0) mi = i + 1; }
        }
        grid.data.splice(at, 0, ...refs); grid.rowH.splice(at, 0, ...hs); if (grid._src) grid._src.splice(at, 0, ...srcs); grid.ROWS += count;
        if (grid._allRows) { grid._allRows.splice(mi, 0, ...refs); if (grid._allSrc) grid._allSrc.splice(mi, 0, ...srcs); }   // マスタにも一括挿入（元のレコードは見えている行と同じ物）
        if (frozenBump) grid.frozenRows += count;
      };
      const undoIt = () => { kept = grid._takeRows(refs); if (frozenBump) grid.frozenRows -= count; };
      const type = count === 1 ? 'insertRow' : 'insertRows';   // 単行は従来どおり type:'insertRow'（後方互換）／複数は 'insertRows'
      this._structCmd(doIt, undoIt, () => ({ active: { r: at, c }, extent: { r: at + count - 1, c } }), before, { type, at, count });
    }
    deleteRows(r0, r1) {
      if (Array.isArray(r0)) return this._deleteRowsSet(r0);   // 飛び飛びの行（配列）
      if (!this.allowDeleteRows) return;
      if (r1 == null) r1 = r0;
      const n = r1 - r0 + 1;
      if (this.ROWS - n < Math.max(1, this.minRows)) return;   // 下限（既定: 最低1行）
      if (this.mode === 'edit') this._commitActive();
      this._normalizeArrays();
      const before = this.snapSel(), grid = this, c = this.active.c;
      const frozenDelta = Math.max(0, Math.min(r1, this.frozenRows - 1) - r0 + 1);   // 固定行内で消える行数
      let refs = null, kept = null;   // 消した行そのもの・戻す手がかり（全部の行の中ですぐ後ろにあった行）。Redo は同じ行を外す
      const doIt = () => { if (!refs) refs = grid.data.slice(r0, r0 + n); kept = grid._takeRows(refs); grid.frozenRows -= frozenDelta; };
      const undoIt = () => { grid._putRows(kept); grid.frozenRows += frozenDelta; };
      this._structCmd(doIt, undoIt, () => { const rr = Math.min(r0, grid.ROWS - 1); return { active: { r: rr, c }, extent: { r: rr, c } }; }, before, { type: 'deleteRows', r0, r1 });
    }
    // 右端🗑の「最後の1行」用: 0行にはできない（削除ガード）ので、行は残して中身だけ空にする
    // （「消してから空行を足す」のと正味同じ結果を、0行に一瞬も落とさず 1 undo で）。readOnly セルはスキップ。
    clearRow(r) {
      if (r < 0 || r >= this.ROWS) return;
      if (this.mode === 'edit') this._commitActive();
      const before = this.snapSel(), changes = [];
      for (let c = 0; c < this.COLS; c++) { if (this._isReadOnly(r, c)) continue; this.setCell(r, c, '', changes); }
      this.pushCmd(changes, before, this.snapSel(), 'delete');   // changes 空（既に空/全 readOnly）なら pushCmd 側で no-op
    }
    insertColumn(ci, where = 'left') {
      if (!this.allowInsertCols) return;
      if (this._allRows) return;   // v1: フィルタ中は構造変更ロック
      if (this.maxCols && this.COLS >= this.maxCols) return;   // 上限
      if (this.mode === 'edit') this._commitActive();
      this._normalizeArrays();
      const at = Math.max(0, Math.min(this.COLS, where === 'right' ? ci + 1 : ci));
      const before = this.snapSel(), grid = this, r = this.active.r;
      const label = TssGrid._colLabel(this.COLS), frozenBump = at < this.frozenCols;
      const doIt = () => {
        grid.headers.splice(at, 0, label); grid.columns.splice(at, 0, undefined); grid.colW.splice(at, 0, undefined);
        for (const row of (grid._allRows || grid.data)) row.splice(at, 0, '');   // 絞り込みで隠れている行も（Undo / Redo は絞り込み中にも来る）
        grid.COLS++; if (frozenBump) grid.frozenCols++;
        grid.hiddenCols = new Set([...grid.hiddenCols].map(h => h >= at ? h + 1 : h));   // 隠し列インデックスをずらす
        grid._sortState = grid._sortState.map(s => s.c >= at ? { c: s.c + 1, dir: s.dir } : s);   // 並べ替えの列も
      };
      const undoIt = () => {
        grid.headers.splice(at, 1); grid.columns.splice(at, 1); grid.colW.splice(at, 1);
        for (const row of (grid._allRows || grid.data)) row.splice(at, 1);
        grid.COLS--; if (frozenBump) grid.frozenCols--;
        grid.hiddenCols = new Set([...grid.hiddenCols].map(h => h > at ? h - 1 : h));
        grid._sortState = grid._sortState.map(s => s.c > at ? { c: s.c - 1, dir: s.dir } : s);
      };
      this._structCmd(doIt, undoIt, () => ({ active: { r, c: at }, extent: { r, c: at } }), before, { type: 'insertColumn', at });
    }
    deleteColumns(c0, c1) {
      if (Array.isArray(c0)) return this._deleteColumnsSet(c0);   // 飛び飛びの列（配列）
      if (!this.allowDeleteCols) return;
      if (this._allRows) return;   // v1: フィルタ中は構造変更ロック
      if (c1 == null) c1 = c0;
      const m = c1 - c0 + 1;
      if (this.COLS - m < Math.max(1, this.minCols)) return;   // 下限（既定: 最低1列）
      if (this.mode === 'edit') this._commitActive();
      this._normalizeArrays();
      const before = this.snapSel(), grid = this, r = this.active.r;
      const frozenDelta = Math.max(0, Math.min(c1, this.frozenCols - 1) - c0 + 1);
      let saved;
      const doIt = () => {
        const cells = new Map(); for (const row of (grid._allRows || grid.data)) cells.set(row, row.splice(c0, m));   // 消した列の値は行そのもので覚える（隠れている行も）
        saved = { headers: grid.headers.splice(c0, m), cfgs: grid.columns.splice(c0, m), ws: grid.colW.splice(c0, m), cells, hidden: [...grid.hiddenCols], sort: grid._sortState };
        grid.COLS -= m; grid.frozenCols -= frozenDelta;
        grid.hiddenCols = new Set(saved.hidden.filter(h => h < c0 || h > c1).map(h => h > c1 ? h - m : h));   // 削除分を除き残りをずらす
        grid._sortState = saved.sort.filter(s => s.c < c0 || s.c > c1).map(s => s.c > c1 ? { c: s.c - m, dir: s.dir } : s);   // 消した列の並べ替えは外す
      };
      const undoIt = () => {
        grid.headers.splice(c0, 0, ...saved.headers); grid.columns.splice(c0, 0, ...saved.cfgs); grid.colW.splice(c0, 0, ...saved.ws);
        // 消した後に appendRows（履歴に積まない）で行が増えていても落ちない＝増えた行の消した列は空で戻す
        for (const row of (grid._allRows || grid.data)) row.splice(c0, 0, ...(saved.cells.get(row) || new Array(m).fill('')));
        grid.COLS += m; grid.frozenCols += frozenDelta;
        grid.hiddenCols = new Set(saved.hidden);   // 隠し状態を完全復元
        grid._sortState = saved.sort;
      };
      this._structCmd(doIt, undoIt, () => { const cc = Math.min(c0, grid.COLS - 1); return { active: { r, c: cc }, extent: { r, c: cc } }; }, before, { type: 'deleteColumns', c0, c1 });
    }
    // 飛び飛びの列/行をまとめて削除。高index側から順に消す＝先の削除で後のindexがズレない。
    // N回の deleteColumns/deleteRows を _batchHistory で1つのUndo/Redo段にまとめる（1発で戻る/やり直す）。
    _deleteColumnsSet(cols) {
      const sorted = [...new Set(cols)].sort((a, b) => b - a);
      if (!sorted.length || !this.allowDeleteCols || this._allRows) return;
      {   // _deleteRowsSet と同じく「前」フックはまとめて1回（info.cols＝飛び飛びの列一覧・昇順）
        const asc = [...sorted].reverse();
        if (!this._emit('beforeStructureChange', { type: 'deleteColumns', c0: asc[0], c1: asc[asc.length - 1], cols: asc, count: asc.length })) return;
      }
      this._skipBeforeStruct = true;
      try { this._batchHistory(() => { for (const c of sorted) this.deleteColumns(c, c); }); }
      finally { this._skipBeforeStruct = false; }
      this._selCols = new Set(); this._headerSel = null; this.updateSelectionUI();
    }
    _deleteRowsSet(rows) {
      const sorted = [...new Set(rows)].sort((a, b) => b - a);
      if (!sorted.length || !this.allowDeleteRows) return;
      // 「前」フックはまとめて1回（行ごとに呼ぶと確認ダイアログが行数ぶん出て、途中で中止すると一部だけ消える）。
      // info は deleteRows と同じ形＋rows（飛び飛びの行一覧・昇順）。r0/r1 は最小/最大行、count は行数。
      {
        const asc = [...sorted].reverse();
        if (!this._emit('beforeStructureChange', { type: 'deleteRows', r0: asc[0], r1: asc[asc.length - 1], rows: asc, count: asc.length })) return;
      }
      this._skipBeforeStruct = true;
      try { this._batchHistory(() => { for (const r of sorted) this.deleteRows(r, r); }); }
      finally { this._skipBeforeStruct = false; }
      this._selRows = new Set(); this._headerSel = null; this.updateSelectionUI();
    }
    // 複数の構造変更を1つのUndo/Redo段にまとめる。history.push を一時横取りしてサブコマンドを集め、
    // 合成コマンドを1つ積む（apply=順に実行 / revert=逆順に実行）。各 deleteColumns のロジックはそのまま再利用。
    _batchHistory(fn) {
      const h = this.history, orig = h.push, origClear = h.clear, batch = [];
      h.push = (cmd) => { batch.push(cmd); };
      h.clear = function () { batch.length = 0; return origClear.apply(this, arguments); };   // 中で履歴が消えた（setData など）＝それより前の変更は戻せない
      let ret;
      try { ret = fn(); } finally { h.push = orig; h.clear = origClear; }
      if (batch.length <= 1) { if (batch.length) orig.call(h, batch[0]); return ret; }
      orig.call(h, {
        label: this.name,
        apply() { for (const c of batch) c.apply(); },
        revert() { for (let i = batch.length - 1; i >= 0; i--) batch[i].revert(); },
      });
      return ret;
    }
    // 中でした変更（setValue・setCells・行や列の足し引き・並べ替えなど）を Undo の1段にまとめ、描くのも最後に1回にする。fn の戻り値を返す。
    // 知らせ（onAfterChange など）は、中の操作ごとに今までどおり出る。中で履歴が消える操作（setData など）をすると、それより前の変更は戻せない。
    batch(fn) {
      if (typeof fn !== 'function') throw _tgLoud('[TssGrid] batch には関数を渡してください');
      if (this.mode === 'edit') this._commitActive();
      return this._batchHistory(() => this._withBatchedRender(fn));
    }
    // 大量セル更新を「最後に1回 buildTable」へ畳む。中の buildTable/_renderCell/renderDump/選択UI は保留され、
    // resume 時に buildTable 1回＋選択反映＋renderDump 1回だけ走る（1行ずつ描く N 回の DOM 変異を消す）。
    // 例: 1000×5 の貼付が per-cell 描画 ~500ms → 一括 ~80ms。入れ子は外側が最後にまとめて描く。
    _withBatchedRender(fn) {
      if (this._renderPaused) return fn();   // 入れ子: 外側の resume に任せる
      this._renderPaused = true; this._renderDirty = false; this._pendingSel = null;
      let ret;
      try { ret = fn(); }
      finally {
        this._renderPaused = false;
        if (this._renderDirty) {
          this.buildTable();                                   // 全セルを1回のHTML生成で描く（末尾で renderDump＝dumpEl/onChange も1回発火）
          this._ensureSpare();                                 // 保留していた末尾スペア行の確保
          const s = this._pendingSel; this._pendingSel = null;
          if (s) this.focusAndSelect(s);                       // 選択枠・スクロールを1回だけ
        }
        this._renderDirty = false;
      }
      return ret;
    }

    // ---- 右クリックメニュー ----
    _onContextMenu(e) {
      if (!this.contextMenu) return;   // 無効時はブラウザ既定メニュー
      // タッチの長押しで来た contextmenu は、こちらの指ジェスチャ（リサイズ/行移動/フィル/範囲選択）を優先して抑制。
      // ドラッグ中、または直前につまみ/長押しを掴んだ直後は menu を出さない（出すと指操作が乗っ取られる）。
      if (this.resizing || this.rowMove || this.filling || this.dragging || (this._noCtxUntil && Date.now() < this._noCtxUntil) || (this._lpNativeUntil && Date.now() < this._lpNativeUntil)) { e.preventDefault(); return; }
      if (this._openCtxMenu(e.target, e.clientX, e.clientY)) e.preventDefault();
    }
    // 対象(td/th)に応じて選択を合わせ、メニューを (x,y) に出す。右クリックとタッチ長押し(自前タイマー)の共通口。出したら true。
    _openCtxMenu(target, x, y) {
      if (!this.contextMenu || !target || !target.closest) return false;
      const th = target.closest('th'), td = target.closest('td[data-r]');
      if (!th && !td) return false;
      if (this.mode === 'edit') this._commitActive();
      // 右クリック位置に選択を移す（既存選択の中ならそのまま＝範囲削除に使える）＋対象種別を記録（メニュー項目へ渡す）
      let ctx;
      if (td) {
        const r = +td.dataset.r, c = +td.dataset.c, s = this.getSelectedRange();
        if (!(r >= s.r0 && r <= s.r1 && c >= s.c0 && c <= s.c1)) this.setActive(r, c);
        ctx = { on: 'cell', r, c };
      } else if (th.dataset.c != null) { const c = +th.dataset.c, s = this.getSelectedRange(); const inDj = this._headerSel === 'col' && this._selCols && this._selCols.has(c); if (!inDj && !(c >= s.c0 && c <= s.c1)) this.selectColumn(c); ctx = { on: 'col', r: -1, c }; }   // 既存選択(連続 or 飛び飛び)の中なら維持
      else if (th.dataset.r != null) { const r = +th.dataset.r, s = this.getSelectedRange(); const inDj = this._headerSel === 'row' && this._selRows && this._selRows.has(r); if (!inDj && !(r >= s.r0 && r <= s.r1)) this.selectRow(r); ctx = { on: 'row', r, c: -1 }; }   // 同上（飛び飛び行も維持）
      else ctx = { on: 'corner', r: -1, c: -1 };   // 隅（全体）ヘッダ
      this._menuCtx = ctx;
      this._showMenu(x, y);
      return true;
    }
    // 既定のメニュー項目キー（allow フラグ・copyPaste で出し分け）。
    _defaultMenuKeys() {
      const k = [];
      if (this.allowInsertRows) k.push('row_above', 'row_below');
      if (this.allowDeleteRows) k.push('remove_row');
      const colOps = this.allowInsertCols || this.allowDeleteCols;
      if (k.length && colOps) k.push('---');
      if (this.allowInsertCols) k.push('col_left', 'col_right');
      if (this.allowDeleteCols) k.push('remove_col');
      const clip = [];
      if (this.copyPaste) clip.push('copy', 'cut', 'paste');
      clip.push('clear');
      if (k.length && clip.length) k.push('---');
      k.push(...clip);
      return k;
    }
    // 組込項目キー → 項目記述子（{label, act, danger, disabled} / {sep:true}）。不可なら null。
    _builtinItem(key, s) {
      const rows = s.r1 - s.r0 + 1, cols = s.c1 - s.c0 + 1;
      switch (key) {
        case 'row_above': return this.allowInsertRows ? { label: '行を上に挿入', act: () => this.insertRow(s.r0, 'above') } : null;
        case 'row_below': return this.allowInsertRows ? { label: '行を下に挿入', act: () => this.insertRow(s.r1, 'below') } : null;
        case 'remove_row': { if (!this.allowDeleteRows) return null;
          const dj = this._headerSel === 'row' && this._selRows && this._selRows.size > 1, set = dj ? [...this._selRows] : null, n = dj ? set.length : rows;   // 飛び飛び行は集合を削除
          return { label: n > 1 ? n + ' 行を削除' : '行を削除', danger: true, disabled: this.ROWS - n < Math.max(1, this.minRows), act: dj ? () => this.deleteRows(set) : () => this.deleteRows(s.r0, s.r1) }; }
        case 'col_left': return this.allowInsertCols ? { label: '列を左に挿入', act: () => this.insertColumn(s.c0, 'left') } : null;
        case 'col_right': return this.allowInsertCols ? { label: '列を右に挿入', act: () => this.insertColumn(s.c1, 'right') } : null;
        case 'remove_col': { if (!this.allowDeleteCols) return null;
          const dj = this._headerSel === 'col' && this._selCols && this._selCols.size > 1, set = dj ? [...this._selCols] : null, n = dj ? set.length : cols;   // 飛び飛び列は集合を削除
          return { label: n > 1 ? n + ' 列を削除' : '列を削除', danger: true, disabled: this.COLS - n < Math.max(1, this.minCols), act: dj ? () => this.deleteColumns(set) : () => this.deleteColumns(s.c0, s.c1) }; }
        case 'copy': return { label: 'コピー', disabled: !this.copyPaste, act: () => this.copy(false) };
        case 'cut': return { label: '切り取り', disabled: !this.copyPaste, act: () => this.copy(true) };
        case 'paste': return { label: '貼り付け', disabled: !this.copyPaste, act: () => this.paste() };
        case 'clear': return { label: '内容をクリア', act: () => this.clearRange() };
        case 'check_column': return (this.getColumnType(s.c0) === 'checkbox' && !this.getColumnDef(s.c0).radio && !this._columnAllReadOnly(s.c0)) ? { label: 'すべてチェック', act: () => this.setColumnChecked(s.c0, true, 'edit') } : null;   // 全 read-only 列は no-op なので出さない（ヘッダ無効と整合）
        case 'uncheck_column': return (this.getColumnType(s.c0) === 'checkbox' && !this._columnAllReadOnly(s.c0)) ? { label: 'すべて外す', act: () => this.setColumnChecked(s.c0, false, 'edit') } : null;
        case 'undo': return { label: '元に戻す', disabled: !this.history.canUndo(), act: () => this.history.undo() };
        case 'redo': return { label: 'やり直し', disabled: !this.history.canRedo(), act: () => this.history.redo() };
        default: return /^-+$/.test(key) || key === 'separator' ? { sep: true } : null;
      }
    }
    // メニュー構成（キー文字列／カスタム項目オブジェクト）→ 表示用記述子の配列。
    // カスタム項目の name/disabled/hidden は (s, ctx) で呼ばれ、callback は { range, key, ctx } を受ける。
    // ctx=右クリック対象 { on:'col'|'row'|'cell'|'corner', r, c }（例: hidden:(s,ctx)=>ctx.on!=='col' で列ヘッダ限定表示）。
    _resolveMenuItems(config, s, ctx) {
      const items = [];
      for (const entry of config) {
        if (typeof entry === 'string') { const it = this._builtinItem(entry, s); if (it) { it.icon = TssGrid.MENU_ICONS[entry]; items.push(it); } continue; }
        if (!entry || typeof entry !== 'object') continue;
        const mi = this._menuInfo(entry, s, ctx);   // name / disabled / hidden / callback は同じ info 1つ
        const call = (k) => { try { return entry[k].call(this, mi); } catch (e) { TssGrid._fnError('contextMenu ' + k, entry[k], e); return undefined; } };
        const hidden = typeof entry.hidden === 'function' ? !!call('hidden') : !!entry.hidden;
        if (hidden) continue;
        const name = typeof entry.name === 'function' ? call('name') : entry.name;
        if (entry.separator || /^-+$/.test(String(name))) { items.push({ sep: true }); continue; }
        const disabled = typeof entry.disabled === 'function' ? !!call('disabled') : !!entry.disabled;
        const it = { label: String(name == null ? '' : name), disabled, danger: !!entry.danger, icon: entry.icon != null ? entry.icon : TssGrid.MENU_ICONS[entry.key] };   // icon: SVG 文字列 or 1文字（絵文字など）。無ければ組込キーの絵
        if (Array.isArray(entry.submenu)) it.submenu = entry.submenu;
        else if (typeof entry.callback === 'function') it.act = () => { try { entry.callback.call(this, mi); } catch (e) { TssGrid._cbError('contextMenu callback', e); } };
        // callback 無しで key が組込項目（row_above 等）を指すなら、その組込アクションを実行＝
        // 「組込動作のまま name/disabled だけカスタムしたい」を可能に（key だけ書いて無反応だった不具合の解消）。
        else if (entry.key) { const bi = this._builtinItem(entry.key, s); if (bi && typeof bi.act === 'function') it.act = bi.act; }
        items.push(it);
      }
      return items;
    }
    // 記述子配列 → HTML。actionable 項目は data-mi で _menuActions に紐付け（submenu も再帰でフラット登録）。
    _renderMenuItems(items, s, ctx) {
      let html = '';
      for (const it of items) {
        if (it.sep) { html += '<div class="tg-menu-separator"></div>'; continue; }
        if (it.submenu) {
          const sub = this._renderMenuItems(this._resolveMenuItems(it.submenu, s, ctx), s, ctx);
          html += '<div class="tg-menu-item tg-has-submenu' + (it.disabled ? ' tg-disabled' : '') + '">' + this._menuLabelHTML(it) + '<div class="tg-submenu">' + sub + '</div></div>';
        } else {
          const idx = this._menuActions.push(it.act) - 1;
          html += '<div class="tg-menu-item' + (it.danger ? ' tg-danger' : '') + (it.disabled ? ' tg-disabled' : '') + '" data-mi="' + idx + '">' + this._menuLabelHTML(it) + '</div>';
        }
      }
      return html;
    }
    // 項目の中身: アイコン（無い項目も枠だけ空けて文字の位置を揃える）＋文字。icon は SVG 文字列（そのまま）か文字（エスケープ）。
    _menuLabelHTML(it) {
      if (!this.contextMenuIcons) return TssGrid.esc(it.label);
      const ic = it.icon == null ? '' : String(it.icon);
      const ico = /^\s*<svg[\s>]/i.test(ic) ? ic : TssGrid.esc(ic);
      return '<span class="tg-menu-item-icon" aria-hidden="true">' + ico + '</span><span class="tg-menu-item-label">' + TssGrid.esc(it.label) + '</span>';
    }
    _showMenuCore(x, y) {
      const s = this.getSelectedRange(), ctx = this._menuCtx;
      const config = this._menuConfig || this._defaultMenuKeys();
      this._showMenuItems(this._resolveMenuItems(config, s, ctx), x, y);
    }
    _showMenu(x, y) {
      this.menuEl.classList.remove('tg-menu-bar');   // 右クリック・長押しのメニューは縦の一覧（選択の丸のメニューだけ横一列）
      this._showMenuCore(x, y);
    }
    _showMenuItems(items, x, y) {
      const s = this.getSelectedRange(), ctx = this._menuCtx;
      if (!items.length) { this._hideMenu(); return; }   // 該当項目なし＝メニューを出さない（前回の残りも隠す）
      this._menuActions = [];
      this.menuEl.innerHTML = this._renderMenuItems(items, s, ctx);
      this.menuEl.classList.toggle('tg-menu-icons', !!this.contextMenuIcons);   // アイコンの並べ方（右クリック=左・丸のバー=上）
      this.menuEl.style.display = 'block';
      // 画面外にはみ出さないよう調整
      const mw = this.menuEl.offsetWidth, mh = this.menuEl.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      this.menuEl.style.left = Math.min(x, vw - mw - 4) + 'px';
      this.menuEl.style.top = Math.min(y, vh - mh - 4) + 'px';
    }
    _hideMenu() { if (this.menuEl) this.menuEl.style.display = 'none'; }
    _clearRowLp() { if (this._rowLp) { clearTimeout(this._rowLp); this._rowLp = 0; } }   // 行番号の長押しタイマー解除
    _clearCellLp() { if (this._cellLp) { clearTimeout(this._cellLp); this._cellLp = 0; } this._cellTouch = null; }   // セル/列見出しの長押しタイマー解除
    // セル/列見出し/隅の長押し＝自前タイマー（iOS Safari は長押しで contextmenu を出さない）。
    // 指が動いた(スクロール)・2本指・離した で取り消し（touchmove/_endTouch）。Android ネイティブ contextmenu とは先着1回。
    _startCellLp(target, t, nTouches) {
      this._clearCellLp();
      if (!target || nTouches !== 1) return;
      // タップ判定（_endTouch のドロップダウン直開き）にも使うので、メニュー無効でも記録はする
      this._cellTouch = { target, x: t.clientX, y: t.clientY, t0: Date.now(), menu: false };
      if (!this.contextMenu) return;
      this._cellLp = setTimeout(() => {
        this._cellLp = 0;
        const ct = this._cellTouch;
        if (!ct || this.filling || this.resizing || this.rowMove || this._selDrag) return;
        if (this.menuEl.style.display === 'block') return;               // ネイティブ contextmenu 側で既に出た
        if (this._noCtxUntil && Date.now() < this._noCtxUntil) return;   // つまみ/ハンドルを掴んだ直後
        if (this.select.style.display !== 'none') this._cancelSelect();  // 開いたドロップダウンは閉じてからメニュー
        if (this._openCtxMenu(ct.target, ct.x, ct.y)) {
          ct.menu = true;
          this._lpNativeUntil = Date.now() + 1500;   // 後から来る Android ネイティブ contextmenu を抑制（二重防止）。_noCtxUntil と分ける＝続けての長押しは妨げない
          this._dropSoftKeyboard();
        }
      }, 500);
    }
    // Excel流（touchDropdown:'secondTap'）で指がドロップダウンのセルをタップ（touchend で呼ぶ）。1回目は選択だけ・同じセルの2回目で開く。
    // 文字入力欄にはフォーカスしない（ソフトキーボードを出さない）。標準（tap）は互換 mousedown 経由で開く（そちらが iPad で安定）。
    _touchDropdownTap(r, c) {
      const sp = this.getSelectedRange(), wasActiveHere = !this._headerSel && sp.r0 === r && sp.r1 === r && sp.c0 === c && sp.c1 === c;
      if (this.mode === 'edit') this._commitActive();
      this._noEditorFocus = true;
      try { this.setActive(r, c); } finally { this._noEditorFocus = false; }
      if (this.active.r !== r || this.active.c !== c) return;   // onBeforeSelection 等で拒否された
      this._navFocus();
      if (this._touchDropdown(c) === 'secondTap' && !wasActiveHere) return;   // Excel流: 1回目は選択だけ
      this._openSelect();
    }
    // iOS に飲まれたタップ（一覧を閉じるだけに使われた）を後から反映: 選択をそのセルへ。キーボードは出さない。
    _afterDismissTap(r, c) {
      if (r >= this.ROWS || c >= this.COLS) return;
      if (this.mode === 'edit') this._commitActive();
      this._noEditorFocus = true;
      try { this.setActive(r, c); } finally { this._noEditorFocus = false; }
      if (this.active.r !== r || this.active.c !== c) return;
      this._navFocus();
      // 標準(tap)のドロップダウン: select をセル上に置くだけ（タップの外なので focus しても iOS は開かない）。次のタップで iOS がネイティブに開く
      if (this.getColumnType(c) === 'dropdown' && this._touchDropdown(c) === 'tap') this._openSelect({ focus: false });
    }
    // タッチでメニューを出した時はソフトキーボードを下ろす（メニューと被る）。次にセルをタップすれば再フォーカス＝入力可。
    _dropSoftKeyboard() {
      const a = document.activeElement;
      if (a && a !== document.body && this.root.contains(a) && a.blur) { try { a.blur(); } catch (_) {} }   // 共有エディタ(input/textarea)・select 等
    }

    // ---- フィル ----
    fillRectFromPointer(pr, pc, src, twoD) {
      if (pr >= src.r0 && pr <= src.r1 && pc >= src.c0 && pc <= src.c1) return null;
      if (this.fillDirection !== 'both') twoD = false;   // 方向制限時は矩形(2D)フィルを無効
      if (twoD) return { r0: Math.min(src.r0, pr), r1: Math.max(src.r1, pr), c0: Math.min(src.c0, pc), c1: Math.max(src.c1, pc) };
      const dDown = pr - src.r1, dUp = src.r0 - pr, dRight = pc - src.c1, dLeft = src.c0 - pc;
      let vOver = Math.max(dDown, dUp, 0), hOver = Math.max(dRight, dLeft, 0);
      if (this.fillDirection === 'vertical') hOver = 0;     // 縦のみ
      if (this.fillDirection === 'horizontal') vOver = 0;   // 横のみ
      if (vOver === 0 && hOver === 0) return null;
      if (vOver >= hOver) return (dUp > dDown)
        ? { r0: this.clampR(pr), r1: src.r1, c0: src.c0, c1: src.c1 }
        : { r0: src.r0, r1: this.clampR(pr), c0: src.c0, c1: src.c1 };
      return (dLeft > dRight)
        ? { r0: src.r0, r1: src.r1, c0: this.clampC(pc), c1: src.c1 }
        : { r0: src.r0, r1: src.r1, c0: src.c0, c1: this.clampC(pc) };
    }
    // 並べ替えの比べ方: 数字どうしは数の大小、数字と文字なら数字が先（Excel と同じ）、文字どうしはロケールの順。
    // 「片方でも文字なら文字で比べる」だと 12 < 12x < 7 なのに 12 > 7 となり、順番が1つに決まらなかった（並べ方の手順で結果が変わる）
    static _cmpVal(va, vb) {
      const na = TssGrid.toNum(va), nb = TssGrid.toNum(vb);
      if (na !== null && nb !== null) return na - nb;
      if (na !== null) return -1;
      if (nb !== null) return 1;
      return String(va).localeCompare(String(vb));
    }
    // 並べ替えの比べ方（向きつき）: 空のセルは昇順でも降順でも最後（Excel と同じ）。空でない物どうしは _cmpVal に向きを掛ける
    static _cmpSort(va, vb, sgn) {
      const ea = va == null || va === '', eb = vb == null || vb === '';
      if (ea || eb) return ea === eb ? 0 : (ea ? 1 : -1);
      return TssGrid._cmpVal(va, vb) * (sgn < 0 ? -1 : 1);
    }
    static toNum(v) { const t = String(v).trim(); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : null; }
    static fmtNum(n) { return (Math.round(n * 1e10) / 1e10).toString(); }
    lineFill(srcVals, count, ctrl) {
      const nums = srcVals.map(TssGrid.toNum), numeric = nums.every(n => n !== null);
      let base = false, step = 0;
      if (numeric && srcVals.length >= 2) {
        step = nums[1] - nums[0]; base = true;
        for (let i = 2; i < nums.length; i++) if (Math.abs((nums[i] - nums[i - 1]) - step) > 1e-9) { base = false; break; }
      }
      let series = false, st = 0;
      if (numeric) { if (base) { series = !ctrl; st = step; } else { series = !!ctrl; st = 1; } }
      const out = [];
      if (series) { const last = nums[nums.length - 1]; for (let k = 1; k <= count; k++) out.push(TssGrid.fmtNum(last + st * k)); }
      else { for (let k = 0; k < count; k++) out.push(srcVals[k % srcVals.length]); }
      return out;
    }
    tileFill(src, fr, changes) {
      const sH = src.r1 - src.r0 + 1, sW = src.c1 - src.c0 + 1;
      for (let r = fr.r0; r <= fr.r1; r++) for (let c = fr.c0; c <= fr.c1; c++) {
        if (this._isHidden(c)) continue;   // 隠し列は埋めない
        const sr = src.r0 + ((((r - src.r0) % sH) + sH) % sH), sc = src.c0 + ((((c - src.c0) % sW) + sW) % sW);
        if (r === sr && c === sc) continue;
        this.setCell(r, c, this.data[sr][sc], changes);
      }
    }
    fillVertical(src, fr, changes, ctrl) {
      const down = fr.r1 > src.r1;
      for (let c = src.c0; c <= src.c1; c++) {
        if (this._isHidden(c)) continue;   // 隠し列は埋めない
        const sv = []; for (let r = src.r0; r <= src.r1; r++) sv.push(this.data[r][c]);
        if (down) { const n = fr.r1 - src.r1, out = this.lineFill(sv, n, ctrl); for (let k = 0; k < n; k++) this.setCell(src.r1 + 1 + k, c, out[k], changes); }
        else { const n = src.r0 - fr.r0, L = sv.length; for (let k = 0; k < n; k++) this.setCell(src.r0 - 1 - k, c, sv[L - 1 - (k % L)], changes); }
      }
    }
    fillHorizontal(src, fr, changes, ctrl) {
      const right = fr.c1 > src.c1;
      for (let r = src.r0; r <= src.r1; r++) {
        const sv = []; for (let c = src.c0; c <= src.c1; c++) if (!this._isHidden(c)) sv.push(this.data[r][c]);
        if (right) { const n = fr.c1 - src.c1, out = this.lineFill(sv, n, ctrl); for (let k = 0; k < n; k++) { const tc = src.c1 + 1 + k; if (!this._isHidden(tc)) this.setCell(r, tc, out[k], changes); } }
        else { const n = src.c0 - fr.c0, L = sv.length; for (let k = 0; k < n; k++) { const tc = src.c0 - 1 - k; if (!this._isHidden(tc)) this.setCell(r, tc, sv[L - 1 - (k % L)], changes); } }
      }
    }
    doFill(src, fr, ctrl) {
      if (!this._emit('beforeAutofill', { from: { ...src }, to: { ...fr } })) return;
      const before = { active: { r: src.r0, c: src.c0 }, extent: { r: src.r1, c: src.c1 } };
      const changes = [];
      const vertical = fr.r0 < src.r0 || fr.r1 > src.r1, horizontal = fr.c0 < src.c0 || fr.c1 > src.c1;
      if (vertical && horizontal) this.tileFill(src, fr, changes);
      else if (vertical) this.fillVertical(src, fr, changes, ctrl);
      else this.fillHorizontal(src, fr, changes, ctrl);
      this.pushCmd(changes, before, { active: { r: fr.r0, c: fr.c0 }, extent: { r: fr.r1, c: fr.c1 } }, 'fill');
      this._emit('afterAutofill', { from: { ...src }, to: { ...fr } });
    }

    // ---- コピペ ----
    copy(cut) {
      if (!this.copyPaste || !this.ROWS) return;
      const sel = this.getSelectedRange(); let buf = [];
      // 飛び飛び選択(Ctrl+ヘッダ)は「選んだ列×全行」または「選んだ行×全列」＝きれいな長方形になり Excel にそのまま貼れる。
      const djCol = this._headerSel === 'col' && this._selCols && this._selCols.size > 1;
      const djRow = this._headerSel === 'row' && this._selRows && this._selRows.size > 1;
      const disjoint = djCol || djRow;
      const cols = djCol ? this._visCols().filter(c => this._selCols.has(c))          // 選んだ可視列（昇順）
                         : this._visCols().filter(c => c >= sel.c0 && c <= sel.c1);   // 隠し列は除外
      const rowIdx = djRow ? [...this._selRows].sort((a, b) => a - b) : null;
      const srcRows = rowIdx || (() => { const a = [], r0 = djCol ? 0 : sel.r0, r1 = djCol ? this.ROWS - 1 : sel.r1; for (let r = r0; r <= r1; r++) a.push(r); return a; })();
      for (const r of srcRows) { const row = []; for (const c of cols) row.push(this.data[r][c]); buf.push(row); }
      // 「前」フック（cut は onBeforeCut / copy は onBeforeCopy）。false で中止 / info.data を書き換えると差替え。
      const ev = cut ? 'Cut' : 'Copy';
      if (this._has('before' + ev)) {
        const info = { data: buf, range: { ...sel } };
        if (!this._emit('before' + ev, info)) return;
        if (Array.isArray(info.data)) buf = info.data;
      }
      sharedClip = buf;
      this._writeClip(TssGrid.toTSV(buf));
      // カットの消し込み対象を記録（paste時に消す）。飛び飛びは列/行の集合として保持。
      // rows/cols＝クリップボードの i 行目・j 列目がどのセルから来たか（貼り付けで「入ったセルの元だけ消す」ため。隠し列はコピーしない＝消さない）。
      this.pendingCut = !cut ? null : Object.assign(djCol ? { cols: cols.slice() } : djRow ? { rows: rowIdx.slice() } : { ...sel }, { srcRows: srcRows, srcCols: cols.slice() });
      if (disjoint) this.copybox.style.display = 'none';          // 飛び飛びは単一枠で囲えない＝マーキー無し
      else { this._copyRect = { r0: sel.r0, c0: sel.c0, r1: sel.r1, c1: sel.c1 }; this.placeRect(this.copybox, sel.r0, sel.c0, sel.r1, sel.c1); this.copybox.style.display = 'block'; }
this._emit('after' + ev, { data: buf, range: { ...sel } });
    }
    _writeClip(text) {
      const ce = this._clipEv; if (ce && ce.clipboardData) { try { ce.clipboardData.setData('text/plain', text); return; } catch (_) {} }   // copy/cut イベントの中（_copyOverPicker）
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => this._execCopy(text));
      else this._execCopy(text);
    }
    _execCopy(text) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) {} document.body.removeChild(ta); this.editor.focus();
    }
    // 2次元配列 → クリップボード TSV。セル内に タブ/改行/引用符 を含む値は "…" で囲み、内部の " は "" に（Excel/Sheets 互換）。
    static toTSV(rows) {
      return rows.map(row => row.map(v => {
        const s = v == null ? '' : String(v);
        return /[\t\n\r"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join('\t')).join('\n');
    }
    // クリップボード TSV → 2次元配列。引用符で囲まれたフィールド内の タブ/改行 はセルの中身として保持（＝Excel の複数行セルが崩れない）。
    static parseTSV(t) {
      t = String(t).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const rows = []; let row = [], f = '', inQ = false, i = 0;
      const endField = () => { row.push(f); f = ''; };
      const endRow = () => { endField(); rows.push(row); row = []; };
      while (i < t.length) {
        const ch = t[i];
        if (inQ) {
          if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i += 2; continue; } inQ = false; i++; continue; }   // "" → "／単独 " で引用終了
          f += ch; i++; continue;
        }
        if (ch === '"' && f === '') { inQ = true; i++; continue; }   // フィールド先頭の " のみ引用開始
        if (ch === '\t') { endField(); i++; continue; }
        if (ch === '\n') { endRow(); i++; continue; }
        f += ch; i++;
      }
      if (f !== '' || row.length > 0 || inQ) endRow();   // 末尾行を確定（\n 終端の空行は足さない）
      return rows.length ? rows : [['']];
    }
    async paste() {
      if (!this.copyPaste) return;
      let text = null;
      try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch (_) {}
      const g = (text && text.length) ? TssGrid.parseTSV(text) : sharedClip;
      if (!g || !g.length) return;
      this.pasteGrid(g);
    }
    pasteGrid(g) {
      if (this._has('beforePaste')) {   // false で中止 / info.data を書き換えると差替え
        const info = { data: g, range: this.getSelectedRange() };
        if (!this._emit('beforePaste', info)) return;
        g = info.data;
        if (!g || !g.length) return;
      }
      // pasteAutoGrow=true では「行の一括生成」と「値の貼付」を1つの history にまとめる（1回の undo で両方戻る）。
      // 非オートグロー時は history.push が1回だけ＝_batchHistory は素通し（従来とバイト等価）。
      let after;
      const body = () => { this._batchHistory(() => { after = this._pasteGridBody(g); }); };
      // 大量貼付だけ _withBatchedRender で「最後に buildTable 1回」へ畳む（per-cell 描画 N 回を消す＝1000行 ~500ms→~80ms）。
      // 小さな貼付を大きなグリッドに落とす時は従来どおり per-cell（全再描画の方が高くつくため回避）。
      const willGrow = this.pasteAutoGrow && (this.active.r + g.length > this.ROWS);
      const heavy = willGrow || (g.length >= 8 && g.length * 5 >= this.ROWS);   // 貼付が表の ~20% 以上を占める or 行が増える時だけ畳む
      if (heavy) this._withBatchedRender(body); else body();
      if (after && this._has('afterPaste')) {   // onAfterPaste は batch の外で呼ぶ（コールバック内の履歴操作を貼付コマンドに混ぜない）
        const range = { r0: after.active.r, c0: after.active.c, r1: after.extent.r, c1: after.extent.c };
        this._emit('afterPaste', { data: g, range });
      }
    }
    _pasteGridBody(g) {
      const before = this.snapSel(), changes = [], sel = this.getSelectedRange();
      const visAll = this._visCols();
      let after;
      // Excel と同じ貼付: コピー元ブロック(H×W)を、選択の縦・横それぞれで判定して繰り返す。
      //  選択がブロックの整数倍(かつ以上)の辺は その倍数だけ繰り返し、足りない辺は 1 回＝ブロックの形を保って隣へはみ出す。
      //  例) 1×2[a,b]→縦4×1 は各行[a,b]（隣列へはみ出す）／2×2→縦4×1 は 2×2 を縦に2回／2×2→2列×4行 は従来どおり。
      //  単一セル選択や どちらの辺も整数倍でない時は repV=repW=1＝下の else（ブロックを1回アンカー貼付＝オートグロー/範囲超過も従来処理）へ。
      const singleCell = (sel.r0 === sel.r1 && sel.c0 === sel.c1);
      const tileH = g.length; let tileW = 0; for (let i = 0; i < g.length; i++) tileW = Math.max(tileW, g[i].length);
      const selCols = visAll.filter(c => c >= sel.c0 && c <= sel.c1);   // 選択内の可視列（隠し列はスキップ）
      const selH = sel.r1 - sel.r0 + 1, selW = selCols.length;
      const repV = (!singleCell && tileH > 0 && selH >= tileH && selH % tileH === 0) ? (selH / tileH) : 1;   // 縦の繰り返し回数
      const repW = (!singleCell && tileW > 0 && selW >= tileW && selW % tileW === 0) ? (selW / tileW) : 1;   // 横の繰り返し回数
      const placed = [];   // 貼り付けたセル { r, c, i, j, v }（i,j＝クリップボードの位置）。切り取りの元を消す時に使う
      if (repV > 1 || repW > 1) {
        const p0 = visAll.indexOf(this._snapVisCol(sel.c0));   // 選択左上の可視列（はみ出しは可視列をたどって継続）
        const totalCols = repW * tileW;
        let lastC = (visAll[p0] != null ? visAll[p0] : sel.c0), lastR = sel.r0;
        for (let i = 0; i < repV * tileH; i++) {
          const r = sel.r0 + i; if (r >= this.ROWS) break;   // 下辺は表の末尾でクリップ（オートグローしない）
          const srcRow = g[i % tileH];
          for (let j = 0; j < totalCols; j++) {
            const c = visAll[p0 + j]; if (c == null) break;   // 右端を超えたらクリップ
            const sv = srcRow[j % tileW]; this.setCell(r, c, sv != null ? sv : '', changes); placed.push({ r, c, i: i % tileH, j: j % tileW, v: sv != null ? sv : '' });
            lastC = c; lastR = r;
          }
        }
        after = { active: { r: sel.r0, c: sel.c0 }, extent: { r: lastR, c: lastC } };
      } else {
        // アクティブ列が隠し列だと（例: selectRow は active.c=0 を置く＝先頭列が hiddenColumns の時）以下の indexOf が -1 になり、
        // 貼り付けが1列ずれて先頭値が落ちる。可視列へスナップしてから起点を取る（setActive と同じ「隠し列に置かない」規則）。
        const r0 = this.active.r, c0 = this._snapVisCol(this.active.c);
        let maxw = 0; for (let i = 0; i < g.length; i++) maxw = Math.max(maxw, g[i].length);
        const p0 = visAll.indexOf(c0), availCols = visAll.length - p0;   // 貼り付けは可視列へ（隠し列をスキップ）
        // オートグロー時に伸ばせる上限行数（maxRows があればそこまで／無ければ無制限）。非オートグローは現状の ROWS。
        const capRows = this.pasteAutoGrow ? (this.maxRows || Infinity) : this.ROWS;
        // 範囲超過チェック（オプトイン）: 伸ばしても収まらない or 列がはみ出すなら貼り付けを中止してエラー通知（行生成の前に判定＝原子性）
        if (this.pasteOverflow === 'error' && (r0 + g.length > capRows || maxw > availCols)) {
          this._emit('pasteOverflow', {
            anchor: { r: r0, c: c0 }, height: g.length, width: maxw, rows: this.ROWS, cols: this.COLS,
            overRows: Math.max(0, r0 + g.length - capRows), overCols: Math.max(0, maxw - availCols),
          });
          return;  // 何も変更しない
        }
        // オートグロー: 不足分を先に一括生成（buildTable 1回・history 1コマンド）。超過は maxRows でクランプ、残りは pasteOverflow に従う。
        if (this.pasteAutoGrow && r0 + g.length > this.ROWS) {
          const target = this.maxRows ? Math.min(this.maxRows, r0 + g.length) : r0 + g.length;
          const grow = target - this.ROWS;
          if (grow > 0) this.insertRows(this.ROWS - 1, grow, 'below');
        }
        let lastC = c0;
        for (let i = 0; i < g.length; i++) for (let j = 0; j < g[i].length; j++) {
          const r = r0 + i, c = visAll[p0 + j]; if (r < this.ROWS && c != null) { this.setCell(r, c, g[i][j], changes); placed.push({ r, c, i, j, v: g[i][j] }); lastC = c; }
        }
        after = { active: { r: r0, c: c0 }, extent: { r: Math.min(this.ROWS - 1, r0 + g.length - 1), c: lastC } };
      }
      if (this.pendingCut) { const cs = this.pendingCut;
        // 切り取りの元は「貼れたセルの元」だけ消す。貼り付け先が読み取り専用・型や validator に合わず元に戻るセル（invalidMode 'revert'）の元は残す
        // ＝値が黙って消えない。貼り付け先と重なる元（A1:A2 を A2 へ）も消さない（入れたばかりの値を消してしまうため）。
        const hasRO = this._hasReadOnly(), rules = this._hasColRules() && !this._marksInvalid;
        const landed = new Set(), dest = new Set();
        for (const p of placed) {
          if (hasRO && this._isReadOnly(p.r, p.c)) continue;
          if (rules && !this._coerceCell(p.r, p.c, p.v).ok) continue;
          landed.add(p.i + ',' + p.j); dest.add(p.r + ',' + p.c);
        }
        for (let i = 0; i < cs.srcRows.length; i++) for (let j = 0; j < cs.srcCols.length; j++) {
          const r = cs.srcRows[i], c = cs.srcCols[j];
          if (landed.has(i + ',' + j) && !dest.has(r + ',' + c) && r < this.ROWS) this.setCell(r, c, '', changes);
        }
        this.pendingCut = null; this.copybox.style.display = 'none'; }
      if (this._coarse) this.copybox.style.display = 'none';   // タッチは Esc が無い＝貼り付けたら点線枠を消す（PCは Excel 流に Esc/編集まで残す）
      this.pushCmd(changes, before, after, 'paste');
      this.focusAndSelect(after);
      return after;
    }
    clearCopyMarquee() { this.copybox.style.display = 'none'; this.pendingCut = null; }

    _tdAtPoint(e) { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.closest ? el.closest('td[data-r]') : null; }
    // ポインタ Y から絶対行を算出（td が無い窓外/スペーサ上でも使える＝仮想スクロールのドラッグ用。一定行高モデル）。
    _rowFromPointerY(clientY) {
      const wr = this.wrap.getBoundingClientRect();
      const contentY = clientY - wr.top + this.wrap.scrollTop - (this.colHeaders ? (this._theadH || 0) : 0);
      return this._vRowAt(contentY);
    }
    // ポインタ X から列を算出（_colLefts 累積から。隠し列は飛ばす）。
    _colFromPointerX(clientX) {
      const wr = this.wrap.getBoundingClientRect(), x = clientX - wr.left + this.wrap.scrollLeft, L = this._colLefts;
      if (L) for (let c = this.COLS - 1; c >= 0; c--) if (!this._isHidden(c) && x >= L[c]) return c;
      return this.extent.c;
    }
    _stopAutoScroll() { if (this._asRAF) { try { cancelAnimationFrame(this._asRAF); } catch (_) {} this._asRAF = 0; } this._dragDir = 0; }
    _updateFillPreview(r, c, alt) {
      this._fillRow = r;
      const fr = this.fillRectFromPointer(r, c, this.filling.src, alt);
      if (fr) { this.placeRect(this.fillpreview, fr.r0, fr.c0, fr.r1, fr.c1); this.fillpreview.style.display = 'block'; }
      else this.fillpreview.style.display = 'none';
    }
    // フィル中のポインタ移動（マウス mousemove / タッチ touchmove 共通）。窓内はプレビュー更新、窓外は端自動スクロール。
    _fillMoveAt(clientX, clientY, alt) {
      const pt = { clientX, clientY, altKey: alt };
      const td = this._tdAtPoint(pt);
      if (td) { this._stopAutoScroll(); this._updateFillPreview(+td.dataset.r, +td.dataset.c, alt); }
      else this._edgeAutoScroll(pt, 'fill');
    }
    // フィル確定（マウス mouseup / タッチ touchend 共通）。copy=Ctrl/Cmd 相当（連番でなくコピー）。
    _finishFill(clientX, clientY, alt, copy) {
      this._stopAutoScroll();
      const pt = { clientX, clientY };
      // autoInsertRow: フィルハンドルをテーブル下端より下へドロップしたら、足りない行を追加（縦フィル時）
      if (this.fillAutoInsertRow && this.fillDirection !== 'horizontal' && !this._tdAtPoint(pt)) {
        const tb = this.table.getBoundingClientRect();
        let extra = Math.min(1000, Math.ceil((clientY - tb.bottom) / this.defRowH));
        if (this.maxRows) extra = Math.min(extra, this.maxRows - this.ROWS);   // maxRows で天井打ち
        if (extra > 0) {
          for (let i = 0; i < extra; i++) { this.data.push(new Array(this.COLS).fill('')); this.rowH.push(undefined); if (this._src) this._src.push({}); this.ROWS++; }
          this.buildTable();
        }
      }
      // 確定の対象セル: td があればそれ、無ければ（窓外）モデル幾何＝直近のフィル行/ポインタ位置から。
      const td = this._tdAtPoint(pt);
      const tr = td ? +td.dataset.r : (this._fillRow != null ? this._fillRow : this._rowFromPointerY(clientY));
      const tc = td ? +td.dataset.c : this._colFromPointerX(clientX);
      const fr = this.fillRectFromPointer(tr, tc, this.filling.src, alt);
      this.fillpreview.style.display = 'none';
      const src = this.filling.src; this.filling = null;
      if (fr) { this.doFill(src, fr, copy); this.selectRect(fr.r0, fr.c0, fr.r1, fr.c1); }
    }
    // セル範囲選択ドラッグのポインタ移動（マウス mousemove / タッチ touchmove 共通）。
    _dragMoveAt(clientX, clientY) {
      const pt = { clientX, clientY };
      const td = this._tdAtPoint(pt);
      if (td) { this._stopAutoScroll(); this.setExtent(+td.dataset.r, +td.dataset.c); }
      else this._edgeAutoScroll(pt, 'drag');   // 窓外/端＝自動スクロール＋モデル幾何で伸ばす
    }
    // ドラッグ/フィル中に上下端を越えたら自動スクロールしながら選択/プレビューを伸ばす。
    // 重要: 伸ばす先は「カウンタ加算」でなく常に【ポインタ位置の行】＝端を1pxだけ超えたら1行しか伸びない（暴走しない）。
    // 自動スクロール速度は端からのはみ出し量に比例（少し超えた＝ゆっくり / 大きく超えた＝速く）。
    _edgeAutoScroll(e, mode) {
      this._dragY = e.clientY; this._dragX = e.clientX; this._dragAlt = !!e.altKey; this._dragMode = mode;
      const r = this._rowFromPointerY(e.clientY), c = this._colFromPointerX(e.clientX);
      if (mode === 'drag') this._extendTo(r, c); else if (mode === 'sel') this._selApply(r, c); else this._updateFillPreview(r, c, this._dragAlt);   // まずポインタ位置のセルへ
      const wr = this.wrap.getBoundingClientRect();
      const headB = wr.top + (this.colHeaders ? (this._theadH || 0) : 0);   // 上端＝ヘッダ下
      const leftB = wr.left + this._frozenPaneW();                          // 左端＝固定ペイン(行番号+固定列)の右
      const past = e.clientY > wr.bottom || e.clientY < headB || e.clientX > wr.right || e.clientX < leftB;
      if (past && !this._asRAF) this._asRAF = requestAnimationFrame(() => this._autoScrollTick());
    }
    _autoScrollTick() {
      this._asRAF = 0;
      if (!this.dragging && !this.filling && !this._selDrag) return;
      const wr = this.wrap.getBoundingClientRect();
      const headB = wr.top + (this.colHeaders ? (this._theadH || 0) : 0), leftB = wr.left + this._frozenPaneW();
      const amp = d => Math.min(24, 2 + d * 0.2);   // px/フレーム＝はみ出し量に比例（上限24・暴走しない）
      let v = 0, vh = 0;
      if (this._dragY > wr.bottom) v = amp(this._dragY - wr.bottom); else if (this._dragY < headB) v = -amp(headB - this._dragY);
      if (this._dragX > wr.right) vh = amp(this._dragX - wr.right); else if (this._dragX < leftB) vh = -amp(leftB - this._dragX);
      if (v !== 0) {
        const before = this.wrap.scrollTop;
        this.wrap.scrollTop = Math.max(0, before + v);
        if (this.wrap.scrollTop !== before && this.virtual) this._renderWindow(this._vWindow(), false);   // 縦は仮想時のみ再窓（非仮想で呼ぶと tbody を壊す）
      }
      if (vh !== 0) this.wrap.scrollLeft = Math.max(0, this.wrap.scrollLeft + vh);   // 横は全列描画なので scrollLeft だけ
      const r = this._rowFromPointerY(this._dragY), c = this._colFromPointerX(this._dragX);   // 伸ばす先は常にポインタのセル
      if (this._dragMode === 'drag') this._extendTo(r, c); else if (this._dragMode === 'sel') this._selApply(r, c); else this._updateFillPreview(r, c, this._dragAlt);
      const maxTop = this.wrap.scrollHeight - this.wrap.clientHeight, maxLeft = this.wrap.scrollWidth - this.wrap.clientWidth;
      const vStuck = (v > 0 && this.wrap.scrollTop >= maxTop) || (v < 0 && this.wrap.scrollTop <= 0);
      const hStuck = (vh > 0 && this.wrap.scrollLeft >= maxLeft) || (vh < 0 && this.wrap.scrollLeft <= 0);
      if ((v !== 0 && !vStuck) || (vh !== 0 && !hStuck)) this._asRAF = requestAnimationFrame(() => this._autoScrollTick());
    }
    // setExtent の自動可視化(_vEnsureVisible)を伴わない版＝自動スクロールは _autoScrollTick が手動制御するため、二重スクロールを避ける。
    _extendTo(r, c) {
      const e = { r: this.clampR(r), c: this.clampC(c) };
      if (!this._beforeSel(this.active, e)) return;
      this.extent = e; this.updateSelectionUI(); this._fireSelection();
    }

    // display:none 中にビルドされた表はヘッダ高(_theadH)・ネスト段/固定行の sticky-top が 0 のまま固まる
    // （offsetHeight が 0 を返すため）。表示されて実寸が得られた時（ResizeObserver→_reflow）に測り直し、
    // 値が変わった時だけ依存レイアウトを貼り直して自己修復する。レスポンシブなヘッダ高変化にも効く。
    _remeasureHead() {
      if (!this.colHeaders || !this.table) return false;
      const thd = this.table.querySelector('thead');
      const h = thd ? thd.offsetHeight : 0;
      if (h === this._theadH) return false;                 // 変化なし（まだ非表示＝0のまま等）＝無駄な再適用をしない
      this._theadH = h;
      this.wrap.style.setProperty('--tg-header-height', h + 'px');   // scrollIntoView の scroll-margin-top を実寸へ
      this._applyHeaderSticky();                            // ネストヘッダの段積み（tr.offsetHeight 依存）
      this._applyFrozenRows();                              // 固定行の sticky-top はヘッダ高に依存
      return true;
    }

    // スクロール / リサイズでセル位置が動いた時、エディタと選択枠を貼り直す
    // 固定の部分（左＝行番号＋固定列・上＝見出し＋固定行）の幅・高さを CSS 変数に書く。読むだけの公開の値（docs/naming.md）＝
    // 表を作った時・列幅/行高/固定/見出し高が変わった時に最新にする（キー移動の scroll-margin にも使う）
    _syncPaneVars() {
      if (!this.wrap) return;
      this.wrap.style.setProperty('--tg-frozen-width', this._frozenPaneW() + 'px');
      this.wrap.style.setProperty('--tg-frozen-height', this._frozenPaneH() + 'px');
    }
    _reflow() {
      this._remeasureHead();
      this._syncPaneVars();   // display:none 中ビルドでヘッダ高が0固着→表示時に測り直して自己修復
      if ((this.stretchH && this.stretchH !== 'none') || this._hasFlex()) this._applyStretch();   // 枠幅が変わったら余白を再配分（flex は伸び縮み）
      this._buildGeomCache();   // 幅/枠が変わったので実測幾何を取り直す（リサイズ/ResizeObserver/window resize）
      if (this.virtual) this._renderWindow(this._vWindow(), false);   // 枠高が変われば窓行数も変わる＝窓を同期
      const td = this.activeTd(); if (!td) return;
      this.place(this.editor, td);
      if (this.select && this.select.style.display !== 'none') this.place(this.select, td);
      this.updateSelectionUI();
    }

    _bind() {
      if (this.virtual) this.wrap.addEventListener('scroll', () => this._vSync(), { passive: true });  // 仮想スクロール: 窓再描画
      // input と textarea(multiline) の両方に同じ編集入口リスナを張る（this.editor はアクティブ列で張り替わる）。
      [this._edInput, this._edMulti].forEach((ed) => {
        ed.addEventListener('keydown', (e) => this._onKey(e));
        // allowChars: 編集中に合わない文字を落とす（日本語入力は変換中は触らず、確定で落とす＝Chrome は確定の input が変換中扱いで来るので compositionend でも）
        const chars = (e) => { if (!(e && e.isComposing) && !this._imeOn && this.mode === 'edit' && ed === this.editor) this._filterEditorChars(); };
        ed.addEventListener('input', chars);
        // クリックで開いて、まだ打っていない入力欄の右クリックは表のメニュー（ほかの列のセルと同じ）。打ち始めたらブラウザのメニュー（文字の編集用）。
        ed.addEventListener('contextmenu', (e) => {
          if (!this.contextMenu || !this._clickOpenUntouched(ed)) return;
          const td = this.activeTd(); if (!td) return;
          if (this._openCtxMenu(td, e.clientX, e.clientY)) e.preventDefault();
        });
        // クリックで開いた編集（マーキーを残した）で打ち始めたら、ここでコピー/カットの点線を消す（Excel もセルに打つと切り取りが取り消される）
        ed.addEventListener('input', () => { if (this.mode === 'edit' && ed === this.editor && (this.pendingCut || this.copybox.style.display !== 'none')) this.clearCopyMarquee(); });
        ed.addEventListener('compositionstart', () => { this._imeOn = true; });
        ed.addEventListener('compositionend', () => { this._imeOn = false; chars(null); if (this._sortWait) this._sortWaitLater(); });
        // 貼り付けの主経路＝ネイティブ paste イベント（clipboardData.getData）。Ctrl+V のジェスチャー内で
        // 同期に読める＝許可プロンプト不要＋堅牢（readText の権限/非セキュア/非フォーカスで落ちる問題を回避）。
        // nav 中の editor は focus 代理なので native 挿入は常に止める（copyPaste=false でも挿入させない）。
        // 編集中は横取りせず native 貼付（1セルへの通常ペースト）に任せる。paste は beforeinput より先に来るため、
        // ここで preventDefault すれば beforeinput(insertFromPaste) の誤発火＝エディタ誤オープンも起きない。
        // 右クリックメニューの「貼り付け」/プログラム呼び出しは paste イベントを伴わないので paste()＝readText 経路を温存。
        ed.addEventListener('paste', (e) => {
          if (this.mode !== 'nav') {
            // クリックで開くエディタ（openOnClick）は「セルを選んだだけ」のつもり＝まだ1文字も打っていない所へ
            // 複数セル（タブか改行を含む・末尾の改行だけは1セル）を貼ったら、編集を取り消して表へ貼る（nav の Ctrl+V と同じ）。
            // キー/F2/ダブルクリックで始めた編集・打ち始めた後は従来どおり入力欄へ（Excel の編集中の貼り付けと同じ）。
            const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
            // 切り取りの途中（pendingCut）も表へ貼る＝入力欄に入れると元のセルが消えない（コピーの動きになる）。
            if (this._clickOpenUntouched(ed) && (this.pendingCut || /[\t\r\n]/.test(text.replace(/[\r\n]+$/, '')))) {
              e.preventDefault();
              const r = this.active.r, c = this.active.c, v = this.data[r][c];
              this._emit('editEnd', { r, c, key: this._key(c), oldValue: v, newValue: v, canceled: true });
              this.setActive(r, c);   // Esc と同じ取り消し（開く前の値のまま nav へ）
              if (this.copyPaste) this.pasteGrid(TssGrid.parseTSV(text));
            }
            return;
          }
          e.preventDefault();
          if (!this.copyPaste) return;
          const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
          const g = (text && text.length) ? TssGrid.parseTSV(text) : sharedClip;   // clipboard 空/非テキストは内部コピー buffer へフォールバック
          if (g && g.length) this.pasteGrid(g);
        });
        // inline エディタへ入力を通知（打った/変換確定した内容で候補を絞る用）
        ed.addEventListener('input', () => {
          if (this._inlineEd && this._inlineEd.onInput) { try { this._inlineEd.onInput(this.editor.value, this._inlineCtx); } catch (e) { TssGrid._fnError('editor.onInput', this._inlineEd.onInput, e); } }
        });
        ed.addEventListener('compositionstart', () => {
          if (this.mode !== 'nav') return;
          if (this._usesTextEditor(this.active.c)) this.startEdit(null, false);
        });
        ed.addEventListener('beforeinput', (e) => {
          if (this.mode !== 'nav' || !(e.inputType || '').startsWith('insert')) return;
          const c = this.active.c, t = this.getColumnType(c);
          // 読み取り専用で打った＝文字は入れず、打った文字を添えて知らせるだけ（全型共通）
          if (this._isReadOnly(this.active.r, c)) { e.preventDefault(); this._roAttempt(this.active.r, c, e.data); return; }
          if (this._usesTextEditor(c)) { this.startEdit(null, false); return; }  // text / multiline / parse・format 付き date・time
          e.preventDefault();
          if (this.getColumnDef(c).editor) this._openCustomEditor(this.active.r, c);   // カスタムエディタ
          else if (t === 'dropdown') this._openSelect();
          else if (t === 'date' || t === 'time') this.startEdit(this.data[this.active.r][c], true);  // ネイティブピッカー
          // checkbox は文字入力を無視（Space / クリックでトグル）
        });
        ed.addEventListener('blur', (e) => {
          this._edBlurAt = Date.now(); this._edBlurMode = this.mode;   // 番兵（iPhone の ＜ ＞）が「入力欄から来た」かを見分ける用
          if (this._customEditor) return;   // カスタムエディタが奪ったフォーカスでの blur は無視
          // inline エディタの補助ポップアップ（<select> 等）へフォーカスが移った blur は編集継続（閉じない）。
          const to = (e && e.relatedTarget) || document.activeElement;
          if (this._inlineEl && to && this._inlineEl.contains(to)) return;
          if (this.mode === 'edit' && (!this.select || this.select.style.display === 'none')) { this.commit(); this.toNav(); this.updateSelectionUI(); }
        });
      });
      this._edMulti.addEventListener('input', () => this._growMultiEditor());   // 入力で内容ぶん伸ばす（multiline のみ）
      // クリックで開いた編集（中身を全部選んだ＝選んだだけ）の上でダブルクリック＝普通の欄のダブルクリック・F2 と同じ「中身を直す」＝末尾にカーソル。
      // 1回目のクリックで開いた入力欄の上で起きるので、表（td）のダブルクリックの処理には届かない
      for (const ed of [this._edInput, this._edMulti]) ed.addEventListener('dblclick', () => {
        if (!this._clickOpenUntouched(ed)) return;
        this._editByClick = false;
        const n = ed.value.length; try { ed.setSelectionRange(n, n); } catch (_) {}
      });
      this.select.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this._commitSelect(); this._advance('enter', e.shiftKey); }
        else if (e.key === 'Tab') { e.preventDefault(); this._commitSelect(); this._advance('tab', e.shiftKey); }
        else if (e.key === 'Escape') { e.preventDefault(); this._cancelSelect(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          // ←→↑↓ はネイティブ <select> の「オプション変更」を止め、現在値を確定して隣セルへ移動（Excel 流の nav）。
          // これが無いと、未選択(空)のまま矢印を押すと select が選択肢を 空→先頭 に変え change が即確定＝「矢印で先頭が選ばれる」不具合になる。
          // リストが開いている時は OS ポップアップがキーを奪いこのハンドラは発火しない＝閉じて focus だけ残った時の誤爆のみ防ぐ。
          e.preventDefault();
          this._commitSelect();
          const r = this.active.r, c = this.active.c;
          if (e.key === 'ArrowUp') this.setActive(this._stepRowM(r, c, -1), c);
          else if (e.key === 'ArrowDown') this.setActive(this._stepRowM(r, c, 1), c);
          else if (e.key === 'ArrowLeft') this.setActive(r, this._stepNavCol(r, c, -1));
          else this.setActive(r, this._stepNavCol(r, c, 1));
        }
      });
      // 開いた <select>（まだ選んでいない＝選べば change で即確定して閉じる）の右クリック・貼り付けは、文字の列のセルと同じく表へ。
      // 一覧を開いて選んでいる途中は OS の一覧がキーとマウスを持つので、ここへは来ない。
      this.select.addEventListener('contextmenu', (e) => {
        if (!this.contextMenu || this.select.style.display === 'none') return;
        const td = this.activeTd(); if (!td) return;
        e.preventDefault();
        this._cancelSelect();   // 値を変えずに閉じる（_openCtxMenu の確定に任せると変わらない値を確定して undo が1つ増える）
        this._openCtxMenu(td, e.clientX, e.clientY);
      });
      // 貼り付けは document で受ける: Chrome は文字を打てない要素（<select>・ボタン）にフォーカスがある時、paste を body に送る＝select には来ない。
      this._on(document, 'paste', (e) => { if (this.select.style.display !== 'none' && document.activeElement === this.select) this._pasteOverPicker(e); }, true);
      for (const t of ['copy', 'cut']) this._on(document, t, (e) => { if (this.select.style.display !== 'none' && document.activeElement === this.select) this._copyOverPicker(e); }, true);
      this.select.addEventListener('blur', () => { if (!this._refocusSel && this.mode === 'edit' && this.select.style.display !== 'none') this._commitSelect(); });
      // 選択肢を選んだら即確定（移動はしない＝Excel と同様にそのセルに留まる）。
      // ネイティブの一覧で Enter/クリック確定すると change のみ発火し keydown(Enter) が来ないため、
      // ここでエディタへフォーカスを戻さないと以降キー操作が効かなくなる（カーソルキーがブラウザ既定に流れる）。
      this.select.addEventListener('change', () => {
        // タッチは文字入力欄へ戻さない（iOS はキーボード分ページを持ち上げ→次のタップの一覧が揺れる/離れる）。select の focus も外す＝次のタップで確実に「新しく focus」させる
        if (this.mode === 'edit' && this.select.style.display !== 'none') {
          this._commitSelect();
          if (this._coarse) { try { this.select.blur(); } catch (_) {} }   // 隠した後は blur 確定ハンドラは素通り
          this._navFocus();
          if (this.pickMoves) this._pickAdvance('enter', false);   // 選んだら進む（opt-in）
        }
      });
      // いま処理中の入力イベント（部品が commit を呼んだきっかけ＝Enter か・中のクリックか・外側のクリックか を _afterPick が見分ける）。
      // document の capture＝どの部品の listener より先に通る。同じタスクの中だけ有効。
      for (const t of ['keydown', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        this._on(document, t, (e) => { this._curEv = e; setTimeout(() => { if (this._curEv === e) this._curEv = null; }, 0); }, true);
      }

      this.table.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;   // 右/中クリックは選択ドラッグを開始しない（右は contextmenu で処理）
        const cls = e.target.classList;
        if (e.target.closest('.tg-row-delete-cell')) { e.preventDefault(); return; }   // 削除列: 選択ドラッグを始めない（実削除は click で）。preventDefault で🗑のテキスト選択も抑止
        if (cls && cls.contains('tg-col-grip')) { this._startColResize(e); return; }  // 列幅リサイズ
        if (cls && cls.contains('tg-row-grip')) { this._startRowResize(e); return; }  // 行高リサイズ
        if (cls && cls.contains('tg-row-move') && !this.rowReorderWhole) { this._startRowMove(e); return; }    // ⠿つまみドラッグ移動（'header'モードはセル全体扱い＝_onHeaderMouseDown 経由で選択も伴う）
        const th = e.target.closest('th');
        if (th) { this._onHeaderMouseDown(e, th); return; }   // 行/列/全体 選択
        const td = e.target.closest('td[data-r]'); if (!td) return;
        e.preventDefault();
        const r = +td.dataset.r, c = +td.dataset.c;
        // 同じセルでカスタムエディタが開いていたら、再クリックは「閉じるだけ」（トグル）
        const wasOpenHere = this._customEditor && this._customCell && this._customCell.r === r && this._customCell.c === c;
        // 押す前から「このセルだけ」を選択していたか（タッチの touchDropdown:'secondTap' ＝2回目のタップで開く判定用）
        const sp = this.getSelectedRange(), wasActiveHere = !this._headerSel && sp.r0 === r && sp.r1 === r && sp.c0 === c && sp.c1 === c;
        if (this.mode === 'edit') this._commitActive();
        if (e.shiftKey) { this.toNav(); this.setExtent(r, c); this.editor.focus(); return; }
        const byTouch = this._lastTouchEnd && Date.now() - this._lastTouchEnd < 1000;   // 指のタップから来た互換 mousedown か（タッチPCのマウスは除外）
        const ddTouch = byTouch && this.getColumnType(c) === 'dropdown';
        if (ddTouch) this._noEditorFocus = true;
        try { this.setActive(r, c); } finally { this._noEditorFocus = false; }
        this.dragging = true;
        // チェックボックスを直接クリックしたらトグル（範囲選択は阻害しない）
        if (e.target.classList && e.target.classList.contains('tg-checkbox')) { this.dragging = false; this._toggleCheckbox(r, c); return; }
        // ドロップダウンはシングルクリックで即開く。タッチで touchDropdown:'secondTap' なら1回目は選択だけ（丸ハンドルで範囲選択できる）・同じセルをもう一度タップで開く（スマホ版 Excel 流）
        if (this.getColumnType(c) === 'dropdown') {
          this.dragging = false;
          // 自前の一覧を開いていた同じセルの再タップ＝閉じるだけ（純正 select の再タップと同じトグル）。一覧は pointerdown で先に閉じているので印で判定
          const tg = this._ddListToggle; this._ddListToggle = null;
          if (wasOpenHere || (tg && tg.r === r && tg.c === c && Date.now() - tg.t < 800)) this._navFocus();
          else if (byTouch && this._touchDropdown(c) === 'secondTap' && !wasActiveHere) this._navFocus();   // 1回目＝選択だけ。文字入力欄にフォーカスしない＝プルダウン列でソフトキーボードを出さない
          // タッチも mousedown（iOS の互換イベント＝タップ扱い）で即開く。0da9292 と同じ経路が iPad 実測で最も安定（touchend 直開き/遅延/click 開きは悪化した）。
          // 文字入力欄が focus 中ならそのまま select へ focus を移す（先に blur しない＝キーボード→一覧の受け渡しを iOS に任せる）
          else this._openSelect();
        }
        // カスタムエディタが openOnClick を申告していれば、ドロップダウン同様シングルクリックで開く（再クリックは開かない＝トグル）
        else { const ed = this.getColumnDef(c).editor; if (ed && ed.openOnClick && !wasOpenHere) { this.dragging = false; if (ed.inline) { this._beginEdit(r, c, true); if (this.mode === 'edit') { this._editByClick = true; this._editOpenValue = this.editor.value; } } else this._openCustomEditor(r, c); } }   // inline は共有 input を開く（_beginEdit→toEdit→ed.open）
      });
      // ヘッダ全選択チェックは mousedown で処理済み。click のネイティブ・トグルを止めて二重反転を防ぐ
      this.table.addEventListener('click', (e) => {
        if (e.target.classList && e.target.classList.contains('tg-header-checkbox')) e.preventDefault();
        // 右端削除列の🗑クリック。通常は当該行を削除（remove_row と同一経路・1 undo で復活）。
        // 最後の1行（0行にはできない）は削除でなく「中身クリア（行は残す）」。minRows>1 のロック時は no-op（🗑 も無効表示）。
        const del = e.target.closest('.tg-row-delete-cell');
        if (del) {
          const tr = del.closest('tr[data-r]');
          if (tr) { const r = +tr.dataset.r; if (this.ROWS > Math.max(1, this.minRows)) this.deleteRows(r, r); else if (this.ROWS === 1) this.clearRow(r); }
        }
      });
      this.table.addEventListener('dblclick', (e) => {
        // 列境界グリップのダブルクリック＝オートフィット（Excel風）
        if (e.target.classList && e.target.classList.contains('tg-col-grip')) {
          const th = e.target.closest('th[data-c]'); if (th) this.autoSizeColumn(+th.dataset.c); return;
        }
        const td = e.target.closest('td[data-r]'); if (!td) return;
        // 指の素早い2回タップ（開く→閉じる）が dblclick になって開き直す＋入力欄 focus（キーボード）になるのを防ぐ。ドロップダウンはタップ単位で開閉済み
        if (this._lastTouchEnd && Date.now() - this._lastTouchEnd < 1000 && this.getColumnType(+td.dataset.c) === 'dropdown') return;
        this.setActive(+td.dataset.r, +td.dataset.c); this._beginEdit(this.active.r, this.active.c);
      });
      // フィル開始（掴む）＝マウスもタッチも同じ。touch は passive:false で preventDefault 可＝掴んだ瞬間スクロールしない。
      const _startFill = (e) => { e.preventDefault(); e.stopPropagation(); this.filling = { src: this.getSelectedRange() }; this._fillRow = null; };
      this.fillhandle.addEventListener('mousedown', _startFill);
      this.fillhandle.addEventListener('touchstart', (e) => { this._noCtxUntil = Date.now() + 1000; _startFill(e); }, { passive: false });
      // 選択の丸（左上・右下の角）: 引けば反対の角を起点に範囲を伸縮／動かさずに離せばメニュー（_endSelDrag）。
      const _startSel = (which) => (e) => {
        e.preventDefault(); e.stopPropagation();
        // 掴んだ時の範囲と角を記録。setActive は呼ばない＝選択を1セルに潰さない＆タッチでキーボードを出さない。
        if (this.select.style.display !== 'none') this._closeSelectQuiet();   // 開いたドロップダウンは値を変えずに閉じてから範囲選択へ
        const t = (e.touches && e.touches[0]) || e;
        this._selDrag = { which, s: this.getSelectedRange(), x: t.clientX, y: t.clientY, moved: false };
        this._noCtxUntil = Date.now() + 1000;
      };
      [['tl', this.selhTL], ['br', this.selhBR]].forEach(([w, el]) => {
        el.addEventListener('mousedown', _startSel(w));
        el.addEventListener('touchstart', _startSel(w), { passive: false });
      });
      // 溢れて … で切れたセルは、ホバー時に全文を title（ネイティブツールチップ）で出す。
      // 対象セルだけを初回ホバーで1回測るso軽い（redraw で td が作り直され _ellChk も消える）。ellipsis 未使用なら即 return＝ゼロコスト。
      this.table.addEventListener('mouseover', (e) => {
        const td = e.target.closest && e.target.closest('td');
        if (!td || td._ellChk) return;
        if (!this.ellipsis && !td.classList.contains('tg-ellipsis')) return;
        td._ellChk = 1;
        if (td.scrollWidth > td.clientWidth + 1 && !td.hasAttribute('title')) td.title = td.textContent;
      });
      // 右クリックメニュー（行/列の挿入・削除）
      this.table.addEventListener('contextmenu', (e) => this._onContextMenu(e));
      this.menuEl.addEventListener('mousedown', (e) => {
        e.preventDefault();   // メニュー内クリックでエディタの blur 確定を防ぐ
        const mi = e.target.closest('.tg-menu-item');
        if (!mi || mi.classList.contains('tg-disabled') || mi.classList.contains('tg-has-submenu')) return;  // 親項目は開くだけ
        const idx = mi.getAttribute('data-mi'); if (idx == null) return;
        this._hideMenu();
        const act = this._menuActions && this._menuActions[+idx];
        if (typeof act === 'function') act();
      });
      // メニュー外クリック / Esc / スクロールで閉じる
      this._docDown = (e) => { if (this.menuEl.style.display !== 'none' && !this.menuEl.contains(e.target)) this._hideMenu(); };
      this._on(document, 'mousedown', this._docDown, true);
      // タッチ: 次に触れた先が touchstart で preventDefault する要素（行番号/ハンドル/グリップ）だと互換 mousedown が出ず
      // _docDown が発火しない＝メニューが閉じない。touchstart キャプチャでも外側タップを拾って閉じる（メニュー内は除外）。
      this._on(document, 'touchstart', this._docDown, true);
      this._on(document, 'keydown', (e) => { if (e.key === 'Escape') this._hideMenu(); });
      this.wrap.addEventListener('scroll', () => this._hideMenu());
      // スクロール時は枠の位置合わせのみ（highlightRange を呼ばない＝ちらつき防止。
      // 枠はネイティブにスクロール追従するので、これは主に固定列の補正用）
      this.wrap.addEventListener('scroll', () => {
        const td = this.activeTd(); if (!td) { this._placeHandles(); return; }   // つまみは枠の外の層＝スクロールに付いて来ないので毎回置き直す（窓外なら隠す）
        this.place(this.editor, td);
        if (this.select && this.select.style.display !== 'none') this.place(this.select, td);
        this._placeOverlays();
      });
      // リサイズ追従: テーブルの寸法が変わったら選択枠を貼り直す（ウィンドウ／コンテナ幅変更など）
      if (typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(() => this._reflow());
        this._ro.observe(this.table); this._ro.observe(this.wrap);
        if (this.root) this._ro.observe(this.root);   // 置き場（親）の幅の変化＝flex 列の配り直し（枠が中身に合わせて縮む時は wrap だけでは気づけない）
      } else if (typeof window !== 'undefined' && window.addEventListener) {
        this._on(window, 'resize', () => this._reflow());
      }

      // document: 自分が掴んでる時だけ反応（複数インスタンスでも衝突しない）
      this._on(document, 'mousemove', (e) => {
        if (this._selDrag) { this._selMoveAt(e.clientX, e.clientY); return; }
        if (this.resizing) { this._resizeMoveAt(e.clientX, e.clientY); return; }
        if (this.rowMove) { this._rowMoveAt(e.clientX, e.clientY); return; }
        if (this.headerDrag) {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const th = el && el.closest ? el.closest('th') : null;
          if (th) {
            if (this.headerDrag === 'col' && th.dataset.c != null) this._extendCol(+th.dataset.c);
            else if (this.headerDrag === 'row' && th.dataset.r != null) this._extendRow(+th.dataset.r);
          }
          return;
        }
        if (this.dragging) this._dragMoveAt(e.clientX, e.clientY);
        else if (this.filling) this._fillMoveAt(e.clientX, e.clientY, e.altKey);
      });
      this._on(document, 'mouseup', (e) => {
        if (this._selDrag) { this._endSelDrag(); return; }   // 離した: 引いた＝端の丸の出し分けをやり直す／動かさず＝メニュー
        if (this.resizing) { this._resizeEnd(); return; }
        if (this.rowMove) { this._rowMoveEnd(); return; }
        if (this.headerDrag) { this.headerDrag = null; return; }
        if (this.dragging) { this.dragging = false; this._stopAutoScroll(); return; }
        if (this.filling) this._finishFill(e.clientX, e.clientY, e.altKey, e.ctrlKey || e.metaKey);
      });
      // タッチ開始: ①列見出しの境目=列幅 ②行番号セル=タップ選択/ドラッグ移動/下端で高さ変更 ③フィル■は別途。
      this.table.addEventListener('touchstart', (e) => {
        this._coarse = true;   // 一度でも指で触れたら以降タッチUI（選択ハンドル）を出す＝matchMedia 頼みをやめ確実化
        const t = e.touches[0]; if (!t) return;
        const cls = e.target.classList;
        // ② 列幅リサイズ（列見出しの右端グリップ）＝即開始
        if (cls && cls.contains('tg-col-grip')) {
          e.preventDefault(); this._noCtxUntil = Date.now() + 1000;
          this._startColResize({ target: e.target, clientX: t.clientX, clientY: t.clientY, preventDefault() {}, stopPropagation() {} });
          return;
        }
        // ③ 行番号セル（行ヘッダ）＝タップ=行選択 / 縦ドラッグ=行移動 / 下端ドラッグ=高さ変更（touchmove で確定）
        const rth = e.target.closest && e.target.closest('th[data-r]');
        if (rth && rth.dataset.r != null) {
          const b = rth.getBoundingClientRect();
          const nearBottom = !!this.resizeRows && (b.bottom - t.clientY) <= 12;
          this._rowTouch = { r: +rth.dataset.r, th: rth, x: t.clientX, y: t.clientY, top: b.top, bottom: b.bottom, nearBottom, started: null, lp: false };
          this._noCtxUntil = Date.now() + 1500;   // ネイティブ長押しメニューは抑制し、下の自前タイマーで行メニューを出す（二重防止）
          // 自前の長押しタイマー: 指が静止したまま時間が来たら「長押し成立」＝行を選択して合図（Android は短く振動）。
          // メニューは指を離した時に出す（_endTouch）＝長押ししてから引いた時はメニューを一度も出さずに行移動へ。
          // 行番号 touchstart は preventDefault 済み＝互換 click が出ないので、離した直後にメニューが即閉じすることはない。
          this._clearRowLp();
          this._rowLp = setTimeout(() => {
            const rt = this._rowTouch;
            if (!rt || rt.started) return;   // 既に移動/リサイズへ化けていたら何もしない
            rt.lp = true;
            const rr = rt.r, s = this.getSelectedRange();
            const inDj = this._headerSel === 'row' && this._selRows && this._selRows.has(rr);
            if (!inDj && !(rr >= s.r0 && rr <= s.r1)) this.selectRow(rr);   // 対象行を選択（既存選択の中ならそのまま＝複数行削除に使える）
            try { if (navigator.vibrate) navigator.vibrate(12); } catch (_) {}
          }, 500);
          e.preventDefault();
          return;
        }
        // セル／列見出し／隅＝touchstart は止めない（タップ=選択/編集・スクロールはブラウザに任せる）。
        // 長押しメニューは自前タイマー（iOS Safari は長押しで contextmenu を出さない＝ネイティブ任せだと出ない）。
        // 指が動いた(スクロール)・2本指・離した で取り消し。Android はネイティブ contextmenu も来るので先着1回だけ出す。
        const lpTarget = e.target.closest && (e.target.closest('td[data-r]') || e.target.closest('th'));
        this._startCellLp(lpTarget, t, e.touches.length);
      }, { passive: false });
      // 開いたドロップダウン（<select>はtable外のオーバーレイ）上の長押しも、そのセルのメニューにする。
      this.select.addEventListener('touchstart', (e) => {
        this._coarse = true;
        const t = e.touches[0]; if (!t) return;
        this._startCellLp(this.activeTd(), t, e.touches.length);
        if (this._cellTouch) this._cellTouch.fromSelect = true;   // <select> 自体のタップはネイティブに任せる（_endTouch の直開き対象外）
      }, { passive: true });
      // タッチ移動: 選択ハンドル／行番号のドラッグ判定／掴んでるジェスチャの駆動。
      this._on(document, 'touchmove', (e) => {
        const t = e.touches[0]; if (!t) return;
        if (this._cellTouch && !this._cellTouch.menu && (e.touches.length > 1 || Math.abs(t.clientX - this._cellTouch.x) > 10 || Math.abs(t.clientY - this._cellTouch.y) > 10)) this._clearCellLp();   // スクロール/ピンチ＝長押しではない
        if (this._selDrag) { e.preventDefault(); this._selMoveAt(t.clientX, t.clientY); return; }
        // 行番号セル: しきい値(指タップのブレより大きめ=12px)を超えたら「移動」か「高さ変更」を開始（下端は高さ）
        // 長押し成立(rt.lp)後でも、そのまま指を動かしたら移動（掴んで待ってから引く癖を吸収・メニューは離した時だけ）。
        if (this._rowTouch && !this._rowTouch.started) {
          const dx = t.clientX - this._rowTouch.x, dy = t.clientY - this._rowTouch.y;
          if (Math.abs(dy) > 12 || Math.abs(dx) > 12) {
            this._clearRowLp();   // 動いた＝ドラッグ確定。長押しタイマーは解除（移動と排他）
            const pe = { target: this._rowTouch.th, clientX: this._rowTouch.x, clientY: this._rowTouch.y, preventDefault() {}, stopPropagation() {} };
            if (this._rowTouch.nearBottom) { this._rowTouch.started = 'resize'; this._startRowResize(pe); }
            else { this._rowTouch.started = 'move'; this._startRowMove(pe); }
          }
        }
        if (!this.filling && !this.resizing && !this.rowMove) return;
        e.preventDefault();
        this._touchXY = { x: t.clientX, y: t.clientY };   // touchend が座標を持たない時の保険
        if (this.resizing) { this._resizeMoveAt(t.clientX, t.clientY); return; }
        if (this.rowMove) { this._rowMoveAt(t.clientX, t.clientY); return; }
        this._fillMoveAt(t.clientX, t.clientY, false);   // タッチは Alt 相当なし＝連番/コピーはパターンから推定
      }, { passive: false });
      const _endTouch = (e) => {
        this._lastTouchEnd = Date.now();   // 直後の互換 mousedown を「指のタップ」と見分ける用
        if (this._cellTouch) {
          const ct = this._cellTouch; this._clearCellLp();
          // 長押しでメニューを出した指を離した＝互換 mousedown/click を止める（出すと選択が動き、メニュー外クリック扱いで即閉じる）
          if (ct.menu) { if (e.cancelable) e.preventDefault(); return; }
          // 動かさず短く離した＝タップ。Excel流（secondTap）のドロップダウンのセルはここで直接処理（互換 mousedown/click は止める）。
          // 標準（tap）は互換 mousedown で開く＝iOS がタップとして扱う経路（touchend 直開きは iPad 実測で不安定だった）
          const td = ct.target.matches && ct.target.matches('td[data-r]') ? ct.target : null;
          if (td && !ct.fromSelect && e.type === 'touchend' && e.cancelable && Date.now() - ct.t0 < 500 && td.isConnected
              && !this.filling && !this.resizing && !this.rowMove && !this._selDrag && this.getColumnType(+td.dataset.c) === 'dropdown'
              && this._touchDropdown(+td.dataset.c) === 'secondTap') {
            e.preventDefault();
            this._touchDropdownTap(+td.dataset.r, +td.dataset.c);
            return;
          }
          // 一覧（iPad はポップオーバー）が開いたまま別セルをタップ＝iOS はこのタップを「一覧を閉じる」に使い、互換 mousedown を出さない（iPad 実測）。
          // ここで即座に選択を移す（待つとカーソルが遅れて動き違和感）。ドロップダウンなら select をそのセルに置く＝次のタップは select 自身に当たり iOS がネイティブに開く。
          // 互換 mousedown が続いた場合も、そちらが確定→選択→開くをやり直すだけ（冪等）
          if (td && !ct.fromSelect && e.type === 'touchend' && Date.now() - ct.t0 < 500 && document.activeElement === this.select && this.select.style.display !== 'none') {
            this._afterDismissTap(+td.dataset.r, +td.dataset.c);
          }
        }
        if (this._selDrag) { this._endSelDrag(); return; }   // 離した: 引いた＝端の丸の出し分けをやり直す／動かさず＝メニュー
        if (this._rowTouch) {
          this._clearRowLp();
          const rt = this._rowTouch; this._rowTouch = null;
          if (rt.lp && !rt.started) {   // 長押しして動かさず離した＝ここで行メニュー（選択は成立時に済み）
            this._menuCtx = { on: 'row', r: rt.r, c: -1 };
            this._showMenu(rt.x, rt.y);
            return;
          }
          if (rt.started === 'resize') { this._resizeEnd(); return; }
          if (rt.started === 'move') {
            // 開始した行の範囲(±8px の余白)の中で離した＝「タップ」とみなして必ず行選択（指ブレ・境界を吸収）。
            const ct = (e.changedTouches && e.changedTouches[0]) || null;
            const y = ct ? ct.clientY : (this._touchXY ? this._touchXY.y : rt.y);
            if (y >= rt.top - 8 && y <= rt.bottom + 8) { this.rowMove = null; this.resizeGuide.style.display = 'none'; this.selectRow(rt.r); }
            else this._rowMoveEnd();   // 開始行から明確に外れた所で離した＝本当に移動
            return;
          }
          this.selectRow(rt.r); return;   // 動かさずタップ＝行選択
        }
        if (this.resizing) { this._resizeEnd(); return; }
        if (this.rowMove) { this._rowMoveEnd(); return; }
        if (!this.filling) return;
        const t = (e.changedTouches && e.changedTouches[0]) || null;
        const xy = t ? { x: t.clientX, y: t.clientY } : this._touchXY;   // 窓外/異常終了でも最後の位置で確定
        if (xy) this._finishFill(xy.x, xy.y, false, false);
        else { this.filling = null; this.fillpreview.style.display = 'none'; this._stopAutoScroll(); }
      };
      this._on(document, 'touchend', _endTouch);
      this._on(document, 'touchcancel', _endTouch);
    }

    // ---- 型に応じた編集の入口 ----
    _beginEdit(r, c, quiet) {
      // 読み取り専用: F2・ダブルクリックは「変えようとした」＝知らせる。クリックで開く系（openOnClick）は移動しただけ＝quiet で黙る。
      if (this._isReadOnly(r, c)) { if (!quiet) this._roAttempt(r, c); return; }
      // 編集開始でコピー/カットのマーキー（点線）を消す（dropdown/checkbox/カスタム含む）。
      // ただしクリックで開いた時（quiet＝openOnClick）は「セルを選んだだけ」＝残す（Excel もクリックだけでは切り取りを取り消さない）。
      // 打ち始めたら消す（editor の input）。
      if (!quiet) this.clearCopyMarquee();
      const _ed = this.getColumnDef(c).editor;
      if (_ed && !_ed.inline) { this._openCustomEditor(r, c); return; }   // カスタムエディタ（inline は共有 input の経路へ落として startEdit が open する）
      const t = this.getColumnType(c);
      if (t === 'checkbox') { this._toggleCheckbox(r, c); return; }
      if (t === 'dropdown') { this._openSelect(); return; }
      this._keepMarquee = !!quiet;
      try { this.startEdit(this._editText(r, c), true); } finally { this._keepMarquee = false; }
      // 中身を全部選ぶ＝打てば丸ごと置き換わる。クリックで開いた編集（openOnClick・quiet）は「セルを選んだだけ」＝普通の欄で打つのと同じに置き換える
      // （候補の部品などで、打った文字が元の値の後ろにつながっていた）。F2 は普通の欄と同じく末尾につなげる。
      // selectOnEdit（列が最優先、無ければエディタの申告）が true なら F2 でも全部選ぶ（時刻/日付ピッカー等）、false ならクリックでも選ばない。
      const _se = this.getColumnDef(c).selectOnEdit;
      if ((_se != null ? _se : (quiet || (_ed && _ed.selectOnEdit))) && this.editor.select) { try { this.editor.select(); } catch (_) {} }
    }
    // カスタムエディタ口（base-editor 相当）。columns[c].editor = オブジェクト or ()=>オブジェクト。
    // 契約: editor.open({ grid, r, c, value, td, commit(value), cancel() }) / 任意で editor.close()。
    // 確定は commit→pushCmd（関所）を通すので検証/整形/読取専用が効く。
    _openCustomEditor(r, c, edOverride) {
      if (this._isReadOnly(r, c)) return;
      const def = edOverride || this.getColumnDef(c).editor, ed = typeof def === 'function' ? def() : def;
      if (!ed || typeof ed.open !== 'function') return;
      this._customEditor = ed; this._customCell = { r, c }; this.mode = 'edit';
      // openOnClick のエディタ（プルダウン同様）は開いている間もフィルハンドルを出す＝そのまま埋められる
      this._customKeepHandle = !!ed.openOnClick;
      if (this._customKeepHandle) this._placeOverlays(); else this.fillhandle.style.display = 'none';
      let done = false;
      // ポップアップ型（TssCombo・TssCascade 等）が開いている間の貼り付けは表へ（_pasteOverPicker）。フォーカスは共有 input か、
      // body に出した小窓の中。小窓の中の文字欄（「その他」の自由入力など）と、ほかの表の中は対象外＝そのまま。
      const onPaste = (e) => {
        if (done) return;
        const t = e.target;
        if (t !== this.editor) {
          if (!t || !t.closest || t.closest('.tssgrid')) return;
          if (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName)) return;
        }
        if (e.type === 'paste') this._pasteOverPicker(e); else this._copyOverPicker(e);   // コピー・切り取りも同じ（表の入力欄に来たキーは本体の keydown が処理済み＝ここへは来ない）
      };
      for (const t of ['paste', 'copy', 'cut']) document.addEventListener(t, onPaste, true);
      const finish = () => { done = true; for (const t of ['paste', 'copy', 'cut']) document.removeEventListener(t, onPaste, true); if (ed.close) { try { ed.close(); } catch (_) {} } this._customEditor = null; this._customCell = null; this._customKeepHandle = false; this.mode = 'nav'; if (this._sortWait) this._sortWaitLater(); };
      const commit = (val) => {
        if (done) return; finish();
        const before = this.snapSel(), changes = [], oldValue = this.data[r][c];   // 前の値は書き換える前に取る（新しい値で知らせていた）
        this.setCell(r, c, this._cellStr(val), changes);
        this.pushCmd(changes, before, this.snapSel(), 'edit');
        this._emit('editEnd', { r, c, key: this._key(c), oldValue, newValue: this.data[r][c], canceled: false });
        this._afterPick(r, c, false);   // 表へフォーカスを戻す（小窓が消えて body に落ちたまま＝キーが効かない・カーソルが灰色、を防ぐ）＋進む
      };
      const cancel = () => { if (done) return; finish(); this.setActive(r, c); this._emit('editEnd', { r, c, key: this._key(c), oldValue: this.data[r][c], newValue: this.data[r][c], canceled: true }); };
      this._customCancel = cancel;
      try { ed.open({ ...this._ctx(r, c), value: this.data[r][c], td: this.cellEl(r, c), commit, cancel, ...this._dateCtx(c) }); } catch (e) { TssGrid._cbError('editor.open', e); finish(); }
      this._emit('editStart', { r, c, key: this._key(c), value: this.data[r][c] });
    }
    // 部品の commit の後始末: 進むか残るかを決め、表へフォーカスを戻す。
    //   Enter/Tab で決めた → enterMoves/tabMoves へ（inline は本体の keydown が進めるので触らない）
    //   クリックで決めた（押した所が閉じた一覧ごと消えた）→ pickMoves の時だけ enterMoves へ
    //   外側を押して確定（time・datetime 等）・きっかけ不明 → 動かない
    _afterPick(r, c, inline) {
      const e = this._curEv, k = e && e.type === 'keydown' ? e.key : null;
      let dir = null;
      if (k === 'Enter' || k === 'Tab') { if (!inline && !(e.target && this.root.contains(e.target))) dir = k === 'Enter' ? 'enter' : 'tab'; }   // 表の入力欄に来たキーは本体の keydown が進める（二重に進まない）
      else if (e && !k && this.pickMoves && e.target && !e.target.isConnected) dir = 'enter';
      if (dir && this.active.r === r && this.active.c === c) { this._pickAdvance(dir, !!e.shiftKey); return; }
      const ae = document.activeElement;
      if (!ae || ae === document.body || !ae.isConnected) this._navFocus();   // 外側の入力欄などへ移ったフォーカスは奪わない
    }
    _pickAdvance(dir, shift) {
      const nf = this._noEditorFocus; if (this._coarse) this._noEditorFocus = true;   // タッチはキーボードを出さない
      try { this._advance(dir, shift); } finally { this._noEditorFocus = nf; }
      if (this._coarse) this._navFocus();
    }
    _commitActive() {
      if (this._customEditor) { if (this._customCancel) this._customCancel(); return; }   // カスタム編集中の外側操作は取消
      if (this.select && this.select.style.display !== 'none') this._commitSelect();
      else this.commit();
    }
    // checkbox: ON/OFF をトグルして関所を通す
    _toggleCheckbox(r, c) {
      if (this._isReadOnly(r, c)) { this._roAttempt(r, c); return; }  // 読み取り専用はトグル不可（知らせだけ）
      const cur = this.data[r][c];
      if (this.getColumnDef(c).radio && this._isCheckedVal(c, cur)) return;   // radio: 入っている行をもう一度押しても外れない（ふつうのラジオと同じ。外すのは setValue / setColumnChecked(c,false)）
      const nv = this._isCheckedVal(c, cur) ? this._cbUnchecked(c) : this._cbChecked(c);
      const before = this.snapSel(), changes = [];
      this.setCell(r, c, nv, changes);
      this.pushCmd(changes, before, this.snapSel(), 'edit');
    }
    // dropdown: <select> を開く
    _openSelect(o) {
      const noFocus = !!o && o.focus === false;   // タッチ: セル上に置くだけ（次のタップは select 自身に当たり iOS がネイティブに開く）
      const r = this.active.r, c = this.active.c, cfg = this.getColumnDef(c);
      if (this._isReadOnly(r, c)) return;  // 読み取り専用は <select> を開かない
      if (this._coarse && this._touchPicker(c) === 'list') { this._openTouchList(r, c); return; }   // タッチ: 自前の一覧
      const opts = this._optList(c, r), values = opts.map(o => o.value), cur = this.data[r][c];
      const allowEmpty = cfg.allowEmpty !== false;   // 既定: クリア用の空オプションを先頭に付ける
      let html = allowEmpty ? '<option value=""></option>' : '';
      for (const o of opts) html += '<option value="' + TssGrid.esc(o.value) + '">' + TssGrid.esc(o.label) + '</option>';   // value↔label 分離
      this.select.innerHTML = html;
      this.select.value = values.includes(cur) ? cur : (allowEmpty ? '' : (values[0] || ''));   // 保存は value。空不可なら先頭候補
      this.mode = 'edit';
      this.place(this.select, this.activeTd());
      this.select.style.display = 'block';
      // 既に select にフォーカスが残っている（iOS は一覧を閉じても focus が残る）と focus() が無変化＝iOS は一覧を開かない。一度外してから当て直す。
      if (document.activeElement === this.select) { this._refocusSel = true; try { this.select.blur(); } catch (_) {} finally { this._refocusSel = false; } }   // blur 確定ハンドラは素通し
      if (!noFocus) { try { this.select.focus({ preventScroll: true }); } catch (_) { this.select.focus(); } }   // iOS: フォーカスでページを動かさない（揺れで一覧が離れる/閉じるのを防ぐ）
      this.updateSelectionUI();  // ドロップダウンを開いてもフィルハンドルは出したまま
      // ネイティブの選択肢リストまで開く（.focus() だけでは開かない）。未対応/非ユーザー操作時は黙って無視。
      if (!noFocus && typeof this.select.showPicker === 'function') { try { this.select.showPicker(); } catch (_) {} }
      this._emit('editStart', { r, c, key: this._key(c), value: cur });
    }
    // タッチのドロップダウン（touchPicker:'list'）: 表が出す自前の一覧。開閉・確定・取消はカスタムエディタの共通経路（_openCustomEditor）に乗せる。
    // iOS 純正ピッカーと違い、①一覧が開いたまま別セルをタップ→そのタップで次の一覧が開く ②タップ直後でなくても開ける ③キーボードの出入りで閉じない。
    _openTouchList(r, c) {
      const g = this, cfg = this.getColumnDef(c), cur = this.data[r][c] == null ? '' : String(this.data[r][c]);
      const items = (cfg.allowEmpty !== false ? [{ value: '', label: '' }] : []).concat(this._optList(c, r));
      let pop = null, raf = 0, hi = -1, onOut = null, onKey = null, onMove = null;
      const place = () => {   // セルの下（入らなければ上）。表/ページのスクロール・キーボードの出入りに追従
        raf = 0; if (!pop) return;
        const td = g.cellEl(r, c); if (!td || !td.isConnected) return;
        const b = td.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth;
        pop.style.minWidth = Math.max(b.width, 140) + 'px';
        const h = pop.offsetHeight, w = pop.offsetWidth, below = vh - b.bottom;
        pop.style.top = ((below >= h || below >= b.top) ? b.bottom : Math.max(0, b.top - h)) + 'px';
        pop.style.left = Math.max(0, Math.min(b.left, vw - w)) + 'px';
      };
      const req = () => { if (!raf) raf = requestAnimationFrame(place); };
      const setHi = (i) => { const els = pop.children; if (hi >= 0 && els[hi]) els[hi].classList.remove('tg-active'); hi = i; if (els[i]) { els[i].classList.add('tg-active'); const e = els[i]; if (e.offsetTop < pop.scrollTop) pop.scrollTop = e.offsetTop; else if (e.offsetTop + e.offsetHeight > pop.scrollTop + pop.clientHeight) pop.scrollTop = e.offsetTop + e.offsetHeight - pop.clientHeight; } };
      const ed = {
        _tgTouchList: true, openOnClick: true,
        open(ctx) {
          pop = document.createElement('div'); pop.className = 'tg-dropdown-list'; pop.setAttribute('role', 'listbox');
          items.forEach((o) => {
            const it = document.createElement('div');
            it.className = 'tg-dropdown-item' + (o.value === '' ? ' tg-dropdown-empty' : '') + (String(o.value) === cur ? ' tg-selected' : '');
            it.textContent = o.value === '' ? '—' : o.label; it.setAttribute('role', 'option');
            it.addEventListener('click', (e) => { e.preventDefault(); ctx.commit(o.value); });   // スクロールした指では click は来ない＝誤選択しない
            pop.appendChild(it);
          });
          g.root.appendChild(pop);   // root 内＝テーマ変数を継ぐ（fixed なので表のスクロール枠で切れない）
          place();
          const on = pop.querySelector('.tg-selected'); if (on) pop.scrollTop = on.offsetTop - (pop.clientHeight - on.offsetHeight) / 2;
          // 一覧の外を押した＝取消（文字入力欄に focus しない＝キーボードを出さない）。そのまま別のプルダウンセルなら mousedown で次が開く
          onOut = (e) => {
            if (pop && pop.contains(e.target)) return;
            const td = e.target.closest && e.target.closest('td[data-r]');
            if (td && g.root.contains(td) && +td.dataset.r === r && +td.dataset.c === c) g._ddListToggle = { r, c, t: Date.now() };   // 同じセルの再タップ＝閉じるだけ
            g._noEditorFocus = true; try { ctx.cancel(); } finally { g._noEditorFocus = false; }
          };
          onKey = (e) => {   // 外付けキーボード
            const n = items.length; let k = true;
            if (e.key === 'ArrowDown') setHi(hi < 0 ? 0 : (hi + 1) % n);
            else if (e.key === 'ArrowUp') setHi(hi < 0 ? n - 1 : (hi - 1 + n) % n);
            else if (e.key === 'Enter') { if (hi >= 0) ctx.commit(items[hi].value); else ctx.cancel(); }
            else if (e.key === 'Escape' || e.key === 'Tab') ctx.cancel();
            else k = false;
            if (k) { e.preventDefault(); e.stopPropagation(); }
          };
          onMove = req;
          document.addEventListener('pointerdown', onOut, true);
          document.addEventListener('keydown', onKey, true);
          window.addEventListener('scroll', onMove, true); window.addEventListener('resize', onMove);
          if (window.visualViewport) { visualViewport.addEventListener('resize', onMove); visualViewport.addEventListener('scroll', onMove); }
        },
        close() {
          if (raf) cancelAnimationFrame(raf); raf = 0;
          document.removeEventListener('pointerdown', onOut, true);
          document.removeEventListener('keydown', onKey, true);
          window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove);
          if (window.visualViewport) { visualViewport.removeEventListener('resize', onMove); visualViewport.removeEventListener('scroll', onMove); }
          if (pop) { pop.remove(); pop = null; }
        },
      };
      this._dropSoftKeyboard();   // 日付などの入力欄から来た＝キーボードを下ろす（一覧は揺れに追従するので閉じない）
      this._openCustomEditor(r, c, ed);
    }
    _commitSelect() {
      const r = this.active.r, c = this.active.c, oldValue = this.data[r][c], v = this.select.value;
      this.select.style.display = 'none'; this.mode = 'nav';
      const before = this.snapSel(), changes = [];
      this.setCell(r, c, v, changes);
      this.pushCmd(changes, before, this.snapSel(), 'edit');
      this._emit('editEnd', { r, c, key: this._key(c), oldValue, newValue: this.data[r][c], canceled: false });
    }
    // 値を変えずにドロップダウンを閉じる（_cancelSelect と違い setActive/フォーカスをしない＝選択保持・タッチでキーボードを出さない）
    _closeSelectQuiet() {
      const r = this.active.r, c = this.active.c, v = this.data[r][c];
      this.select.style.display = 'none'; this.mode = 'nav';   // 先に隠す＝select の blur 確定ハンドラを素通り
      try { this.select.blur(); } catch (_) {}
      this._emit('editEnd', { r, c, key: this._key(c), oldValue: v, newValue: v, canceled: true });
    }
    _cancelSelect() {
      const r = this.active.r, c = this.active.c, v = this.data[r][c];
      this.select.style.display = 'none';
      this._emit('editEnd', { r, c, key: this._key(c), oldValue: v, newValue: v, canceled: true });
      this.setActive(r, c);
    }

    // 確定キーの移動。dir は enterMoves/tabMoves の値、reverse は Shift 押下。
    _moveBy(dir, reverse) {
      const D = { down: [1, 0], up: [-1, 0], right: [0, 1], left: [0, -1], none: [0, 0] };
      let [dr, dc] = D[dir] || D.down;
      if (reverse) { dr = -dr; dc = -dc; }
      let r = this.active.r, c = this.active.c;
      // navSkipReadOnly 時は readonly セルを飛ばして次の編集可能セルまで送る（伝票入力向け）。
      // OFF 時はループは1回で抜け＝従来挙動と完全同一（回帰ゼロ）。
      for (let g = 0, lim = this.ROWS * this.COLS + 2; g < lim; g++) {
        let nr = r, nc = c;
        if (dc !== 0) {   // 横移動は隠し列をスキップ＋結合幅を跨ぐ
          const stepc = this._stepNavCol(r, c, dc > 0 ? 1 : -1);   // skipNav の列は飛ばす
          if (stepc !== c) nc = stepc;
          else if (this.autoWrapRow) { nc = this._edgeNavCol(dc > 0 ? 1 : -1); nr = r + (dc > 0 ? 1 : -1); }
        }
        if (dr !== 0) {
          nr = this._stepRowM(r, c, dr > 0 ? 1 : -1);   // 縦移動は結合高を跨ぐ
          if (this.autoWrapCol) {   // 縦の端で列送り（送り先も可視列）
            if (nr >= this.ROWS) { nr = 0; nc = this._stepNavCol(r, c, 1); }
            else if (nr < 0) { nr = this.ROWS - 1; nc = this._stepNavCol(r, c, -1); }
          }
        }
        if (nr === r && nc === c) break;                                       // 端で動かない＝終了
        r = nr; c = nc;
        if (r < 0 || r >= this.ROWS || c < 0 || c >= this.COLS) break;          // 範囲外＝setActive のクランプに委ねる
        if (!this.navSkipReadOnly || !this._isReadOnly(r, c)) break;            // skip無効 or readonly でない＝確定
      }
      this.setActive(r, c);
    }

    _onKey(e) {
      const composing = e.isComposing || e.keyCode === 229;
      // onBeforeKeyDown: グリッドより先にユーザーへ。false / preventDefault で既定を止める。
      if (this._has('beforeKeyDown') && (!this._emit('beforeKeyDown', { event: e }) || e.defaultPrevented)) return;
      // inline エディタにもキーを先に渡す（IME 変換中も渡す＝「変換中の↑↓は奪わない」実装を書けるように。
      // 本体の `if (composing) return` より前＝エディタ側で isComposing/keyCode 229 を見て手を引ける）。false で既定を止める。
      if (this._inlineEd && this._inlineEd.onKeyDown) {
        let r; try { r = this._inlineEd.onKeyDown(e, this._inlineCtx); } catch (err) { TssGrid._fnError('editor.onKeyDown', this._inlineEd.onKeyDown, err); }
        if (r === false || e.defaultPrevented) return;
      }
      // カスタムショートカット（IME 変換中は除く）
      if (!composing && this._runShortcuts(e)) return;
      if (this.mode === 'edit') {
        if (composing) return;
        if (this.editor === this._edMulti && e.key === 'Enter') {   // multiline: 案1 Enter=改行/Ctrl+Enter=確定, 案2 Enter=確定/Alt+Enter=改行
          const commit = this.multilineEnter === 'newline' ? (e.ctrlKey || e.metaKey) : !e.altKey;
          e.preventDefault();
          if (commit) { this.commit(); this._advance('enter', e.shiftKey); } else this._insertText('\n');
          return;
        }
        if (e.key === 'Enter') { e.preventDefault(); this.commit(); this._advance('enter', e.shiftKey); return; }
        if (e.key === 'Tab') { e.preventDefault(); this.commit(); this._advance('tab', e.shiftKey); return; }
        // Esc／編集中の Ctrl+Z ＝ この編集をキャンセルして元値に戻す（nav へ）。
        // input ベース編集では「打ち始め」時に元値が input に入らないためネイティブ undo では元値に戻せない。
        // ここで元値（this.data[r][c]＝未確定）に戻す＝Excel流。続けて Ctrl+Z すると nav の history.undo で前の確定操作へ連鎖。
        const ctrl = e.ctrlKey || e.metaKey;
        // 日付/時刻ショートカットはカレンダー等（date/time/カスタムエディタ）の編集中でも効かせる。
        // これが無いと編集モードでは素通りして「ブラウザ既定」（環境により拡大など）に抜ける。
        // テキスト（自由入力）編集中は対象外＝打鍵・IME を壊さない。
        if (this.dateShortcuts && ctrl && (e.key === ';' || e.key === ':')) {
          const t = this.getColumnType(this.active.c);
          if (this.getColumnDef(this.active.c).editor || t === 'date' || t === 'time') {
            e.preventDefault();
            this.toNav();                          // 開いているピッカー/inline エディタを閉じる
            this._insertDateTime(e.key === ':');   // 今日/現在時刻を挿入（検証/Undo を通る）
            return;
          }
        }
        if (e.key === 'Escape' || (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z')) {
          e.preventDefault();
          const r = this.active.r, c = this.active.c, v = this.data[r][c];
          this._emit('editEnd', { r, c, key: this._key(c), oldValue: v, newValue: v, canceled: true });
          this.setActive(r, c); return;
        }
        return;
      }
      if (composing) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); this.history.undo(); return; }
      if (ctrl && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); this.history.redo(); return; }
      if (ctrl && e.key.toLowerCase() === 'c') { e.preventDefault(); this.copy(false); return; }
      if (ctrl && e.key.toLowerCase() === 'x') { e.preventDefault(); this.copy(true); return; }
      if (ctrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') { e.preventDefault(); if (this.ROWS && this.COLS) this.selectAll(); return; }   // 全選択（Excel 同様。入力中の Ctrl+A は文字の全選択のまま＝ここは nav だけ）
      // Excel 入力ショートカット（未バインドキー＝追加的）。文字で判定＝JIS(Ctrl+:) も US(Ctrl+Shift+;) も拾う。
      if (this.dateShortcuts && ctrl && (e.key === ';' || e.key === ':')) { e.preventDefault(); this._insertDateTime(e.key === ':'); return; }
      if (this.fillShortcuts && ctrl && !e.shiftKey && (e.key.toLowerCase() === 'd' || e.key.toLowerCase() === 'r')) { e.preventDefault(); this._fillFrom(e.key.toLowerCase() === 'd' ? 'down' : 'right'); return; }
      // Ctrl+V は keydown で拾わず native paste イベントへ委譲（editor の paste リスナが処理）。
      // ここで preventDefault すると paste イベント自体を止めかねないため分岐を置かない。
      // Ctrl+矢印＝データの端へ（Excel と同じ）。Ctrl+Shift は選択を広げる。Ctrl+Home / End＝先頭 / 最後のデータのセルへ。
      if (ctrl && !e.altKey && (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End')) {
        e.preventDefault();
        const from = e.shiftKey ? this.extent : this.active;
        let to;
        if (e.key === 'Home') to = { r: 0, c: this._edgeNavCol(1) };
        else if (e.key === 'End') to = this._lastDataCell();
        else {
          const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
          to = this._jumpEdge(from.r, from.c, d[0], d[1]);
        }
        if (e.shiftKey) this.setExtent(to.r, to.c); else this.setActive(to.r, to.c);
        return;
      }
      // Home / End＝その行の左端 / 右端の列へ。PageUp / PageDown＝画面1つ分の行へ（表も同じだけスクロール）。Shift で選択を広げる。
      if (!ctrl && !e.altKey && (e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown')) {
        e.preventDefault();
        if (!this.ROWS || !this.COLS) return;
        const from = e.shiftKey ? this.extent : this.active;
        let to;
        if (e.key === 'Home' || e.key === 'End') to = { r: from.r, c: this._edgeNavCol(e.key === 'Home' ? 1 : -1) };
        let keep = null;
        if (e.key === 'PageUp' || e.key === 'PageDown') {
          const td0 = this.cellEl(from.r, from.c); keep = td0 ? td0.getBoundingClientRect().top : null;
          to = { r: this._pageRow(from.r, e.key === 'PageDown' ? 1 : -1), c: from.c };
        }
        if (e.shiftKey) this.setExtent(to.r, to.c); else this.setActive(to.r, to.c);
        if (keep != null) this._pageKeep(to, keep);
        return;
      }
      if (e.shiftKey && e.key.startsWith('Arrow')) {
        e.preventDefault();
        let { r, c } = this.extent;
        if (e.key === 'ArrowUp') r = this._stepRowM(r, c, -1); else if (e.key === 'ArrowDown') r = this._stepRowM(r, c, 1);
        else if (e.key === 'ArrowLeft') c = this._stepColM(r, c, -1); else c = this._stepColM(r, c, 1);  // 隠し列スキップ＋結合跨ぎ
        this.setExtent(r, c); return;
      }
      // Space: チェックボックス列ならトグル（テキスト列はそのまま入力に流す）
      if (e.key === ' ' && this.getColumnType(this.active.c) === 'checkbox') { e.preventDefault(); this._toggleCheckbox(this.active.r, this.active.c); return; }
      // 読み取り専用のセルで印字できるキー＝打とうとした、を keydown で知らせる。隠れた入力欄が readonly（パソコン・_syncNavKeyboard）だと
      // 文字が入らず beforeinput（いつもの知らせの元）が来ない環境がある。beforeinput も来た時は _roAttempt の 300ms の間引きで1回になる。
      if (this.editor.readOnly && e.key.length === 1 && !ctrl && !e.altKey && this._isReadOnly(this.active.r, this.active.c)) this._roAttempt(this.active.r, this.active.c, e.key);
      switch (e.key) {
        case 'ArrowUp': e.preventDefault(); this.setActive(this._stepRowM(this.active.r, this.active.c, -1), this.active.c); return;
        case 'ArrowDown': e.preventDefault(); this.setActive(this._stepRowM(this.active.r, this.active.c, 1), this.active.c); return;
        case 'ArrowLeft': e.preventDefault(); this.setActive(this.active.r, this._stepNavCol(this.active.r, this.active.c, -1)); return;   // skipNav の列は飛ばす
        case 'ArrowRight': e.preventDefault(); this.setActive(this.active.r, this._stepNavCol(this.active.r, this.active.c, 1)); return;
        case 'Enter': e.preventDefault(); this._advance('enter', e.shiftKey); return;
        case 'Tab': e.preventDefault(); this._advance('tab', e.shiftKey); return;
        case 'F2': e.preventDefault(); this._beginEdit(this.active.r, this.active.c); return;
        case 'Delete': e.preventDefault(); this.clearRange(); return;
        case 'Backspace': e.preventDefault();
          if (this.getColumnType(this.active.c) === 'text') this.startEdit('', true); else this.clearRange();
          return;
        case 'Escape': this.clearCopyMarquee(); return;
      }
    }
  }

  // メニューのアイコン（線画 SVG・色は文字色＝テーマに追従）。組込キーごと。差し替え・追加は TssGrid.MENU_ICONS.xxx = '<svg …>'。
  TssGrid._loud = _tgLoud;   // プラグインからも同じ物を使う（同じ文は1回だけ Console に）
  // ---- 0.2.0 で変えた名前の案内板: 古い名前を呼ぶとエラー（動かさない）。「関数がありません」より移り先が分かるように ----
  {
    const RENAMED = {
      selectCol: 'selectColumn', insertCol: 'insertColumn', deleteCols: 'deleteColumns', deleteColsSet: 'deleteColumns([…])',
      deleteRowsSet: 'deleteRows([…])', setColWidth: 'setColumnWidth', freezeCols: 'freezeColumns',
      colCfg: 'getColumnDef', colType: 'getColumnType', rectRange: 'getSelectedRange', toEdit: 'startEdit',
    };
    for (const old of Object.keys(RENAMED)) {
      Object.defineProperty(TssGrid.prototype, old, {
        configurable: true, writable: true,
        value: function () { throw _tgLoud('[TssGrid] ' + old + '() は 0.2.0 で ' + RENAMED[old] + ' に変わりました'); },
      });
    }
  }
  // ---- コールバック（on〜）: 決まり（docs/naming.md）＝引数は info 1つ（info.grid 入り）・取り消せる「前」は onBeforeX で false を返す・
  //      対は onBeforeX / onAfterX・対の無い物は onX。オプションでも grid.onX = fn でも grid.on('x', fn) でも付けられる ----
  TssGrid.CALLBACKS = [
    'onBeforeChange', 'onAfterChange', 'onInvalid', 'onReadOnly', 'onDataChange', 'onEditStart', 'onEditEnd',
    'onBeforeSelectionChange', 'onAfterSelectionChange', 'onBeforePaste', 'onAfterPaste', 'onPasteOverflow',
    'onBeforeCopy', 'onAfterCopy', 'onBeforeCut', 'onAfterCut', 'onBeforeStructureChange', 'onAfterStructureChange',
    'onRowMove', 'onBeforeAutofill', 'onAfterAutofill', 'onBeforeKeyDown', 'onBeforeHeaderClick', 'onHeaderRender',
    'onColumnWidthsChange', 'onFilter', 'onViewportChange', 'onSortFilterChange',
  ];
  // 0.3.0 で変えた名前（古い名前に入れるとエラーで移り先を出す）
  TssGrid.RENAMED_CALLBACKS = {
    onChange: 'onDataChange（値が変わった時だけ・info.reason で理由）', onSelectionChange: 'onAfterSelectionChange',
    onStructureChange: 'onAfterStructureChange', onAfterRowMove: 'onRowMove', onHeaderClick: 'onBeforeHeaderClick（false で列の選択をしない）',
  };
  TssGrid._cbError = (name, e) => { try { console.error('[TssGrid] ' + name + ' の中でエラー:', e); } catch (_) {} };
  // 設定の関数（format・validator 等）は描くたびに何度も呼ぶ＝同じ関数のエラーは1回だけ知らせる
  TssGrid._fnError = (name, fn, e) => {
    const seen = TssGrid._fnErrSeen || (TssGrid._fnErrSeen = new WeakSet());
    if (fn && typeof fn === 'object' || typeof fn === 'function') { if (seen.has(fn)) return; seen.add(fn); }
    TssGrid._cbError(name, e);
  };
  // 行の単位の ctx の元（数として使うとエラー＝古い (r) の書き方を黙って通さない）
  TssGrid._ROW_CTX = Object.create(null, {
    [Symbol.toPrimitive]: { value() { throw _tgLoud('[TssGrid] この関数の引数は 0.3.0 から ctx 1つです（行番号は ctx.r・行の値は ctx.row。docs/naming.md）'); } },
  });
  // filter(pred) の ctx。古い pred(row) の書き方（row[2] など）は ctx に番号で触った所でエラー
  TssGrid._filterCtx = (grid, row, index, src) => new Proxy({ row, index, src: src === undefined ? null : src, grid }, {
    get(t, k) {
      if (typeof k === 'string' && /^\d+$/.test(k)) throw _tgLoud('[TssGrid] filter の関数の引数は 0.3.0 から ctx 1つです（行の値は ctx.row[' + k + ']。docs/naming.md）');
      return t[k];
    },
  });
  // 0.3.0 より前の「引数を並べる」形の設定の関数を、作る時に止める（引数を書いた数で分かる物だけ）
  TssGrid._checkFnShapes = (grid) => {
    const COL = { format: 2, parse: 2, validator: 2, readOnly: 2, cellClass: 2, cellStyle: 2, filterSplit: 2, options: 1 };
    const hint = k => k === 'options' ? '1つ（ctx。行の値は ctx.row）' : '2つ（値, ctx）。行の値は ctx.row';
    const cols = (grid.columns || []).map((d, i) => ['columns[' + i + ']', d]).concat(grid._colDefaults ? [['columnDefaults', grid._colDefaults]] : []);
    for (const [where, d] of cols) {
      if (!d || typeof d !== 'object') continue;
      for (const k of Object.keys(COL)) TssGrid._checkArity(where + '.' + k, d[k], COL[k], hint(k));
    }
    TssGrid._checkArity('rowClass', grid.rowClass, 1, '1つ（ctx。行番号は ctx.r・行の値は ctx.row）');
    TssGrid._checkArity('rowHeaderLabel', grid.rowHeaderLabel, 1, '1つ（ctx。行番号は ctx.r）');
    const menu = grid._menuConfig || [];
    for (const it of menu) if (it && typeof it === 'object') for (const k of ['name', 'disabled', 'hidden', 'callback']) TssGrid._checkArity('contextMenu の ' + k, it[k], 1, '1つ（info）');
  };
  // 0.3.0 より前の「引数を並べる」形は、引数を2つ以上書いてあれば分かる＝付けた時に止める（黙って違う値を受け取らせない）
  TssGrid._checkArity = (where, fn, max, hint) => {
    if (typeof fn === 'function' && fn.length > max) throw _tgLoud('[TssGrid] ' + where + ' の引数は 0.3.0 から ' + hint + ' です（docs/naming.md）');
  };
  for (const k of TssGrid.CALLBACKS) {
    Object.defineProperty(TssGrid.prototype, k, {
      configurable: true,
      get() { return (this._cbs && this._cbs[k]) || null; },
      set(fn) {
        if (fn != null && typeof fn !== 'function') throw _tgLoud('[TssGrid] ' + k + ' には関数を渡してください');
        TssGrid._checkArity(k, fn, 1, '1つ（info）');
        (this._cbs || (this._cbs = {}))[k] = fn || null;
      },
    });
  }
  for (const k of Object.keys(TssGrid.RENAMED_CALLBACKS)) {
    Object.defineProperty(TssGrid.prototype, k, {
      configurable: true,
      get() { return undefined; },
      set(fn) { if (fn != null) throw _tgLoud('[TssGrid] ' + k + ' は 0.3.0 で ' + TssGrid.RENAMED_CALLBACKS[k] + ' に変わりました'); },
    });
  }
  // 何本でも付けられる口（プラグイン・複数の部品から）。名前は on を取った形（'afterChange'）。戻り値を呼ぶと外れる
  TssGrid.prototype.on = function (name, fn) {
    const ev = String(name).replace(/^on([A-Z])/, (_, ch) => ch.toLowerCase());
    const prop = 'on' + ev.charAt(0).toUpperCase() + ev.slice(1);
    if (TssGrid.RENAMED_CALLBACKS[prop]) throw _tgLoud('[TssGrid] on(\'' + ev + '\') は 0.3.0 で ' + TssGrid.RENAMED_CALLBACKS[prop] + ' に変わりました');
    if (!TssGrid.CALLBACKS.includes(prop)) throw _tgLoud('[TssGrid] on(\'' + name + '\'): 知らない名前です');
    if (typeof fn !== 'function') throw _tgLoud('[TssGrid] on(\'' + ev + '\') には関数を渡してください');
    TssGrid._checkArity('on(\'' + ev + '\')', fn, 1, '1つ（info）');
    const ls = (this._subs || (this._subs = {}))[ev] || (this._subs[ev] = []);
    ls.push(fn);
    return () => { const i = ls.indexOf(fn); if (i >= 0) ls.splice(i, 1); };
  };
  // 付いているか（info を作る手間を省く用）
  TssGrid.prototype._has = function (ev) {
    const prop = 'on' + ev.charAt(0).toUpperCase() + ev.slice(1);
    return !!((this._cbs && this._cbs[prop]) || (this._subs && this._subs[ev] && this._subs[ev].length));
  };
  // 呼ぶ。info.grid を入れ、オプションの物→on() の物の順。中のエラーは名前つきで console.error（表の処理は続ける）。
  // 「前」の知らせは false が1つでも返れば false（そこで止める）。配列を返す古い形は知らせる。
  TssGrid.prototype._emit = function (ev, info) {
    const prop = 'on' + ev.charAt(0).toUpperCase() + ev.slice(1);
    const own = this._cbs && this._cbs[prop], ls = this._subs && this._subs[ev];
    if (!own && !(ls && ls.length)) return true;
    info.grid = this;
    // 順番: on() で付けた物（プラグイン）が先、オプション/代入の物（利用者）が後＝利用者はプラグインが計算し直した後の値を見る。
    // 「前」の知らせは全部呼び、どれか1つでも false なら取り消し（プラグインが使っても利用者の知らせは届く）
    const fns = (ls ? ls.slice() : []).concat(own ? [own] : []);
    let ok = true;
    for (const fn of fns) {
      let r;
      try { r = fn.call(this, info); } catch (e) { TssGrid._cbError(prop, e); continue; }
      if (r === false && ev.startsWith('before')) ok = false;
      if (Array.isArray(r)) TssGrid._cbError(prop, new Error('配列を返す形は 0.3.0 でなくなりました。info の中身（info.changes[i].newValue / info.data）を書き換えてください'));
    }
    return ok;
  };
  // 全列の既定（columnDefaults）の覗き窓: 列に有る設定は列の物、無い物は既定から。書き込みは列へ（定義の無い列は捨てる）。
  TssGrid._BLANK_COL = {};   // 凍結しない（凍結した物には Proxy が既定のキーを足せない）。書き込みは set で捨てるので空のまま
  TssGrid._COLDEF_OWN = new Set(['data', 'title', 'hidden']);   // 列ごとの物＝既定から補わない
  TssGrid._colDefView = (t, d) => {
    // d は作る時に抜き出した既定（_colDefPick・列ごとの物を除いた素のオブジェクト）。読む回数が多いので判定は最小に
    const ext = Object.isExtensible(t);   // 凍結/拡張不可の列定義（状態管理のライブラリ等）は、キーの列挙に既定を足さない＝読む時だけ補う
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    return new Proxy(t, {
      get(t0, k) {
        const v = t0[k];
        if (v !== undefined || !(k in d)) return v;
        if (!ext && hasOwn(t0, k)) return v;   // 凍結した列の「undefined の自前の設定」は変えられない（Proxy の決まり）
        return d[k];
      },
      has(t0, k) { return (k in t0) || (k in d); },
      set(t0, k, v) { if (t0 === TssGrid._BLANK_COL) return true; return Reflect.set(t0, k, v); },   // 凍結した列定義への書き込みは今までどおり失敗
      ownKeys(t0) { if (!ext) return Reflect.ownKeys(t0); const ks = new Set(Reflect.ownKeys(t0)); for (const k of Object.keys(d)) ks.add(k); return [...ks]; },
      getOwnPropertyDescriptor(t0, k) {
        if (!ext || !(k in d) || (hasOwn(t0, k) && t0[k] !== undefined)) return Reflect.getOwnPropertyDescriptor(t0, k);
        return { value: d[k], writable: true, enumerable: true, configurable: true };
      },
    });
  };
  // 既定から「補ってよいキー」だけを素のオブジェクトに写す（列ごとの物は除く・プロトタイプ無し＝k in が速くて安全）
  TssGrid._colDefPick = (src) => { const d = Object.create(null); for (const k of Object.keys(src)) if (!TssGrid._COLDEF_OWN.has(k)) d[k] = src[k]; return d; };
  // 行数・列数（読み取り）。ROWS / COLS の新しい名前。
  Object.defineProperty(TssGrid.prototype, 'rowCount', { configurable: true, get() { return this.ROWS; } });
  Object.defineProperty(TssGrid.prototype, 'columnCount', { configurable: true, get() { return this.COLS; } });

  TssGrid.MENU_ICONS = (() => {
    const svg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    const trash = svg('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>');
    return {
      cut: svg('<circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.2 15.8 18 4"/><path d="M15.8 15.8 6 4"/>'),
      copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>'),
      paste: svg('<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>'),
      clear: svg('<path d="M15 4l5 5-9 9H7l-3-3z"/><path d="M10 9l5 5"/><path d="M13 20h7"/>'),
      fill: svg('<path d="M12 3v11"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>'),
      row_above: svg('<rect x="3" y="13" width="18" height="7" rx="1"/><path d="M12 3v7M8.5 6.5h7"/>'),
      row_below: svg('<rect x="3" y="4" width="18" height="7" rx="1"/><path d="M12 14v7M8.5 17.5h7"/>'),
      col_left: svg('<rect x="13" y="3" width="7" height="18" rx="1"/><path d="M3 12h7M6.5 8.5v7"/>'),
      col_right: svg('<rect x="4" y="3" width="7" height="18" rx="1"/><path d="M14 12h7M17.5 8.5v7"/>'),
      remove_row: trash, remove_col: trash,
      check_column: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12l3 3 5-6"/>'),
      uncheck_column: svg('<rect x="4" y="4" width="16" height="16" rx="2"/>'),
      undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
      redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
    };
  })();
  TssGrid.CELL_TYPES = ['text', 'number', 'date', 'time', 'dropdown', 'checkbox'];   // columns[c].type に使える型（d.ts の CellType と同じ）
  TssGrid.PENDING = Symbol('tg-pending');   // 遅延ロード(push): 未取得行を表す sentinel。data[r] に入れると _rowHTML が「読込中」行を描く

  // ---- UMD export ----
  const api = { TssGrid, HistoryManager };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.TssGrid = TssGrid; root.HistoryManager = HistoryManager; }

})(typeof self !== 'undefined' ? self : this);
