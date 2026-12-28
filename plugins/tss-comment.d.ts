// TssComment — セルの注釈（Excel のコメント/メモ風）。マーカー＋ホバー吹き出し＋編集。
// ★セルのフック（cellClass/cellStyle/editor/format）を奪わない＝他プラグイン・条件付き書式と共存。
// 永続化は持たず onCommentChange で通知するだけ（保存/読込はホストが持つ）。
import { TssGrid, CellCtx, MenuInfo } from '../src/tssgrid';

export = TssComment;
export as namespace TssComment;

declare const TssComment: {
  /** `plugins: [TssComment.plugin({…})]`（作った後なら `grid.usePlugin(TssComment.plugin({…}))`）。`grid.getPlugin('comment')` で Controller。 */
  plugin(opts?: TssComment.Options): (grid: TssGrid) => TssComment.Controller;
};

declare namespace TssComment {
  /** 保存済み/初期コメント1件（永続化の単位）。 */
  interface CommentRecord {
    /** 行の安定ID（`rowId` が返す値）。 */
    id: string | number;
    /** 列の `data` キー。 */
    dataKey: string;
    text: string;
  }

  /** onCommentChange に渡る変更情報。 */
  interface ChangeInfo {
    id: string;
    dataKey: string;
    /** 変更時点の表示上の行・列インデックス（参考）。 */
    r: number;
    c: number;
    /** 削除時は ''。 */
    text: string;
    action: 'set' | 'delete';
    grid: TssGrid;
  }

  /** rowId の引数（0.3.0 から ctx 1つ）。ctx に無い名前を読むとエラー。 */
  interface RowIdCtx {
    r: number;
    /** 行の値の配列（grid.data[r]）。 */
    row: any[];
    /** { dataキー: 値 }（grid.getRows()[r]）。 */
    values: Record<string, unknown>;
    /** 元のレコード（オブジェクトのデータの時。配列の時は null）。 */
    src: any;
    grid: TssGrid;
  }

  interface Labels {
    add?: string;
    edit?: string;
    remove?: string;
    placeholder?: string;
    save?: string;
    del?: string;
    cancel?: string;
  }

  interface Options {
    /** 初期（保存済み）コメント。 */
    comments?: CommentRecord[];
    /**
     * 行の安定ID。ソート/フィルタ/行削除/再読込に追従させるため、行を一意に指す値を返す
     * （例: `({ values }) => values.detailId`）。省略時は行インデックス（＝並べ替えると位置基準になる）。
     */
    rowId?: (ctx: RowIdCtx) => string | number;
    /** コメントが変わるたびに呼ぶ（永続化はホストへ委譲）。 */
    onCommentChange?: (info: ChangeInfo) => void;
    /** そのセルにコメントして良いか（既定 true）。保存済み行のロック等に。 */
    canComment?: (ctx: CellCtx) => boolean;
    /** 閲覧専用（マーカー＋ホバー表示のみ・編集/削除・メニュー・Shift+F2 を出さない）。 */
    readOnly?: boolean;
    /** ボタン/メニューの文言。 */
    labels?: Labels;
    /** 吹き出し/編集ポップアップに付ける任意クラス。 */
    className?: string;
  }

  /** contextMenu に混ぜる項目（挿入/編集・削除）。 */
  interface MenuItem {
    name: string | ((info: MenuInfo) => string);
    key: string;
    hidden?: (info: MenuInfo) => boolean;
    disabled?: (info: MenuInfo) => boolean;
    callback?: (info: MenuInfo) => void;
  }

  interface Controller {
    name: 'comment';
    /** セルにコメントを設定（空文字なら削除扱い）。 */
    set(r: number, c: number, text: string): void;
    /** セルのコメント文字列（無ければ null）。 */
    get(r: number, c: number): string | null;
    /** セルのコメントを削除。 */
    remove(r: number, c: number): void;
    /** 編集ポップアップを開く。 */
    open(r: number, c: number): void;
    /** 保存済み一覧（ホストの永続化・グリッド作り直し時の貼り直し用）。 */
    getAll(): CommentRecord[];
    /** グリッドの `contextMenu` に混ぜる項目（挿入/編集・削除）。readOnly では空配列。 */
    menuItems(): MenuItem[];
    /** マーカーを貼り直す。 */
    refresh(): void;
    /** observer / リスナ / ポップアップを解除。 */
    destroy(): void;
  }
}
