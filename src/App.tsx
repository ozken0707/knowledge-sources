import { useMemo } from 'react'
import { DataProvider, useData } from './data/DataContext'
import { createMemoryRepository } from './data/memoryRepository'
import { paths, useRoute } from './lib/router'
import { OrphansPage } from './pages/OrphansPage'
import { ThemePage } from './pages/ThemePage'
import { TopPage } from './pages/TopPage'

function Routes() {
  const route = useRoute()
  const { loadState, reload, notice } = useData()

  if (loadState.kind === 'loading') return <p className="status-message">読み込み中…</p>
  if (loadState.kind === 'error') {
    // 失敗を空表示にしない。理由を出して再試行できるようにする（仕様書 3.1）
    return (
      <div className="status-message error">
        <p>データを読み込めませんでした。</p>
        <p className="detail">{loadState.message}</p>
        <button type="button" onClick={() => void reload()}>
          再試行
        </button>
      </div>
    )
  }

  return (
    <>
      {route.name === 'top' && <TopPage />}
      {route.name === 'theme' && <ThemePage themeId={route.themeId} />}
      {route.name === 'orphans' && <OrphansPage />}
      {route.name === 'notFound' && (
        <main>
          <p className="empty">ページが見つかりません。</p>
          <a href={paths.top}>トップへ</a>
        </main>
      )}
      <div className="notice" role="status" aria-live="polite">
        {notice}
      </div>
    </>
  )
}

export default function App() {
  // TODO: Google ログインと Drive 実装（driveRepository）は、指示書 1〜3 の検証結果を見てから作る。
  // それまでは開発時だけメモリ上の実装で画面を確かめる
  const repository = useMemo(() => (import.meta.env.DEV ? createMemoryRepository() : null), [])

  if (!repository) return <p className="status-message">準備中です。</p>

  return (
    <div className="app">
      <header className="app-header">
        <a href={paths.top} className="app-title">
          知識ソース
        </a>
        <span className="account">開発用（メモリ上のデータ・再読み込みで消えます）</span>
      </header>
      <DataProvider repository={repository}>
        <Routes />
      </DataProvider>
    </div>
  )
}
