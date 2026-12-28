/*! TssComment — セルの注釈（Excel のコメント/メモ風）。マーカー＋ホバー吹き出し＋編集。
 *
 *  ★他プラグインと干渉しない設計：セルのフック（cellClass / cellStyle / editor / format）を
 *    一切奪わない。コメント済みセルの <td> に自前でクラス（tg-comment-mark）を足し直すだけ＝
 *    条件付き書式・heatmap(cellStyle)・cascade/calendar(editor) 等と同じセルに共存できる。
 *    再描画への追従は MutationObserver（グリッドの <table> を監視）で行う（クラス付与は属性変更＝
 *    childList 監視をループさせない）。吹き出し/編集ポップアップは body 直下にアンカー（calendar と同型）。
 *
 *  使い方:
 *    const cmt = TssComment(grid, {
 *      rowId: ({ values, r }) => values.detailId ?? r, // 安定キー（ソート/フィルタ/再読込に追従）。既定は行index
 *      comments: [{ id: 12, dataKey: 'amount', text: '要確認' }],  // 初期（保存済み）
 *      onCommentChange: ({ id, dataKey, text, action }) => save(...),  // 永続化はホストへ委譲
 *    });
 *    // 右クリックに項目を出す（ホストの contextMenu に混ぜる）:
 *    new TssGrid(el, { contextMenu: [ ...cmt.menuItems(), ...others ] })
 *    // ※グリッドを作り直すホストは、作り直すたびに TssComment(grid, {comments: cmt.getAll(), ...}) で貼り直す。
 *
 *  キー = rowId(行) ＋ 列の data キー（r/c では持たない＝ソート/フィルタ/行削除でズレないため）。
 *  永続化はしない（onCommentChange で通知するだけ）。保存/読込はホスト（kintone 等）が持つ。
 */
