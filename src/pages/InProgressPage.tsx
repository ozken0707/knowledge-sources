import { useState } from 'react'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useLoadedData } from '../data/DataContext'
import { sortSources } from '../lib/selectors'
import { locationLabel, rowMenuOf } from '../lib/sourceViews'
import { STATUS_COLORS } from '../lib/types'

/**
 * In Progress のソース（v30。Muse の仕様書 v9 16.2。Figma「全体2-In Progressのソース-PC／SP」「…-状態を変えた直後-PC／SP」）。
 * 未所属の画面と同じ作り。並びはタイトルの辞書順、全件。行は 種類アイコン＋タイトル＋「テーマ › トピック」＋状態のプルダウン＋⋮。
 * タイトルの動きと ⋮ の中身は検索結果の行と同じ（所属は全部のテーマのもの）。
 * この画面で状態を In Progress 以外に変えた行は、すぐには消さず薄くして残し（状態の表示だけ元の濃さ）、画面を開き直したときに消す
 */
export function InProgressPage() {
  const data = useLoadedData()
  const [addingTopic, setAddingTopic] = useState(false)
  // 画面を開いた時点で In Progress だったソース。開いている間は、状態が変わっても行を残す
  const [openedWith] = useState(() => new Set(data.sources.filter((s) => s.status === 'using').map((s) => s.id)))
  const sources = sortSources(data.sources.filter((s) => s.status === 'using' || openedWith.has(s.id)))

  return (
    <main className="theme-page">
      <div className="theme-head plain">
        {/* 見出しの前に状態色の点（トップのリンクと同じ見せ方。v32） */}
        <h1 className="theme-title progress-title">
          <span className="status-dot" style={{ color: STATUS_COLORS.using }} aria-hidden="true" />
          In Progress のソース
        </h1>
        <span className="count">{sources.length}件</span>
      </div>
      {sources.length === 0 ? (
        <p className="empty">In Progress のソースはありません。</p>
      ) : (
        <ul className="source-list">
          {sources.map((s) => (
            <SourceRow
              key={s.id}
              source={s}
              location={locationLabel(data, s.id)}
              menu={rowMenuOf(data, s.id)}
              faded={s.status !== 'using'}
              onRequestTopic={() => setAddingTopic(true)}
            />
          ))}
        </ul>
      )}
      {addingTopic && <TopicForm onClose={() => setAddingTopic(false)} />}
    </main>
  )
}
