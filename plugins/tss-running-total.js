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
 *      step: (prev, row) => prev + Number(row.deposit||0) - Number(row.withdraw||0),
 *    }) ]
 *
 *  opts:
 *    column   : 残高/累計を表示する列（dataキー）。**自動 readOnly**。
 *    initial  : 期首値（前残）。既定 0。
 *    delta    : (step 省略時) この列の数値を累計に足す。
 *    step     : (prev, row, {r,grid}) => newRunning  各行で残高をどう更新するか。
 *    skipEmpty: 全列が空の行は連鎖を進めず残高セルも空に（既定 true。末尾の予備空行対策）。
 *
 *  handle: recompute() / destroy()。formula と併用するなら plugins:[TssFormula.plugin(), TssRunningTotal.plugin(…)]（派生列の後に累計）。
 *  自動追従するのは 編集 / 行の挿入・削除 / 行の移動(rowReorder・moveRows) / setData（＋それらの Undo/Redo）。
 */
(function (root) {
  'use strict';
  function make(opts) {
    opts = opts || {};
    var colKey = opts.column;
    var initial = (opts.initial == null) ? 0 : opts.initial;
    var deltaKey = opts.delta;
    var step = (typeof opts.step === 'function') ? opts.step : null;
    var skipEmpty = opts.skipEmpty !== false;

    return function (grid) {
      // 対象列を自動 readOnly に
      for (var c = 0; c < grid.columnCount; c++) if (grid.columns[c] && grid.columns[c].data === colKey) { if (grid.columns[c].readOnly == null) grid.columns[c].readOnly = true; break; }

      function rowObject(r) {
        var o = {};
        for (var c = 0; c < grid.columnCount; c++) { var k = grid.columns[c] && grid.columns[c].data; if (k != null) o[k] = grid.data[r][c]; }
        return o;
      }
      function emptyRow(r) {
        for (var c = 0; c < grid.columnCount; c++) { var k = grid.columns[c] && grid.columns[c].data; if (k == null) continue; if (grid.data[r][c] !== '' && grid.data[r][c] != null) return false; }
        return true;
      }
      var deltaIdx = -1; for (var dc = 0; dc < grid.columnCount; dc++) if (grid.columns[dc] && grid.columns[dc].data === deltaKey) { deltaIdx = dc; break; }

      // 全行を上から走査して残高を積む（累計は前行に依存＝毎回フル再計算）。
      function compute() {
        var running = initial;
        for (var r = 0; r < grid.rowCount; r++) {
          if (skipEmpty && emptyRow(r)) { grid.setValueRaw(r, colKey, ''); continue; }   // 空行は連鎖を進めず空表示
          if (step) { try { running = step(running, rowObject(r), { r: r, grid: grid }); } catch (e) {} }
          else if (deltaIdx >= 0) { var n = Number(grid.data[r][deltaIdx]); var base = Number(running); running = (isFinite(base) ? base : 0) + (isFinite(n) ? n : 0); }   // initial が '10000' の様な文字でも足し算に（文字のつなぎにしない）
          grid.setValueRaw(r, colKey, running);
        }
      }

      // formula/totals と同じく onAfterChange/setData/onStructureChange を包む（prev を先に回してから累計）。
      var prevAfter = grid.onAfterChange;
      grid.onAfterChange = function (ch, src) { if (prevAfter) { try { prevAfter.call(grid, ch, src); } catch (e) {} } compute(); };
      var prevSetData = grid.setData.bind(grid);
      grid.setData = function (rows, opts) { prevSetData(rows, opts); compute(); };
      var prevStruct = grid.onStructureChange;
      grid.onStructureChange = function (info) { if (prevStruct) { try { prevStruct.call(grid, info); } catch (e) {} } compute(); };
      var prevMove = grid.onAfterRowMove;   // 行の移動で順序が変わる＝累計が変わる
      grid.onAfterRowMove = function () { if (prevMove) { try { prevMove.apply(grid, arguments); } catch (e) {} } compute(); };

      compute();   // 初期計算

      return {
        name: 'runningTotal',
        recompute: compute,
        destroy: function () { grid.onAfterChange = prevAfter; grid.setData = prevSetData; grid.onStructureChange = prevStruct; grid.onAfterRowMove = prevMove; },
      };
    };
  }
  // 0.2.0 から plugins: [TssRunningTotal.plugin(opts)]。古い付け方（plugins: [TssRunningTotal({…})]）はエラーで案内（黙って何も起きないのを防ぐ）
  function TssRunningTotal() { throw new Error('[TssGrid] TssRunningTotal は 0.2.0 で plugins: [TssRunningTotal.plugin({…})] に変わりました'); }
  TssRunningTotal.plugin = function (opts) { return make(opts); };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssRunningTotal;
  else root.TssRunningTotal = TssRunningTotal;
})(typeof self !== 'undefined' ? self : this);
