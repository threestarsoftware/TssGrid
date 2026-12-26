// TssSyncScroll — 複数の表のスクロールを連動させる（並べて比較）。
import { TssGrid } from '../src/tssgrid';

export = TssSyncScroll;
export as namespace TssSyncScroll;

declare const TssSyncScroll: {
  /** grids のスクロールを連動させる。止めるのは返り値の destroy()。 */
  link(grids: Array<TssGrid | null | undefined>, opts?: TssSyncScroll.Options): TssSyncScroll.Link;
};

declare namespace TssSyncScroll {
  interface Options {
    /** true（既定）＝始めた時の位置の差を保って動いた量だけ伝える。false＝相手をこちらの位置に合わせる。 */
    relative?: boolean;
    /** 連動する向き（既定 'both'）。 */
    axis?: 'both' | 'vertical' | 'horizontal';
    /** 縦を何で合わせるか。'pixel'（既定）＝スクロール量・'row'＝行の番号（行の高さが違っても合う）。横は常に px。 */
    by?: 'pixel' | 'row';
  }

  interface Link {
    /** 連動している表（null などを除いたもの）。 */
    grids: TssGrid[];
    /** 今の位置を基準に取り直す（relative の時の「差」を今の差にする）。 */
    rebase(): void;
    /** 連動をやめる（リスナを外す）。 */
    destroy(): void;
  }
}
