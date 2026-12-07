// テスト用: 最新（v3）のデータから古い版のファイルの中身を作る
import type { DataFile } from '../lib/types'

/** v3 → v2: 各ソースに最初の窓口の destination と kind を戻し、sourceEntrances を外す */
export function toV2(d: DataFile) {
  const { sourceEntrances, ...rest } = d
  return {
    ...rest,
    schemaVersion: 2,
    sources: d.sources.map((s) => {
      const e = sourceEntrances.find((x) => x.sourceId === s.id)!
      return { ...s, kind: e.kind, destination: e.destination }
    }),
  }
}

/** v3 → v1: v2 からさらにテーマの color を外す */
export function toV1(d: DataFile) {
  const v2 = toV2(d)
  return { ...v2, schemaVersion: 1, themes: v2.themes.map(({ color: _c, ...t }) => t) }
}
