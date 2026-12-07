// 形式の変換（仕様書 4.1）。古い版のファイルを最新（v3）へ順に変換する純粋関数。
// - v1 → v2（v8）: テーマに色を付ける。初期テーマ6件の名前に一致するテーマには 5.4 の割り当て色、それ以外にはパレットの未使用色（無ければ先頭の色）
// - v2 → v3（v25 13.1）: 各ソースの destination と kind を窓口1つに移す。窓口名は初期値の規則（defaultEntranceName）で作る
// - すでに最新なら何もしない（冪等。競合で読み直した最新が最新の版なら変換し直さない）
// - 同じファイルからは必ず同じ結果になる（窓口の id もソースの id から決める）。競合で読み直して変換し直しても同じ中身になるように

import { defaultEntranceName } from '../lib/destination'
import { defaultThemeColor } from '../lib/themeColors'
import type { DataFile, Source, SourceEntrance, SourceKind, Theme } from '../lib/types'
import { INITIAL_THEME_COLORS, SCHEMA_VERSION } from '../lib/types'

/** v1 のテーマ（color が無い） */
type V1Theme = Omit<Theme, 'color'> & { color?: string }
/** v2 までのソース（destination と kind をソースが持つ） */
type V2Source = Source & { destination?: string; kind?: SourceKind }
export type AnyVersionDataFile = Omit<DataFile, 'themes' | 'sources' | 'sourceEntrances'> & {
  themes: V1Theme[]
  sources: V2Source[]
  sourceEntrances?: SourceEntrance[]
}

export function needsMigration(data: AnyVersionDataFile): boolean {
  return data.schemaVersion < SCHEMA_VERSION
}

/** v2 → v3 で作る窓口の id（ソースの id から決める。同じファイルからは同じ id） */
export const migratedEntranceId = (sourceId: string) => `${sourceId}-entrance-1`

function addThemeColors(themes: V1Theme[]): Theme[] {
  // 色を決める順番を固定する（同じファイルからは必ず同じ結果になるように）: 初期テーマの名前のものを先に、残りは作成順（sortOrder → id）
  const ordered = [...themes].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
  const colors = new Map<string, string>()
  for (const t of ordered) {
    const fixed = INITIAL_THEME_COLORS[t.name]
    if (fixed) colors.set(t.id, fixed)
  }
  for (const t of ordered) {
    if (!colors.has(t.id)) colors.set(t.id, defaultThemeColor(colors.values()))
  }
  return themes.map((t) => ({ ...t, color: colors.get(t.id)! }))
}

/** 各ソースの destination と kind を窓口1つに移す（v25 13.1） */
function moveToEntrances(sources: V2Source[]): { sources: Source[]; sourceEntrances: SourceEntrance[] } {
  const sourceEntrances: SourceEntrance[] = []
  const moved = sources.map(({ destination, kind, ...rest }) => {
    sourceEntrances.push({
      id: migratedEntranceId(rest.id),
      sourceId: rest.id,
      name: defaultEntranceName(destination ?? ''),
      destination: destination ?? '',
      kind: kind ?? 'other',
      createdAt: rest.createdAt,
      updatedAt: rest.updatedAt,
    })
    return rest
  })
  return { sources: moved, sourceEntrances }
}

export function migrateToLatest(data: AnyVersionDataFile): DataFile {
  if (!needsMigration(data)) return data as DataFile
  const themes = data.schemaVersion < 2 ? addThemeColors(data.themes) : (data.themes as Theme[])
  const { sources, sourceEntrances } =
    data.schemaVersion < 3 ? moveToEntrances(data.sources) : { sources: data.sources as Source[], sourceEntrances: data.sourceEntrances ?? [] }
  // 項目の並びをそろえる（sources の次に sourceEntrances）
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: data.updatedAt,
    themes,
    topics: data.topics,
    sources,
    sourceEntrances,
    sourceTopics: data.sourceTopics,
  }
}
