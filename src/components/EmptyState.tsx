import type { ReactNode } from 'react'

/**
 * 空の画面の中央の案内（Figma「試作-テーマが空のトップ」「試作-トピックが無いテーマ」。Muse の仕様書 v16 5.1・5.2）。
 * 角丸の箱に入ったアイコン → 見出し → 説明文 → ボタン。ボタンは藍の塗り（「＋」は作る。20.3）
 */
export function EmptyState({
  icon,
  title,
  children,
  actions,
  variant,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  actions: ReactNode
  /** top はテーマが無いトップ（大きめ・画面の縦の中央）、theme はトピックが無いテーマ（見出し帯の下） */
  variant: 'top' | 'theme'
}) {
  return (
    <div className={`empty-state empty-${variant}`}>
      <div className="empty-icon">{icon}</div>
      <p className="empty-title">{title}</p>
      <p className="empty-hint">{children}</p>
      <div className="empty-actions">{actions}</div>
    </div>
  )
}
