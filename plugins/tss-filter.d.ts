// TssFilter — 見出しのオートフィルタ（Excel 風）。値を選ぶ／部分一致／前方一致。複数列は AND。
import { TssGrid } from '../src/tssgrid';

export = TssFilter;
export as namespace TssFilter;

declare const TssFilter: {
  /** `plugins: [TssFilter.plugin()]`。`grid.getPlugin('filter')` で Controller。 */
  plugin(opts?: TssFilter.Options): (grid: TssGrid) => TssFilter.Controller;
};

declare namespace TssFilter {
  /** 列の data キーか番号。 */
  type ColKey = string | number;

  interface Options {
    /** 対象の列（省略＝全部の列）。 */
    columns?: ColKey[];
    /** 部分一致・前方一致で大文字小文字を区別するか（既定 false）。 */
    caseSensitive?: boolean;
    /** 最初から「値を選ぶ」で絞った状態で開く（{ 列: [値, ...] }）。 */
    initial?: Record<string, Array<string | number>>;
  }

  interface Controller {
    name: 'filter';
    /** 全部の条件を外す（0.1.x の clearAll）。 */
    clear(): void;
    /** 列の「値を選ぶ」条件を入れる（null で外す）。日付・時間の列は `{ level }` でまとめる単位（'year'＝値 '2026'・'month'＝'2026-01'・'day'＝'2026-01-15'／
     *  'hour'＝'09'・'minute'＝'30'（何時かは問わない）・'hm'＝'09:30'。省略＝列の単位）。 */
    setValues(col: ColKey, values: Array<string | number> | null, opts?: { level?: 'year' | 'month' | 'day' | 'hour' | 'minute' | 'hm' }): void;
    /** 範囲で絞る（数・日付・時間の列）。片方だけ可・表のセルと同じ読み方（'2026/01'・'9:00'・'1,000'）。日付は打った細かさで比べる。null で外す。読めない値・対象外の列は false。 */
    setRange(col: ColKey, range: { min?: string | number | null; max?: string | number | null } | null): boolean;
    destroy(): void;
  }
}
