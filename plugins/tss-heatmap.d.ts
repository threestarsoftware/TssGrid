// TssHeatmap — 値に応じたセルの背景色（ヒートマップ）。列の cellStyle に渡す。背景の棒は TssBar。
import { CellClassCtx, StyleValue } from '../src/tssgrid';

export = TssHeatmap;
export as namespace TssHeatmap;

/** 列の cellStyle 関数を返す（`{ cellStyle: TssHeatmap({ min:0, max:400000 }) }`）。空・数でない値は null。 */
declare function TssHeatmap(opts?: TssHeatmap.Options): (value: any, cell?: CellClassCtx) => StyleValue | null;

declare namespace TssHeatmap {
  interface Options {
    /** スケールの下限（既定 0）。列全体の範囲は見ないので書いておく。 */
    min?: number;
    /** スケールの上限（既定 100）。 */
    max?: number;
    /** 低→高の色（'#rgb' か '#rrggbb'・2つ以上）。書くと low/high は使わない。 */
    colors?: string[];
    /** 低い側の色（colors が無い時・既定 '#e8f0fe'）。 */
    low?: string;
    /** 高い側の色（colors が無い時・既定 '#1a73e8'）。 */
    high?: string;
    /** 背景に合わせて文字色を黒か白にする（既定 true）。 */
    text?: boolean;
  }
}
