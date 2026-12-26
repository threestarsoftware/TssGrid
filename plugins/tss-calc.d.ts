// TssCalc — セル内ミニ計算式（=12*3+5 → 41）。四則と括弧だけ・eval を使わない。
import { TssGrid } from '../src/tssgrid';

export = TssCalc;
export as namespace TssCalc;

/** 列の parse 関数を返す（`{ parse: TssCalc() }`）。式でない・読めない式は入力をそのまま返す。 */
declare function TssCalc(opts?: TssCalc.Options): (value: any) => any;

declare namespace TssCalc {
  interface Options {
    /** これで始まると式として計算する（既定 '='）。'' で無効。 */
    prefix?: string;
    /** 接頭辞なしの式（'12*3'）も計算する（既定 true）。'100' のような数だけの値は素通り。 */
    bare?: boolean;
    /** 結果の小数桁（既定 null＝丸めない。浮動小数の誤差は常に10桁で整える）。 */
    decimals?: number | null;
  }

  interface PluginOptions extends Options {
    /** 対象の列の data キー（省略＝type:'number' の列すべて）。列に parse があれば「計算→元の parse」の順につなぐ。 */
    columns?: Array<string | number>;
  }

  /** `plugins: [TssCalc.plugin({ columns: ['quantity','price'] })]`。対象列の parse に入れる。 */
  function plugin(opts?: PluginOptions): (grid: TssGrid) => { name: 'calc' };
}
