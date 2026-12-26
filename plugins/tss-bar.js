/*! TssBar — セルの背景に横棒（データバー）。
 *
 *  列の `cellStyle` に乗せる。数値はそのまま見せて（表示の形は列の format）、その**後ろに棒を敷く**。
 *  セルに HTML を入れない（html:true 不要）＝コピー・編集・ほかの format とぶつからない。type:'number' なら棒のまま編集できる。
 *
 *  使い方:
 *    // 背景いっぱいの棒（数値の後ろ）
 *    { data:'rate', type:'number', align:'right', cellStyle: TssBar({ max:100, color:'rgba(21,115,192,.22)' }) }
 *    // 細い棒＋下地＋右端に数字の余白（棒と数字を横に並べる見え方）
 *    { data:'rate', type:'number', align:'right', format: v => Number(v).toFixed(1) + '%',
 *      cellStyle: TssBar({ max:100, height:13, track:'#eef2f6', space:52, color: v => v < 40 ? '#dc2626' : '#1573c0' }) }
 *
 *  opts:
 *    min/max : スケール（既定 0 / 100）。値は min..max を 0..100% に。範囲外は端に寄せる。
 *    color   : 棒の色（文字列 or (value)=>色＝閾値で色分け）。既定 'rgba(13,148,136,.25)'。
 *    track   : 棒の下地の色（既定 なし）。
 *    height  : 棒の太さ(px)。省くとセルの高さいっぱい。指定するとセルの上下の真ん中に置く。
 *    space   : 数字のために空ける幅(px・既定 0)。棒は残りの幅で伸びる（align:'right' の列で数字が余白に入る）。
 *    align   : 'right' で右から左へ伸ばす（space はその時は左端に空く）。
 *
 *  0.1.x の TssBar（format 用・html:true・showValue/decimals/suffix/labelWidth/radius）と TssDataBar（tss-heatmap.js）は
 *  0.2.0 でこれ1つにまとめた。古い使い方はエラーで移り先を出す。
 */
(function (root) {
  'use strict';
  function r2(n) { return Math.round(n * 100) / 100; }
  var OLD = ['showValue', 'decimals', 'suffix', 'labelWidth', 'radius'];
  var warnedFormat = false;

  function TssBar(opts) {
    opts = opts || {};
    for (var i = 0; i < OLD.length; i++) if (opts[OLD[i]] != null) {
      throw new Error('[TssGrid] TssBar の ' + OLD[i] + ' は 0.2.0 でなくなりました（棒は cellStyle で背景に敷く形に。数字の形は列の format、数字の余白は space）');
    }
    var min = (opts.min != null) ? opts.min : 0, max = (opts.max != null) ? opts.max : 100;
    var color = opts.color || 'rgba(13,148,136,.25)', track = opts.track || null;
    var height = (opts.height != null) ? Number(opts.height) : null, space = Number(opts.space) || 0;
    var right = opts.align === 'right';
    var pos = (right ? 'right' : 'left') + ' center';
    var bandH = height ? height + 'px' : '100%';
    var full = space ? 'calc(100% - ' + space + 'px)' : '100%';

    return function (value, cell) {
      // format として呼ばれた（3つ目に行の配列が来る）＝0.1.x の使い方
      if (arguments.length >= 3 && Array.isArray(arguments[2])) {
        // 表は format の中のエラーを握って元の値を出す＝投げるだけでは気づけないので、1回だけ console.error でも知らせる
        var msg = '[TssGrid] TssBar は 0.2.0 で cellStyle 用に変わりました: { cellStyle: TssBar({…}) }（html:true は不要・数字の形は列の format）';
        if (!warnedFormat) { warnedFormat = true; try { console.error(msg); } catch (_) {} }
        throw new Error(msg);
      }
      var s = String(value == null ? '' : value).trim();
      if (s === '' || !isFinite(Number(s))) return null;
      var v = Number(s);
      var t = Math.max(0, Math.min(1, (v - min) / ((max - min) || 1)));
      var col = (typeof color === 'function') ? color(v) : color;
      var w = space ? 'calc((100% - ' + space + 'px) * ' + r2(t) + ')' : r2(t * 100) + '%';
      var layers = ['linear-gradient(' + col + ',' + col + ') ' + pos + ' / ' + w + ' ' + bandH + ' no-repeat'];
      if (track) layers.push('linear-gradient(' + track + ',' + track + ') ' + pos + ' / ' + full + ' ' + bandH + ' no-repeat');
      var st = { background: layers.join(', ') };
      if (height || space) st['background-origin'] = 'content-box';   // 細い棒・余白ありはセルの余白の内側で測る（数字と端がそろう）
      return st;
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = TssBar;
  else root.TssBar = TssBar;
})(typeof self !== 'undefined' ? self : this);
