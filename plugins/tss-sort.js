/*! TssSort — ヘッダクリックで並べ替えUI。コアの sortBy / clearSort を呼ぶだけ。
 *
 *  各リーフ見出しに ▲▼ インジケータを出し、クリックで「昇順 → 降順 → 元の順（clearSort）」を1列で循環。
 *  値の並べ替え自体は grid.sortBy(c,'asc'|'desc') / grid.clearSort()（コア機能）。空行（minSpareRows）は
 *  コア仕様どおり常に最下部のまま。本体クリックの列選択は従来どおり活きる（選択を奪わない）。
 *  tss-filter と同時に付けても、▲▼（ソート）と漏斗（フィルタ）は別アイコンで並ぶ＝ぶつからない。
 *
 *  使い方:
 *    const grid = new TssGrid(el, { plugins: [ TssSort.plugin() ] });                 // 全リーフ列に ▲▼
 *    TssSort.plugin({ columns: ['createdAt', 'workDate'] });                           // 対象列を限定（data キー or index）
 *    TssSort.plugin({ initial: { col: 'createdAt', dir: 'desc' } });                   // 初期の並び
 *    TssSort.plugin({ iconOnly: true });                                               // ▲▼ の所だけで並べ替え（本体クリックは純粋に選択）
 *    TssSort.plugin({ cycle: ['desc', 'asc'] });                                       // 押すたびに ▼ と ▲ を入れ替える（元の順には戻らない）
 *    grid.getPlugin('sort').clear();                                                   // 並べ替え解除（入力順へ）
 *    grid.getPlugin('sort').getState();                                               // { col, dir } または null
 *
 *  opts: columns（対象列の配列・省略=全リーフ列） / initial（{col, dir:'asc'|'desc'}） / iconOnly（既定 false） /
 *        cycle（押すたびに回る順。'asc' | 'desc' | 'none'〔元の順〕の配列。既定 ['asc', 'desc', 'none']）。
 *  メモ: 単一列ソート（多段は grid.sortByCols を直接）。grid.on('beforeHeaderClick') / grid.on('headerRender') で付ける
 *        （利用者の onBeforeHeaderClick / onHeaderRender はそのまま）。sortBy→再描画→headerRender 再実行で ▲▼ の点灯も自動更新。
 */
