// 表示用の読み取り（並び順・件数など）。データは変えない
import type { DataFile, Source, SourceEntrance, Theme, Topic } from './types'

/**
 * 並び順はすべて辞書順（仕様書 v8 4.2）。Intl.Collator('ja') の比較順。
 * 同じ名前どうしは id で並べ、毎回同じ並びになるようにする
 */
const collator = new Intl.Collator('ja')
export const compareText = (a: string, b: string) => collator.compare(a, b)
const byName = <T extends { name: string; id: string }>(a: T, b: T) => compareText(a.name, b.name) || a.id.localeCompare(b.id)

export function sortedThemes(data: DataFile): Theme[] {
  return [...data.themes].sort(byName)
}

export function topicsOfTheme(data: DataFile, themeId: string): Topic[] {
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
