import { useState } from 'react'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useLoadedData } from '../data/DataContext'
import { paths } from '../lib/router'
import { orphanSources } from '../lib/selectors'

/** 未所属のソースの一覧（仕様書 3.3・5.1）。行の表示と操作はテーマ画面と同じ */
export function OrphansPage() {
  const data = useLoadedData()
  const [addingTopic, setAddingTopic] = useState(false)
  const sources = orphanSources(data)

  return (
    <main>
      <a className="back" href={paths.top}>
        ← トップへ
      </a>
      <div className="page-head">
        <h1>未所属のソース</h1>
      </div>
      {sources.length === 0 ? (
        <p className="empty">未所属のソースはありません。</p>
      ) : (
        <>
          <p className="hint">編集からトピックを選ぶと、そのトピックに所属します。</p>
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
