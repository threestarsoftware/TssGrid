/*! TssCalendar — 日付ピッカー（TssGrid のカスタムエディタ / 単体ウィジェット両用）
 *  休日カレンダーを JSON で渡せる（勤怠・シフト等向け）。CSS は tss-calendar.css をクラス/変数で自由に。
 *  使い方（グリッド）: columns: [{ type:'date', editor: TssCalendar({ holidays }) }]
 *  使い方（単体）   : TssCalendar({holidays}).openAt(anchorEl, isoValue, onPick)
 *  年月・年         : 列に type:'date', unit:'month'（値 'YYYY-MM'）/ unit:'year'（値 'YYYY'）を書くと、その列では月の一覧・年の一覧で開く。
 *                     fiscalStart:4 で年度（月の一覧は 4月〜3月・年の一覧と「今」は年度で数える）。
 *                     表の外は TssCalendar({ unit:'month', fiscalStart:4 }).openAt(...)。表の date 列では列の指定が決める。
 *
 *  opts.inline: 「キー派は打つ／マウス派はクリック」の型（**既定 true**）。
 *    本体の共有 input に乗るので **日付をそのまま直打ちでき（1文字目も落ちない）・IME 直打ちも効く**。
 *    カレンダーはフォーカスを奪わず"確認＋クリック補助"に降り、**矢印キーは奪わない**（＝文字カーソル/セル移動のまま）。
 *    打った内容に追従してカレンダーがその月/日へジャンプする。確定は Enter（打った値）or 日をクリック。
 *    inline:false で旧型（ポップアップにフォーカスし ←→↑↓ で日移動・Enter で選択）に戻せる。
 *    ただし **セルにいきなり打ち始めて上書き** ができなくなる（クリック/F2 で開いてから打つ）＝矢印で日を送りたい時だけ。
 */
