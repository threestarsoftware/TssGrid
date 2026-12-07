// TssTime — 時/分プルダウン方式の時刻エディタ（TssGrid カスタムエディタ／単体でも）。保存値は 24h 'HH:MM'。
import { EditorDef } from '../src/tssgrid';

export = TssTime;
export as namespace TssTime;

declare function TssTime(opts?: TssTime.Options): TssTime.Editor;

declare namespace TssTime {
  interface Options {
    /** 分刻み（既定 1）。 */
    step?: number;
    /** AM/PM 表示（既定 false=24h）。 */
    hour12?: boolean;
    /** 共有 input に乗る型（既定 true）＝直打ち可。false でフォーカス奪取型。 */
    inline?: boolean;
    /** シングルクリックで開く（既定 true）。 */
    openOnClick?: boolean;
    /** セル右端の目印（既定 '🕐'）。 */
    icon?: string;
    /** 選べる時刻の範囲 'HH:MM'（例 `min: '08:00', max: '22:00'`）。外の時・分は灰色で選べない（「現在」も範囲の端へ寄せる）。
     *  TssCalendar の min/max と同じくピッカーの上だけ＝打った値・貼った値まで止めたい時は列の validator で。日をまたぐ範囲は書けない。 */
    min?: string;
    max?: string;
    /** 値が空のセルで開いた時に見せる時刻 'HH:MM'（`(ctx) => string` で行ごと）。時・分のプルダウンがその時刻で開くだけで値は入れない
     *  （触らずに外を押せば空のまま・「決定」ボタンはその時刻を採る・時か分を選べばそこから）。TssCalendar の defaultView と同じ考え。 */
    defaultView?: string | ((ctx: any) => string | null | undefined);
    /** ポップアップに付ける任意クラス。 */
    className?: string;
  }

  interface Editor extends EditorDef {
    /** アンカー要素の下に開き、選択で `onPick('HH:MM')` を呼ぶ（単体用）。 */
    openAt(anchorEl: Element, value: string, onPick: (value: string) => void, onCancel?: () => void): void;
  }
}
