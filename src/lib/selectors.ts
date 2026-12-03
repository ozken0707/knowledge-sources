// 表示用の読み取り（並び順・件数など）。データは変えない
import type { DataFile, Source, SourceStatus, Theme, Topic } from './types'

const bySortOrder = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder

export function sortedThemes(data: DataFile): Theme[] {
  return [...data.themes].sort(bySortOrder)
}

export function topicsOfTheme(data: DataFile, themeId: string): Topic[] {
  return data.topics.filter((t) => t.themeId === themeId).sort(bySortOrder)
}

const STATUS_ORDER: Record<SourceStatus, number> = { using: 0, unused: 1, done: 2 }

/** 状態順（使用中 → 未使用 → 済み）、同じ状態の中は作成順（古い順）（仕様書 5.2） */
export function sortSources(sources: Source[]): Source[] {
  return [...sources].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  )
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
