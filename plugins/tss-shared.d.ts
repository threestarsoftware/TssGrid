// TssShared — 1つの行データを複数の表で使う（別々の絞り込み・並べ替えで同時に編集）。
import { TssGrid, TssGridOptions } from '../src/tssgrid';

export = TssShared;
export as namespace TssShared;

declare const TssShared: {
  /** 共有を作る。masterRows＝配列の配列かオブジェクトの配列。commonOpts＝どの表にも使うオプション。 */
  create(masterRows: any[], commonOpts?: TssGridOptions): TssShared.Shared;
};

declare namespace TssShared {
  interface Shared {
    /** host に表を作って共有に入れる（opts は commonOpts に重ねる・data は使わない）。
     *  値の編集はほかの表の同じ行に出る。行・列の増減はほかの表を作り直す（並べ替えは戻る・絞り込みはかけ直す）。 */
    attach(host: HTMLElement, opts?: TssGridOptions): TssGrid;
    /** 共有から外す（表は壊さない）。 */
    detach(grid: TssGrid): void;
    /** 全部の行を getRows と同じ形で（絞り込みに関係なく）。表が1つも無ければ []。 */
    getMaster(): Array<Record<string, any>>;
    /** 共有に入っている表。 */
    grids: TssGrid[];
  }
}
