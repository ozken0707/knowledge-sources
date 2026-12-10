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

/**
 * お気に入りの★（v33。Muse の仕様書 v9 17章 追補7。Figma「追補7 お気に入りの★」の「決定-A 丸 金」）。
 * 形は同梱の SVG（追補7/icon-favorite-star.svg。角を丸めた星、currentColor）。色は CSS の .fav-star（金 #C9A227、選択中のチップでは白）。
 * 大きさ: トップのテーマ名 16px、トピック見出し 14px、サイドバー・チップ 12px（検索結果のグループ名はトピック見出しと同じ 14px）。
 * 読み上げでは「お気に入り」と読む
 */
export function FavoriteStar({ size }: { size: 12 | 14 | 16 }) {
  return (
    <svg className={`fav-star fav-star-${size}`} width={size} height={size} viewBox="0 0 24 24" fill="none" role="img" aria-label="お気に入り">
      <path
        d="M12 4.2l2.35 4.75 5.25.77-3.8 3.7.9 5.22L12 16.17l-4.7 2.47.9-5.22-3.8-3.7 5.25-.77z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
