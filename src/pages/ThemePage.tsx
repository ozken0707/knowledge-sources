import { useState } from 'react'
import { AddExistingModal } from '../components/AddExistingModal'
import { Menu, MoreMenu, PlusIcon } from '../components/Menu'
import { FilterField } from '../components/FilterField'
import { PinMark } from '../components/Icons'
import { ConfirmDialog } from '../components/Modal'
import { SourceForm } from '../components/SourceForm'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useData, useLoadedData } from '../data/DataContext'
import { filterThemeTopics } from '../lib/search'
import { sourcesOfTopic } from '../lib/selectors'
import type { Topic } from '../lib/types'
import { themeStyle } from '../lib/themeColors'

type ModalState =
  | { kind: 'addTopic' }
  | { kind: 'editTopic'; topic: Topic }
  | { kind: 'deleteTopic'; topic: Topic }
  /** ソースを追加（新規）。topicId はトピックの「⋮」・0件のトピックの入口から開いたとき（そのトピックを選んだ状態。v30） */
  | { kind: 'addSource'; topicId?: string }
  /** 既存のソースから追加（v30 15.1）。topicId はそのトピックを選んだ状態で開くとき */
  | { kind: 'addExisting'; topicId?: string }
  | null

/**
 * テーマを開いた画面（仕様書 v8 5.2、見本の①。画面案 D-テーマ／D-テーマ-SP／D-テーマ-追加メニュー）。
 * トピックを見出しにして、その下にソースをすべて並べる（どちらも辞書順）。「＋」は1つだけで、押すと追加の選択メニュー
 */
export function ThemePage({ themeId }: { themeId: string }) {
  const data = useLoadedData()
  const { remove, isPending, rowRef, saveListChange } = useData()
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
    <main className="theme-page" style={themeStyle(theme.color)}>
      {/* 「← テーマへ」は v11 で廃止（移動はサイドバー・ドロワーとヘッダーのアプリ名から。仕様書 5.2） */}
      {allTopics.length > 0 && (
        <FilterField
          value={filterText}
          onChange={(text) => setFilter({ themeId, text })}
          label="トピック・ソース名で絞り込む"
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
            // トピックが0件のテーマでは押せない（v30 15.1）
            { label: '既存のソースから追加', onSelect: () => setModal({ kind: 'addExisting' }), disabled: allTopics.length === 0 },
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
                {/* お気に入りは名前のすぐ右に★（14px。v33 追補7） */}
                <h2 className="topic-title">
                  {topic.name}
                  {topic.favorite && <PinMark size={14} />}
                </h2>
                <span className="count">{total}件</span>
                {/* 追加の2つを上、削除を一番下。削除には目的語を付ける（v30 15.1・15.2） */}
                <div className="topic-head-actions">
                  <MoreMenu
                    label={`「${topic.name}」のメニュー`}
                    items={[
                      { label: 'ソースを追加', onSelect: () => setModal({ kind: 'addSource', topicId: topic.id }) },
                      { label: '既存のソースから追加', onSelect: () => setModal({ kind: 'addExisting', topicId: topic.id }) },
                      { label: '名前変更', onSelect: () => setModal({ kind: 'editTopic', topic }) },
                      // お気に入りは「名前変更」の次、削除の前。その場で保存し、確認も知らせも出さない（v33 追補7）
                      {
                        label: topic.favorite ? 'お気に入りから外す' : 'お気に入りに入れる',
                        onSelect: () => void saveListChange(topic.id, (repo) => repo.setFavorite('topic', topic.id, !topic.favorite)),
                      },
                      { label: 'トピックを削除', onSelect: () => setModal({ kind: 'deleteTopic', topic }), danger: true },
                    ]}
                  />
                </div>
              </div>
              {sources.length > 0 ? (
                <ul className="source-list">
                  {sources.map((s) => (
                    <SourceRow key={s.id} source={s} menu={{ kind: 'topic', topic }} />
                  ))}
                </ul>
              ) : (
                sourcesOfTopic(data, topic.id).length === 0 && (
                  // ソースが0件のトピックの入口（v30 15.5。Figma「関連3-空のトピック-PC／SP」）
                  <p className="topic-empty">
                    <span>ソースはありません</span>
                    <button type="button" className="text-link" onClick={() => setModal({ kind: 'addSource', topicId: topic.id })}>
                      ソースを追加
                    </button>
                    <button type="button" className="text-link" onClick={() => setModal({ kind: 'addExisting', topicId: topic.id })}>
                      既存のソースから追加
                    </button>
                  </p>
                )
              )}
            </section>
          )
        })
      )}

      {/* テーマ画面の「トピックを追加」もテーマのチップの形（v35 18.1）。このテーマを選んだ状態で開く */}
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
        <SourceForm contextThemeId={theme.id} initialTopicId={modal.topicId} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'addExisting' && <AddExistingModal themeId={theme.id} topicId={modal.topicId} onClose={() => setModal(null)} />}
    </main>
  )
}
