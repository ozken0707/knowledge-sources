// 表示用の読み取り（並び順・件数など）。データは変えない
import type { DataFile, Source, SourceEntrance, Theme, Topic } from './types'

/**
 * 並び順（仕様書 4.2。v33 で書き換え）: テーマ・トピックはお気に入りが先、その中と残りはそれぞれ辞書順。ソースは辞書順のまま。
 * 辞書順は Intl.Collator('ja') の比較順。同じ名前どうしは id で並べ、毎回同じ並びになるようにする
 */
const collator = new Intl.Collator('ja')
export const compareText = (a: string, b: string) => collator.compare(a, b)
const byName = <T extends { name: string; id: string }>(a: T, b: T) => compareText(a.name, b.name) || a.id.localeCompare(b.id)
/** お気に入りを先に（追補7）。favorite が true のものだけを「お気に入り」とみなす */
export const compareFavorite = (a: { favorite?: unknown }, b: { favorite?: unknown }) =>
  Number(b.favorite === true) - Number(a.favorite === true)
const byFavoriteThenName = <T extends { name: string; id: string; favorite?: unknown }>(a: T, b: T) => compareFavorite(a, b) || byName(a, b)

/** テーマの一覧（お気に入りが先。トップ・サイドバー・検索・選択の場面すべて） */
export function sortedThemes(data: DataFile): Theme[] {
  return [...data.themes].sort(byFavoriteThenName)
}

/** テーマの中のトピック（お気に入りが先） */
export function topicsOfTheme(data: DataFile, themeId: string): Topic[] {
  return data.topics.filter((t) => t.themeId === themeId).sort(byFavoriteThenName)
}

/** テーマの辞書順（お気に入りを効かせない。「テーマ › トピック」の代表表示用。追補7の例外） */
export function themesByName(data: DataFile): Theme[] {
  return [...data.themes].sort(byName)
}

/** テーマの中のトピックの辞書順（お気に入りを効かせない。代表表示用） */
export function topicsOfThemeByName(data: DataFile, themeId: string): Topic[] {
  return data.topics.filter((t) => t.themeId === themeId).sort(byName)
}

/** ソースはタイトルの辞書順（v5 の「状態順・作成順」は廃止） */
export function sortSources(sources: Source[]): Source[] {
  return [...sources].sort((a, b) => compareText(a.title, b.title) || a.id.localeCompare(b.id))
}

export function sourcesOfTopic(data: DataFile, topicId: string): Source[] {
  const ids = new Set(data.sourceTopics.filter((st) => st.topicId === topicId).map((st) => st.sourceId))
  return sortSources(data.sources.filter((s) => ids.has(s.id)))
}

/** テーマのトピック数と、そのトピックのどれかに属するソースの数（同じソースは1件と数える） */
export function themeCounts(data: DataFile, themeId: string): { topics: number; sources: number } {
  const topicIds = new Set(data.topics.filter((t) => t.themeId === themeId).map((t) => t.id))
  const sourceIds = new Set(data.sourceTopics.filter((st) => topicIds.has(st.topicId)).map((st) => st.sourceId))
  return { topics: topicIds.size, sources: sourceIds.size }
}

export function orphanSources(data: DataFile): Source[] {
  const linked = new Set(data.sourceTopics.map((st) => st.sourceId))
  return sortSources(data.sources.filter((s) => !linked.has(s.id)))
}

export function topicIdsOfSource(data: DataFile, sourceId: string): string[] {
  return data.sourceTopics.filter((st) => st.sourceId === sourceId).map((st) => st.topicId)
}

export function isUrl(destination: string): boolean {
  return /^https?:\/\//i.test(destination)
}

/** ソースの窓口。フォームでの並び（作った順＝配列の順。v25 13.5） */
export function entrancesOfSource(data: DataFile, sourceId: string): SourceEntrance[] {
  return data.sourceEntrances.filter((e) => e.sourceId === sourceId)
}

/** ポップアップでの並び: 窓口名の辞書順（Intl.Collator('ja')。v25 13.4） */
export function sortEntrancesByName(entrances: SourceEntrance[]): SourceEntrance[] {
  return [...entrances].sort((a, b) => compareText(a.name, b.name) || a.id.localeCompare(b.id))
}
