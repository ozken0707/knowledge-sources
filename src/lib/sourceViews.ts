// 追補5・追補6（v30。Muse の仕様書 v9 15章・16章）の表示用の読み取り。純粋関数で、データは変えない
import { normalize } from './search'
import { compareText, entrancesOfSource, sortedThemes, sortSources, themesByName, topicsOfTheme, topicsOfThemeByName } from './selectors'
import type { DataFile, Source, Theme, Topic } from './types'

/**
 * ソースの所属（テーマ › トピック）。並びはテーマ名 → トピック名の辞書順。
 * お気に入りは効かせない（v33。追補7: 「In Progress のソース」の「テーマ › トピック」の代表は辞書順のまま）
 */
export function membershipsOfSource(data: DataFile, sourceId: string): { theme: Theme; topic: Topic }[] {
  const topicIds = new Set(data.sourceTopics.filter((st) => st.sourceId === sourceId).map((st) => st.topicId))
  const out: { theme: Theme; topic: Topic }[] = []
  for (const theme of themesByName(data)) {
    for (const topic of topicsOfThemeByName(data, theme.id)) if (topicIds.has(topic.id)) out.push({ theme, topic })
  }
  return out
}

/**
 * 行に小さく添える「テーマ › トピック」（16.2・16.3・15.4）。所属が複数なら辞書順で最初のもの、未所属なら「未所属」
 */
export function locationLabel(data: DataFile, sourceId: string): string {
  const first = membershipsOfSource(data, sourceId)[0]
  return first ? `${first.theme.name} › ${first.topic.name}` : '未所属'
}

/**
 * In Progress のソース・最近開いたソースの行の「⋮」（v31。Muse の仕様書 v9 16.2・16.3 の追加の判定）。
 * 所属があれば検索結果と同じ形（全部のテーマの所属）、未所属なら未所属画面と同じ（編集／トピックに入れる／ソースを削除）
 */
export function rowMenuOf(data: DataFile, sourceId: string): { kind: 'memberships'; topics: Topic[] } | { kind: 'orphan' } {
  const topics = membershipsOfSource(data, sourceId).map((m) => m.topic)
  return topics.length > 0 ? { kind: 'memberships', topics } : { kind: 'orphan' }
}

/** 状態が In Progress のソース（16.2）。タイトルの辞書順、全件 */
export function inProgressSources(data: DataFile): Source[] {
  return sortSources(data.sources.filter((s) => s.status === 'using'))
}

export interface CandidateRow {
  source: Source
  /** そのグループのテーマの中での所属トピック名（辞書順）。未所属のグループでは空 */
  topicNames: string[]
}

export interface CandidateGroup {
  /** テーマの id。未所属のグループは null */
  themeId: string | null
  label: string
  rows: CandidateRow[]
}

/**
 * 「既存のソースから追加」の候補（15.1）。
 * - 選んだトピックにまだ入っていないソース
 * - グループの並び: 開いているテーマ → 未所属 → ほかのテーマ（辞書順）。グループの中はタイトルの辞書順
 * - 同じソースが複数のテーマに入っていても1回だけ出す（開いているテーマにあればそこ、なければ辞書順で最初のテーマ）
 * - 絞り込み: グループ名（テーマ名・「未所属」）に一致したらそのグループを全部、そうでなければタイトルで絞る。メモ・窓口名・行き先は対象にしない
 * - 行の無いグループは出さない
 */
export function existingCandidates(data: DataFile, themeId: string, topicId: string, query: string): CandidateGroup[] {
  const linked = new Map<string, Set<string>>()
  for (const st of data.sourceTopics) {
    let set = linked.get(st.sourceId)
    if (!set) linked.set(st.sourceId, (set = new Set()))
    set.add(st.topicId)
  }
  const themes = sortedThemes(data)
  const ordered = [...themes.filter((t) => t.id === themeId), ...themes.filter((t) => t.id !== themeId)]
  const placed = new Set<string>()
  const byTheme = new Map<string, CandidateRow[]>()
  for (const theme of ordered) {
    const topics = topicsOfTheme(data, theme.id)
    const rows: CandidateRow[] = []
    for (const source of sortSources(data.sources)) {
      const ids = linked.get(source.id)
      if (!ids || ids.has(topicId) || placed.has(source.id)) continue
      const names = topics.filter((t) => ids.has(t.id)).map((t) => t.name)
      if (names.length === 0) continue
      placed.add(source.id)
      rows.push({ source, topicNames: names })
    }
    byTheme.set(theme.id, rows)
  }
  const orphans: CandidateRow[] = sortSources(data.sources.filter((s) => !linked.has(s.id))).map((source) => ({ source, topicNames: [] }))

  const groups: CandidateGroup[] = []
  const push = (g: CandidateGroup) => g.rows.length > 0 && groups.push(g)
  const own = ordered[0]?.id === themeId ? ordered[0] : null
  if (own) push({ themeId: own.id, label: own.name, rows: byTheme.get(own.id)! })
  push({ themeId: null, label: '未所属', rows: orphans })
  for (const theme of ordered) if (theme.id !== own?.id) push({ themeId: theme.id, label: theme.name, rows: byTheme.get(theme.id)! })

  const q = normalize(query)
  if (q === '') return groups
  return groups
    .map((g) => (normalize(g.label).includes(q) ? g : { ...g, rows: g.rows.filter((r) => normalize(r.source.title).includes(q)) }))
    .filter((g) => g.rows.length > 0)
}

