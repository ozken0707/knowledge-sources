// 検索と一覧の絞り込み（仕様書 v13 11章）。表示用の読み取りだけで、データは変えない
import { compareFavorite, compareText, sortedThemes, sortSources, sourcesOfTopic, topicsOfTheme } from './selectors'
import type { DataFile, Source, Theme, Topic } from './types'

/**
 * 一致の判定に使う形にそろえる。全角・半角（NFKC）と大文字・小文字の違いは区別しない。
 * 前後の空白は取り除く
 */
export function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().trim()
}

/** 部分一致。検索語（normalize 済み）が空なら常に一致 */
const contains = (text: string | null, q: string) => q === '' || (text !== null && normalize(text).includes(q))

export interface SearchFilters {
  themeIds: string[]
  topicIds: string[]
}

export interface SearchHit {
  source: Source
  /** このテーマの中で、ソースが属するトピック（辞書順） */
  topics: Topic[]
}

export interface SearchGroup {
  theme: Theme
  hits: SearchHit[]
}

export interface SearchResult {
  groups: SearchGroup[]
  /** 一致したソースの件数（同じソースが2つのテーマに出ても1件と数える） */
  count: number
}

/**
 * 専用の検索画面の結果（11.1・11.2）。
 * - 対象: ソースのタイトル・メモと、テーマ名・トピック名（テーマ名・トピック名に一致したら、そこに属するソースが出る）。
 *   行き先は対象にしない（v25 13.6。窓口ごとに行き先を持つようになったため）
 * - テーマごとにまとめる（テーマはお気に入りが先・辞書順（v33 追補7）、ソースはタイトルの辞書順）。1つのテーマの中では同じソースは1回だけ
 * - 絞り込み: テーマを選ぶとそのテーマのソースだけ、トピックを選ぶとそのトピックに属するソースだけ。
 *   同じ種類の中では「どれか」（OR）、テキスト検索・テーマ・トピックの間は「すべて」（AND）
 * - 検索語が空なら結果は出さない
 * - どのトピックにも属さないソースは、テーマを持たないので結果に出ない（11.1 の注）
 */
export function searchSources(data: DataFile, query: string, filters: SearchFilters): SearchResult {
  const q = normalize(query)
  if (q === '') return { groups: [], count: 0 }
  const themeFilter = filters.themeIds.length > 0 ? new Set(filters.themeIds) : null
  const topicFilter = filters.topicIds.length > 0 ? new Set(filters.topicIds) : null

  const topicIdsBySource = new Map<string, Set<string>>()
  for (const st of data.sourceTopics) {
    let set = topicIdsBySource.get(st.sourceId)
    if (!set) topicIdsBySource.set(st.sourceId, (set = new Set()))
    set.add(st.topicId)
  }

  const groups: SearchGroup[] = []
  const counted = new Set<string>()
  for (const theme of sortedThemes(data)) {
    if (themeFilter && !themeFilter.has(theme.id)) continue
    const themeTopics = topicsOfTheme(data, theme.id)
    const themeMatches = contains(theme.name, q)
    const hits: SearchHit[] = []
    for (const source of sortSources(data.sources)) {
      const ids = topicIdsBySource.get(source.id)
      if (!ids) continue
      const topics = themeTopics.filter((t) => ids.has(t.id))
      if (topics.length === 0) continue // このテーマには属さない
      if (topicFilter && !topics.some((t) => topicFilter.has(t.id))) continue
      const matches =
        themeMatches ||
        topics.some((t) => contains(t.name, q)) ||
        contains(source.title, q) ||
        contains(source.memo, q)
      if (!matches) continue
      hits.push({ source, topics })
      counted.add(source.id)
    }
    if (hits.length > 0) groups.push({ theme, hits })
  }
  return { groups, count: counted.size }
}

/**
 * 検索画面のトピックのチップ（11.2）。テーマが選ばれていればそのテーマのトピックだけ、未選択なら全トピック。
 * 並びはお気に入りのトピックが先、その中と残りはそれぞれトピック名の辞書順（同じ名前はテーマ名の順。v33 追補7）。
 * selectors.ts の topicsOfTheme を通らず、ここで独自に並べている
 */
export function topicChoices(data: DataFile, themeIds: string[]): { topic: Topic; theme: Theme }[] {
  const themes = new Map(data.themes.map((t) => [t.id, t]))
  const selected = themeIds.length > 0 ? new Set(themeIds) : null
  return data.topics
    .filter((t) => !selected || selected.has(t.themeId))
    .map((topic) => ({ topic, theme: themes.get(topic.themeId)! }))
    .filter((c) => c.theme)
    // お気に入りのトピックが先、その中と残りはそれぞれトピック名 → テーマ名の辞書順（v33。追補7）
    .sort(
      (a, b) =>
        compareFavorite(a.topic, b.topic) ||
        compareText(a.topic.name, b.topic.name) ||
        compareText(a.theme.name, b.theme.name) ||
        a.topic.id.localeCompare(b.topic.id),
    )
}

/** トップ画面の絞り込み欄（11.3）: テーマ名だけに当てる。空なら全部 */
export function filterThemes(themes: Theme[], query: string): Theme[] {
  const q = normalize(query)
  return q === '' ? themes : themes.filter((t) => contains(t.name, q))
}

/**
 * テーマ画面の絞り込み欄（11.3）: トピック名とソース名（タイトル）に当てる。
 * トピック名に一致したらそのトピックのソースは全部残す。ソース名に一致したらそのソースだけ残す。
 * 何も残らないトピックは出さない。空なら全部（今と同じ表示）
 */
export function filterThemeTopics(data: DataFile, themeId: string, query: string): { topic: Topic; sources: Source[] }[] {
  const q = normalize(query)
  const all = topicsOfTheme(data, themeId).map((topic) => ({ topic, sources: sourcesOfTopic(data, topic.id) }))
  if (q === '') return all
  return all
    .map(({ topic, sources }) => ({
      topic,
      sources: contains(topic.name, q) ? sources : sources.filter((s) => contains(s.title, q)),
    }))
    .filter(({ topic, sources }) => sources.length > 0 || contains(topic.name, q))
}
