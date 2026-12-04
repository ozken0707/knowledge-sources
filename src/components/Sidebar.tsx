import { useState } from 'react'
import { useData } from '../data/DataContext'
import { paths, type Route } from '../lib/router'
import { sortedThemes } from '../lib/selectors'
import { ThemeForm } from './ThemeForm'

/**
 * 左のサイドバー（仕様書 v9 5.5。画面案 D-サイドバー）。PC 幅だけ出す（スマホ幅は CSS で隠す）。
 * アプリ名と閉じるボタン、テーマの一覧（辞書順）、一番下に「＋ テーマを追加」。
 * データを読み込めていない間は、一覧と追加ボタンを出さない
 */
export function Sidebar({ appName, route, onClose }: { appName: string; route: Route; onClose: () => void }) {
  const { data, loadState } = useData()
  const [adding, setAdding] = useState(false)
  const ready = loadState.kind === 'ready' && data !== null
  const currentThemeId = route.name === 'theme' ? route.themeId : null

  return (
    <aside className="sidebar" aria-label="サイドバー">
      <div className="sidebar-head">
        <span className="sidebar-title">{appName}</span>
        <button type="button" className="sidebar-toggle" aria-label="サイドバーを閉じる" title="サイドバーを閉じる" onClick={onClose}>
          «
        </button>
      </div>
      {ready && (
        <>
          <nav aria-label="テーマ">
            <ul className="sidebar-themes">
              {sortedThemes(data).map((theme) => {
                const current = theme.id === currentThemeId
                return (
                  <li key={theme.id}>
                    <a
                      className={`sidebar-theme${current ? ' current' : ''}`}
                      href={paths.theme(theme.id)}
                      aria-current={current ? 'page' : undefined}
                    >
                      <span className="sidebar-bar" style={{ background: theme.color }} aria-hidden="true" />
                      <span className="sidebar-theme-name">{theme.name}</span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </nav>
          <button type="button" className="sidebar-add" onClick={() => setAdding(true)}>
            ＋ テーマを追加
          </button>
          {adding && <ThemeForm mode="add" onClose={() => setAdding(false)} />}
        </>
      )}
    </aside>
  )
}
