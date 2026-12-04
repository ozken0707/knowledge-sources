// ハッシュ形式のルーティング（仕様書 3.3）。GitHub Pages で直リンク・再読み込みしても 404 にならない
import { useEffect, useState } from 'react'

export type Route =
  | { name: 'top' }
  | { name: 'theme'; themeId: string }
  | { name: 'orphans' }
  | { name: 'search' }
  | { name: 'notFound' }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  if (path === '/') return { name: 'top' }
  if (path === '/sources/orphans') return { name: 'orphans' }
  if (path === '/search') return { name: 'search' }
  const m = path.match(/^\/themes\/([^/]+)$/)
  if (m) return { name: 'theme', themeId: decodeURIComponent(m[1]) }
  return { name: 'notFound' }
}

export const paths = {
  top: '#/',
  theme: (id: string) => `#/themes/${encodeURIComponent(id)}`,
  orphans: '#/sources/orphans',
  search: '#/search',
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
