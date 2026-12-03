import { useState } from 'react'
import { ConfirmDialog } from '../components/Modal'
import { SourceForm } from '../components/SourceForm'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useData, useLoadedData } from '../data/DataContext'
import { paths } from '../lib/router'
import { sourcesOfTopic, topicsOfTheme } from '../lib/selectors'
import type { Topic } from '../lib/types'

type ModalState =
  | { kind: 'addTopic' }
  | { kind: 'editTopic'; topic: Topic }
  | { kind: 'deleteTopic'; topic: Topic }
  | { kind: 'addSource' }
  | null

/** テーマを開いた画面（仕様書 5.2、見本の①）: トピックを見出しにして、その下にソースをすべて並べる */
export function ThemePage({ themeId }: { themeId: string }) {
  const data = useLoadedData()
  const { save } = useData()
  const [modal, setModal] = useState<ModalState>(null)
  const theme = data.themes.find((t) => t.id === themeId)

  if (!theme) {
    return (
      <main>
        <a className="back" href={paths.top}>
          ← トップへ
        </a>
        <p className="empty">このテーマは見つかりません（削除された可能性があります）。</p>
      </main>
    )
  }

  const topics = topicsOfTheme(data, theme.id)
  const requestTopic = () => setModal({ kind: 'addTopic' })

  return (
    <main>
      <a className="back" href={paths.top}>
        ← トップへ
      </a>
      <div className="page-head">
        <h1>{theme.name}</h1>
        <div className="head-actions">
          <button type="button" onClick={requestTopic}>
            トピックを追加
          </button>
          {topics.length > 0 && (
            <button type="button" className="primary" onClick={() => setModal({ kind: 'addSource' })}>
              ソースを追加
            </button>
          )}
        </div>
      </div>

      {topics.length === 0 ? (
        <p className="empty">このテーマにはトピックがまだありません。</p>
      ) : (
        topics.map((topic) => {
          const sources = sourcesOfTopic(data, topic.id)
          return (
            <section key={topic.id} className="topic-section">
              <div className="topic-head">
                <h2>
                  {topic.name} <span className="count">{sources.length}</span>
                </h2>
                <div className="row-actions">
                  <button type="button" className="small" onClick={() => setModal({ kind: 'editTopic', topic })}>
                    編集
                  </button>
                  <button type="button" className="small" onClick={() => setModal({ kind: 'deleteTopic', topic })}>
                    削除
                  </button>
                </div>
              </div>
              {sources.length === 0 ? (
                <p className="empty small">ソースがありません</p>
              ) : (
                <ul className="source-list">
                  {sources.map((s) => (
                    <SourceRow key={s.id} source={s} onRequestTopic={requestTopic} />
                  ))}
                </ul>
              )}
            </section>
          )
        })
      )}

      {modal?.kind === 'addTopic' && <TopicForm defaultThemeId={theme.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'editTopic' && <TopicForm topic={modal.topic} onClose={() => setModal(null)} />}
      {modal?.kind === 'deleteTopic' && (
        <ConfirmDialog
          title="トピックを削除"
          message={<p>トピック「{modal.topic.name}」を削除します。ソースは消えず、このトピックへの所属だけが外れます。</p>}
          confirmLabel="削除する"
          onConfirm={() => save((repo) => repo.deleteTopic(modal.topic.id))}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'addSource' && <SourceForm onClose={() => setModal(null)} onRequestTopic={requestTopic} />}
    </main>
  )
}
