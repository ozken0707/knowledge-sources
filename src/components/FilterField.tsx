import { Icon } from './Icons'

/**
 * 一覧の上部に置く絞り込み欄（トップ・テーマ画面。Muse の仕様書 v16 12.1）。
 * 「どれを表示するか」だけを変える。空なら今と同じ表示。
 * アイコンは漏斗（icon/88、15px）で、全体の検索（虫眼鏡 icon/03）と分ける（v39。Figma 画面案 E）
 */
export function FilterField({
  value,
  onChange,
  label,
  className,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  className?: string
}) {
  return (
    <label className={className ? `search-box filter-field ${className}` : 'search-box filter-field'}>
      <Icon name="filter" size={15} className="search-box-icon" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        placeholder={label}
        enterKeyHint="search"
      />
    </label>
  )
}