(function (root) {
  'use strict';
  function _tgLoud(msg) { var G = typeof TssGrid !== 'undefined' ? TssGrid : null; if (G && G._loud) return G._loud(msg); try { console.error(msg); } catch (_) {} return new Error(msg); }

  function plugin(opts) {
    opts = opts || {};
    const iconOnly = !!opts.iconOnly;
    // 押すたびに回る順。届くデータがもともと新しい順（降順）の時などに ['desc', 'asc'] にすると、「元の順」へ戻した時に何も変わらないように見えるのを避けられる
    const order = opts.cycle == null ? ['asc', 'desc', 'none'] : opts.cycle;
    if (!Array.isArray(order) || !order.length || order.some(x => x !== 'asc' && x !== 'desc' && x !== 'none') || !order.some(x => x !== 'none') || new Set(order).size !== order.length) {
      throw _tgLoud("[TssGrid] TssSort の cycle は 'asc'・'desc'・'none'（元の順）を重ねずに並べた配列です（例: ['desc', 'asc']）。受け取った値: " + JSON.stringify(opts.cycle));
    }
    return function (grid) {
      // 並べ替えの状態は本体（grid.getSortState()）が持つ＝Undo / Redo・grid.sortBy を直接呼んだ時も ▲▼ が行の順番と合う
      const cur = () => { const st = grid.getSortState(); return st.length === 1 ? { col: st[0].col, dir: st[0].dir } : { col: -1, dir: null }; };

      // 対象列 index の集合（省略時は全リーフ列）
      const targets = (() => {
        if (!opts.columns) return null;   // null = 全列
        const s = new Set();
        opts.columns.forEach(k => { const ci = grid._resolveCol ? grid._resolveCol(k) : (typeof k === 'number' ? k : -1); if (ci >= 0) s.add(ci); });
        return s;
      })();
      const isTarget = c => !targets || targets.has(c);

      // 押すたびに cycle の順で回す（既定: 昇順 → 降順 → 元の順）。今この列で並べていなければ「元の順」の次から
      function cycle(c) {
        const s = cur(), now = s.col === c ? s.dir : 'none';
        let i = order.indexOf(now);
        const next = i < 0 ? order[0] : order[(i + 1) % order.length];
        if (next === 'none') { if (!grid.clearSort()) grid.redraw(); }
        else grid.sortBy(c, next);
      }

      // ---- クリック（grid.on('beforeHeaderClick')）。列の選択は今までどおり通す（false を返さない）----
      const offs = [];
      offs.push(grid.on('beforeHeaderClick', function (info) {
        const c = info.c, e = info.event;
        // ソート対象で、漏斗(filter)以外のクリック。iconOnly なら ▲▼ の上だけ。
        const onFunnel = e && e.target && e.target.closest && e.target.closest('.tg-filter-button');
        const onInd = e && e.target && e.target.closest && e.target.closest('.tg-sort-indicator');
        if (isTarget(c) && !onFunnel && (!iconOnly || onInd)) cycle(c);
        return undefined;   // 列選択は今までどおり通す
      }));

      // ---- ▲▼ インジケータ（grid.on('headerRender')。再描画毎に自動で付け直し）----
      offs.push(grid.on('headerRender', function (info) {
        const th = info.th, c = info.c;
        if (!isTarget(c)) return;
        th.classList.add('tg-sortable');
        const hit = grid.getSortState().find(x => x.col === c), dir = hit ? hit.dir : null;   // 多段（sortByCols）なら並べている列全部が点く
        const ind = document.createElement('span');
        ind.className = 'tg-sort-indicator' + (dir ? ' tg-' + dir : '');
        ind.innerHTML = '<span class="tg-sort-asc"></span><span class="tg-sort-desc"></span>';
        th.appendChild(ind);
      }));
      grid.root.classList.add('tg-has-sort');
      if (iconOnly) grid.root.classList.add('tg-sort-icon-only');

      // 初期の並び
      if (opts.initial && opts.initial.col != null) {
        const ci = grid._resolveCol ? grid._resolveCol(opts.initial.col) : (typeof opts.initial.col === 'number' ? opts.initial.col : -1);
        if (ci >= 0 && isTarget(ci)) grid.sortBy(ci, opts.initial.dir === 'desc' ? 'desc' : 'asc');
      }
      grid.buildTable();   // インジケータを反映（headerRender 実行）

      return {
        name: 'sort',
        // 現在の並び { col:(dataキー or index), dir } または null
        getState: () => { const s = cur(); return s.col >= 0 ? { col: (grid.columns[s.col] && grid.columns[s.col].data != null ? grid.columns[s.col].data : s.col), dir: s.dir } : null; },
        // プログラムから並べ替え（UIの点灯も同期）
        sortBy: (c, dir) => {
          const ci = grid._resolveCol ? grid._resolveCol(c) : (typeof c === 'number' ? c : -1);
          if (ci < 0 || !isTarget(ci)) return;
          grid.sortBy(ci, dir === 'desc' ? 'desc' : 'asc');
        },
        clear: () => { if (!grid.clearSort()) grid.redraw(); },
        destroy: function () {
          offs.forEach(off => off()); offs.length = 0;
          grid.root.classList.remove('tg-has-sort', 'tg-sort-icon-only');
          if (grid.table) grid.table.querySelectorAll('.tg-sort-indicator').forEach(el => el.remove());
          if (grid.table) grid.table.querySelectorAll('th.tg-sortable').forEach(th => th.classList.remove('tg-sortable'));
          grid.buildTable();
        },
      };
    };
  }

  const TssSort = { plugin: plugin };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssSort;
  else root.TssSort = TssSort;
})(typeof self !== 'undefined' ? self : this);
