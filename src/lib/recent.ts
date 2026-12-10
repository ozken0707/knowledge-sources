// 最近開いたソース（v30。Muse の仕様書 v9 16.3）。
// この端末のブラウザの保存領域（localStorage）に、ソースの id と開いた日時だけを置く。Drive のデータには保存しない
// （開くたびの保存と、ほかの端末との競合を避けるため）。端末ごとに違う一覧になる
import { useSyncExternalStore } from 'react'

const KEY = 'knowledge-sources.recentSources'
/** 覚えておく件数（表示は 5件。削除されたソースを除いても 5件が出せるよう多めに持つ） */
const KEEP = 30
export const RECENT_SHOWN = 5

export interface RecentEntry {
  id: string
  openedAt: string
}

/** 新しく開いたものを先頭にし、同じ id は1つにまとめる。純粋関数 */
export function pushRecent(list: RecentEntry[], id: string, openedAt: string): RecentEntry[] {
  return [{ id, openedAt }, ...list.filter((e) => e.id !== id)].slice(0, KEEP)
}

function read(): RecentEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((e): e is RecentEntry => typeof e?.id === 'string' && typeof e?.openedAt === 'string')
  } catch {
    return []
  }
}

let cache: RecentEntry[] | null = null
const listeners = new Set<() => void>()

/** ソースを開いた（タイトルを押した）ことを記録する */
export function recordOpened(id: string): void {
  cache = pushRecent(read(), id, new Date().toISOString())
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // 保存できなくても開く動作は止めない
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useRecent(): RecentEntry[] {
  return useSyncExternalStore(subscribe, () => (cache ??= read()))
}
