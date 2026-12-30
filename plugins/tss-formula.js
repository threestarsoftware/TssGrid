/*! TssFormula — 行スコープの派生列（computed column）プラグイン。
 *
 *  「その行の値だけから計算する列」を columns 定義に formula 関数で書けるようにする。
 *  例: 金額 = 数量 × 単価 / 税込 = 金額 × 1.1 / 勤怠の勤務時間 など。
 *
 *  使い方:
 *    columns: [
 *      { data:'quantity', type:'number' },
 *      { data:'price',    type:'number' },
 *      { data:'amount',   type:'number', formula: ({ values: v }) => v.quantity * v.price },   // ← 派生列
 *      { data:'withTax',  type:'number', formula: ({ values: v }) => Math.round(v.amount * 1.1) }, // ← 前の formula 結果も使える
 *    ],
 *    plugins: [TssFormula.plugin()]        // 作った後なら grid.usePlugin(TssFormula.plugin())
 *
 *  仕様:
 *   - formula は **行スコープの純粋関数** `(ctx) => value`。ctx.values=その行の {dataキー:値}、ほかに r / c / key / row（値の配列）/ src / grid。
 *   - formula 列は **自動で readOnly**（計算結果＝手入力不可。明示済みなら尊重）。
 *   - **同じ行のどれかが変わると自動再計算**（編集/フィル/貼付/Undo/Redo すべて追従。依存解析はせず「同じ行が変わったら回す」＝単純で正しい）。
 *   - 書き込みは **setValueRaw**＝undo/redo 履歴に積まない（派生値が独立した Undo ステップにならない）。
 *   - **columns 定義順に評価**＝後ろの formula は前の formula 結果を参照できる。
 *   - 値は内部文字列。算術は JS が数値強制（'1200' * '5' = 6000）。`+` で連結を避けたいときは Number(row.x) を。
 *
 *  ※ 列方向の集計（縦の SUM/合計行）はこのプラグインの範囲外。合計は別の小さなグリッド＋関数で（勤怠デモの合計表が好例）。
 */
