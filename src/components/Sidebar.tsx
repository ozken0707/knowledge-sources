import { useState } from 'react'
import { useData } from '../data/DataContext'
import { paths, type Route } from '../lib/router'
import { orphanSources, sortedThemes, themeCounts } from '../lib/selectors'
import { Icon, PinMark } from './Icons'
import { ThemeForm } from './ThemeForm'

/**
 * 左のテーマ一覧（Figma 画面案 E「試作-テーマ画面」の左、「試作-スマホのドロワー」。v39）。
 * - variant 'sidebar': PC 幅（768px 以上）。上部バーの下に置く。右上の「«」で閉じる（上部バーの ☰ で開く）
 * - variant 'drawer': スマホ幅（768px 未満）。☰ から開くドロワー。行を押したら閉じる。右上の「×」で閉じる
 * 見出し「テーマ」→ テーマ（色の四角・名前・ピン・ソース数）→ 未所属（ある場合）→「＋ テーマを追加」。
 * 「トップ」の行とアプリのアイコンは置かない（Muse の仕様書 v16 v10 の変更点）。データを読み込めていない間は、一覧と追加ボタンを出さない
 */
export function Sidebar({
  variant,
  route,
  onClose,
  motion,
}: {
  /** PC のサイドバーの開け閉めの動き（v18 21.3）。in＝左から出す、out＝逆に戻す。開いたまま画面を移るときは付けない */
  motion?: 'in' | 'out' | null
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
  const orphans = ready ? orphanSources(data).length : 0

  return (
    <aside className={drawer ? 'sidebar drawer' : motion ? `sidebar motion-${motion}` : 'sidebar'} id={drawer ? 'drawer' : undefined} aria-label={drawer ? 'メニュー' : 'サイドバー'}>
      <div className="sidebar-head">
        <span className="sidebar-heading">テーマ</span>
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={drawer ? 'メニューを閉じる' : 'サイドバーを閉じる'}
          title={drawer ? 'メニューを閉じる' : 'サイドバーを閉じる'}
          onClick={onClose}
        >
          {drawer ? <Icon name="close20" size={20} /> : <Icon name="collapse" size={16} />}
        </button>
      </div>
      {ready && (
        <nav aria-label="テーマ">
          {/* テーマが1件も無いときの一言（Figma「試作-テーマが空のトップ」） */}
          {data.themes.length === 0 && <p className="sidebar-empty">テーマはまだありません</p>}
          <ul className="sidebar-themes">
            {sortedThemes(data).map((theme) => {
              const current = theme.id === currentThemeId
              return (
                <li key={theme.id}>
                  <a
                    className={`sidebar-theme${current ? ' current' : ''}`}
                    href={paths.theme(theme.id)}
                    aria-current={current ? 'page' : undefined}
                    onClick={onNavigate}
                  >
                    <span className="sidebar-dot" style={{ background: theme.color }} aria-hidden="true" />
                    <span className="sidebar-theme-name">
                      {theme.name}
                      {/* ピンは名前のすぐ右（12px・間 6px。17章） */}
                      {theme.favorite && <PinMark size={12} />}
                    </span>
                    <span className="sidebar-count">{themeCounts(data, theme.id).sources}</span>
                  </a>
                </li>
              )
            })}
          </ul>
          {orphans > 0 && (
            <a
              className={`sidebar-theme sidebar-orphans${route.name === 'orphans' ? ' current' : ''}`}
              href={paths.orphans}
              aria-current={route.name === 'orphans' ? 'page' : undefined}
              onClick={onNavigate}
            >
              <Icon name={drawer ? 'inbox15' : 'inbox'} size={drawer ? 15 : 14} className="sidebar-inbox" />
              <span className="sidebar-theme-name">未所属</span>
              <span className="sidebar-count">{orphans}</span>
            </a>
          )}
        </nav>
      )}
      {ready && (
        <>
          <button type="button" className="sidebar-add" onClick={() => setAdding(true)}>
            <Icon name="plusAccent" size={16} />
            テーマを追加
          </button>
          {adding && <ThemeForm mode="add" onClose={() => setAdding(false)} />}
        </>
      )}
    </aside>
  )
}
