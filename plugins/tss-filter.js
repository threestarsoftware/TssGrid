/*! TssFilter — ヘッダのオートフィルタUI（Excel風）。コアの非破壊 filter() を呼ぶだけ。
 *
 *  各リーフ見出しにロート(漏斗)アイコンを出し（ソートの▲▼と区別）、クリックでポップアップ。
 *  モード切替で「値を選択（Excel風チェックリスト・完全一致）／部分一致／前方一致」を選べる（列ごと独立）。
 *  複数列の条件は AND。適用は grid.filter(pred)／全解除で grid.clearFilter()。フィルタ済み列は印が付く。
 *  ※部分/前方一致は caseSensitive:false（既定）で大小無視。「値を選択」は文字列の完全一致（大小区別）。
 *
 *  使い方:
 *    const grid = new TssGrid(el, { plugins: [ TssFilter.plugin() ] });   // 全列にフィルタUI
 *    TssFilter.plugin({ columns: ['部署', 2] });                          // 対象列を限定（data キー or index）
 *    TssFilter.plugin({ columns:['status'], initial:{ status:['承認待ち','取消依頼'] } }); // 最初から絞って開く
 *    grid.getPlugin('filter').setValues('status', ['承認済み']);          // あとから条件を差し込む／null で解除
 *    grid.getPlugin('filter').clear();                                     // 全条件クリア
 *
 *  opts: columns（対象列の配列・省略=全列） / caseSensitive（既定 false・値一致は文字列） /
 *        initial（{ 列: [値,...] }・最初から「値を選択」で絞った状態で開く）。
 *  列定義: filterSplit（1つのセルに複数の値がある列。例 columns:[{ data:'skills', filterSplit:',' }]）＝
 *        「値を選択」の一覧は分けた値を重複なしで並べ、チェックした値のどれかを含む行を残す（OR）。部分/前方一致はセルの文字全体に対して。
 *        文字列/正規表現で分ける（分けた値の前後の空白は取る）か、(値, ctx) => 配列 の関数（行の値は ctx.row）。
 *  日付の列（type:'date'）: 「値を選択」に 年／年月／年月日 の切り替え（まとめる単位）。最初は列の unit（年月の列は 年／年月・年の列は切り替え無し）。
 *        チェックした年（年月）に入る行を残す。一覧は古い順・(空白) は最後。列の単位の時は列の format（文字のパターン）で見せる。
 *  時間の列（type:'time'）: 同じく 時／分／時分（9時台・毎時0分・09:30）。
 *  範囲: 数・日付・時間の列は「範囲」モード（〜以上・〜以下・片方だけ可）。打った文字は表のセルと同じ読み方。日付は打った細かさで比べる（2026/01〜2026/03＝1月1日〜3月31日）。空のセルは外す。
 *  API: setValues(列, [値,...]|null, { level }?)（列の「値を選択」条件を差込/解除。日付・時間の列は level:'year'|'month'|'day'|'hour'|'minute'|'hm' で単位＝値は '2026'・'2026-01'・'09'・'30' の形）。
 *       setRange(列, { min, max }|null)（範囲。読めない値は false）。setData 後も active 条件は再適用される。
 *  メモ: 値候補はマスタ全行(_allRows)から集計＝絞り込み中でも全値が出る。grid.filter() をはさんでも Undo は戻せる（コアは行そのもので覚える）。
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
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  // ロート（漏斗＝filter）アイコン。currentColor で .on の色替えに追従。ソートの▼と区別。
  const FUNNEL = '<svg class="tg-filter-icon" viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M1.5 3h13l-5 6v4.2l-3-1.6V9z" fill="currentColor"/></svg>';

  function plugin(opts) {
    opts = opts || {};
    return function (grid) {
      const active = {};            // colIndex -> Set(許可する値文字列)
      let pop = null, popCol = -1;

      // data キー or index → 列 index（未解決は -1）
      const resolveCol = k => grid._resolveCol ? grid._resolveCol(k) : (typeof k === 'number' ? k : -1);

      // 対象列 index の集合（省略時は全列）
      const targets = (() => {
        if (!opts.columns) return null;   // null = 全列
        const s = new Set();
        opts.columns.forEach(k => { const ci = resolveCol(k); if (ci >= 0) s.add(ci); });
        return s;
      })();
      const isTarget = c => !targets || targets.has(c);

      // 列定義の filterSplit（1つのセルに複数の値＝「Java, Python, Vue」）。文字列/正規表現で分ける or (値, ctx) => 配列。
      // ctx = { r: null（全部の行が相手＝表に出ていない行もある）, index（全部の行の中の番号）, c, key, row, src, grid }。
      // 分けた値は前後の空白を取り、空は捨てる（「Java,Python」「Java, Python」のどちらでも同じ値になる）。値が1つも無い行は (空白)。
      // 未指定の列は null（今までどおりセル全体で1つの値）。
      function parts(c, row, index, src) {
        const sp = grid.getColumnDef(c).filterSplit;
        if (sp == null || sp === '') return null;
        const v = row[c];
        let arr;
        if (typeof sp === 'function') {
          const k = grid.getColumnDef(c).data;
          try { arr = sp(v, { r: null, index: index, c: c, key: k == null ? null : k, row: row, src: src == null ? null : src, grid: grid }); }
          catch (e) { if (grid.constructor._fnError) grid.constructor._fnError('filterSplit', sp, e); arr = [v]; }
        } else arr = (v == null ? '' : String(v)).split(sp);
        arr = Array.isArray(arr) ? arr : (arr == null ? [] : [arr]);
        const out = [];
        for (const x of arr) { const s = x == null ? '' : String(x).trim(); if (s !== '') out.push(s); }
        return out.length ? out : [''];
      }

      // まとめる単位（日付・時間の列）。年月日の列＝年／年月／年月日・年月の列＝年／年月・年の列＝無し／時間の列＝時／分／時分。
      // 最後の要素が列の単位（最初に選ばれる）。それ以外の列は null（切り替え無し）。
      const LEVEL_LEN = { year: 4, month: 7, day: 10 };
      const LEVEL_LABEL = { year: '年', month: '年月', day: '年月日', hour: '時', minute: '分', hm: '時分' };
      const RE_DATE = /^\d{4}(-\d{2}){0,2}$/, RE_TIME = /^(\d{2}):(\d{2})(?::\d{2})?$/;
      const colT = c => (grid.colType ? grid.getColumnType(c) : '');
      function levelsOf(c) {
        const t = colT(c);
        if (t === 'time') return ['hour', 'minute', 'hm'];
        if (t !== 'date') return null;
        const u = grid._dateUnit ? grid._dateUnit(c) : 'day';
        return u === 'year' ? null : u === 'month' ? ['year', 'month'] : ['year', 'month', 'day'];
      }
      function unitLevel(c) { const ls = levelsOf(c); return ls ? ls[ls.length - 1] : null; }
      // 値 → その単位の頭（'2026-01-15' → 年 '2026'／年月 '2026-01'・'09:30' → 時 '09'／分 '30'／時分 '09:30'）。形の違う値（打ち間違いを残した等）はそのまま。
      function dkey(v, level) {
        const s = v == null ? '' : String(v);
        if (!level) return s;
        if (LEVEL_LEN[level]) return (!RE_DATE.test(s) || s.length < LEVEL_LEN[level]) ? s : s.slice(0, LEVEL_LEN[level]);
        const m = RE_TIME.exec(s); if (!m) return s;
        return level === 'hour' ? m[1] : level === 'minute' ? m[2] : m[1] + ':' + m[2];
      }
      // 一覧の見せ方。日付の列の単位＝列の format（文字のパターン）か保存の形／粗い単位＝2026年・2026年1月／時間＝9時・0分・09:30。
      function levelLabel(c, k, level) {
        if (k === '') return k;
        if (level === 'hour') return /^\d{2}$/.test(k) ? (+k) + '時' : k;
        if (level === 'minute') return /^\d{2}$/.test(k) ? (+k) + '分' : k;
        if (level === 'hm' || !RE_DATE.test(k)) return k;
        if (level === unitLevel(c)) {
          const f = grid.getColumnDef(c).format;
          const G = grid.constructor; if (typeof f === 'string' && G && G._applyDatePattern) { try { return G._applyDatePattern(k, f); } catch (_) {} }
          return k;
        }
        return level === 'year' ? k.slice(0, 4) + '年' : k.slice(0, 4) + '年' + (+k.slice(5, 7)) + '月';
      }

      // 範囲（数・日付・時間の列）。打った文字を表のセルと同じ読み方で値にする（数＝カンマ等可／日付＝2026/1・202601・2026年1月 等／時間＝9:00・９：００）。
      // 日付は打った細かさで比べる（年月日の列に 2026/01〜2026/03 ＝1月1日〜3月31日）。読めない＝undefined、空＝null。
      const canRange = c => { const t = colT(c); return t === 'number' || t === 'date' || t === 'time'; };
      function parseBound(c, text) {
        const s = String(text == null ? '' : text).trim(); if (s === '') return null;
        const G = grid.constructor, t = colT(c);
        if (t === 'number') { const n = G._parseNumber ? G._parseNumber(s, grid.getColumnDef(c)) : null; const v = G.toNum(n != null ? n : s); return v == null ? undefined : v; }
        if (t === 'time') { const v = G._parseTime(s); return v == null ? undefined : v; }
        for (const u of ['day', 'month', 'year']) { const v = G._parseDate(s, u); if (v != null && v !== '') return v; }
        return undefined;
      }
      function inRange(c, raw, a) {
        if (raw === '' || raw == null) return false;                       // 空のセルは範囲で絞ると外す（Excel と同じ）
        const t = colT(c);
        if (t === 'number') { const n = grid.constructor.toNum(raw); if (n == null) return false; return (a.min == null || n >= a.min) && (a.max == null || n <= a.max); }
        const s = String(raw);
        if (t === 'time') { if (!RE_TIME.test(s)) return false; return (a.min == null || s >= a.min) && (a.max == null || s.slice(0, a.max.length) <= a.max); }
        if (!RE_DATE.test(s)) return false;
        return (a.min == null || s.slice(0, a.min.length) >= a.min) && (a.max == null || s.slice(0, a.max.length) <= a.max);
      }

      // マスタ全行（フィルタ中でも全件）から列 c の重複なし値（出現順）。filterSplit の列は分けた値で。
      // 日付の列（level 付き）は単位でまとめ、古い順（(空白) は最後）。
      function distinctValues(c, level) {
        const rows = grid._allRows || grid.data, seen = new Set(), out = [];
        const add = v => { if (!seen.has(v)) { seen.add(v); out.push(v); } };
        const srcs = grid._allRows ? grid._allSrc : grid._src;
        rows.forEach((row, i) => { const ps = parts(c, row, i, srcs ? srcs[i] : null); if (ps) ps.forEach(add); else add(level ? dkey(row[c], level) : String(row[c])); });
        if (level || colT(c) === 'date' || colT(c) === 'time') out.sort((a, b) => (a === '') - (b === '') || (a < b ? -1 : a > b ? 1 : 0));   // 日付の列（年の列も）は古い順
        return out;
      }

      // active[c] は「Set（値を選択＝完全一致メンバーシップ）」か「{mode:'contains'|'prefix', q}（テキスト一致）」のどちらか。
      function buildPredicate() {
        const cols = Object.keys(active).map(Number).filter(c => active[c]);
        if (!cols.length) return null;
        const cs = !!opts.caseSensitive;
        const norm = s => cs ? String(s) : String(s).toLowerCase();
        return ctx => cols.every(c => {   // grid.filter の pred は 0.3.0 から ctx 1つ（{ row, index, src, grid }）
          const row = ctx.row, a = active[c], v = String(row[c]);
          if (a instanceof Set) {                                            // 値を選択（大小区別の完全一致）
            const ps = parts(c, row, ctx.index, ctx.src);
            if (a.level) return a.has(dkey(row[c], a.level));                 // 日付・時間の列を単位でまとめた＝その年（年月・時・分）に入る行
            return ps ? ps.some(p => a.has(p)) : a.has(v);                   // filterSplit の列＝チェックした値のどれかを含む行（OR）
          }
          if (a.mode === 'range') return inRange(c, row[c], a);             // 範囲（数・日付・時間）
          const hay = norm(v), q = norm(a.q);                                // テキスト一致（既定 大小無視・caseSensitive で区別）
          return a.mode === 'prefix' ? hay.startsWith(q) : hay.indexOf(q) >= 0;
        });
      }
      function apply() {
        const p = buildPredicate();
        if (p) grid.filter(p); else grid.clearFilter();
        decorate();
      }
      grid.clearAllFilters = function () { for (const k in active) delete active[k]; apply(); };

      // 外部API: 列の「値を選択」条件を差し込む/外す（data キー or index）。
      //   values=配列 → その値だけ許可（完全一致・列間AND・手で付けたのと同じ扱い＝漏斗印も点灯）。
      //   values=null → その列の条件を解除。データに無い値は一致しないだけ（エラーにしない）。
      function setValues(col, values, o) {
        const c = resolveCol(col);
        if (c < 0) return false;
        if (values == null) delete active[c];
        else {
          const s = new Set((Array.isArray(values) ? values : [values]).map(String));
          const ls = levelsOf(c), lv = o && o.level;
          if (ls && lv && ls.indexOf(lv) >= 0) s.level = lv; else if (ls) s.level = unitLevel(c);   // 日付の列は単位を持たせる（省略＝列の単位）
          active[c] = s;
        }
        apply();
        return true;
      }

      // 外部API: 範囲で絞る（数・日付・時間の列）。{ min, max }（片方だけ可・表のセルと同じ読み方）／null で解除。読めない値は false。
      function setRange(col, r) {
        const c = resolveCol(col);
        if (c < 0 || !canRange(c)) return false;
        if (r == null) { delete active[c]; apply(); return true; }
        const mn = parseBound(c, r.min), mx = parseBound(c, r.max);
        if (mn === undefined || mx === undefined) return false;
        if (mn == null && mx == null) delete active[c];
        else active[c] = { mode: 'range', min: mn, max: mx, rawMin: r.min == null ? '' : String(r.min), rawMax: r.max == null ? '' : String(r.max) };
        apply();
        return true;
      }

      // ---- ヘッダ装飾（buildTable をラップして毎回付け直す） ----
      function decorate() {
        const ths = grid.table ? grid.table.querySelectorAll('thead th[data-c]') : [];
        ths.forEach(th => {
          const c = +th.dataset.c;
          let btn = th.querySelector('.tg-filter-button');
          if (!isTarget(c)) { if (btn) btn.remove(); return; }
          if (!btn) { btn = document.createElement('span'); btn.className = 'tg-filter-button'; btn.innerHTML = FUNNEL; th.appendChild(btn); }
          btn.dataset.fc = c;
          btn.classList.toggle('tg-filtered', !!active[c]);
        });
      }
      const origBuild = grid.buildTable.bind(grid);
      grid.buildTable = function () { origBuild(); decorate(); };

      // ---- ポップアップ ----
      function closePop() { if (pop) { pop.remove(); pop = null; popCol = -1; } }
      // 範囲の欄の例（列の形に合わせる）
      function rangeHint(c) {
        const t = colT(c);
        if (t === 'number') return '数';
        if (t === 'time') return '9:00';
        const u = grid._dateUnit ? grid._dateUnit(c) : 'day';
        return u === 'year' ? '2026' : u === 'month' ? '2026/01' : '2026/01/01';
      }
      function openPop(c, anchor) {
        closePop();
        popCol = c;
        const cur = active[c];
        const curMode = (cur && !(cur instanceof Set)) ? cur.mode : 'set';   // 現在の条件からモードを復元
        const levels = levelsOf(c);                                           // 日付・時間の列＝まとめる単位の切り替え
        let level = levels ? ((cur instanceof Set && cur.level) || unitLevel(c)) : null;
        let vals = distinctValues(c, level);
        const listHTML = () => {
          const allowed = (cur instanceof Set && (cur.level || null) === level) ? cur : new Set(vals);   // 文字の列は level 無し（null と undefined を同じに扱う）   // 「値を選択」のチェック初期状態（未設定・単位を変えた＝全許可）
          return vals.map(v => '<label><input type="checkbox" value="' + esc(v) + '"' + (allowed.has(v) ? ' checked' : '') + '><span>' + (v === '' ? '(空白)' : esc(levelLabel(c, v, level))) + '</span></label>').join('');
        };
        pop = document.createElement('div');
        pop.className = 'tg-filter-popup' + (canRange(c) ? ' tg-filter-wide' : '');
        pop.innerHTML =
          '<div class="tg-filter-mode"><a data-mode="set">値を選択</a>' + (canRange(c) ? '<a data-mode="range">範囲</a>' : '') + '<a data-mode="contains">部分一致</a><a data-mode="prefix">前方一致</a></div>' +
          (levels ? '<div class="tg-filter-level">' + levels.map(l => '<a data-level="' + l + '">' + LEVEL_LABEL[l] + '</a>').join('') + '</div>' : '') +
          '<div class="tg-filter-text"><input type="text" placeholder="文字を入力…"></div>' +
          (canRange(c) ? '<div class="tg-filter-range"><input type="text" data-r="min" placeholder="' + rangeHint(c) + '"><span>以上</span><input type="text" data-r="max" placeholder="' + rangeHint(c) + '"><span>以下</span></div>' : '') +
          '<div class="tg-filter-search"><input type="text" placeholder="値を検索…"></div>' +
          '<div class="tg-filter-tools"><a data-act="all">すべて</a> / <a data-act="none">解除</a></div>' +
          '<div class="tg-filter-list">' + listHTML() + '</div>' +
          '<div class="tg-filter-buttons"><button data-act="apply">適用</button><button data-act="clear">クリア</button></div>';
        document.body.appendChild(pop);
        tssTheme(pop, grid.root);   // 表の色・テーマを小窓へ
        // 位置（アンカーの下・はみ出しは画面内へ）
        const r = anchor.getBoundingClientRect();
        const pw = canRange(c) ? 256 : 220, ph = Math.min(320, pop.offsetHeight || 300);
        let left = r.left, top = r.bottom + 2;
        if (left + pw > window.innerWidth - 6) left = window.innerWidth - pw - 6;
        if (top + ph > window.innerHeight - 6) top = Math.max(6, r.top - ph - 2);
        pop.style.left = Math.max(6, left) + 'px'; pop.style.top = top + 'px';

        const search = pop.querySelector('.tg-filter-search input');
        const list = pop.querySelector('.tg-filter-list');
        const textBox = pop.querySelector('.tg-filter-text');
        const textInput = textBox.querySelector('input');
        const rangeBox = pop.querySelector('.tg-filter-range');
        const rangeMin = rangeBox && rangeBox.querySelector('[data-r=min]'), rangeMax = rangeBox && rangeBox.querySelector('[data-r=max]');

        // モード切替: 'set'=値チェックリスト／'contains'|'prefix'=テキスト入力。表示を出し分ける。
        let mode = curMode;
        function showMode(m) {
          mode = m;
          pop.querySelectorAll('.tg-filter-mode a').forEach(a => a.classList.toggle('tg-selected', a.dataset.mode === m));
          const isSet = m === 'set', isRange = m === 'range';
          textBox.style.display = (isSet || isRange) ? 'none' : '';
          if (rangeBox) rangeBox.style.display = isRange ? '' : 'none';
          pop.querySelector('.tg-filter-search').style.display = isSet ? '' : 'none';
          pop.querySelector('.tg-filter-tools').style.display = isSet ? '' : 'none';
          list.style.display = isSet ? '' : 'none';
          const lv = pop.querySelector('.tg-filter-level'); if (lv) lv.style.display = isSet ? '' : 'none';
          (isSet ? search : isRange ? rangeMin : textInput).focus();
        }
        // 日付の列: 単位（年／年月／年月日）を変えたら一覧を作り直す（前の単位のチェックは引き継がない＝全部チェック）
        function showLevel(l) {
          level = l; vals = distinctValues(c, level);
          pop.querySelectorAll('.tg-filter-level a').forEach(a => a.classList.toggle('tg-selected', a.dataset.level === l));
          list.innerHTML = listHTML(); search.value = '';
        }
        pop.querySelectorAll('.tg-filter-level a').forEach(a => a.onclick = () => showLevel(a.dataset.level));
        if (levels) pop.querySelectorAll('.tg-filter-level a').forEach(a => a.classList.toggle('tg-selected', a.dataset.level === level));
        pop.querySelectorAll('.tg-filter-mode a').forEach(a => a.onclick = () => showMode(a.dataset.mode));
        if (curMode === 'range') { rangeMin.value = cur.rawMin || ''; rangeMax.value = cur.rawMax || ''; }
        else if (curMode !== 'set') textInput.value = cur.q;
        showMode(curMode);

        search.oninput = () => {
          const q = search.value.trim().toLowerCase();
          list.querySelectorAll('label').forEach(l => { l.style.display = (!q || l.textContent.toLowerCase().indexOf(q) >= 0) ? '' : 'none'; });
        };
        pop.querySelector('[data-act=all]').onclick = () => list.querySelectorAll('label:not([style*="none"]) input').forEach(cb => cb.checked = true);
        pop.querySelector('[data-act=none]').onclick = () => list.querySelectorAll('label:not([style*="none"]) input').forEach(cb => cb.checked = false);
        function doApply() {
          if (mode === 'set') {
            // 検索欄に文字がある時は「見えている（検索に合う）チェック」だけ＝Excel と同じ。隠れた行のチェックは数えない
            const q = search.value.trim();
            const shown = !q || [...list.querySelectorAll('label')].some(l => l.style.display !== 'none');
            search.classList.toggle('tg-filter-no-match', !shown);
            if (!shown) return;                                           // 検索に合う値が無い＝赤くして閉じない（全部の行を隠さない）
            const checked = [...list.querySelectorAll('label')].filter(l => !q || l.style.display !== 'none').map(l => l.querySelector('input')).filter(cb => cb && cb.checked).map(cb => cb.value);
            if (checked.length === vals.length) delete active[c];        // 全選択＝この列は無条件
            else { const s = new Set(checked); if (level) s.level = level; active[c] = s; }
          } else if (mode === 'range') {
            const mn = parseBound(c, rangeMin.value), mx = parseBound(c, rangeMax.value);
            rangeMin.classList.toggle('tg-filter-no-match', mn === undefined); rangeMax.classList.toggle('tg-filter-no-match', mx === undefined);
            if (mn === undefined || mx === undefined) return;               // 読めない＝赤くして閉じない
            if (mn == null && mx == null) delete active[c];                 // 両方空＝無条件
            else active[c] = { mode: 'range', min: mn, max: mx, rawMin: rangeMin.value.trim(), rawMax: rangeMax.value.trim() };
          } else {
            const q = textInput.value.trim();
            if (!q) delete active[c]; else active[c] = { mode: mode, q: q };   // 空欄＝無条件
          }
          closePop(); apply();
        }
        pop.querySelector('[data-act=apply]').onclick = doApply;
        textInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doApply(); } });
        search.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doApply(); } });   // 検索して Enter＝見えている分で適用（IME の変換確定の Enter は除く）
        if (rangeBox) [rangeMin, rangeMax].forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doApply(); } }));
        pop.querySelector('[data-act=clear]').onclick = () => { delete active[c]; closePop(); apply(); };
      }

      function onHeadClick(e) {
        const btn = e.target.closest && e.target.closest('.tg-filter-button');
        if (!btn) return;
        e.stopPropagation(); e.preventDefault();
        const c = +btn.dataset.fc;
        if (pop && popCol === c) { closePop(); return; }   // トグル
        openPop(c, btn);
      }
      function onDocDown(e) { if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.tg-filter-button'))) closePop(); }

      // setData は _allRows を落としてフィルタを解除する（コア仕様）。
      // 行を入れ替えても条件は残したいので、直後に現 active を再適用する（操作のたびにデータを読み直す画面がある）。
      const origSetData = grid.setData.bind(grid);
      grid.setData = function (rows, opts) { origSetData(rows, opts); if (Object.keys(active).some(c => active[c])) apply(); };

      grid.table.addEventListener('mousedown', onHeadClick, true);   // sort等より先に拾う（capture）
      document.addEventListener('pointerdown', onDocDown);
      decorate();

      // 初期選択（opts.initial: { 列: [値,...] }）＝最初から「値を選択」で絞った状態で開く
      if (opts.initial) {
        let any = false;
        for (const k in opts.initial) {
          let c = resolveCol(k);
          if (c < 0 && /^\d+$/.test(k)) c = resolveCol(+k);   // { 1: [...] } の列番号はオブジェクトのキー＝文字列 '1' で来る
          if (c >= 0) { active[c] = new Set((opts.initial[k] || []).map(String)); any = true; } }
        if (any) apply();
      }

      return {
        name: 'filter',
        clear: () => grid.clearAllFilters(),
        clearAll: function () { throw _tgLoud('[TssGrid] clearAll() は 0.2.0 で clear() に変わりました'); },
        setValues: setValues,
        setRange: setRange,
        destroy: function () {
          closePop();
          grid.table.removeEventListener('mousedown', onHeadClick, true);
          document.removeEventListener('pointerdown', onDocDown);
          grid.buildTable = origBuild;
          grid.setData = origSetData;
          delete grid.clearAllFilters;
          for (const k in active) delete active[k];
          if (grid.isFiltered && grid.isFiltered()) grid.clearFilter();
          if (grid.table) grid.table.querySelectorAll('.tg-filter-button').forEach(b => b.remove());
        },
      };
    };
  }

  const TssFilter = { plugin: plugin };
  if (typeof module !== 'undefined' && module.exports) module.exports = TssFilter;
  else root.TssFilter = TssFilter;
})(typeof self !== 'undefined' ? self : this);
