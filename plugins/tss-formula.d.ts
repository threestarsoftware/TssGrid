// TssFormula — 行の値だけから計算する列（列定義の formula）。同じ行が変わると計算し直す。
import { TssGrid } from '../src/tssgrid';

export = TssFormula;
export as namespace TssFormula;

declare const TssFormula: {
  /** `plugins: [TssFormula.plugin()]`。`grid.getPlugin('formula')` で Controller。 */
  plugin(opts?: TssFormula.Options): (grid: TssGrid) => TssFormula.Controller;
};

declare namespace TssFormula {
  /** 列定義に書く formula（`{ data:'amount', formula: ({ values }) => values.quantity * values.price }`）。
   *  ctx.values＝その行の { dataキー: 値 }（前の formula 列の結果も入る）。null・NaN・Infinity・例外は空（例外は console.error に1回）。
   *  0.3.0 から (ctx)。引数を2つ書くと作る時にエラー、ctx に無い名前（古い row.キー）を読むとエラー。
   *  formula の列は readOnly を書いていなければ readOnly になる。 */
  type FormulaFn = (ctx: { r: number; c: number; key: string | number | null; row: any[]; values: Record<string, any>; src: any; grid: TssGrid }) => any;

  interface Options {
    /** 入力の列（formula でない列）が全部空の行は計算せず、結果も空にする（既定 true。末尾の空行に 0 などを入れない）。 */
    skipEmpty?: boolean;
  }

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
