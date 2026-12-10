// 共有からソースを追加する（v30。Muse の仕様書 v9 16.1）。
//
// - Android の Chrome などの「共有」: manifest の share_target が、アプリの入口（/knowledge-sources/）に
//   ?share_title=…&share_text=…&share_url=… を付けて開く（vite.config.ts）。インストールされた PWA のときだけ共有先に出る
// - Mac: ブックマークレットで同じ形の URL を開く（BOOKMARKLET）。iPhone の Safari は対象外
// 受け取った値は sessionStorage に移してから URL から消し（再読み込みで二重に開かないように）、データを読み込めたらフォームを開く

export const SHARE_PARAMS = { title: 'share_title', text: 'share_text', url: 'share_url' } as const

const PENDING_KEY = 'knowledge-sources.pendingShare'

export interface SharedSource {
  title: string
  destination: string
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"'「」（）()]+/i

/**
 * 共有で来た値を、フォームのタイトルと行き先にする（16.1）。純粋関数。
 * - URL は url を使う。url が無く、文章の中にしか無ければ文章から取り出す
 * - タイトルが来ないときは、共有された文章をタイトルに入れる（文章から取り出した URL は除く）
 * - 何も来ていなければ null
 */
export function parseShared(params: URLSearchParams): SharedSource | null {
  const has = Object.values(SHARE_PARAMS).some((k) => params.has(k))
  if (!has) return null
  const title = (params.get(SHARE_PARAMS.title) ?? '').trim()
  const text = (params.get(SHARE_PARAMS.text) ?? '').trim()
  let destination = (params.get(SHARE_PARAMS.url) ?? '').trim()
  let rest = text
  if (!destination) {
    const m = text.match(URL_IN_TEXT)
    if (m) {
      destination = m[0]
      rest = (text.slice(0, m.index) + text.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim()
    }
  } else if (rest === destination) {
    rest = ''
  }
  return { title: title || rest, destination }
}

/** 起動時に一度だけ呼ぶ: URL に共有の値があれば控えて、URL から消す（画面はトップのまま） */
export function captureSharedFromUrl(): void {
  const params = new URLSearchParams(location.search)
  const shared = parseShared(params)
  if (!shared) return
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(shared))
  for (const k of Object.values(SHARE_PARAMS)) params.delete(k)
  const query = params.toString()
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash || '#/'}`)
}

/** 控えた共有の値（無ければ null） */
export function pendingShared(): SharedSource | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY)
    return raw ? (JSON.parse(raw) as SharedSource) : null
  } catch {
    return null
  }
}

export function clearPendingShared(): void {
  sessionStorage.removeItem(PENDING_KEY)
}

/**
 * Mac 向けのブックマークレット（16.1）。開いているページのタイトルと URL を入れて、アプリの追加フォームを新しいタブで開く。
 * appUrl はアプリの入口（例: https://ozken0707.github.io/knowledge-sources/）
 */
export function bookmarklet(appUrl: string): string {
  const q = (k: string, v: string) => `'${k}='+encodeURIComponent(${v})`
  return `javascript:(()=>{window.open('${appUrl}?'+${q(SHARE_PARAMS.title, 'document.title')}+'&'+${q(SHARE_PARAMS.url, 'location.href')},'_blank')})()`
}
