// ハッシュ形式のルーティング（仕様書 3.3）。GitHub Pages で直リンク・再読み込みしても 404 にならない
//
// 画面遷移（v22 5.8）: 中身だけ 150ms でフェードする（View Transitions API）。ヘッダーと最初の枠（絞り込み欄・検索窓）は動かさない
// （遷移の間だけ html に .page-transition を付けて、CSS で名前を付けて止める）。横に滑る動きはない。
// 遷移の間も操作は止めない（CSS で ::view-transition に pointer-events: none）。対応していないブラウザでは動きなしで切り替える
import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

export type Route =
  | { name: 'top' }
  | { name: 'theme'; themeId: string }
  | { name: 'orphans' }
  /** 進行中のソース（v30 16.2）。未所属の画面と同じ作り */
  | { name: 'inProgress' }
  /** q: トップの絞り込みの「「〇〇」でソースを検索」から開いたときの検索語（v40） */
  | { name: 'search'; q?: string }
  | { name: 'notFound' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  if (path === '/') return { name: 'top' }
  if (path === '/sources/orphans') return { name: 'orphans' }
  if (path === '/sources/in-progress') return { name: 'inProgress' }
  if (path === '/search') return { name: 'search' }
  const sq = path.match(/^\/search\?q=(.*)$/)
  if (sq) return { name: 'search', q: decodeURIComponent(sq[1]) }
  const m = path.match(/^\/themes\/([^/]+)$/)
  if (m) return { name: 'theme', themeId: decodeURIComponent(m[1]) }
  return { name: 'notFound' }
}

export const paths = {
  top: '#/',
  theme: (id: string) => `#/themes/${encodeURIComponent(id)}`,
  orphans: '#/sources/orphans',
  inProgress: '#/sources/in-progress',
  search: '#/search',
  searchFor: (q: string) => `#/search?q=${encodeURIComponent(q)}`,
}

// 今の画面は1か所で持つ（useRoute を使う場所が複数あっても、遷移の動きは1回だけ）
let current: Route = parseHash(location.hash)
const listeners = new Set<() => void>()

function onHashChange() {
  const update = () => {
    current = parseHash(location.hash)
    listeners.forEach((l) => l())
    window.scrollTo(0, 0)
  }
  if (!document.startViewTransition) {
    update()
    return
  }
  const root = document.documentElement
  root.classList.add('page-transition')
  const transition = document.startViewTransition(() => flushSync(update))
  void transition.finished.finally(() => root.classList.remove('page-transition'))
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('hashchange', onHashChange)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('hashchange', onHashChange)
  }
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => current)
}
