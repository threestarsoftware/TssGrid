// TssRunningTotal — 残高／累計の列。前の行の結果にこの行の増減を足して縦に積む。
import { TssGrid } from '../src/tssgrid';

export = TssRunningTotal;
export as namespace TssRunningTotal;

declare const TssRunningTotal: {
  /** `plugins: [TssRunningTotal.plugin({ column:'balance', delta:'amount' })]`。`grid.getPlugin('runningTotal')` で Controller。 */
  plugin(opts?: TssRunningTotal.Options): (grid: TssGrid) => TssRunningTotal.Controller;
};

declare namespace TssRunningTotal {
  interface Options {
    /** 残高／累計を出す列（data キー）。readOnly を書いていなければ readOnly になる。 */
    column: string | number;
    /** 最初の値（前残）。既定 0。 */
    initial?: any;
    /** step が無い時、この列の数を足していく（数でない値は 0）。 */
    delta?: string | number;
    /** 行ごとの更新。prev＝前の行までの値・row＝その行の { dataキー: 値 }。例外の時は前の値のまま。 */
    step?: (prev: any, row: Record<string, any>, ctx: { r: number; grid: TssGrid }) => any;
    /** 全部の列が空の行は積まずに空にする（既定 true）。 */
    skipEmpty?: boolean;
  }

  interface Controller {
    name: 'runningTotal';
    /** 全部の行を計算し直す。 */
    recompute(): void;
    /** フックを外す。 */
    destroy(): void;
  }
}
