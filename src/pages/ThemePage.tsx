import { useState } from 'react'
import { Menu, MoreMenu, PlusIcon } from '../components/Menu'
import { FilterField } from '../components/FilterField'
import { ConfirmDialog } from '../components/Modal'
import { SourceForm } from '../components/SourceForm'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useData, useLoadedData } from '../data/DataContext'
import { filterThemeTopics } from '../lib/search'
import type { Topic } from '../lib/types'

type ModalState =
  | { kind: 'addTopic' }
  | { kind: 'editTopic'; topic: Topic }
  | { kind: 'deleteTopic'; topic: Topic }
  | { kind: 'addSource' }
  | null

/**
 * テーマを開いた画面（仕様書 v8 5.2、見本の①。画面案 D-テーマ／D-テーマ-SP／D-テーマ-追加メニュー）。
 * トピックを見出しにして、その下にソースをすべて並べる（どちらも辞書順）。「＋」は1つだけで、押すと追加の選択メニュー
 */
export function ThemePage({ themeId }: { themeId: string }) {
  const data = useLoadedData()
  const { remove, isPending, rowRef } = useData()
  const [modal, setModal] = useState<ModalState>(null)
  // 絞り込み欄はトピック名とソース名に当てる（11.3）。テーマを移ったら空に戻す
  const [filter, setFilter] = useState({ themeId, text: '' })
  const filterText = filter.themeId === themeId ? filter.text : ''
  const theme = data.themes.find((t) => t.id === themeId)

  if (!theme) {
    return (
      <main className="theme-page">
        <p className="empty not-found">このテーマは見つかりません（削除された可能性があります）。</p>
      </main>
    )
  }

  const allTopics = filterThemeTopics(data, theme.id, '')
  const topics = filterThemeTopics(data, theme.id, filterText)
  const requestTopic = () => setModal({ kind: 'addTopic' })

  return (
    <main className="theme-page" style={{ ['--theme-color' as string]: theme.color }}>
      {/* 「← テーマへ」は v11 で廃止（移動はサイドバー・ドロワーとヘッダーのアプリ名から。仕様書 5.2） */}
      {allTopics.length > 0 && (
        <FilterField
          value={filterText}
          onChange={(text) => setFilter({ themeId, text })}
          label="この画面を絞り込む（トピック・ソース名）"
        />
      )}
      <div className="theme-head">
        <h1 className="theme-title">{theme.name}</h1>
        <Menu
          trigger={<PlusIcon />}
          triggerLabel="追加"
          triggerClassName="plus-button"
          items={[
            { label: 'トピックを追加', onSelect: requestTopic },
            { label: 'ソースを追加', onSelect: () => setModal({ kind: 'addSource' }) },
          ]}
        />
      </div>

      {allTopics.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">トピックがまだありません</p>
          <p className="empty-hint">右上の「＋」から、トピックを作れます</p>
        </div>
      ) : topics.length === 0 ? (
        <p className="empty filter-no-match">見つかりませんでした</p>
      ) : (
        topics.map(({ topic, sources }) => {
          // 件数は表示中のソースの数（絞り込み中は絞り込みに合わせる。空なら総数と同じ。v14 11.3、2026-12-04 本人決定）
          const total = sources.length
          return (
            <section key={topic.id} className={`topic-section${isPending(topic.id) ? ' is-pending' : ''}`}>
              <div className="topic-head" ref={rowRef(topic.id)}>
                <h2 className="topic-title">{topic.name}</h2>
                <span className="count">{total}件</span>
                <MoreMenu
                  label={`「${topic.name}」のメニュー`}
                  items={[
                    { label: '名前変更', onSelect: () => setModal({ kind: 'editTopic', topic }) },
                    { label: '削除', onSelect: () => setModal({ kind: 'deleteTopic', topic }), danger: true },
                  ]}
                />
              </div>
              {/* ソースが無いトピックは見出しだけ（5.2） */}
              {sources.length > 0 && (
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
          title="トピックを削除しますか"
          message={<p>「{modal.topic.name}」を削除します。ソース自体は残り、このトピックへの所属だけが外れます。</p>}
          confirmLabel="削除"
          onConfirm={async () => void remove({ kind: 'topic', id: modal.topic.id })}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'addSource' && (
        <SourceForm contextThemeId={theme.id} onClose={() => setModal(null)} onRequestTopic={requestTopic} />
      )}
    </main>
  )
}
