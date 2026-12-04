// 小さな線のアイコン（色は文字色を使う）

/** 検索（虫めがね）。ヘッダーの検索アイコンと検索欄の頭に使う */
export function SearchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" fill="none">
      <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.4 10.4 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/** メモあり（ノートの形、13×15。仕様書 v16 5.2）。メモのボタン（MemoButton）の中に置く。読み上げはボタン側の名前で行う */
export function MemoIcon() {
  return (
    <svg className="memo-icon" width="13" height="15" viewBox="0 0 13 15" fill="none" aria-hidden="true">
      {/* 画面案 D-テーマの「メモ」: 枠 11×13・線 1.2px・角丸 2px、横線 2本（幅 6px）。v17 再現合わせ */}
      <rect x="1.6" y="1.6" width="9.8" height="11.8" rx="1.4" stroke="currentColor" strokeWidth="1.2" />
      <path d="M3.5 5.6h6M3.5 9.1h6" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}