(function (root) {
  'use strict';
  // 古い書き方などの [TssGrid] のエラーは、投げる前に Console にも出す（呼ぶ側の try/catch に捨てられても気づけるように）。本体の TssGrid._loud と同じ
  function _tgLoud(msg) { var G = typeof TssGrid !== 'undefined' ? TssGrid : null; if (G && G._loud) return G._loud(msg); try { console.error(msg); } catch (_) {} return new Error(msg); }
  // ctx に無い名前を読んだらエラー（0.3.0 より前の formula: (row) => row.qty を黙って undefined にしない）
  function strictCtx(o) {
    return new Proxy(o, { get: function (t, k) {
      if (typeof k === 'symbol' || k in t || k === 'then' || k === 'toJSON') return t[k];
      throw _tgLoud('[TssGrid] formula は 0.3.0 から (ctx) です。ctx.' + String(k) + ' はありません（行の値は ctx.values.' + String(k) + '）');
    } });
  }
  function attach(grid, opts) {
    opts = opts || {};
    var skipEmpty = opts.skipEmpty !== false;   // 入力の列が全部空の行は計算しない（既定 true）

    // formula を持つ列を収集（無ければ何もしない）。formula 列は自動 readOnly。
    // formula の列の位置は毎回調べる（列を足す・消すと位置が変わる。作った時に1回だけ調べていたので、列を足すと別の列に書いていた＝データが壊れる）
    function formulaCols() {
      var out = [];
      for (var c = 0; c < grid.columnCount; c++) {
        var cfg = grid.columns[c];
        if (cfg && typeof cfg.formula === 'function') {
          if (cfg.formula.length > 1) throw _tgLoud('[TssGrid] columns[' + c + '].formula の引数は 0.3.0 から ctx 1つです（行の値は ctx.values.キー）');
          if (cfg.readOnly == null) cfg.readOnly = true;
          out.push(c);
        }
      }
      return out;
    }
    if (!formulaCols().length) return { name: 'formula' };

    // その行を {dataキー: 値} のオブジェクトに（formula へ渡す ctx.values）。
    function rowObject(r) {
      var o = {};
      for (var c = 0; c < grid.columnCount; c++) { var k = grid.columns[c] && grid.columns[c].data; if (k != null) o[k] = grid.data[r][c]; }
      return o;
    }
    // 1行の formula 列を順に再計算（後続が前の結果を参照できるよう row を更新しながら）。
    function recalcRow(r) {
      if (r < 0 || r >= grid.rowCount) return;
      var o = rowObject(r), fcols = formulaCols();
      // 入力の列（formula でない列）が全部空の行は計算せず、結果も空に（既定。累計の skipEmpty と同じ）。
      // 空の行に 0 などを書くと、末尾の空行が「空でない」扱いになって空行が増え、累計もその行を数えていた
      if (skipEmpty) {
        var blank = true;
        for (var cc = 0; cc < grid.columnCount; cc++) { if (fcols.indexOf(cc) >= 0 || (grid.columns[cc] && grid.columns[cc]._tgDerived)) continue; var x = grid.data[r][cc]; if (x !== '' && x != null) { blank = false; break; } }   // 計算で出す列（累計など）も見ない
        if (blank) { for (var j = 0; j < fcols.length; j++) grid.setValueRaw(r, fcols[j], ''); return; }
      }
      for (var i = 0; i < fcols.length; i++) {
        var c = fcols[i], v;
        var fn = grid.columns[c].formula;
        try { v = fn(strictCtx({ r: r, c: c, key: grid.columns[c].data != null ? grid.columns[c].data : null, row: grid.data[r], values: o, src: grid._src ? grid._src[r] : null, grid: grid })); }
        catch (e) { if (grid.constructor._fnError) grid.constructor._fnError('formula', fn, e); v = ''; }
        if (v == null || (typeof v === 'number' && !isFinite(v))) v = '';   // null/NaN/Infinity は空
        grid.setValueRaw(r, c, v);
        var k = grid.columns[c].data; if (k != null) o[k] = grid.data[r][c];
      }
    }
    function recalcRows(rows) { rows.forEach(recalcRow); }
    function recalcAll() { for (var r = 0; r < grid.rowCount; r++) recalcRow(r); }

    // 変更の知らせ（grid.on）: 値の変更は「変わった行」だけ、それ以外（setData・行や列の挿入削除・並べ替え・移動）は全行。
    // setValueRaw は onAfterChange を起こさないので、ここで書いても再入しない＝ループしない。
    // 値の変更（afterChange）は変わった行だけ。それ以外で値が変わった時（行の並び・数・全体＝dataChange に changes が無い）は全部。
    // 理由の一覧で選ばない＝並べ替えの Undo のように新しい理由が増えても漏れない
    var offs = [
      grid.on('afterChange', function (info) {
        var rows = new Set();
        for (var i = 0; i < info.changes.length; i++) rows.add(info.changes[i].r);
        recalcRows(rows);
      }),
      grid.on('dataChange', function (info) { if (!info.changes) recalcAll(); }),   // 行の追加（新しい行の formula を埋める）・setData・並べ替え など
      // 絞り込みが変わった（解除も）: 見えている行だけ計算しているので、見えるようになった行（絞り込み中に読み込んだ行など）を計算する（合計・累計と同じ）
      grid.on('filter', function () { recalcAll(); }),
    ];

    recalcAll();   // 初期計算

    return {
      name: 'formula',
      recalc: recalcRow,          // 手動で1行
      recalcAll: recalcAll,       // 手動で全行
      destroy: function () { offs.forEach(function (off) { off(); }); offs = []; },
    };
  }
  // 0.2.0 から plugins: [TssFormula.plugin(opts)]。古い付け方（plugins: [TssFormula]）はエラーで案内（黙って何も起きないのを防ぐ）
  function TssFormula() { throw _tgLoud('[TssGrid] TssFormula は 0.2.0 で plugins: [TssFormula.plugin()] に変わりました'); }
  TssFormula.plugin = function (opts) { return function (grid) { return attach(grid, opts); }; };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssFormula;
  else root.TssFormula = TssFormula;
})(typeof self !== 'undefined' ? self : this);
