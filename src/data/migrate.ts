// 形式の変換（仕様書 v8 4.1）。v1 のファイルを v2 へ変換する純粋関数。
// - 初期テーマ6件の名前に一致するテーマには 5.4 の割り当て色、それ以外にはパレットの未使用色（無ければ先頭の色）
// - すでに v2 なら何もしない（冪等。競合で読み直した最新が v2 なら変換し直さない）

import { defaultThemeColor } from '../lib/themeColors'
import type { DataFile, Theme } from '../lib/types'
import { INITIAL_THEME_COLORS, SCHEMA_VERSION } from '../lib/types'

/** v1 のテーマ（color が無い） */
type V1Theme = Omit<Theme, 'color'> & { color?: string }
export type AnyVersionDataFile = Omit<DataFile, 'themes'> & { themes: V1Theme[] }

export function needsMigration(data: AnyVersionDataFile): boolean {
  return data.schemaVersion < SCHEMA_VERSION
}

export function migrateToLatest(data: AnyVersionDataFile): DataFile {
  if (!needsMigration(data)) return data as DataFile
  // 色を決める順番を固定する（同じファイルからは必ず同じ結果になるように）: 初期テーマの名前のものを先に、残りは作成順（sortOrder → id）
  const ordered = [...data.themes].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
  const colors = new Map<string, string>()
  for (const t of ordered) {
    const fixed = INITIAL_THEME_COLORS[t.name]
    if (fixed) colors.set(t.id, fixed)
  }
  for (const t of ordered) {
    if (!colors.has(t.id)) colors.set(t.id, defaultThemeColor(colors.values()))
  }
  return {
    ...data,
    schemaVersion: SCHEMA_VERSION,
    themes: data.themes.map((t) => ({ ...t, color: colors.get(t.id)! })),
  }
}
