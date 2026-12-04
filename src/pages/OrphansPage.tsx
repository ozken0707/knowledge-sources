import { useState } from 'react'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useLoadedData } from '../data/DataContext'
import { paths } from '../lib/router'
import { orphanSources } from '../lib/selectors'

/** 未所属のソースの一覧（仕様書 3.3・5.1。画面案 D-未所属）。行の表示と操作はテーマ画面と同じ */
export function OrphansPage() {
  const data = useLoadedData()
  const [addingTopic, setAddingTopic] = useState(false)
  const sources = orphanSources(data)

  return (
    <main className="theme-page">
      <a className="back" href={paths.top}>
        ← テーマへ
      </a>
      <div className="theme-head plain">
        <h1 className="theme-title">未所属のソース</h1>
        <span className="count">{sources.length}件</span>
      </div>
      {sources.length === 0 ? (
        <p className="empty">未所属のソースはありません。</p>
      ) : (
        <>
          <p className="hint">⋮ の「編集」からトピックを選ぶと、そのトピックに所属します。</p>
          <ul className="source-list">
            {sources.map((s) => (
              <SourceRow key={s.id} source={s} onRequestTopic={() => setAddingTopic(true)} />
            ))}
          </ul>
        </>
      )}
      {addingTopic && <TopicForm onClose={() => setAddingTopic(false)} />}
    </main>
  )
}
