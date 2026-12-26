// TssFurigana — 氏名を打つとフリガナを別の列に入れる。IME の変換前の読みを拾う（辞書なし）。
import { TssGrid } from '../src/tssgrid';

export = TssFurigana;
export as namespace TssFurigana;

declare const TssFurigana: {
  /** `plugins: [TssFurigana.plugin({ source:'name', target:'kana' })]`。 */
  plugin(opts?: TssFurigana.Options): (grid: TssGrid) => TssFurigana.Controller;
};

declare namespace TssFurigana {
  /** 漢字を入れる列と読みを入れる列（data キー）。 */
  interface Pair { source: string | number; target: string | number; }

  interface Options {
    /** 漢字を入れる列（target と組で）。 */
    source?: string | number;
    /** 読みを入れる列。readOnly にはしない（手で直せる）。 */
    target?: string | number;
    /** 複数の組（source/target と一緒に書いてもよい）。 */
    pairs?: Pair[];
    /** true（既定）＝カタカナ・false＝ひらがな。 */
    katakana?: boolean;
  }

  interface Controller {
    name: 'furigana';
    /** フックを外す（対象の列が見つからない時などは無い）。 */
    destroy?(): void;
  }
}
