// TssTotals — 列の集計（合計・平均・件数・最小・最大）。計算だけで、出す場所は使う側が決める。
import { TssGrid } from '../src/tssgrid';

export = TssTotals;
export as namespace TssTotals;

declare const TssTotals: {
  /** `plugins: [TssTotals.plugin({ columns: { amount:'sum' } })]`。`grid.getPlugin('totals')` で Controller。 */
  plugin(opts?: TssTotals.Options): (grid: TssGrid) => TssTotals.Controller;
};

declare namespace TssTotals {
  /** 'count'＝空でないセルの数・ほかは数のセルだけ。関数なら (セルの値, 数だけ)=>結果（例外の時は 0）。 */
  type Kind = 'sum' | 'avg' | 'count' | 'min' | 'max' | ((values: any[], numbers: number[]) => any);

  /** { dataキー: 結果 }。列が見つからない・数が無い時は 0。 */
  type Totals = Record<string, any>;

  interface Options {
    /** { dataキー: 集計の種類 }。 */
    columns?: Record<string, Kind>;
    /** 全部の列が空の行を数えない（既定 true）。 */
    skipEmpty?: boolean;
    /** 結果の小数桁（既定 null＝丸めない）。 */
    decimals?: number | null;
    /** 計算し直すたびに呼ぶ。 */
    onTotals?: (info: { totals: Totals; grid: TssGrid }) => void;
  }

  interface Controller {
    name: 'totals';
    /** 最後に計算した結果。 */
    getTotals(): Totals;
    /** 計算し直して結果を返す（onTotals も呼ぶ）。 */
    recompute(): Totals;
    /** フックを外す。 */
    destroy(): void;
  }
}
