// 一覧の行と検索。純粋関数だけを置く。
// ルートの npm test は raycast/node_modules が無い状態でもここのテストを拾うので、@raycast/api を読み込まない
import { normalize } from '../../src/lib/search'
import { entrancesOfSource, sortEntrancesByName, sortSources } from '../../src/lib/selectors'
import { locationLabel, membershipsOfSource } from '../../src/lib/sourceViews'
import type { DataFile, SourceEntrance } from '../../src/lib/types'

export interface SourceRow {
  id: string
  title: string
  /** 「テーマ › トピック」。未所属なら「未所属」 */
  location: string
  /** 窓口名の辞書順。1つ以上ある（parseDataFile が確かめる） */
  entrances: SourceEntrance[]
  /** 検索用に normalize したタイトル */
  titleKey: string
  /** 検索用に normalize したメモ・テーマ名・トピック名。窓口名と行き先は入れない（仕様書 13.6） */
  otherKeys: string[]
}

/** 1つのソースを1行にする。並びは sortSources の順。未所属のソースも入れる */
export function buildRows(data: DataFile): SourceRow[] {
  return sortSources(data.sources).map((source) => ({
    id: source.id,
    title: source.title,
    location: locationLabel(data, source.id),
    entrances: sortEntrancesByName(entrancesOfSource(data, source.id)),
    titleKey: normalize(source.title),
    otherKeys: [
      source.memo ?? '',
      ...membershipsOfSource(data, source.id).flatMap(({ theme, topic }) => [theme.name, topic.name]),
    ].map(normalize),
  }))
}

/** 部分一致で絞る。タイトルに一致した行が先、それ以外だけに一致した行が後。それぞれの中は元の順のまま */
export function searchRows(rows: SourceRow[], query: string): SourceRow[] {
  const q = normalize(query)
  if (q === '') return rows
  const byTitle = rows.filter((row) => row.titleKey.includes(q))
  const byOther = rows.filter((row) => !row.titleKey.includes(q) && row.otherKeys.some((key) => key.includes(q)))
  return [...byTitle, ...byOther]
}

/** 窓口の画面の絞り込み。窓口名だけに当てる */
export function filterEntrances(entrances: SourceEntrance[], query: string): SourceEntrance[] {
  const q = normalize(query)
  return entrances.filter((entrance) => normalize(entrance.name).includes(q))
}

/** データの更新日時を日本時間の「12/27 14:07」の形にする。日時として読めなければ、そのまま返す */
export function formatUpdatedAt(updatedAt: string): string {
  const date = new Date(updatedAt)
  if (Number.isNaN(date.getTime())) return updatedAt
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return `${part('month')}/${part('day')} ${part('hour')}:${part('minute')}`
}
