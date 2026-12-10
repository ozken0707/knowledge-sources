// 保存の前後で「変わった行」を見つける（仕様書 v22 5.8 変わった行を光らせる）。純粋関数
import type { DataFile } from '../lib/types'

/**
 * 所属1件（ソース × トピック）の行を光らせるための鍵（v30）。トピックの中の行は、ソースの id とこの鍵の両方で登録する。
 * 所属が増えたときは、増えたトピックの行だけを光らせる（同じソースがほかのトピックにもあっても、そちらは光らせない。15.1）
 */
export const linkKey = (sourceId: string, topicId: string) => `${sourceId}@${topicId}`

/**
 * 追加された・更新日時が変わったテーマ・トピック・ソースの id。
 * 窓口が追加・変更・削除されたソース（v25）も含める。所属（sourceTopics）が増えたときは、その所属の鍵（linkKey）を含める
 * （既存のソースから追加・外したものの取り消し・取り消しでトピックごと戻ったときなど、行が新しく出るため。v30）。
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
  // 窓口の追加・変更・削除は、そのソースの行を光らせる（v25 13.5）
  const entrances = (d: DataFile) => new Map(d.sourceEntrances.map((e) => [e.id, `${e.sourceId}\n${e.updatedAt}`]))
  const before = entrances(prev)
  const after = entrances(next)
  for (const e of next.sourceEntrances) if (before.get(e.id) !== after.get(e.id)) ids.add(e.sourceId)
  const alive = new Set(next.sources.map((s) => s.id))
  for (const e of prev.sourceEntrances) if (!after.has(e.id) && alive.has(e.sourceId)) ids.add(e.sourceId)
  const links = new Set(prev.sourceTopics.map((l) => `${l.sourceId}\n${l.topicId}`))
  for (const l of next.sourceTopics) if (!links.has(`${l.sourceId}\n${l.topicId}`)) ids.add(linkKey(l.sourceId, l.topicId))
  return [...ids]
}