(function (root) {
  'use strict';
  // 古い書き方などの [TssGrid] のエラーは、投げる前に Console にも出す（呼ぶ側の try/catch に捨てられても気づけるように）。本体の TssGrid._loud と同じ
  function _tgLoud(msg) { var G = typeof TssGrid !== 'undefined' ? TssGrid : null; if (G && G._loud) return G._loud(msg); try { console.error(msg); } catch (_) {} return new Error(msg); }
  // （tss-calendar 等の tssPlace と同じ中身）小窓（body の直下に出す）に、開いた欄の色を写す。表やその親に付けた色・テーマ（data-tg-theme）は body の小窓には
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
  var SEP = '\u0000';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // 要素をアンカー（セル）に合わせて配置（画面外にはみ出さない）。calendar と同じ考え方。
  function place(el, anchor) {
    var r = anchor.getBoundingClientRect();
    el.style.left = Math.max(2, Math.min(r.left, window.innerWidth - el.offsetWidth - 6)) + 'px';
    var top = r.bottom + 2;
    if (top + el.offsetHeight > window.innerHeight) top = Math.max(2, r.top - el.offsetHeight - 2);
    el.style.top = top + 'px';
  }

  function attach(grid, opts) {
    opts = opts || {};
    if (!grid || !grid.table) throw _tgLoud('[TssGrid] TssComment: grid が不正です');
    var customRowId = typeof opts.rowId === 'function' ? opts.rowId : null;
    if (customRowId && customRowId.length > 1) throw _tgLoud('[TssGrid] TssComment の rowId の引数は 0.3.0 から ctx 1つです（元のレコードは ctx.src・行番号は ctx.r）');
    if (typeof opts.canComment === 'function' && opts.canComment.length > 1) throw _tgLoud('[TssGrid] TssComment の canComment の引数は 0.3.0 から ctx 1つです（ctx.r / ctx.c）');
    // ctx に無い名前を読んだら・数として使ったらエラー（古い rowId(row) の row.id・canComment(r) を黙って通さない）
    function strict(o, what, hint) {
      var err = function (k) { return _tgLoud('[TssGrid] TssComment の ' + what + ' は 0.3.0 から ctx 1つです' + (k ? '。ctx.' + k + ' はありません' : '') + '（' + hint + '）'); };
      return new Proxy(o, { get: function (t, k) {
        if (k === Symbol.toPrimitive) return function () { throw err(''); };
        if (typeof k === 'symbol' || k in t || k === 'then' || k === 'toJSON') return t[k];
        throw err(String(k));
      } });
    }
    function rowCtx(r) { return { r: r, row: grid.data[r], values: rowsNow()[r], src: grid._src ? grid._src[r] : null, grid: grid }; }
    function cellCtx(r, c) { var k = dataKeyOf(c); return { r: r, c: c, key: k == null ? null : k, row: grid.data[r], src: grid._src ? grid._src[r] : null, grid: grid }; }
    var onChange = typeof opts.onCommentChange === 'function' ? opts.onCommentChange : null;
    var canCommentFn = typeof opts.canComment === 'function' ? opts.canComment : null;
    function canComment(r, c) { return canCommentFn ? !!canCommentFn(strict(cellCtx(r, c), 'canComment', 'ctx.r / ctx.c / ctx.key')) : true; }
    var readOnly = !!opts.readOnly;
    var L = Object.assign({
      add: 'コメントを挿入', edit: 'コメントを編集', remove: 'コメントを削除',
      placeholder: 'コメントを入力…', save: '保存', del: '削除', cancel: '取消',
    }, opts.labels || {});

    var host = grid.root || (grid.table.closest && grid.table.closest('.tssgrid')) || grid.table;
    var store = new Map();   // key(id\0dataKey) -> text
    var bubble = null, bubbleTd = null, editor = null, edCell = null, outside = null, hideT = 0, rafId = 0, dead = false;
    var lastTouch = false;   // 直前の入力がタッチか。スマホはホバーが無い＝合成 mouseover に頼らず tap で出す

    // 初期コメント（保存済み）を取り込む
    (opts.comments || []).forEach(function (cm) {
      if (cm && cm.id != null && cm.dataKey != null && cm.text != null) store.set(cm.id + SEP + cm.dataKey, String(cm.text));
    });

    // ── キー計算 ───────────────────────────────────────────
    function dataKeyOf(c) { var col = (grid.columns && grid.columns[c]) || {}; return col.data != null ? String(col.data) : ('#' + c); }
    function colOf(dataKey) {
      var cols = grid.columns || [];
      for (var c = 0; c < cols.length; c++) if (dataKeyOf(c) === dataKey) return c;
      return -1;
    }
    // 行 r の安定ID。customRowId が無ければ行index。rows はキャッシュ（1操作内で使い回す）。
    var _rowsCache = null;
    function rowsNow() { if (!_rowsCache) _rowsCache = grid.getRows(); return _rowsCache; }
    function clearRowsCache() { _rowsCache = null; }
    function idAt(r) { if (!customRowId) return String(r); return String(customRowId(strict(rowCtx(r), 'rowId', '元のレコードは ctx.src・{ dataキー: 値 } は ctx.values・行番号は ctx.r'))); }
    function keyAt(r, c) { return idAt(r) + SEP + dataKeyOf(c); }

    // ── マーカー再描画（セルフックを使わず td にクラスを足すだけ）───────────
    function decorate() {
      rafId = 0;
      if (dead || !grid.table) return;
      var marked = grid.table.querySelectorAll('td.tg-comment-mark');
      for (var i = 0; i < marked.length; i++) marked[i].classList.remove('tg-comment-mark');
      if (store.size === 0) return;
      // id -> 現在の表示行index（読み込み済みの行だけ）
      clearRowsCache();
      var rows = customRowId ? rowsNow() : null;
      var idToRow = new Map();
      var n = customRowId ? rows.length : grid.getData().length;
      for (var r = 0; r < n; r++) idToRow.set(customRowId ? idAt(r) : String(r), r);
      store.forEach(function (text, key) {
        var sp = key.indexOf(SEP), id = key.slice(0, sp), dk = key.slice(sp + 1);
        var rr = idToRow.get(id); if (rr == null) return;
        var cc = colOf(dk); if (cc < 0) return;
        var td = grid.cellEl(rr, cc); if (td) td.classList.add('tg-comment-mark');
      });
      clearRowsCache();
    }
    function scheduleDecorate() { if (!rafId) rafId = (window.requestAnimationFrame || window.setTimeout)(decorate, 0); }

    // 再描画に追従：table の子が作り直されたら貼り直す（クラス付与は属性変更＝childList 監視はループしない）
    var mo = new MutationObserver(scheduleDecorate);
    mo.observe(grid.table, { childList: true, subtree: true });

    // ── ホバーの吹き出し（読み取り専用の表示）───────────────
    function showBubble(td, text) {
      hideBubble();
      bubble = document.createElement('div');
      bubble.className = 'tg-comment-bubble' + (opts.className ? ' ' + opts.className : '');
      bubble.textContent = text;
      document.body.appendChild(bubble);
      place(bubble, td);
      bubbleTd = td;
    }
    function hideBubble() { if (bubble) { bubble.remove(); bubble = null; } bubbleTd = null; }
    function onOver(e) {
      if (lastTouch) return;   // タッチはホバーに頼らず onTap で出す（合成 mouseover の誤発火を避ける）
      var td = e.target.closest && e.target.closest('td.tg-comment-mark');
      if (!td || !grid.table.contains(td)) return;
      if (hideT) { clearTimeout(hideT); hideT = 0; }
      var r = +td.getAttribute('data-r'), c = +td.getAttribute('data-c');
      var text = getText(r, c);
      if (text != null) showBubble(td, text);
    }
    function onOut(e) {
      if (lastTouch) return;
      var td = e.target.closest && e.target.closest('td.tg-comment-mark');
      if (!td) return;
      if (e.relatedTarget && td.contains(e.relatedTarget)) return;   // セル内の移動は無視
      hideT = setTimeout(hideBubble, 60);
    }
    // 入力種別の記録。マウス＝hover、タッチ＝tap に振り分ける（pointerdown が click の前に走る）。
    function onPointerDown(e) { if (e.pointerType) lastTouch = (e.pointerType === 'touch'); }
    function onTouchStart() { lastTouch = true; }   // PointerEvent 非対応ブラウザの保険
    // タッチ時のみ: コメント済みセルのタップで吹き出しをトグル（同セル再タップ・コメント外タップで閉じる）。
    function onTap(e) {
      if (!lastTouch) return;   // マウスのクリックは無視＝desktop は hover のまま
      var td = e.target.closest && e.target.closest('td.tg-comment-mark');
      if (!td || !grid.table.contains(td)) { hideBubble(); return; }
      if (bubble && bubbleTd === td) { hideBubble(); return; }
      var r = +td.getAttribute('data-r'), c = +td.getAttribute('data-c'), text = getText(r, c);
      if (text != null) showBubble(td, text);
    }

    // ── 編集ポップアップ ───────────────────────────────────
    function openEditor(r, c) {
      if (readOnly || dead) return;
      if (!canComment(r, c)) return;
      closeEditor(); hideBubble();
      var td = grid.cellEl(r, c); if (!td) return;
      edCell = { r: r, c: c };
      editor = document.createElement('div');
      editor.className = 'tg-comment-editor' + (opts.className ? ' ' + opts.className : '');
      var cur = getText(r, c) || '';
      editor.innerHTML =
        '<textarea class="tg-comment-textarea" placeholder="' + esc(L.placeholder) + '"></textarea>' +
        '<div class="tg-comment-buttons">' +
        '<button type="button" class="tg-comment-button" data-act="save">' + esc(L.save) + '</button>' +
        (cur ? '<button type="button" class="tg-comment-button tg-danger" data-act="del">' + esc(L.del) + '</button>' : '') +
        '<button type="button" class="tg-comment-button" data-act="cancel">' + esc(L.cancel) + '</button>' +
        '</div>';
      document.body.appendChild(editor);
      tssTheme(editor, td);   // 表の色・テーマを小窓へ（吹き出しは付箋の色のまま）
      var ta = editor.querySelector('.tg-comment-textarea');
      ta.value = cur;
      place(editor, td);
      ta.focus(); ta.setSelectionRange(cur.length, cur.length);
      editor.addEventListener('click', function (e) {
        var act = e.target.getAttribute && e.target.getAttribute('data-act');
        if (act === 'save') commitEditor();
        else if (act === 'del') { removeAt(r, c); closeEditor(); }
        else if (act === 'cancel') closeEditor();
      });
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); closeEditor(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitEditor(); }
      });
      outside = function (e) { if (editor && !editor.contains(e.target)) closeEditor(); };
      setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
    }
    function commitEditor() {
      if (!editor || !edCell) return;
      var ta = editor.querySelector('.tg-comment-textarea'), text = ta ? ta.value.trim() : '';
      var cell = edCell;
      closeEditor();
      if (text) setText(cell.r, cell.c, text); else removeAt(cell.r, cell.c);
    }
    function closeEditor() {
      if (outside) { document.removeEventListener('pointerdown', outside, true); outside = null; }
      if (editor) { editor.remove(); editor = null; }
      edCell = null;
    }

    // ── データ操作（＋onCommentChange 通知・マーカー更新）───────
    function getText(r, c) { var v = store.get(keyAt(r, c)); return v == null ? null : v; }
    function fire(r, c, text, action) {
      if (!onChange) return;
      try { onChange({ id: idAt(r), dataKey: dataKeyOf(c), r: r, c: c, text: text, action: action, grid: grid }); } catch (e) { if (grid.constructor._cbError) grid.constructor._cbError('TssComment onCommentChange', e); }
    }
    function setText(r, c, text) {
      text = String(text == null ? '' : text);
      if (!text) { removeAt(r, c); return; }
      store.set(keyAt(r, c), text); clearRowsCache();
      fire(r, c, text, 'set'); decorate();
    }
    function removeAt(r, c) {
      var k = keyAt(r, c);
      if (!store.has(k)) { clearRowsCache(); return; }
      store.delete(k); clearRowsCache();
      fire(r, c, '', 'delete'); decorate();
    }

    // ── キーボード（Shift+F2＝Excel 流でアクティブセルに挿入/編集）────
    function onKey(e) {
      if (readOnly) return;
      if (e.key === 'F2' && e.shiftKey) {
        var a = grid.active; if (!a) return;
        e.preventDefault(); e.stopPropagation(); openEditor(a.r, a.c);
      }
    }

    grid.table.addEventListener('mouseover', onOver);
    grid.table.addEventListener('mouseout', onOut);
    grid.table.addEventListener('pointerdown', onPointerDown, true);
    grid.table.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    grid.table.addEventListener('click', onTap);
    host.addEventListener('keydown', onKey, true);
    scheduleDecorate();

    return {
      name: 'comment',
      /** セルにコメントを設定（空なら削除扱い）。 */
      set: function (r, c, text) { setText(r, c, text); },
      /** セルのコメント文字列（無ければ null）。 */
      get: function (r, c) { var v = getText(r, c); clearRowsCache(); return v; },
      /** セルのコメントを削除。 */
      remove: function (r, c) { removeAt(r, c); },
      /** 編集ポップアップを開く。 */
      open: function (r, c) { openEditor(r, c); },
      /** 保存済み一覧 [{id, dataKey, text}]（ホストの永続化・貼り直し用）。 */
      getAll: function () {
        var out = []; store.forEach(function (text, key) { var sp = key.indexOf(SEP); out.push({ id: key.slice(0, sp), dataKey: key.slice(sp + 1), text: text }); }); return out;
      },
      /** グリッドの contextMenu に混ぜる項目（挿入/編集・削除）。セル右クリック時のみ表示。
       *  本体契約（0.3.0）: name/disabled/hidden/callback は info 1つ { item, range, on, r, c, key, grid }。 */
      menuItems: function () {
        if (readOnly) return [];
        var cellFromCtx = function (info) {
          if (info && info.on === 'cell' && info.r != null) return { r: info.r, c: info.c };
          var a = grid.active; return a ? { r: a.r, c: a.c } : null;
        };
        var onlyCell = function (info) { return !(info && info.on === 'cell'); };   // hidden: セル以外（列/行/隅）では出さない
        return [
          { name: function (info) { var cc = cellFromCtx(info); return cc && getText(cc.r, cc.c) != null ? L.edit : L.add; },
            key: 'tss-comment-edit', hidden: onlyCell,
            disabled: function (info) { var cc = cellFromCtx(info); return !cc || !canComment(cc.r, cc.c); },
            callback: function (info) { var cc = cellFromCtx(info); if (cc) openEditor(cc.r, cc.c); } },
          { name: L.remove, key: 'tss-comment-remove', hidden: onlyCell,
            disabled: function (info) { var cc = cellFromCtx(info); return !cc || getText(cc.r, cc.c) == null; },
            callback: function (info) { var cc = cellFromCtx(info); if (cc) removeAt(cc.r, cc.c); } },
        ];
      },
      /** マーカーを貼り直す（ホストが構造を変えた後などに手動で）。 */
      refresh: function () { scheduleDecorate(); },
      /** 後片付け（observer / リスナ / 開いているポップアップを解除）。 */
      destroy: function () {
        dead = true;
        try { mo.disconnect(); } catch (e) { /* noop */ }
        grid.table && grid.table.removeEventListener('mouseover', onOver);
        grid.table && grid.table.removeEventListener('mouseout', onOut);
        grid.table && grid.table.removeEventListener('pointerdown', onPointerDown, true);
        grid.table && grid.table.removeEventListener('touchstart', onTouchStart, true);
        grid.table && grid.table.removeEventListener('click', onTap);
        host.removeEventListener('keydown', onKey, true);
        if (outside) { document.removeEventListener('pointerdown', outside, true); outside = null; }
        hideBubble(); closeEditor();
        if (grid.table) { var m = grid.table.querySelectorAll('td.tg-comment-mark'); for (var i = 0; i < m.length; i++) m[i].classList.remove('tg-comment-mark'); }
      },
    };
  }
  // 0.2.0 から plugins: [TssComment.plugin(opts)]。古い付け方（TssComment(grid, {…})）はエラーで案内（黙って何も起きないのを防ぐ）
  function TssComment() { throw _tgLoud('[TssGrid] TssComment は 0.2.0 で plugins: [TssComment.plugin({…})]（作った後なら grid.usePlugin(TssComment.plugin({…}))・コントローラは grid.getPlugin("comment")） に変わりました'); }
  TssComment.plugin = function (opts) { return function (grid) { return attach(grid, opts); }; };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssComment;
  else root.TssComment = TssComment;
})(typeof self !== 'undefined' ? self : this);
