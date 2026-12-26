// TssFormula — 行の値だけから計算する列（列定義の formula）。同じ行が変わると計算し直す。
import { TssGrid } from '../src/tssgrid';

export = TssFormula;
export as namespace TssFormula;

declare const TssFormula: {
  /** `plugins: [TssFormula.plugin()]`。`grid.getPlugin('formula')` で Controller。 */
  plugin(opts?: TssFormula.Options): (grid: TssGrid) => TssFormula.Controller;
};

declare namespace TssFormula {
  /** 列定義に書く formula（`{ data:'amount', formula: row => row.quantity * row.price }`）。
   *  row＝その行の { dataキー: 値 }（前の formula 列の結果も入る）。null・NaN・Infinity・例外は空。
   *  formula の列は readOnly を書いていなければ readOnly になる。 */
  type FormulaFn = (row: Record<string, any>, ctx: { r: number; c: number; grid: TssGrid }) => any;

  /** 今は使うオプションがない。 */
  interface Options {}

  interface Controller {
    name: 'formula';
    /** 1行だけ計算し直す（formula の列が無い時は無い）。 */
    recalc?(r: number): void;
    /** 全部の行を計算し直す（formula の列が無い時は無い）。 */
    recalcAll?(): void;
    /** フックを外す（formula の列が無い時は無い）。 */
    destroy?(): void;
  }
}
