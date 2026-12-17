import { STATUS_LABELS, type SourceStatus } from '../lib/types'
import { Icon } from './Icons'

/**
 * 状態の表示: 状態バッジ（Figma の部品「状態バッジ」。v39）。一覧の行・状態のプルダウン・ソースのフォームで使う。
 * 高さ 21px・角丸 10.5px・文字 12px で中央そろえ。色だけでなく形と文字でも分かる（5.4）。
 * - Not Started: 枠線 #E3E3E7・文字 #6B7079
 * - In Progress: 淡い藍 #EEF0FB の地・時計の印・文字 #4650B8 Medium
 * - Finished: 灰 #F2F2F4 の地・チェックの印・文字 #5B6068
 */
export function StatusLabel({ status }: { status: SourceStatus }) {
  return (
    <span className={`status-badge status-${status}`}>
      {status === 'using' && <Icon name="statusProgress" size={12} />}
      {status === 'done' && <Icon name="statusDone" size={12} />}
      {STATUS_LABELS[status]}
    </span>
  )
}
