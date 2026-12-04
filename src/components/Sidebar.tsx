import { useState } from 'react'
import { useData } from '../data/DataContext'
import { APP_ICON } from '../lib/appIcon'
import { paths, type Route } from '../lib/router'
import { sortedThemes } from '../lib/selectors'
import { ThemeForm } from './ThemeForm'

/**
 * 左のサイドバー（仕様書 v11 5.5。画面案 D-サイドバー）。
 * - variant 'sidebar': PC 幅（768px 以上）。右上の「«」で閉じる
 * - variant 'drawer': スマホ幅（768px 未満）。☰ から開くドロワー。一番上に「トップ」の行。行を押したら閉じる
 * 左上にアプリのアイコンだけを出す（名前は出さない。v16 5.5）。データを読み込めていない間は、一覧と追加ボタンを出さない
 */
export function Sidebar({
  variant,
  route,
  onClose,
}: {
  variant: 'sidebar' | 'drawer'
  route: Route
  onClose: () => void
}) {
  const { data, loadState } = useData()
  const [adding, setAdding] = useState(false)
  const ready = loadState.kind === 'ready' && data !== null
  const currentThemeId = route.name === 'theme' ? route.themeId : null
  const drawer = variant === 'drawer'
  // ドロワーは移動したら閉じる（同じ画面の行を押したときも閉じる）
  const onNavigate = drawer ? onClose : undefined

  return (
    <aside className={drawer ? 'sidebar drawer' : 'sidebar'} id={drawer ? 'drawer' : undefined} aria-label={drawer ? 'メニュー' : 'サイドバー'}>
      <div className="sidebar-head">
        <img className="sidebar-icon" src={APP_ICON} width={26} height={26} alt="" />
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={drawer ? 'メニューを閉じる' : 'サイドバーを閉じる'}
          title={drawer ? 'メニューを閉じる' : 'サイドバーを閉じる'}
          onClick={onClose}
        >
          «
        </button>
      </div>
      <nav aria-label="テーマ">
        <ul className="sidebar-themes">
          {drawer && (
            <li>
              <a
                className={`sidebar-theme sidebar-top${route.name === 'top' ? ' current' : ''}`}
                href={paths.top}
                aria-current={route.name === 'top' ? 'page' : undefined}
                onClick={onNavigate}
              >
                <span className="sidebar-theme-name">トップ</span>
              </a>
            </li>
          )}
          {ready &&
            sortedThemes(data).map((theme) => {
              const current = theme.id === currentThemeId
              return (
                <li key={theme.id}>
                  <a
                    className={`sidebar-theme${current ? ' current' : ''}`}
                    href={paths.theme(theme.id)}
                    aria-current={current ? 'page' : undefined}
                    onClick={onNavigate}
                  >
                    <span className="sidebar-bar" style={{ background: theme.color }} aria-hidden="true" />
                    <span className="sidebar-theme-name">{theme.name}</span>
                  </a>
                </li>
              )
            })}
        </ul>
      </nav>
      {ready && (
        <>
          <button type="button" className="sidebar-add" onClick={() => setAdding(true)}>
            ＋ テーマを追加
          </button>
          {adding && <ThemeForm mode="add" onClose={() => setAdding(false)} />}
        </>
      )}
    </aside>
  )
}
