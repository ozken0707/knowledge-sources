import { useState } from 'react'
import { ConfirmDialog } from '../components/Modal'
import { ThemeForm } from '../components/ThemeForm'
import { useData, useLoadedData } from '../data/DataContext'
import { paths } from '../lib/router'
import { orphanSources, sortedThemes, themeCounts } from '../lib/selectors'
import type { Theme } from '../lib/types'

type ModalState = { kind: 'add' } | { kind: 'rename'; theme: Theme } | { kind: 'delete'; theme: Theme } | null

/** トップ画面（仕様書 5.1）: 大テーマの一覧だけ。各行はテーマ名とトピック数・ソース数 */
export function TopPage() {
  const data = useLoadedData()
  const { save } = useData()
  const [modal, setModal] = useState<ModalState>(null)
  const themes = sortedThemes(data)
  const orphans = orphanSources(data)

  return (
    <main>
      <div className="page-head">
        <h1>知識の地図</h1>
        <button type="button" className="primary" onClick={() => setModal({ kind: 'add' })}>
          テーマを追加
        </button>
      </div>

      {themes.length === 0 ? (
        <p className="empty">テーマがまだありません。</p>
      ) : (
        <ul className="theme-list">
          {themes.map((theme) => {
            const c = themeCounts(data, theme.id)
            return (
              <li key={theme.id} className="theme-row">
                <a className="theme-link" href={paths.theme(theme.id)}>
                  <span className="theme-name">{theme.name}</span>
                  <span className="counts">
                    トピック {c.topics}・ソース {c.sources}
                  </span>
                </a>
                <div className="row-actions">
                  <button type="button" className="small" onClick={() => setModal({ kind: 'rename', theme })}>
                    名前変更
                  </button>
                  <button type="button" className="small" onClick={() => setModal({ kind: 'delete', theme })}>
                    削除
                  </button>
                </div>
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

      {modal?.kind === 'add' && <ThemeForm onClose={() => setModal(null)} />}
      {modal?.kind === 'rename' && <ThemeForm theme={modal.theme} onClose={() => setModal(null)} />}
      {modal?.kind === 'delete' && (
        <ConfirmDialog
          title="テーマを削除"
          message={
            <p>
              テーマ「{modal.theme.name}」を削除します。このテーマのトピック（{themeCounts(data, modal.theme.id).topics}
              件）も消えます。ソースは消えず、所属だけが外れます。
            </p>
          }
          confirmLabel="削除する"
          onConfirm={() => save((repo) => repo.deleteTheme(modal.theme.id))}
          onClose={() => setModal(null)}
        />
      )}
    </main>
  )
}
