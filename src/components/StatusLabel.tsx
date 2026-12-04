import { STATUS_COLORS, STATUS_LABELS, type SourceStatus } from '../lib/types'

/**
 * 状態の表示: 色の点＋英語の文字（仕様書 v8 5.2）。一覧の行とソースのフォームで使う。
 * 文字も状態色、点は PC 7px／スマホ 6px の丸（v16 5.4）
 */
export function StatusLabel({ status }: { status: SourceStatus }) {
  return (
    <span className="status-label" style={{ color: STATUS_COLORS[status] }}>
      <span className="status-dot" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  )
}
