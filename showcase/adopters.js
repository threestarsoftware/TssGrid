/* TssGrid 導入事例データ（承認制）。
 * 申請（GitHub Issue: showcase テンプレ）を確認し、承認したものだけここに追記する＝それが「承認」。
 *  - logo: showcase/logos/ に置いた画像の相対パス（'showcase/logos/foo.png'）。無ければ '' でテキスト表示。
 *  - name: 会社名/ブランド名（必須）  url: リンク先（任意）  useCase: 用途の一言（任意）
 * 並び順は登録順（古い順）。気になれば適宜並べ替え。 */
window.TSS_ADOPTERS = [
  {
    name: '株式会社スリースターソフトウェア（ThreeStarSoftware）',
    url: 'https://www.threestarsoftware.co.jp/',
    logo: '',                                   // 自社ロゴを置いたら 'showcase/logos/threestar.png' に
    useCase: '自社の勤怠・在庫など業務システムで実運用（TssGrid の開発・保守元）',
  },
  {
    name: 'GridLogicSheet',
    url: 'https://github.com/g-gates/GridLogicSheet',
    logo: 'showcase/logos/gridlogicsheet.jpg',
    useCase: 'Linux 向け VBA マクロ検証ツールのシート表示に採用',
  },
  // ↓ 承認した申請をここに追記していく
  // { name: '◯◯株式会社', url: 'https://...', logo: 'showcase/logos/maru.png', useCase: '受発注画面で利用' },
];
