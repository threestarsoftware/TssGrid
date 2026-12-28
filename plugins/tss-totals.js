/*! TssTotals — 列方向の集計（合計/平均/件数/最小/最大）プラグイン。**計算だけ＝描画は利用者側**。
 *
 *  「縦の合計」をコアに埋めると合計行の置き場が minSpareRows/ソート/空行処理と衝突して肥大化する。
 *  そこで **集計ロジックだけ** を担い、結果は onTotals コールバック / getTotals() で返す。
 *  どこに出すかは自由＝プレーンなフッタ、ラベル、あるいは **別の TssGrid（合計表）** に流すのも一行。
 *
 *  使い方:
 *    plugins: [ TssTotals.plugin({
 *      columns: { amount: 'sum', quantity: 'sum', price: 'avg' },   // dataキー → 集計種別
 *      onTotals: ({ totals }) => { footer.textContent = '合計 ' + totals.amount; } // 再計算のたびに呼ばれる
 *    }) ]
 *    // ↑ formula と併用するときは plugins:[TssFormula.plugin(), TssTotals.plugin(…)]（合計を formula 結果の後に出すため）
 *
 *  opts:
 *    columns: { dataキー: 'sum'|'avg'|'count'|'min'|'max' | ((rawValues, numbers)=>number) }
 *             count=非空セル数 / sum・avg・min・max=数値セルのみ。関数で独自集計も可。
 *    skipEmpty: 全列が空の行を除外（既定 true。末尾の予備空行などを集計から外す）
 *    decimals:  結果の小数桁（avg 等。既定 null=丸めない）
 *    onTotals:  (info) => void   再計算のたびに呼ばれる。info = { totals: { dataキー: 数値 }, grid }
 *
 *  handle（usePlugin の戻り / grid.getPlugin('totals')）:
 *    getTotals() … 最新の集計オブジェクト / recompute() … 手動再計算 / destroy() … フック解除
 */
(function (root) {
  'use strict';
  // 古い書き方などの [TssGrid] のエラーは、投げる前に Console にも出す（呼ぶ側の try/catch に捨てられても気づけるように）。本体の TssGrid._loud と同じ
  function _tgLoud(msg) { var G = typeof TssGrid !== 'undefined' ? TssGrid : null; if (G && G._loud) return G._loud(msg); try { console.error(msg); } catch (_) {} return new Error(msg); }
  // info に無い名前を読んだらエラー（0.3.0 より前の onTotals(totals) の totals.キー を黙って undefined にしない）
  function strictInfo(o) {
    return new Proxy(o, { get: function (t, k) { if (typeof k === 'symbol' || k in t || k === 'then' || k === 'toJSON') return t[k]; throw _tgLoud('[TssGrid] TssTotals の onTotals は 0.3.0 から info 1つです。info.' + String(k) + ' はありません（合計は info.totals.' + String(k) + '）'); } });
  }
  function make(opts) {
    opts = opts || {};
    var spec = opts.columns || {};
    var skipEmpty = opts.skipEmpty !== false;
    var decimals = (opts.decimals == null) ? null : opts.decimals;
    var onTotals = (typeof opts.onTotals === 'function') ? opts.onTotals : null;

    function aggregate(kind, values) {
      var nums = [];
      for (var i = 0; i < values.length; i++) { var s = values[i]; if (s === '' || s == null) continue; var n = Number(s); if (isFinite(n)) nums.push(n); }
      if (typeof kind === 'function') { try { return kind(values, nums); } catch (e) { return 0; } }
      var sum = 0, k;
      switch (kind) {
        case 'sum': for (k = 0; k < nums.length; k++) sum += nums[k]; return sum;
        case 'avg': if (!nums.length) return 0; for (k = 0; k < nums.length; k++) sum += nums[k]; return sum / nums.length;
        case 'count': { var c = 0; for (k = 0; k < values.length; k++) if (values[k] !== '' && values[k] != null) c++; return c; }
        case 'min': return nums.length ? Math.min.apply(null, nums) : 0;
        case 'max': return nums.length ? Math.max.apply(null, nums) : 0;
        default: return 0;
      }
    }

    // この plugin の実体（usePlugin が factory(grid, opts) として呼ぶ）
    return function (grid) {
      var last = {};
      function emptyRow(r) {
        for (var c = 0; c < grid.columnCount; c++) { var k = grid.columns[c] && grid.columns[c].data; if (k == null) continue; if (grid.data[r][c] !== '' && grid.data[r][c] != null) return false; }
        return true;
      }
      function compute() {
        var totals = {}, keys = Object.keys(spec);
        for (var ki = 0; ki < keys.length; ki++) {
          var key = keys[ki];
          var col = -1; for (var cc = 0; cc < grid.columnCount; cc++) if (grid.columns[cc] && grid.columns[cc].data === key) { col = cc; break; }
          if (col < 0) { totals[key] = 0; continue; }
          var vals = [];
          for (var r = 0; r < grid.rowCount; r++) { if (skipEmpty && emptyRow(r)) continue; vals.push(grid.data[r][col]); }
          var v = aggregate(spec[key], vals);
          if (decimals != null && typeof v === 'number') { var p = Math.pow(10, decimals); v = Math.round(v * p) / p; }
          totals[key] = v;
        }
        last = totals;
        if (onTotals) { try { onTotals(strictInfo({ totals: totals, grid: grid })); } catch (e) { if (grid.constructor._cbError) grid.constructor._cbError('TssTotals onTotals', e); } }
        return totals;
      }

      // 変更の知らせ（grid.on）。付けた順に呼ばれる＝plugins で formula を先に書けば、派生の値を反映した後に集計する。
      // 値が変わったら必ず（理由の一覧で選ばない）。見えている行で集計するので、絞り込みが変わった時も
      var offs = [
        grid.on('afterChange', function () { compute(); }),
        grid.on('dataChange', function (info) { if (!info.changes) compute(); }),
        grid.on('filter', function () { compute(); }),
      ];

      compute();   // 初期集計

      return {
        name: 'totals',
        getTotals: function () { return last; },
        recompute: compute,
        destroy: function () { offs.forEach(function (off) { off(); }); offs = []; },
      };
    };
  }
  // 0.2.0 から plugins: [TssTotals.plugin(opts)]。古い付け方（plugins: [TssTotals({…})]）はエラーで案内（黙って何も起きないのを防ぐ）
  function TssTotals() { throw _tgLoud('[TssGrid] TssTotals は 0.2.0 で plugins: [TssTotals.plugin({…})] に変わりました'); }
  TssTotals.plugin = function (opts) { return make(opts); };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssTotals;
  else root.TssTotals = TssTotals;
})(typeof self !== 'undefined' ? self : this);
