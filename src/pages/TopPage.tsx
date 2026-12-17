import { useRef, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { FilterField } from '../components/FilterField'
import { Icon, PinMark } from '../components/Icons'
import { ImportData, type ImportDataHandle } from '../components/ImportData'
import { MoreMenu, PlusIcon } from '../components/Menu'
import { ConfirmDialog } from '../components/Modal'
import { ThemeForm } from '../components/ThemeForm'
import { useData, useLoadedData } from '../data/DataContext'
import { paths } from '../lib/router'
import { filterThemes } from '../lib/search'
import { orphanSources, sortedThemes, themeCounts } from '../lib/selectors'
import { inProgressSources } from '../lib/sourceViews'
import { STATUS_COLORS } from '../lib/types'
import type { Theme } from '../lib/types'

type ModalState =
  | { kind: 'add' }
  | { kind: 'rename'; theme: Theme }
  | { kind: 'color'; theme: Theme }
  | { kind: 'delete'; theme: Theme }
  | null

/**
 * トップ画面（仕様書 v8 5.1。画面案 D-トップ／D-トップ-SP／D-トップ-空）。
 * テーマの一覧だけ（お気に入りが先、その中と残りはそれぞれ辞書順。v33 追補7）。見出しは置かない。テーマ名の左に色の縦線。右上の「＋」でテーマを追加
 */
export function TopPage() {
  const data = useLoadedData()
  const { remove, isPending, rowRef, saveListChange } = useData()
  const [modal, setModal] = useState<ModalState>(null)
  const importer = useRef<ImportDataHandle>(null)
  // 絞り込み欄はテーマ名だけに当てる（11.3）
  const [filter, setFilter] = useState('')
  const allThemes = sortedThemes(data)
  const themes = filterThemes(allThemes, filter)
  const orphans = orphanSources(data)
  const inProgress = inProgressSources(data).length

  return (
    <main className="top-page">
      {allThemes.length > 0 && <FilterField value={filter} onChange={setFilter} label="テーマ名で絞り込む" />}
      {/* 絞り込み欄のすぐ下に1行のリンクだけ。0件なら出さない（v30。Muse の仕様書 v9 16.2。Figma「全体2-In Progressへのリンク-トップ」） */}
      {inProgress > 0 && (
        <a className="progress-link" href={paths.inProgress}>
          <span className="status-dot" style={{ color: STATUS_COLORS.using }} aria-hidden="true" />
          In Progress のソース（{inProgress}件）
          <span className="progress-link-caret" aria-hidden="true">
            ›
          </span>
        </a>
      )}
      <div className="plus-row">
        <button type="button" className="plus-button" aria-label="テーマを追加" onClick={() => setModal({ kind: 'add' })}>
          <PlusIcon />
        </button>
      </div>

      {allThemes.length === 0 ? (
        // 中央に藍の「テーマを追加」と「JSONを取り込む」（v16 5.1。Figma「試作-テーマが空のトップ」）
        <EmptyState
          variant="top"
          icon={<Icon name="layers30" size={30} />}
          title="テーマがまだありません"
          actions={
            <>
              <button type="button" className="accent-button" onClick={() => setModal({ kind: 'add' })}>
                <Icon name="plusWhite" size={16} />
                テーマを追加
              </button>
              <button type="button" className="ghost-button" onClick={() => importer.current?.open()}>
                <Icon name="upload" size={16} />
                JSONを取り込む
              </button>
            </>
          }
        >
          テーマは「機械学習・深層学習」や「語学」のような大きな分類です。最初の1つを作ると、その中にトピックとソースを入れられます。
        </EmptyState>
      ) : themes.length === 0 ? (
        <p className="empty filter-no-match">見つかりませんでした</p>
      ) : (
        <ul className="theme-list">
          {themes.map((theme) => {
            const c = themeCounts(data, theme.id)
            return (
              <li key={theme.id} className={`theme-row${isPending(theme.id) ? ' is-pending' : ''}`} ref={rowRef(theme.id)}>
                <a className="theme-link" href={paths.theme(theme.id)} style={{ ['--bar-color' as string]: theme.color }}>
                  {/* お気に入りは名前のすぐ右に★（16px。v33 追補7） */}
                  <span className="theme-name">
                    {theme.name}
                    {theme.favorite && <PinMark size={16} />}
                  </span>
                  {/* PC は1行、スマホは2行（区切りの「・」はスマホでは出さない。v21） */}
                  <span className="counts">
                    <span>トピック {c.topics}件</span>
                    <span className="counts-sep"> ・ </span>
                    <span>ソース {c.sources}件</span>
                  </span>
                </a>
                <MoreMenu
                  label={`「${theme.name}」のメニュー`}
                  items={[
                    { label: '名前変更', onSelect: () => setModal({ kind: 'rename', theme }) },
                    { label: '色の変更', onSelect: () => setModal({ kind: 'color', theme }) },
                    // お気に入りは「名前変更／色の変更」の次、削除の前。その場で保存し、確認も知らせも出さない（v33 追補7）
                    {
                      label: theme.favorite ? 'ピン留めを外す' : 'ピン留めする',
                      onSelect: () => void saveListChange(theme.id, (repo) => repo.setFavorite('theme', theme.id, !theme.favorite)),
                    },
                    // 削除には目的語を付ける（v30 15.2）
                    { label: 'テーマを削除', onSelect: () => setModal({ kind: 'delete', theme }), danger: true },
                  ]}
                />
              </li>
            )
          })}
        </ul>
      )}

      {orphans.length > 0 && (
        <a className="orphan-link" href={paths.orphans}>
          未所属のソース（{orphans.length}件）
        </a>
      )}

      <ImportData ref={importer} />
      {modal?.kind === 'add' && <ThemeForm mode="add" onClose={() => setModal(null)} />}
      {modal?.kind === 'rename' && <ThemeForm mode="rename" theme={modal.theme} onClose={() => setModal(null)} />}
      {modal?.kind === 'color' && <ThemeForm mode="color" theme={modal.theme} onClose={() => setModal(null)} />}
      {modal?.kind === 'delete' && (
        <ConfirmDialog
          title="テーマを削除しますか"
          message={
            <p>
              「{modal.theme.name}」を削除します。トピック（{themeCounts(data, modal.theme.id).topics}
              件）も消えますが、ソース自体は残り、所属だけが外れます。
            </p>
          }
          confirmLabel="削除"
          onConfirm={async () => void remove({ kind: 'theme', id: modal.theme.id })}
          onClose={() => setModal(null)}
        />
      )}
    </main>
  )
}