/**
 * 行き先の比較用の形（15.4）。NFKC 正規化・前後の空白・末尾の「/」の違いは同じとみなす。
 * 大文字・小文字は区別する（URL のパスは区別されるため）
 */
export function normalizeDestination(destination: string): string {
  return destination.normalize('NFKC').trim().replace(/\/+$/, '')
}

/**
 * 入力した行き先と同じ行き先を持つソース（15.4）。窓口が2つ以上のソースは、どれかの窓口の行き先が同じなら出す。
 * 編集中のソース自身は除く。並びはタイトルの辞書順
 */
export function sameDestinationSources(data: DataFile, destination: string, excludeSourceId?: string): Source[] {
  const target = normalizeDestination(destination)
  if (target === '') return []
  const ids = new Set(
    data.sourceEntrances.filter((e) => e.sourceId !== excludeSourceId && normalizeDestination(e.destination) === target).map((e) => e.sourceId),
  )
  return sortSources(data.sources.filter((s) => ids.has(s.id)))
}

/** 窓口が2つ以上か（行の種類アイコンを複数窓口アイコンにする） */
export function hasManyEntrances(data: DataFile, sourceId: string): boolean {
  return entrancesOfSource(data, sourceId).length >= 2
}

/** トピックの表示名で並べる（小さいメニュー「トピックから外す ›」の並び） */
export function sortTopicsByName(topics: Topic[]): Topic[] {
  return [...topics].sort((a, b) => compareText(a.name, b.name) || a.id.localeCompare(b.id))
}

/**
 * フォームの中の「＋ トピックを追加」で、テーマの初期選択（v35。Muse の仕様書 v9 18.1）。
 * - テーマ画面から開いたフォーム（contextThemeId）ならそのテーマ
 * - そうでなければ、選んでいるトピックが全部同じテーマに属しているならそのテーマ（1つでも複数でも）
 * - 選んでいるトピックが0、またはテーマがまたがるときは未選択（null）
 * 消えたテーマ・トピックは数えない
 */
export function initialThemeForNewTopic(data: DataFile, contextThemeId: string | undefined, selectedTopicIds: string[]): string | null {
  if (contextThemeId && data.themes.some((t) => t.id === contextThemeId)) return contextThemeId
  const themeIds = new Set(
    selectedTopicIds.map((id) => data.topics.find((t) => t.id === id)?.themeId).filter((id): id is string => id !== undefined),
  )
  if (themeIds.size !== 1) return null
  const [only] = themeIds
  return data.themes.some((t) => t.id === only) ? only : null
}

/** 保存の前後で新しく増えた要素の id（フォームの中で作ったテーマ・トピックを選んだ状態にするため。v35 18.1） */
export function addedId<T extends { id: string }>(before: T[], after: T[], match: (item: T) => boolean): string | null {
  const old = new Set(before.map((x) => x.id))
  return after.find((x) => !old.has(x.id) && match(x))?.id ?? null
}

export interface InProgressRow {
  source: Source
  /** そのテーマの中での所属トピック（検索結果と同じ並び）。未所属のグループでは空 */
  topics: Topic[]
}

export interface InProgressGroup {
  /** テーマ。未所属のグループは null */
  theme: Theme | null
  rows: InProgressRow[]
}

/**
 * 「In Progress のソース」のテーマ見出し（v35。Muse の仕様書 v9 18.2。Figma「追補8-In Progressのソース（テーマ見出し）」）。
 * - テーマの並びはお気に入りが先・辞書順（検索結果と同じ）。グループの中はタイトルの辞書順
 * - 複数のテーマに属するソースは、それぞれのグループに出る。同じテーマの中で2つ以上のトピックに入っていても1行
 * - 未所属は最後に「未所属」としてまとめる。行の無いグループは出さない
 */
export function inProgressGroups(data: DataFile, sources: Source[]): InProgressGroup[] {
  const topicIdsBySource = new Map<string, Set<string>>()
  for (const st of data.sourceTopics) {
    let set = topicIdsBySource.get(st.sourceId)
    if (!set) topicIdsBySource.set(st.sourceId, (set = new Set()))
    set.add(st.topicId)
  }
  const sorted = sortSources(sources)
  const groups: InProgressGroup[] = []
  const placed = new Set<string>()
  for (const theme of sortedThemes(data)) {
    const themeTopics = topicsOfTheme(data, theme.id)
    const rows: InProgressRow[] = []
    for (const source of sorted) {
      const ids = topicIdsBySource.get(source.id)
      if (!ids) continue
      const topics = themeTopics.filter((t) => ids.has(t.id))
      if (topics.length === 0) continue
      placed.add(source.id)
      rows.push({ source, topics })
    }
    if (rows.length > 0) groups.push({ theme, rows })
  }
  const orphans = sorted.filter((s) => !placed.has(s.id)).map((source) => ({ source, topics: [] }))
  if (orphans.length > 0) groups.push({ theme: null, rows: orphans })
  return groups
}
