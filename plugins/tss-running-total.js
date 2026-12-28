/*! TssRunningTotal — 残高／累計（running total）プラグイン。
 *
 *  「前の行の結果 ＋ この行の増減」で縦に積む列を作る。formula(行内) でも totals(全体合計) でも出せない
 *  **縦方向の連鎖**を担当。出納帳/通帳の残高、在庫受払の在庫数、経費・ポイントの累計など。
 *
 *  使い方（2通り）:
 *    // (a) 1列を単純累計: running += Number(row[delta])
 *    plugins: [ TssRunningTotal.plugin({ column: 'cum', delta: 'amount', initial: 0 }) ]
 *
 *    // (b) step 関数で自由に（入金-出金など）
 *    plugins: [ TssRunningTotal.plugin({
 *      column: 'balance', initial: 10000,                                  // 前残（期首）
 *      step: (prev, ctx) => prev + Number(ctx.values.deposit||0) - Number(ctx.values.withdraw||0),
 *    }) ]
 *
 *  opts:
 *    column   : 残高/累計を表示する列（dataキー）。**自動 readOnly**。
 *    initial  : 期首値（前残）。既定 0。
 *    delta    : (step 省略時) この列の数値を累計に足す。
 *    step     : (prev, ctx) => newRunning  各行で残高をどう更新するか。ctx = { r, row（値の配列）, values（{ dataキー: 値 }）, src, grid }。
 *    skipEmpty: 全列が空の行は連鎖を進めず残高セルも空に（既定 true。末尾の予備空行対策）。
 *
 *  handle: recompute() / destroy()。formula と併用するなら plugins:[TssFormula.plugin(), TssRunningTotal.plugin(…)]（派生列の後に累計）。
 *  自動追従するのは 編集 / 行の挿入・削除 / 行の移動(rowReorder・moveRows) / setData（＋それらの Undo/Redo）。
 */
(function (root) {
  'use strict';
  // 古い書き方などの [TssGrid] のエラーは、投げる前に Console にも出す（呼ぶ側の try/catch に捨てられても気づけるように）。本体の TssGrid._loud と同じ
  function _tgLoud(msg) { var G = typeof TssGrid !== 'undefined' ? TssGrid : null; if (G && G._loud) return G._loud(msg); try { console.error(msg); } catch (_) {} return new Error(msg); }
  // ctx に無い名前を読んだらエラー（0.3.0 より前の step(prev, row) の row.キー を黙って undefined にしない）
  function strictCtx(o) {
    var err = function (k) { return _tgLoud('[TssGrid] TssRunningTotal の step は 0.3.0 から (prev, ctx) です。ctx.' + String(k) + ' はありません（行の値は ctx.values.キー / ctx.row[列]）'); };
    return new Proxy(o, { get: function (t, k) { if (typeof k === 'symbol' || k in t || k === 'then' || k === 'toJSON') return t[k]; throw err(k); } });
  }
  function make(opts) {
    opts = opts || {};
    var colKey = opts.column;
    var initial = (opts.initial == null) ? 0 : opts.initial;
    var deltaKey = opts.delta;
    var step = (typeof opts.step === 'function') ? opts.step : null;
    if (step && step.length > 2) throw _tgLoud('[TssGrid] TssRunningTotal の step の引数は 0.3.0 から (prev, ctx) です（行の値は ctx.values.キー / ctx.row[列]）');
    var skipEmpty = opts.skipEmpty !== false;

    return function (grid) {
      // 対象列を自動 readOnly に
      for (var c = 0; c < grid.columnCount; c++) if (grid.columns[c] && grid.columns[c].data === colKey) { if (grid.columns[c].readOnly == null) grid.columns[c].readOnly = true; grid.columns[c]._tgDerived = true; break; }   // 計算で出す列の印（空の行の判定から外す・TssFormula も見る）

      function rowObject(r) {
        var o = {};
        for (var c = 0; c < grid.columnCount; c++) { var k = grid.columns[c] && grid.columns[c].data; if (k != null) o[k] = grid.data[r][c]; }
        return o;
      }
      function emptyRow(r) {
        // 計算で出す列（この累計の列・TssFormula の式の列）は見ない＝互いに 0 を書き合って「空でない」になるのを防ぐ
        for (var c = 0; c < grid.columnCount; c++) { var cf = grid.columns[c], k = cf && cf.data; if (k == null || cf._tgDerived || typeof cf.formula === 'function') continue; if (grid.data[r][c] !== '' && grid.data[r][c] != null) return false; }
        return true;
      }
      var deltaIdx = -1;

      // 全行を上から走査して残高を積む（累計は前行に依存＝毎回フル再計算）。
      function compute() {
        // 足し込む列の位置は毎回調べる（列を足す・消すと位置が変わる。作った時に1回だけ調べていたので別の列を足していた）
        deltaIdx = -1; for (var dc = 0; dc < grid.columnCount; dc++) if (grid.columns[dc] && grid.columns[dc].data === deltaKey) { deltaIdx = dc; break; }
        var running = initial;
        for (var r = 0; r < grid.rowCount; r++) {
          if (skipEmpty && emptyRow(r)) { grid.setValueRaw(r, colKey, ''); continue; }   // 空行は連鎖を進めず空表示
          if (step) { try { running = step(running, strictCtx({ r: r, row: grid.data[r], values: rowObject(r), src: grid._src ? grid._src[r] : null, grid: grid })); } catch (e) { if (grid.constructor._fnError) grid.constructor._fnError('TssRunningTotal step', step, e); } }
          else if (deltaIdx >= 0) { var n = Number(grid.data[r][deltaIdx]); var base = Number(running); running = (isFinite(base) ? base : 0) + (isFinite(n) ? n : 0); }   // initial が '10000' の様な文字でも足し算に（文字のつなぎにしない）
          grid.setValueRaw(r, colKey, running);
        }
      }

      // 変更の知らせ（grid.on）。値の変更・行や列の挿入削除・行の移動・setData や並べ替え（順序が変わる＝累計も変わる）で計算し直す
      // 値が変わったら必ず（理由の一覧で選ばない＝並べ替えの Undo などでも漏れない）。見えている行の順で積むので、絞り込みが変わった時も
      var offs = [
        grid.on('afterChange', function () { compute(); }),
        grid.on('dataChange', function (info) { if (!info.changes) compute(); }),
        grid.on('filter', function () { compute(); }),
      ];

      compute();   // 初期計算

      return {
        name: 'runningTotal',
        recompute: compute,
        destroy: function () { offs.forEach(function (off) { off(); }); offs = []; },
      };
    };
  }
  // 0.2.0 から plugins: [TssRunningTotal.plugin(opts)]。古い付け方（plugins: [TssRunningTotal({…})]）はエラーで案内（黙って何も起きないのを防ぐ）
  function TssRunningTotal() { throw _tgLoud('[TssGrid] TssRunningTotal は 0.2.0 で plugins: [TssRunningTotal.plugin({…})] に変わりました'); }
  TssRunningTotal.plugin = function (opts) { return make(opts); };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssRunningTotal;
  else root.TssRunningTotal = TssRunningTotal;
})(typeof self !== 'undefined' ? self : this);
