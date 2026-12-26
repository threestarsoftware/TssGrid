// TssMessages — メッセージの一覧（CSV や行の配列）を grid.messages の形 { CODE: { level, text } } にする。
export = TssMessages;
export as namespace TssMessages;

declare const TssMessages: {
  /** 行の配列から作る。行は { code, level, text }（text の代わりに message 可）か [code, level, text]。code が空の行は飛ばす。level の既定 'error'。 */
  fromRows(rows: Array<TssMessages.RowObject | any[]> | null | undefined): TssMessages.Catalog;
  /** CSV から作る。1行目に code / text / message があれば見出しとして読み、無ければ code,level,text の順。 */
  fromCSV(text: string): TssMessages.Catalog;
  /** CSV を行の配列にする（"..." と "" に対応・空の行は除く）。 */
  parseCSV(text: string): string[][];
};

declare namespace TssMessages {
  interface RowObject { code?: any; level?: string; text?: string; message?: string; }
  /** text の中の {label}・{value}・params の名前は表示の時に置き換わる。 */
  interface Message { level: string; text: string; }
  type Catalog = Record<string, Message>;
}
