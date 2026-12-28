// TssCalendar — 休日対応カレンダー（TssGrid カスタムエディタ／単体ピッカーとしても）。保存値は 'YYYY-MM-DD'（年月 'YYYY-MM'・年 'YYYY'）。
import { EditorDef } from '../src/tssgrid';

export = TssCalendar;
export as namespace TssCalendar;

declare function TssCalendar(opts?: TssCalendar.Options): TssCalendar.Editor;

declare namespace TssCalendar {
  /** 休日マップ。`'YYYY-MM-DD'` → 名称文字列 or `{name, type?}`。 */
  type Holidays = Record<string, string | { name: string; type?: string }>;

  interface Options {
    holidays?: Holidays;
    /** 週末とみなす曜日（0=日, 6=土。既定 [0,6]）。 */
    weekend?: number[];
    /** 曜日ラベル（既定 ['日','月',…,'土']）。 */
    weekLabels?: string[];
    /** 月の選択欄の文字（既定 `(month+1)月`）。month は 0〜11。 */
    monthLabel?: (info: { year: number; month: number }) => string;
    /** 選択可能範囲。日 'YYYY-MM-DD'・年月 'YYYY-MM'・年 'YYYY'（unit に合わせて書く）。 */
    min?: string;
    max?: string;
    /** 値が空のセルで開いた時に見せる所（値は入れない）。日 'YYYY-MM-DD'・年月 'YYYY-MM'・年 'YYYY'（'2015/7' の様にも書ける）。
     *  `(ctx) => string` で行ごと（例 `ctx => ctx.grid.getRow(ctx.r).start`）。空の文字を返せば今日。
     *  未指定は今日。今日が `min` / `max` の外なら近い端で開く。 */
    defaultView?: string | ((ctx: any) => string | null | undefined);
    /** 細かさ。'day'（既定）＝日の一覧／'month'＝年の切り替え＋1〜12月の一覧・値 'YYYY-MM'／'year'＝10年の一覧・値 'YYYY'。
     *  **表の `type:'date'` の列では列の `unit` が決める**（ここは表の外の `openAt` と、date でない列のため）。 */
    unit?: 'day' | 'month' | 'year';
    /** 年度の始まりの月（1〜12・既定 1）。'month' は「2026年度」の 4月〜3月で並べ、'year' は「今年」を年度で数える。表の date 列では列の `fiscalStart` が決める。 */
    fiscalStart?: number;
    /** 年プルダウンの範囲。 */
    yearMin?: number;
    yearMax?: number;
    /** 選択不可にする種別（例 ['holiday','weekend']）。 */
    disable?: Array<'holiday' | 'weekend' | string>;
    /** 共有 input に乗る型（既定 true）＝直打ち可・矢印は本体へ。false でフォーカス奪取型。 */
    inline?: boolean;
    /** 範囲選択を**使える行**にする。`true` で全行／`(ctx)=>boolean` で行ごと（例: 半休の行は `false`＝単日のみ）。
     *  有効な行では上部に「範囲で選ぶ」トグルが出る: **OFF＝従来の単日**（1クリック確定・値 ISO・ツールチップ無し）／
     *  **ON＝範囲**（1クリック目=開始・2クリック目=終了・開始より前なら入替・同日2回は単日・間の色・ツールチップ）。
     *  未指定は常に単日＝従来動作。初期ON/OFFは `rangeDefault`、確定値・ツールチップ・文言は下記で差替可。休日スキップは利用側。 */
    range?: boolean | ((ctx: any) => boolean);
    /** 「範囲で選ぶ」トグルの初期状態（`true`=ON/`(ctx)=>boolean` で行ごと・既定 `false`=OFF）。
     *  いずれの場合も **セルの値が既に範囲なら ON で開く**。`range` が無効な行では無視（トグル自体が出ない）。 */
    rangeDefault?: boolean | ((ctx: any) => boolean);
    /** トグルの文言（既定 `'範囲で選ぶ'`）。 */
    rangeToggleLabel?: string;
    /** 範囲値・ツールチップの日付区切り（既定 '～'）。 */
    rangeSeparator?: string;
    /** 範囲の確定値を作る。**同日（単日）のときも呼ばれる**。引数は開始・終了の ISO
     *  （'YYYY-MM-DD'・開始<=終了に整列済み）。未指定の既定は 範囲=`'YYYY/MM/DD～YYYY/MM/DD'`／
     *  **単日＝ISO `'YYYY-MM-DD'`（範囲なしの単日と同じ形）**。別フィールド分割などはこの口で。 */
    rangeValue?: (info: { start: string; end: string }) => string;
    /** 編集中セルに出す範囲ツールチップの文面（既定は範囲文字列）。休日を除いた日数などを外から足す口。 */
    rangeTooltip?: (info: { start: string; end: string }) => string;
    /** シングルクリックで開く（既定 true）。 */
    openOnClick?: boolean;
    /** セル右端の目印（既定 '📅'。'' で消す）。 */
    icon?: string;
    /** ポップアップに付ける任意クラス。 */
    className?: string;
  }

  /** グリッドの `editor` として使えるほか、単体で `openAt` を呼べる。 */
  interface Editor extends EditorDef {
    /** アンカー要素の下に開き、日付選択で `onPick(iso)` を呼ぶ（単体ピッカー用）。unit:'month' は 'YYYY-MM'・'year' は 'YYYY'。 */
    openAt(anchorEl: Element, isoValue: string, onPick: (iso: string) => void, onCancel?: () => void): void;
  }
}
