import { SearchIcon } from './Icons'

/**
 * 一覧の上部に置く絞り込み欄（仕様書 v13 11.3。画面案 D-検索-トップ）。
 * 「どれを表示するか」だけを変える。空なら今と同じ表示
 */
export function FilterField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <label className="search-box filter-field">
      <span className="search-box-icon">
        <SearchIcon size={12} />
      </span>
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
