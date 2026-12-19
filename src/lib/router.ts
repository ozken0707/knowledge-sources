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

/*
 * トップのカード → テーマ画面の動き（Muse の仕様書 v18 21.8）。
 * 行き: 押したカードの地と名前が見出し帯へ 300ms で広がり、トップの中身は 200ms で消え、帯の下の中身は 10px 下から 220ms で出る。
 * 戻り（そのテーマ画面からトップへ。ブラウザの戻る・サイドバーやアプリ名）: 逆向きに 280ms。トップは押す前のスクロール位置に戻す。
 * カードと帯に同じ view-transition-name を付けて、ブラウザに位置と大きさをつながせる（名前は遷移の間だけ JS で付ける）。
 * そのほかの切り替えは今までの 150ms のフェード。「視差効果を減らす」と View Transitions 非対応のブラウザでは動きなし
 */
let cardThemeId: string | null = null
let topScrollY: number | null = null

/** トップのカードを押したときに呼ぶ（次の遷移をカードからの動きにする） */
export function markCardTransition(themeId: string) {
  cardThemeId = themeId
  topScrollY = window.scrollY
}

function cardOf(themeId: string) {
  return [...document.querySelectorAll<HTMLElement>('.top-page .theme-card')].find((el) => el.dataset.themeId === themeId) ?? null
}
/** カード（または帯）と名前に遷移の名前を付ける。null で外す */
function nameCard(card: HTMLElement | null, on: boolean) {
  if (!card) return
  card.style.viewTransitionName = on ? 'theme-band' : ''
  const name = card.querySelector<HTMLElement>('.theme-name')
  if (name) name.style.viewTransitionName = on ? 'theme-band-title' : ''
}
function nameBand(on: boolean) {
  // 帯の地は PC では .theme-band（絞り込み欄は帯の下の白）、スマホでは絞り込み欄まで含む .theme-band-wrap
  const phone = window.matchMedia('(max-width: 767px)').matches
  const band = document.querySelector<HTMLElement>(phone ? '.theme-page .theme-band-wrap' : '.theme-page .theme-band')
  if (band) band.style.viewTransitionName = on ? 'theme-band' : ''
  const title = document.querySelector<HTMLElement>('.theme-page .theme-band .theme-title')
  if (title) title.style.viewTransitionName = on ? 'theme-band-title' : ''
}

function onHashChange() {
  const prev = current
  const next = parseHash(location.hash)
  const forward = prev.name === 'top' && next.name === 'theme' && cardThemeId === next.themeId
  const back = prev.name === 'theme' && next.name === 'top'
  const backThemeId = back ? prev.themeId : null
  const restoreY = back ? topScrollY : null
  cardThemeId = null
  if (!back && prev.name === 'top') topScrollY = forward ? topScrollY : null
  if (back || prev.name === 'theme') topScrollY = null

  const update = () => {
    current = next
    listeners.forEach((l) => l())
    // トップへ戻るときは、カードを押す前のスクロール位置に戻す（v18 21.8）
    window.scrollTo(0, restoreY ?? 0)
  }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || ((forward || back) && reduce)) {
    update()
    return
  }
  const root = document.documentElement
  if (forward || back) {
    const cls = forward ? 'card-transition' : 'card-transition-back'
    root.classList.add(cls)
    let card: HTMLElement | null = null
    if (forward) nameCard((card = cardOf(next.themeId)), true)
    else nameBand(true)
    const transition = document.startViewTransition(() => {
      if (forward) nameCard(card, false)
      else nameBand(false)
      flushSync(update)
      if (forward) nameBand(true)
      else nameCard((card = cardOf(backThemeId!)), true)
    })
    void transition.finished.finally(() => {
      root.classList.remove(cls)
      nameBand(false)
      nameCard(card, false)
    })
    return
  }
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
