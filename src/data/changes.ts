// 保存の前後で「変わった行」を見つける（仕様書 v22 5.8 変わった行を光らせる）。純粋関数
import type { DataFile } from '../lib/types'

/**
 * 追加された・更新日時が変わったテーマ・トピック・ソースの id。
 * 所属（sourceTopics）が増えたソースも含める（取り消しでトピックごと戻ったときなど、行が新しく出るため）。
 * 削除されたものは含めない（行が無いので光らせない）
 */
export function changedIds(prev: DataFile | null, next: DataFile): string[] {
  if (!prev) return []
  const ids = new Set<string>()
  const diff = <T extends { id: string; updatedAt: string }>(before: T[], after: T[]) => {
    const old = new Map(before.map((x) => [x.id, x.updatedAt]))
    for (const x of after) if (old.get(x.id) !== x.updatedAt) ids.add(x.id)
  }
  diff(prev.themes, next.themes)
  diff(prev.topics, next.topics)
  diff(prev.sources, next.sources)
  const links = new Set(prev.sourceTopics.map((l) => `${l.sourceId}\n${l.topicId}`))
  for (const l of next.sourceTopics) if (!links.has(`${l.sourceId}\n${l.topicId}`)) ids.add(l.sourceId)
  return [...ids]
}
