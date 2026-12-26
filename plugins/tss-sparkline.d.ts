// TssSparkline — セルの中の小さな折れ線／棒グラフ（SVG）。列の format に渡す（html:true が要る）。
export = TssSparkline;
export as namespace TssSparkline;

/** 値（"12,15,9,20" のようにカンマか空白で区切った数）を SVG にする format 関数を返す。数が無ければ ''。 */
declare function TssSparkline(opts?: TssSparkline.Options): (value: any) => string;

declare namespace TssSparkline {
  interface Options {
    /** 'line'（既定）か 'bar'。 */
    type?: 'line' | 'bar';
    /** 幅 px（既定 80）。 */
    width?: number;
    /** 高さ px（既定 22）。 */
    height?: number;
    /** 線・棒の色（既定 '#0d9488'）。 */
    color?: string;
    /** 棒の色（既定 color）。 */
    barColor?: string;
    /** 線の太さ（既定 1.5）。 */
    strokeWidth?: number;
    /** 折れ線の下を塗る色（既定 なし）。 */
    fill?: string;
    /** 余白 px（既定 2）。 */
    padding?: number;
    /** スケールの下限（既定 値の最小）。 */
    min?: number;
    /** スケールの上限（既定 値の最大）。 */
    max?: number;
  }
}
