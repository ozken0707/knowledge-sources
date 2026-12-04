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
      <rect x="1.5" y="1.5" width="10" height="12" rx="1.5" stroke="currentColor" strokeWidth="1" />
      <path d="M4 5h5M4 7.5h5M4 10h3" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  )
}