(function (root) {
  'use strict';
  // 古い書き方などの [TssGrid] のエラーは、投げる前に Console にも出す（呼ぶ側の try/catch に捨てられても気づけるように）。本体の TssGrid._loud と同じ
  function _tgLoud(msg) { var G = typeof TssGrid !== 'undefined' ? TssGrid : null; if (G && G._loud) return G._loud(msg); try { console.error(msg); } catch (_) {} return new Error(msg); }
  // ---- 小窓の置き場所と色（tss-calendar / time / datetime / cascade / combo / autocomplete で同じ中身。直す時は全部。tssTheme は filter / comment にも）----
  // anchor の下（入らなければ上・どちらにも入らなければ広いほう）。見えている範囲（visualViewport＝スマホのキーボードを
  // 除いた所）に収め、ページ/表のスクロール・画面の向き・キーボードの出入り・小窓の大きさの変化に付いていく。
  // o.side:'right'＝右へ（多段の子）。o.fit＝入らない時は高さを縮めて中をスクロール（一覧向け＝欄に重ならない）。
  // o.onLost＝anchor が見える範囲から外れた時（単体で開いた時に閉じる用）。anchor は要素か、要素を返す関数。戻り値 { update, destroy }。
  function tssPlace(pop, anchor, o) {
    o = o || {};
    tssTheme(pop, typeof anchor === 'function' ? anchor() : anchor);   // 欄の色・テーマを小窓へ
    var W = window, vv = W.visualViewport, raf = 0, alive = true, ro = null, first = true;
    function place() {
      raf = 0; if (!alive || !pop.isConnected) return;
      var a = typeof anchor === 'function' ? anchor() : anchor;
      if (!a || !a.isConnected) return;
      var b = a.getBoundingClientRect(), m = 6, g = o.gap != null ? o.gap : 2;
      var V = vv ? { l: vv.offsetLeft, t: vv.offsetTop, w: vv.width, h: vv.height } : { l: 0, t: 0, w: W.innerWidth, h: W.innerHeight };
      if (o.onLost && !first && (b.bottom <= V.t || b.top >= V.t + V.h)) { o.onLost(); return; }   // 開いた瞬間は閉じない（開いた側の処理の途中で消えないように）
      var T = V.t + m, B = V.t + V.h - m, L = V.l + m, R = V.l + V.w - m;
      var st = pop.scrollTop; if (o.fit) pop.style.maxHeight = '';
      var w = pop.offsetWidth, h = pop.offsetHeight, top, left;
      if (o.side === 'right') {
        left = b.right - 2; if (left + w > R) left = b.left - w + 2;
        top = b.top - 4;
      } else {
        var below = B - b.bottom - g, above = b.top - g - T, down = h <= below || (h > above && below >= above);
        if (o.fit && h > (down ? below : above)) { pop.style.maxHeight = Math.max(60, down ? below : above) + 'px'; h = pop.offsetHeight; }
        top = down ? b.bottom + g : b.top - g - h;
        left = b.left; if (left + w > R) left = R - w;
      }
      pop.style.top = Math.max(T, Math.min(top, B - h)) + 'px';
      pop.style.left = Math.max(L, left) + 'px';
      if (o.fit && st) pop.scrollTop = st;
    }
    function req(e) {
      if (e && e.type === 'scroll' && e.target && e.target.nodeType === 1 && pop.contains(e.target)) return;   // 小窓の中のスクロールは無関係
      if (!raf) raf = W.requestAnimationFrame(place);
    }
    W.addEventListener('scroll', req, true); W.addEventListener('resize', req);
    if (vv) { vv.addEventListener('resize', req); vv.addEventListener('scroll', req); }
    if (W.ResizeObserver) { ro = new W.ResizeObserver(function () { req(); }); ro.observe(pop); }   // 中身が変わって大きさが変わった（月送り・候補の絞り込み等）
    place(); first = false;
    return {
      update: place,
      destroy: function () {
        alive = false; if (raf) W.cancelAnimationFrame(raf); raf = 0; if (ro) ro.disconnect();
        W.removeEventListener('scroll', req, true); W.removeEventListener('resize', req);
        if (vv) { vv.removeEventListener('resize', req); vv.removeEventListener('scroll', req); }
      }
    };
  }
  // 小窓（body の直下に出す）に、開いた欄の色を写す。表やその親に付けた色・テーマ（data-tg-theme）は body の小窓には
  // 届かないため（html に付けたページ全体のテーマはそのまま届く）。写すのは tssgrid.css の ① 元の色だけ＝② は小窓の側で作る。
  var TSS_THEME_VARS = ['--tg-cell-bg', '--tg-fg', '--tg-border', '--tg-frame-border', '--tg-header-bg', '--tg-header-fg', '--tg-accent', '--tg-accent-fg', '--tg-edit-accent', '--tg-invalid-fg'];
  function tssTheme(pop, el) {
    if (!pop || !pop.style) return;
    if (pop._tssThemed) { pop.removeAttribute('data-tg-theme'); for (var j = 0; j < TSS_THEME_VARS.length; j++) pop.style.removeProperty(TSS_THEME_VARS[j]); pop._tssThemed = false; }
    if (!el || !el.closest) return;
    var t = el.closest('[data-tg-theme]'); if (t === document.documentElement) t = null;
    if (!t && !el.closest('.tssgrid')) return;
    var cs = getComputedStyle(el);
    for (var i = 0; i < TSS_THEME_VARS.length; i++) { var v = cs.getPropertyValue(TSS_THEME_VARS[i]).trim(); if (v) pop.style.setProperty(TSS_THEME_VARS[i], v); }
    if (t) pop.setAttribute('data-tg-theme', t.getAttribute('data-tg-theme'));
    pop._tssThemed = true;
  }
  // 表の中で開いた時の anchor＝今のセル（表のスクロール・描き直しでセルの要素が替わっても追う）。単体の時は渡された要素。
  function tssAnchor(el, ctx) {
    if (!(ctx && ctx.grid && ctx.grid.cellEl && ctx.r != null)) return el;
    return function () { var t = null; try { t = ctx.grid.cellEl(ctx.r, ctx.c); } catch (e) {} return (t && t.isConnected) ? t : el; };
  }
  // 単体で開く時: ほかの文字欄のキーボードを閉じる（出たままだと小窓がキーボードの裏に開く）。
  function tssBlurOther(el) {
    var ae = document.activeElement;
    if (ae && ae !== el && !(el && el.contains && el.contains(ae)) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { try { ae.blur(); } catch (e) {} }
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function sameDay(a, b) { return !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtSlash(isoStr) { return String(isoStr).replace(/-/g, '/'); }                 // 'YYYY-MM-DD' → 'YYYY/MM/DD'（range の既定表示）
  function parseLoose(s) { var m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; } // slash/dash どちらも
  // 年月・年（unit:'month' | 'year'）: 月は通し番号 n＝年×12＋(月−1)、年はそのままの数で持つ。
  function mKey(n) { return Math.floor(n / 12) + '-' + pad(n % 12 + 1); }   // 通し番号 → 'YYYY-MM'
  function parseUnit(s, u) {   // 値（'2026-01'・'2026'。緩く '2026/1'・'2026-01-15' も）→ 月は通し番号・年は数。読めなければ null
    var m = /^(\d{4})(?:[-/.](\d{1,2}))?/.exec(String(s == null ? '' : s).trim()); if (!m) return null;
    if (u === 'year') return +m[1];
    return m[2] && +m[2] >= 1 && +m[2] <= 12 ? +m[1] * 12 + (+m[2] - 1) : null;
  }
  function normFs(v) { return (v | 0) === v && v >= 1 && v <= 12 ? v : 1; }

  function TssCalendar(opts) {
    opts = opts || {};
    var holidays = opts.holidays || {};            // { 'YYYY-MM-DD': '名称'(string) | {name,type} }
    var weekend = opts.weekend || [0, 6];          // 0=日, 6=土
    var weekLabels = opts.weekLabels || ['日', '月', '火', '水', '木', '金', '土'];
    // 月の選択欄の文字（既定 'm月'）。0.3.0 から info 1つ { year, month（0〜11） }（以前は (year, month) で、しかも効いていなかった）
    if (typeof opts.monthLabel === 'function' && opts.monthLabel.length > 1) throw _tgLoud('[TssGrid] TssCalendar の monthLabel の引数は 0.3.0 から info 1つです（({ year, month }) => …・month は 0〜11）');
    if (typeof opts.rangeValue === 'function' && opts.rangeValue.length > 1) throw _tgLoud('[TssGrid] TssCalendar の rangeValue の引数は 0.3.0 から info 1つです（({ start, end }) => …）');
    if (typeof opts.rangeTooltip === 'function' && opts.rangeTooltip.length > 1) throw _tgLoud('[TssGrid] TssCalendar の rangeTooltip の引数は 0.3.0 から info 1つです（({ start, end }) => …）');
    var monthLabelFn = typeof opts.monthLabel === 'function' ? opts.monthLabel : null;
    function monthLabel(y, m) { if (monthLabelFn) { try { var v = monthLabelFn({ year: y, month: m }); if (v != null) return String(v); } catch (e) { if (root.TssGrid && root.TssGrid._fnError) root.TssGrid._fnError('TssCalendar monthLabel', monthLabelFn, e); } } return (m + 1) + '月'; }
    var minD = parseISO(opts.min), maxD = parseISO(opts.max);
    var disable = opts.disable || [];              // ['holiday','weekend'] など、選択不可にする種別
    var holName = function (h) { return h == null ? null : (typeof h === 'object' ? h.name : h); };
    var holType = function (h) { return (h && typeof h === 'object' && h.type) ? h.type : null; };

    var ty = new Date().getFullYear();
    var yrLo = opts.yearMin || (minD ? minD.getFullYear() : ty - 12);
    var yrHi = opts.yearMax || (maxD ? maxD.getFullYear() : ty + 12);
    var pop = null, view = null, sel = null, focus = null, ref = null, done = false, outside = null, ictx = null;
    var inline = opts.inline !== false;   // true=共有 input に乗る（直打ち可・矢印は本体に返す）／false=従来のフォーカス奪取型
    // 細かさ（unit）と年度の始まり（fiscalStart）。表の date 列で開いた時は列の指定（ctx.unit / ctx.fiscalStart）が決める＝セルの読み方と食い違わない。
    var optUnit = opts.unit === 'month' || opts.unit === 'year' ? opts.unit : 'day', optFs = normFs(opts.fiscalStart);
    var U = optUnit, FS = optFs, warned = false;
    var vy = 0, selN = null, focN = null;   // 年月・年: 表示中の年（年月＝その年度・年＝その年を含む10年）・選んである値・キーの位置
    function fyN(n) { var y = Math.floor(n / 12), m1 = n % 12 + 1; return m1 >= FS ? y : y - 1; }   // 月の通し番号 → 年度（FS=1 なら暦の年）
    function todayN() { var t = new Date(), n = t.getFullYear() * 12 + t.getMonth(); return U === 'month' ? n : fyN(n); }   // 今月 / 今年（年度）
    function nKey(n) { return U === 'year' ? String(n) : mKey(n); }
    function uDisabled(n) {   // min / max は年月なら 'YYYY-MM'・年なら 'YYYY'（日まで書いてあっても読める）
      var lo = opts.min ? parseUnit(opts.min, U) : null, hi = opts.max ? parseUnit(opts.max, U) : null;
      return (lo != null && n < lo) || (hi != null && n > hi);
    }
    function yLabel(y) { return y + (FS !== 1 ? '年度' : '年'); }
    function renderMonth() {
      var tN = new Date().getFullYear() * 12 + new Date().getMonth();
      var lo = Math.min(yrLo, vy), hi = Math.max(yrHi, vy), yrSel = '<select class="tg-calendar-year-select" aria-label="' + (FS !== 1 ? '年度' : '年') + '">';
      for (var yy = lo; yy <= hi; yy++) yrSel += '<option value="' + yy + '"' + (yy === vy ? ' selected' : '') + '>' + yLabel(yy) + '</option>';
      yrSel += '</select>';
      var html = '<div class="tg-calendar-head">'
        + '<button type="button" class="tg-calendar-prev-next" data-nav="-1" aria-label="前の年">‹</button>'
        + '<span class="tg-calendar-selects">' + yrSel + '</span>'
        + '<button type="button" class="tg-calendar-prev-next" data-nav="1" aria-label="次の年">›</button></div>'
        + '<div class="tg-calendar-grid tg-calendar-grid-wide">';
      for (var i = 0; i < 12; i++) {   // 3列×4行＝1行が四半期（4月始まりなら 4〜6月・7〜9月・…・1〜3月）
        var n = vy * 12 + (FS - 1) + i, cls = 'tg-calendar-day tg-calendar-month';
        if (n === tN) cls += ' tg-calendar-today';
        if (n === selN) cls += ' tg-selected';
        if (n === focN) cls += ' tg-active';
        if (uDisabled(n)) cls += ' tg-calendar-disabled';
        html += '<div class="' + cls + '" data-v="' + mKey(n) + '" title="' + Math.floor(n / 12) + '年' + (n % 12 + 1) + '月">' + (n % 12 + 1) + '月</div>';
      }
      pop.innerHTML = html + '</div>';
    }
    function renderYear() {
      var start = Math.floor(vy / 10) * 10 - 1, tY = todayN();   // 10年（2020〜2029）＋前後1年（薄く・押せる）
      var html = '<div class="tg-calendar-head">'
        + '<button type="button" class="tg-calendar-prev-next" data-nav="-1" aria-label="前の10年">‹</button>'
        + '<span class="tg-calendar-title">' + (start + 1) + '〜' + yLabel(start + 10) + '</span>'
        + '<button type="button" class="tg-calendar-prev-next" data-nav="1" aria-label="次の10年">›</button></div>'
        + '<div class="tg-calendar-grid tg-calendar-grid-wide">';
      for (var i = 0; i < 12; i++) {
        var y = start + i, cls = 'tg-calendar-day tg-calendar-year';
        if (i === 0 || i === 11) cls += ' tg-calendar-other-month';
        if (y === tY) cls += ' tg-calendar-today';
        if (y === selN) cls += ' tg-selected';
        if (y === focN) cls += ' tg-active';
        if (uDisabled(y)) cls += ' tg-calendar-disabled';
        html += '<div class="' + cls + '" data-v="' + y + '">' + y + '</div>';
      }
      pop.innerHTML = html + '</div>';
    }
    function setFocusN(n) { focN = n; vy = U === 'month' ? fyN(n) : n; }
    // 値が空の時に開く所。defaultView（'YYYY-MM-DD'・'YYYY-MM'・'YYYY'・'2015/7' も／(ctx)=>文字列 で行ごと）が無ければ今日。
    // 今日が min / max の外なら近い端で開く（押せない月を見せない）。
    function defaultViewOf(ctx) {
      var v = opts.defaultView;
      if (typeof v === 'function') { try { v = v(ctx || {}); } catch (e) { v = null; } }
      return v == null ? '' : String(v).trim();
    }
    function emptyN(dv) {   // 年月・年
      var n = dv ? parseUnit(dv, U) : null; if (n != null) return n;
      n = todayN();
      var lo = opts.min ? parseUnit(opts.min, U) : null, hi = opts.max ? parseUnit(opts.max, U) : null;
      return lo != null && n < lo ? lo : (hi != null && n > hi ? hi : n);
    }
    function emptyD(dv) {   // 日
      var m = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?/.exec(dv);
      if (m && (!m[2] || (+m[2] >= 1 && +m[2] <= 12))) return new Date(+m[1], m[2] ? +m[2] - 1 : 0, m[3] ? +m[3] : 1);
      var d = new Date(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      return minD && d < minD ? new Date(minD) : (maxD && d > maxD ? new Date(maxD) : d);
    }

    // ── 範囲選択（range）: 連続した日を1回の編集で選ぶ（休暇申請の開始〜終了 等）───────────
    //   range:true で「範囲も選べる」行になる（行ごとに切替えたい時は range:(ctx)=>boolean）。未指定は常に単日＝従来動作。
    //   range が有効な行では、カレンダー上部に「範囲で選ぶ」トグルが出る（文言は rangeToggleLabel）:
    //     OFF＝従来の単日（1クリックで確定・値は ISO・ツールチップ無し）／ON＝2クリック（開始→終了・間の色・ツールチップ）。
    //   トグルの初期状態は rangeDefault（true/関数(ctx)=>boolean・既定 OFF）。ただし **セル値が既に範囲なら ON で開く**。
    //   ON 時の確定値は rangeValue({ start: 開始ISO, end: 終了ISO })（既定: 範囲 'YYYY/MM/DD～YYYY/MM/DD'／同日は ISO 'YYYY-MM-DD'。rangeValue は同日も呼ぶ）。
    //   休日スキップは利用側（返すのは範囲だけ）。
    var rangeOpt = opts.range;
    var rangeDefault = opts.rangeDefault;          // トグルの初期ON/OFF（bool or (ctx)=>bool・既定 false=OFF）
    var rangeToggleLabel = opts.rangeToggleLabel != null ? opts.rangeToggleLabel : '範囲で選ぶ';
    var rangeSep = opts.rangeSeparator != null ? opts.rangeSeparator : '～';
    var rangeValueFn = typeof opts.rangeValue === 'function' ? opts.rangeValue : null;
    var rangeTooltipFn = typeof opts.rangeTooltip === 'function' ? opts.rangeTooltip : null;
    function defRangeStr(aIso, bIso) { return fmtSlash(aIso) + rangeSep + fmtSlash(bIso); }     // 表示用（両端 slash・範囲）
    function rangeValOf(aIso, bIso) {
      if (rangeValueFn) return rangeValueFn({ start: aIso, end: bIso });                                         // rangeValue は同日も必ず呼ぶ（利用側で形を決められる）
      return aIso === bIso ? aIso : defRangeStr(aIso, bIso);                                     // 既定: 単日＝ISO（範囲なしと同形）／範囲＝'YYYY/MM/DD～YYYY/MM/DD'
    }
    function rangeTipOf(aIso, bIso) { return rangeTooltipFn ? rangeTooltipFn({ start: aIso, end: bIso }) : (aIso === bIso ? fmtSlash(aIso) : defRangeStr(aIso, bIso)); }
    function isRangeValue(v) { v = String(v == null ? '' : v); return !!rangeSep && v.indexOf(rangeSep) >= 0; }   // 既定書式の範囲値か（区切りを含む）
    var rc = null;                 // この行で範囲が使えるなら { td, def } を持つ＝トグルを出す（open(ctx) で ctx 判定）
    var rangeActive = false;       // トグルの現在値（ON＝2クリック範囲／OFF＝単日）。rc 無しの行は常に false
    var rangeStart = null, hoverEnd = null;   // 範囲選択の途中状態（1クリック目＝rangeStart、プレビュー終端＝hoverEnd）
    function setRangeActive(on) { rangeActive = !!on; rangeStart = null; hoverEnd = null; clearTip(); render(); }  // トグル切替＝途中選択はリセット

    function disabled(d) {
      if (minD && d < minD) return true;
      if (maxD && d > maxD) return true;
      var k = iso(d);
      if (disable.indexOf('holiday') >= 0 && holidays[k]) return true;
      if (disable.indexOf('weekend') >= 0 && weekend.indexOf(d.getDay()) >= 0) return true;
      return false;
    }
    var placer = null;   // 小窓の置き場所（tssPlace）
    function render() {
      if (U === 'month') return renderMonth();
      if (U === 'year') return renderYear();
      var y = view.getFullYear(), m = view.getMonth();
      var start = new Date(y, m, 1).getDay(), today = new Date();
      // 年・月はプルダウンで直接選べる（年送りが遅い問題の解消）。年範囲は min/max or 今日±12（view も内包）
      var lo = Math.min(yrLo, y), hi = Math.max(yrHi, y), yrSel = '<select class="tg-calendar-year-select" aria-label="年">';
      for (var yy = lo; yy <= hi; yy++) yrSel += '<option value="' + yy + '"' + (yy === y ? ' selected' : '') + '>' + yy + '年</option>';
      yrSel += '</select>';
      var monSel = '<select class="tg-calendar-month-select" aria-label="月">';
      for (var mm = 0; mm < 12; mm++) monSel += '<option value="' + mm + '"' + (mm === m ? ' selected' : '') + '>' + esc(monthLabel(y, mm)) + '</option>';
      monSel += '</select>';
      // range が使える行はトグル（範囲で選ぶ）を上部に。OFF=単日1クリック／ON=2クリック範囲。
      // ★<label>＋ネイティブ checkbox だと click で input にフォーカスが移り、inline 時に共有 input が blur→
      //   本体が commit+close してカレンダーが閉じてしまう。so 非フォーカスな span で包み、checked は render が持ち、
      //   切替は pop の click（mousedown は preventDefault 済＝フォーカスを奪わない）で処理する（onClick 参照）。
      var toggle = rc ? '<span class="tg-calendar-toggle" data-toggle="1"><input type="checkbox" class="tg-calendar-range-checkbox" tabindex="-1"' + (rangeActive ? ' checked' : '') + '><span>' + esc(rangeToggleLabel) + '</span></span>' : '';
      var html = toggle + '<div class="tg-calendar-head">'
        + '<button type="button" class="tg-calendar-prev-next" data-nav="-1" aria-label="前の月">‹</button>'
        + '<span class="tg-calendar-selects">' + yrSel + monSel + '</span>'
        + '<button type="button" class="tg-calendar-prev-next" data-nav="1" aria-label="次の月">›</button></div>'
        + '<div class="tg-calendar-grid">';
      for (var w = 0; w < 7; w++) {
        var wc = w === 0 ? ' tg-calendar-sunday' : (w === 6 ? ' tg-calendar-saturday' : '');
        html += '<div class="tg-calendar-weekday' + wc + '">' + esc(weekLabels[w]) + '</div>';
      }
      var d = new Date(y, m, 1 - start);
      for (var i = 0; i < 42; i++) {
        var cls = 'tg-calendar-day', dow = d.getDay(), k = iso(d), h = holidays[k], nm = holName(h), tp = holType(h);
        if (d.getMonth() !== m) cls += ' tg-calendar-other-month';
        if (dow === 0) cls += ' tg-calendar-sunday'; else if (dow === 6) cls += ' tg-calendar-saturday';
        if (h) { cls += ' tg-calendar-holiday'; if (tp && /^[A-Za-z0-9_-]+$/.test(String(tp))) cls += ' tg-calendar-holiday-' + tp; }   // 種類はクラス名に入る＝安全な文字だけ（外から読んだ休日データで属性を壊させない）
        if (sameDay(d, today)) cls += ' tg-calendar-today';
        if (sameDay(d, sel)) cls += ' tg-selected';
        if (sameDay(d, focus)) cls += ' tg-active';
        if (rc && rangeActive && rangeStart) {               // 範囲の途中＝開始〜(プレビュー)終端を塗る（ON のときだけ）
          var ra = rangeStart, rb = hoverEnd || rangeStart, lo = ra <= rb ? ra : rb, hi = ra <= rb ? rb : ra;
          if (d >= lo && d <= hi) cls += ' tg-calendar-in-range';
          if (sameDay(d, ra)) cls += ' tg-calendar-range-start';
          if (sameDay(d, rb)) cls += ' tg-calendar-range-end';
        }
        if (disabled(d)) cls += ' tg-calendar-disabled';
        html += '<div class="' + cls + '" data-d="' + k + '"' + (nm ? ' title="' + esc(nm) + '"' : '') + '>' + d.getDate() + '</div>';
        d.setDate(d.getDate() + 1);
      }
      pop.innerHTML = html + '</div>';
    }
    function onClick(e) {
      // 「範囲で選ぶ」トグル: ネイティブ checkbox の toggle/フォーカスには頼らず click で反転（フォーカス不動＝inline でも閉じない）。
      if (e.target.closest && e.target.closest('.tg-calendar-toggle')) { e.preventDefault(); setRangeActive(!rangeActive); return; }
      var nav = e.target.getAttribute && e.target.getAttribute('data-nav');
      if (nav && U !== 'day') { vy += (+nav) * (U === 'year' ? 10 : 1); render(); return; }   // 年月＝1年・年＝10年送る
      if (nav) { view = new Date(view.getFullYear(), view.getMonth() + (+nav), 1); render(); return; }
      var dv = e.target.getAttribute && e.target.getAttribute('data-v');
      if (dv) { var nv = parseUnit(dv, U); if (nv != null && !uDisabled(nv)) pickVal(nKey(nv)); return; }
      var dd = e.target.getAttribute && e.target.getAttribute('data-d');
      if (dd) { var d = parseISO(dd); if (!disabled(d)) pick(d); }
    }
    function onChange(e) {
      var t = e.target;
      if (t.classList && t.classList.contains('tg-calendar-year-select') && U === 'month') { vy = +t.value; render(); }
      else if (t.classList && t.classList.contains('tg-calendar-year-select')) { view = new Date(+t.value, view.getMonth(), 1); render(); }
      else if (t.classList && t.classList.contains('tg-calendar-month-select')) { view = new Date(view.getFullYear(), +t.value, 1); render(); }
      // 年/月を選んだ後は共有 input にフォーカスを戻す（select は render で作り直され、残すと焦点が宙に浮く）。
      if (ictx && ictx.inline && ictx.input) { try { ictx.input.focus(); } catch (err) {} }
    }
    function onKey(e) {
      if (e.target && e.target.tagName === 'SELECT') return;   // 年/月プルダウン操作中は日移動しない
      if (U !== 'day') {   // 年月: ←→ 1か月・↑↓ 3か月（1行＝四半期）・PageUp/Down 1年／年: ←→ 1年・↑↓ 3年・PageUp/Down 10年
        if (focN == null) focN = selN != null ? selN : todayN();
        var key = e.key;
        if (key === 'Escape') { e.preventDefault(); cancel(); return; }
        if (key === 'Enter') { e.preventDefault(); if (!uDisabled(focN)) pickVal(nKey(focN)); return; }
        var st = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: U === 'year' ? -10 : -12, PageDown: U === 'year' ? 10 : 12 }[key];
        if (st != null) { e.preventDefault(); setFocusN(focN + st); render(); }
        return;
      }
      if (!focus) focus = sel ? new Date(sel) : new Date(view);
      var k = e.key;
      if (k === 'Escape') { e.preventDefault(); cancel(); return; }
      if (k === 'Enter') { e.preventDefault(); if (!disabled(focus)) pick(focus); return; }
      var dx = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
      if (dx != null) { e.preventDefault(); focus = new Date(focus); focus.setDate(focus.getDate() + dx); view = new Date(focus.getFullYear(), focus.getMonth(), 1); if (rc && rangeActive && rangeStart) { hoverEnd = new Date(focus); updateTip(); } render(); return; }
      if (k === 'PageUp' || k === 'PageDown') { e.preventDefault(); view = new Date(view.getFullYear(), view.getMonth() + (k === 'PageUp' ? -1 : 1), 1); render(); }
    }
    // range 途中: 日の上をなぞると終端プレビューを更新（間の色＋ツールチップ）。
    function onOver(e) {
      if (!(rc && rangeActive && rangeStart)) return;
      var dd = e.target.getAttribute && e.target.getAttribute('data-d');
      if (!dd) return;
      var d = parseISO(dd); if (!d || disabled(d)) return;
      if (!hoverEnd || !sameDay(hoverEnd, d)) { hoverEnd = d; render(); updateTip(); }
    }
    // 編集中セルに範囲ツールチップを出す（rangeTooltip で文面差替可）。
    function updateTip() {
      if (!(rc && rc.td)) return;
      var aIso = iso(rangeStart), bIso = iso(hoverEnd || rangeStart);
      if (bIso < aIso) { var t = aIso; aIso = bIso; bIso = t; }
      try { rc.td.title = rangeTipOf(aIso, bIso); } catch (e) { /* noop */ }
    }
    function clearTip() { if (rc && rc.td) { try { rc.td.title = ''; } catch (e) { /* noop */ } } }
    function show(anchor, value, onPick, onCancel, rangeCfg, ctx) {
      teardown();   // 既に開いていれば先に片付ける（前の pop 除去＋outside リスナ解除・open-while-open の取り残し防止）
      done = false; rc = rangeCfg || null; rangeStart = null; hoverEnd = null; ictx = ctx || null;
      rangeActive = rc ? (isRangeValue(value) || !!rc.def) : false;   // 既存値が範囲 or rangeDefault なら ON で開く
      // 細かさ: 表の date 列は列が決める（ctx.unit）。単体（openAt）・date でない列は TssCalendar の指定。
      if (ctx && ctx.unit) {
        U = ctx.unit; FS = normFs(ctx.fiscalStart);
        if (!warned && ((opts.unit != null && optUnit !== U) || (opts.fiscalStart != null && optFs !== FS))) {
          warned = true; try { console.warn('[TssCalendar] 表の date 列では、列の unit / fiscalStart（' + U + ' / ' + FS + '）で開きます。TssCalendar の指定とは違います＝列の方に書いてください'); } catch (e) { /* noop */ }
        }
      } else { U = optUnit; FS = optFs; }
      var dv = defaultViewOf(ctx);
      if (U !== 'day') { rc = null; rangeActive = false; selN = parseUnit(value, U); focN = selN != null ? selN : emptyN(dv); setFocusN(focN); }   // 年月・年は範囲選択なし
      sel = parseISO(value);
      // range の既存値（'YYYY/MM/DD～…' 等）は parseISO では取れない＝先頭日を緩く読んで月を合わせる。
      var initD = sel || (rc ? parseLoose(value) : null);
      var d0 = initD || emptyD(dv);   // 空の時は defaultView（無ければ今日・min/max の外なら端）
      view = new Date(d0.getFullYear(), d0.getMonth(), 1);
      focus = new Date(d0);
      pop = document.createElement('div'); pop.className = 'tg-calendar' + (opts.className ? ' ' + opts.className : '') + (rc ? ' tg-calendar-range' : '');
      pop.tabIndex = -1; document.body.appendChild(pop);
      pop.addEventListener('mousedown', function (e) { if (e.target.tagName !== 'SELECT') e.preventDefault(); });   // フォーカスを奪わない（select は除く）
      pop.addEventListener('click', onClick);
      pop.addEventListener('change', onChange);
      pop.addEventListener('keydown', onKey);
      if (rc) pop.addEventListener('mouseover', onOver);
      render(); placer = tssPlace(pop, tssAnchor(anchor, ctx), { onLost: ctx ? null : cancel });   // 単体で開いた時は欄が見えなくなったら閉じる
      ref = { pick: onPick, cancel: onCancel };
      // inline は「外側クリック/フォーカス」を本体（_commitActive / blur）が持つ＝二重に閉じない・共有 input から
      // フォーカスを奪わない（＝打ち続けられる）。矢印/Enter/Esc も本体の既定に返す（onKey は pop 未フォーカスなので発火しない）。
      // ★ ポップアップを本体に登録＝年/月の <select> へフォーカスが移っても編集を閉じない（②）。
      if (inline && ictx && ictx.inline) { if (ictx.setPopup) ictx.setPopup(pop); return; }   // 表の中の inline だけ本体に任せる（openAt＝単体は下で自分で外側を見る）
      // 外側クリックで閉じる。ただしアンカー（開いた元セル）は除外＝再クリックはグリッド側でトグル処理させる
      outside = function (e) { if (pop && !pop.contains(e.target) && !(anchor && anchor.contains && anchor.contains(e.target))) cancel(); };
      setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
      pop.focus();
    }
    function teardown() { if (placer) { placer.destroy(); placer = null; } clearTip(); if (outside) { document.removeEventListener('pointerdown', outside, true); outside = null; } if (pop) { pop.remove(); pop = null; } ictx = null; }
    function pick(d) {
      if (done) return;
      if (rc && rangeActive) {   // トグル ON＝2クリック範囲
        if (!rangeStart) { rangeStart = d; hoverEnd = d; focus = new Date(d); render(); updateTip(); return; }   // 1クリック目＝開始（閉じない）
        var aIso = iso(rangeStart), bIso = iso(d);                                                              // 2クリック目＝終了
        if (bIso < aIso) { var t = aIso; aIso = bIso; bIso = t; }                                              // 逆順は入替／同日は単日
        done = true; var fr = ref.pick; teardown(); fr(rangeValOf(aIso, bIso)); return;
      }
      done = true; var f = ref.pick; teardown(); f(iso(d));   // トグル OFF／range 無しの行＝単日1クリック（ISO）
    }
    function pickVal(k) { if (done) return; done = true; var f = ref.pick; teardown(); f(k); }   // 年月 'YYYY-MM'・年 'YYYY'
    function cancel() { if (done) return; done = true; var f = ref.cancel; teardown(); if (f) f(); }   // range 途中の取消も値は変えない（ref.cancel）

    return {
      // TssGrid カスタムエディタ契約
      open: function (ctx) {
        var rangeMode = typeof rangeOpt === 'function' ? !!rangeOpt(ctx) : !!rangeOpt;   // この行で範囲を使えるか（半休行は false＝トグル無し）
        var def = typeof rangeDefault === 'function' ? !!rangeDefault(ctx) : !!rangeDefault;  // トグル初期ON/OFF（行ごと可）
        var cfg = rangeMode ? { td: ctx.td, def: def } : null;
        show(ctx.td, ctx.value, function (v) { ctx.commit(v); }, function () { ctx.cancel(); }, cfg, ctx);
      },
      close: function () { teardown(); },
      icon: opts.icon != null ? opts.icon : '📅',     // セル右端に表示する合図（opts.icon:'' で消せる）
      openOnClick: opts.openOnClick !== false,        // シングルクリックで開く（既定 ON）
      selectOnEdit: true,                             // クリック/F2 の編集開始で中身を全選択＝打てば丸ごと置き換わる
      inline: inline,                                 // true=共有 input に乗る（_usesTextEditor が見る）
      // inline のみ: 打った内容にカレンダーが追従（列の parse があれば表示形→保存値に変換して解釈）。
      // 矢印/Enter/Esc は本体に返す＝onKeyDown は持たない（キー派は打つ・マウス派はクリック）。
      onInput: inline ? function (v, ctx) {
        if (!pop) return;
        if (U !== 'day') {   // 年月・年も本体の読み方で（'2026/1'・'202601'・'2026年度' 等）
          var n = null; try { n = parseUnit(ctx.parseCell ? ctx.parseCell(v) : v, U); } catch (e) { n = null; }
          if (n == null) return;
          selN = n; setFocusN(n); render(); return;
        }
        var d = null;
        // ★ 解釈は本体に訊く（ctx.parseCell＝セルの確定と同じ読み方）。ここで自前パーサを使うと
        //    「セルは受け付けるのにカレンダーは動かない」食い違いになる（col.parse を書かない列＝format だけの
        //    自然な使い方で 'yyyy/mm/dd' を打つと追従しなかった実バグ）。
        try { d = parseISO(ctx.parseCell ? ctx.parseCell(v) : v); } catch (e) { d = null; }
        if (!d) return;                               // 打ちかけ/不正はカレンダーを動かさない
        sel = d; focus = new Date(d); view = new Date(d.getFullYear(), d.getMonth(), 1); render();
      } : undefined,
      // 単体ウィジェット: 任意要素にアンカーして開く
      openAt: function (anchorEl, value, onPick, onCancel) { tssBlurOther(anchorEl); show(anchorEl, value, function (v) { onPick(v); }, onCancel || null); },
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = TssCalendar;
  else root.TssCalendar = TssCalendar;
})(typeof self !== 'undefined' ? self : this);
