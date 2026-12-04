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

/** メモあり（ノートの形）。ボタンではなく印だけ（仕様書 v13 5.2） */
export function MemoIcon() {
  return (
    <svg className="memo-icon" width="12" height="12" viewBox="0 0 12 12" fill="none" role="img" aria-label="メモあり">
      <title>メモあり</title>
      <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1" />
      <path d="M3.8 4.5h4.4M3.8 6.3h4.4M3.8 8.1h2.6" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  )
}
