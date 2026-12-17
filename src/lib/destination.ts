// 行き先の扱い（仕様書 v14 5.2「行き先のタップ動作」・5.3「種類の推定」）。純粋関数
import type { SourceKind } from './types'

/** Mac のパスを開くショートカットの名前（利用者が1回だけ作る。アプリ側では作らない） */
export const OPEN_FILE_SHORTCUT = 'ファイルを開く'

export type DestinationAction =
  /** http(s) の URL。新しいタブで開く */
  | { kind: 'url'; href: string }
  /** 決まったアプリのリンク（obsidian:// など。OPENABLE_APP_SCHEMES）。そのまま開く */
  | { kind: 'app'; href: string }
  /** Mac のパス。Mac ではショートカット経由で開く */
  | { kind: 'macPath'; href: string }
  /** それ以外（本の置き場所など）、または Mac 以外の端末でのパス。文字列をコピーする */
  | { kind: 'copy' }

const HTTP = /^https?:\/\//i
/** `://` を含むカスタムスキーム（http(s) 以外）。スキームは英字で始まり英数字と + - . だけ。窓口名の初期値に使うだけで、開いてよいかの判定には使わない */
const APP_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
/**
 * 開いてよいアプリのスキーム（急ぎ4点 3。許可リスト）。これ以外の `xxx://`（javascript:// や data: など）は開かず、コピーにする。
 * shortcuts:// は Mac のパスを開くショートカット（アプリ自身が作る）。足すときは仕様書に書いてから
 */
export const OPENABLE_APP_SCHEMES = ['obsidian', 'notion', 'shortcuts'] as const
const OPENABLE_APP = new RegExp(`^(?:${OPENABLE_APP_SCHEMES.join('|')}):\\/\\/`, 'i')

export function shortcutUrl(path: string): string {
  // Apple の書き方（input=text のとき、text の値がショートカットの入力になる）。2026-12-04 本人決定
  return `shortcuts://run-shortcut?name=${encodeURIComponent(OPEN_FILE_SHORTCUT)}&input=text&text=${encodeURIComponent(path)}`
}

export function destinationAction(destination: string, onMac: boolean): DestinationAction {
  const d = destination.trim()
  if (HTTP.test(d)) return { kind: 'url', href: d }
  if (OPENABLE_APP.test(d)) return { kind: 'app', href: d }
  if (d.startsWith('/') && onMac) return { kind: 'macPath', href: shortcutUrl(d) }
  return { kind: 'copy' }
}

/** Mac（iPad の「デスクトップ用サイト」は Mac と名乗るため、タッチ点の数で除く） */
export function isMacDevice(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
  return /Macintosh|Mac OS X/.test(nav.userAgent) && !(nav.maxTouchPoints > 1)
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}
const hostIs = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/**
 * 行き先から種類を推定する（追加フォームの初期選択。利用者が変えられる）。
 * YouTube → 動画／Notion → Notion／obsidian:// → Obsidian／.pdf で終わる URL → PDF／
 * Google Drive のフォルダ URL → フォルダ／その他の URL → サイト／拡張子の無いパス → フォルダ／それ以外 → その他
 */
export function inferKind(destination: string): SourceKind | null {
  const d = destination.trim()
  if (!d) return null
  if (/^obsidian:\/\//i.test(d)) return 'obsidian'
  if (HTTP.test(d)) {
    const host = hostOf(d)
    if (hostIs(host, 'youtube.com') || hostIs(host, 'youtu.be')) return 'video'
    if (hostIs(host, 'notion.so') || hostIs(host, 'notion.site')) return 'notion'
    let path = ''
    try {
      path = new URL(d).pathname
    } catch {
      path = d
    }
    if (/\.pdf$/i.test(path)) return 'pdf'
    if (hostIs(host, 'drive.google.com') && /\/folders\//.test(path)) return 'folder'
    return 'site'
  }
  if (d.startsWith('/')) {
    const last = d.replace(/\/+$/, '').split('/').pop() ?? ''
    if (!/\.[^./]+$/.test(last)) return 'folder'
  }
  return 'other'
}

/** Google Drive から選んだもの（Picker）の種類。形式（MIME タイプ）で決め、無ければ URL から推定する */
export function kindOfDriveItem(mimeType: string, url: string): SourceKind {
  if (mimeType === 'application/vnd.google-apps.folder') return 'folder'
  if (mimeType === 'application/pdf') return 'pdf'
  if (mimeType.startsWith('video/')) return 'video'
  return inferKind(url) ?? 'site'
}

/** 窓口名の初期値で、行き先の文字列をそのまま使うときの上限（これより長ければ省略記号「…」で切る） */
export const ENTRANCE_NAME_MAX = 30

/**
 * 窓口名の初期値を行き先から作る（仕様書 v25 13.2）。
 * drive.google.com → Drive／notion.so・notion:// → Notion／youtube.com → YouTube／obsidian:// → Obsidian／
 * その他の URL → ドメイン名（先頭の www. は外す）／Mac のパス → 最後のフォルダ名・ファイル名／
 * それ以外の文字列 → その文字列そのもの（長ければ省略記号）
 */
export function defaultEntranceName(destination: string): string {
  const d = destination.trim()
  if (!d) return ''
  if (/^obsidian:\/\//i.test(d)) return 'Obsidian'
  if (/^notion:\/\//i.test(d)) return 'Notion'
  if (HTTP.test(d) || APP_SCHEME.test(d)) {
    const host = hostOf(d)
    if (hostIs(host, 'drive.google.com')) return 'Drive'
    if (hostIs(host, 'notion.so')) return 'Notion'
    if (hostIs(host, 'youtube.com')) return 'YouTube'
    if (host) return host.replace(/^www\./, '')
  }
  if (d.startsWith('/')) {
    const last = d.replace(/\/+$/, '').split('/').pop()
    if (last) return last
  }
  const chars = [...d]
  return chars.length > ENTRANCE_NAME_MAX ? `${chars.slice(0, ENTRANCE_NAME_MAX - 1).join('')}…` : d
}
