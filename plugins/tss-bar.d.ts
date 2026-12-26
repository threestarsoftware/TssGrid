// TssBar — セルの背景に横棒（データバー）。列の cellStyle に渡す。値はそのまま・html:true は要らない。
import { CellClassCtx, StyleValue } from '../src/tssgrid';

export = TssBar;
export as namespace TssBar;

/** 列の cellStyle 関数を返す（`{ cellStyle: TssBar({ max:100 }) }`）。空・数でない値は null（棒なし）。 */
declare function TssBar(opts?: TssBar.Options): (value: any, cell: CellClassCtx) => StyleValue | null;

declare namespace TssBar {
  interface Options {
    /** スケールの下限（既定 0）。範囲外は端に寄せる。 */
    min?: number;
    /** スケールの上限（既定 100）。 */
    max?: number;
    /** 棒の色。文字列か (value)=>色（閾値で色分け）。既定 'rgba(13,148,136,.25)'。 */
    color?: string | ((value: number) => string);
    /** 棒の下地の色（既定 なし）。 */
    track?: string;
    /** 棒の太さ(px)。省くとセルの高さいっぱい。指定するとセルの上下の真ん中に置く。 */
    height?: number;
    /** 数字のために空ける幅(px・既定 0)。棒は残りの幅で伸びる。 */
    space?: number;
    /** 'right' で右から左へ伸ばす（space は左端に空く）。既定 'left'。 */
    align?: 'left' | 'right';
  }
}
