import { useState } from 'react'
import { AddExistingModal } from '../components/AddExistingModal'
import { Menu, MoreMenu } from '../components/Menu'
import { EmptyState } from '../components/EmptyState'
import { FilterField } from '../components/FilterField'
import { Icon, PinMark } from '../components/Icons'
import { Fab } from '../components/Fab'
import { BottomSheet, ConfirmDialog } from '../components/Modal'
import { SourceForm } from '../components/SourceForm'
import { SourceRow } from '../components/SourceRow'
import { ThemeForm } from '../components/ThemeForm'
import { ThemeTitleEditor } from '../components/ThemeTitleEditor'
import { TopicForm } from '../components/TopicForm'
import { useData, useLoadedData } from '../data/DataContext'
import { paths } from '../lib/router'
import { filterThemeTopics } from '../lib/search'
import { sourcesOfTopic, themeCounts } from '../lib/selectors'
import type { Topic } from '../lib/types'
import { themeStyle } from '../lib/themeColors'

type ModalState =
  | { kind: 'addTopic' }
  | { kind: 'editTopic'; topic: Topic }
  | { kind: 'deleteTopic'; topic: Topic }
  | { kind: 'renameTheme' }
  | { kind: 'colorTheme' }
  | { kind: 'deleteTheme' }
  /** スマホの丸い「＋」から開く下のシート（見出し帯の「＋ 追加 ▾」と同じ3項目。v16 5.2・20.3） */
  | { kind: 'addSheet' }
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
  // 見出し帯の数字。ソースは同じものを1件と数え、進行中は 進行中のソースの数
  const themeSourceIds = new Set(allTopics.flatMap(({ sources }) => sources.map((x) => x.id)))
  const counts = {
    ...themeCounts(data, theme.id),
    inProgress: data.sources.filter((x) => themeSourceIds.has(x.id) && x.status === 'using').length,
  }

  return (
    <main className="theme-page has-fab" style={themeStyle(theme.color)}>
      {/* 見出し帯（Figma「試作-テーマ画面」「試作-見出し帯の追加メニュー」。Muse の仕様書 v16 5.2）。
          テーマの淡い色の地に、縦線・題名と「トピック n ソース n 進行中 n」。右に藍の「＋ 追加 ▾」（スマホは右下の丸い「＋」なので出さない） */}
      <header className="theme-band-wrap">
        <div className="theme-band">
          <div className="theme-band-main">
            <div className="theme-head">
              {modal?.kind === 'renameTheme' ? (
                <ThemeTitleEditor theme={theme} onDone={() => setModal(null)} />
              ) : (
                <h1 className="theme-title">
                  {theme.name}
                  {theme.favorite && <PinMark size={16} />}
                </h1>
              )}
              {/* テーマの「⋮」は直す・消すだけ（案A。Muse の仕様書 v16 20.3）。トップのテーマのメニューと同じ並び */}
              <MoreMenu
                label={`「${theme.name}」のメニュー`}
                items={[
                  { label: '名前変更', icon: <Icon name="menuEdit16" size={16} />, onSelect: () => setModal({ kind: 'renameTheme' }) },
                  { label: '色の変更', icon: <Icon name="menuPalette" size={16} />, onSelect: () => setModal({ kind: 'colorTheme' }) },
                  {
                    label: theme.favorite ? 'ピン留めを外す' : 'ピン留めする',
                    icon: <Icon name="menuPin" size={15} />,
                    onSelect: () => void saveListChange(theme.id, (repo) => repo.setFavorite('theme', theme.id, !theme.favorite)),
                  },
                  {
                    label: 'テーマを削除',
                    icon: <Icon name="menuDelete16" size={16} />,
                    onSelect: () => setModal({ kind: 'deleteTheme' }),
                    danger: true,
                    separatorBefore: true,
                  },
                ]}
              />
            </div>
            {modal?.kind !== 'renameTheme' && (
            <p className="theme-counts">
              <span>
                トピック<span className="num">{counts.topics}</span>
              </span>
              <span>
                ソース<span className="num">{counts.sources}</span>
              </span>
              {/* 進行中が0件のときは出さない（Figma「試作-トピックが無いテーマ」） */}
              {counts.inProgress > 0 && (
                <span className="in-progress">
                  進行中<span className="num">{counts.inProgress}</span>
                </span>
              )}
            </p>
            )}
          </div>
          <Menu
            trigger={
              <>
                <Icon name="plusWhite" size={16} />
                追加
                <Icon name="chevronDownWhite" size={12} />
              </>
            }
            triggerLabel="追加"
            triggerClassName="accent-button add-menu-button"
            listClassName="add-menu"
            items={[
              { label: 'ソースを追加', icon: <Icon name="plus" size={15} />, onSelect: () => setModal({ kind: 'addSource' }) },
              // トピックが0件のテーマでは押せない（v30 15.1）
              {
                label: '既存のソースから追加',
                icon: <Icon name="layers" size={15} />,
                onSelect: () => setModal({ kind: 'addExisting' }),
                disabled: allTopics.length === 0,
              },
              { label: 'トピックを追加', icon: <Icon name="plus" size={15} />, onSelect: requestTopic, separatorBefore: true },
            ]}
          />
        </div>
        {/* 絞り込み欄: PC は帯の下 18px、スマホは帯の中（Figma「試作-スマホのテーマ画面」）。トピックが無いときは出さない */}
        {allTopics.length > 0 && (
          <FilterField
            className="theme-filter"
            value={filterText}
            onChange={(text) => setFilter({ themeId, text })}
            label="トピック・ソース名で絞り込む"
          />
        )}
      </header>

      {allTopics.length === 0 ? (
        // 右上のメニューへの案内はせず、中央にボタンを置く（見落としやすいため。v16 5.2、2026-12-17 本人決定）
        <EmptyState
          variant="theme"
          icon={<Icon name="layers24" size={24} />}
          title="トピックがまだありません"
          actions={
            <button type="button" className="accent-button" onClick={requestTopic}>
              <Icon name="plusWhite" size={16} />
              トピックを追加
            </button>
          }
        >
          トピックを1つ作ると、その中にソースを入れられます。
        </EmptyState>
      ) : topics.length === 0 ? (
        <p className="empty filter-no-match">見つかりませんでした</p>
      ) : (
        topics.map(({ topic, sources }) => {
          // 件数は表示中のソースの数（絞り込み中は絞り込みに合わせる。空なら総数と同じ。v14 11.3、2026-12-04 本人決定）
          const total = sources.length
          return (
            <section key={topic.id} className={`topic-section${isPending(topic.id) ? ' is-pending' : ''}`}>
              <div className="topic-head" ref={rowRef(topic.id)}>
                {/* ピン留めは名前のすぐ右にピン（14px。v16 17章） */}
                <h2 className="topic-title">
                  {topic.name}
                  {topic.favorite && <PinMark size={14} />}
                </h2>
                {/* 件数は数字だけ（Figma のトピック見出し「確率・統計 2」） */}
                <span className="count" aria-label={`${total}件`}>{total}</span>
                {/*
                  件数から 8px に「＋」（PC 24px・スマホ 22px、押せる範囲は 44px 四方。Muse の仕様書 v18 21.5）。
                  押すと「＋」のすぐ下に小さなメニュー（「ソースを追加」「既存のソースから追加」、区切り線なし。見出し帯の「＋ 追加 ▾」と同じ部品。
                  スマホも同じ小さなメニュー。どちらもこのトピックを選んだ状態で開く。v19 22.2）
                */}
                <Menu
                  trigger={<Icon name="plus" size={14} />}
                  triggerLabel={`「${topic.name}」に追加`}
                  triggerClassName="topic-plus"
                  listClassName="add-menu"
                  align="left"
                  items={[
                    { label: 'ソースを追加', icon: <Icon name="plus" size={15} />, onSelect: () => setModal({ kind: 'addSource', topicId: topic.id }) },
                    {
                      label: '既存のソースから追加',
                      icon: <Icon name="layers" size={15} />,
                      onSelect: () => setModal({ kind: 'addExisting', topicId: topic.id }),
                    },
                  ]}
                />
                {/* 右端は「⋮」だけ（直す・ピン留め・消す） */}
                <div className="topic-head-actions">
                  <MoreMenu
                    label={`「${topic.name}」のメニュー`}
                    items={[
                      { label: '名前変更', icon: <Icon name="menuEdit" size={15} />, onSelect: () => setModal({ kind: 'editTopic', topic }) },
                      // ピン留めは「名前変更」の次、削除の前。その場で保存し、確認も知らせも出さない（v33 追補7、v16 17章でピン留めに）
                      {
                        label: topic.favorite ? 'ピン留めを外す' : 'ピン留めする',
                        icon: <Icon name="menuPin" size={15} />,
                        onSelect: () => void saveListChange(topic.id, (repo) => repo.setFavorite('topic', topic.id, !topic.favorite)),
                      },
                      {
                        label: 'トピックを削除',
                        icon: <Icon name="menuDelete" size={15} />,
                        onSelect: () => setModal({ kind: 'deleteTopic', topic }),
                        danger: true,
                        separatorBefore: true,
                      },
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

      <Fab label="追加" onClick={() => setModal({ kind: 'addSheet' })} />
      {modal?.kind === 'addSheet' && (
        <BottomSheet label="追加" onClose={() => setModal(null)}>
          <button type="button" className="sheet-item" onClick={() => setModal({ kind: 'addSource' })}>
            <Icon name="plus" size={20} />
            ソースを追加
          </button>
          <button
            type="button"
            className="sheet-item"
            onClick={() => setModal({ kind: 'addExisting' })}
            disabled={allTopics.length === 0}
          >
            <Icon name="layers" size={20} />
            既存のソースから追加
          </button>
          <hr className="sheet-separator" />
          <button type="button" className="sheet-item" onClick={requestTopic}>
            <Icon name="plus" size={20} />
            トピックを追加
          </button>
        </BottomSheet>
      )}
      {modal?.kind === 'colorTheme' && <ThemeForm mode="color" theme={theme} onClose={() => setModal(null)} />}
      {modal?.kind === 'deleteTheme' && (
        <ConfirmDialog
          title="テーマを削除しますか"
          message={
            <p>
              「{theme.name}」を削除します。トピック（{counts.topics}件）も消えますが、ソース自体は残り、所属だけが外れます。
            </p>
          }
          confirmLabel="削除"
          note="削除した直後の5秒間は「元に戻す」で戻せます。"
          onConfirm={async () => {
            await remove({ kind: 'theme', id: theme.id })
            // 開いていたテーマが無くなるので、トップへ戻る（「元に戻す」の通知はトップで出る）
            location.hash = paths.top
          }}
          onClose={() => setModal(null)}
        />
      )}
      {/* テーマ画面の「トピックを追加」もテーマのチップの形（v35 18.1）。このテーマを選んだ状態で開く */}
      {modal?.kind === 'addTopic' && <TopicForm defaultThemeId={theme.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'editTopic' && <TopicForm topic={modal.topic} onClose={() => setModal(null)} />}
      {modal?.kind === 'deleteTopic' && (
        <ConfirmDialog
          title="トピックを削除しますか"
          message={<p>「{modal.topic.name}」を削除します。ソース自体は残り、このトピックへの所属だけが外れます。</p>}
          confirmLabel="削除"
          note="削除した直後の5秒間は「元に戻す」で戻せます。"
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
