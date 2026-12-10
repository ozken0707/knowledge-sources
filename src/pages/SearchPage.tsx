import { useId, useState } from 'react'
import { FavoriteStar, SearchIcon } from '../components/Icons'
import { RecentSources } from '../components/RecentSources'
import { SourceRow } from '../components/SourceRow'
import { TopicForm } from '../components/TopicForm'
import { useLoadedData } from '../data/DataContext'
import { searchSources, topicChoices } from '../lib/search'
import { sortedThemes } from '../lib/selectors'

/**
 * 専用の検索画面（仕様書 v13 11.1・11.2。画面案 D-検索画面）。入口はヘッダーの検索アイコン。
 * 入力するたびに結果を更新し、テーマごとにまとめて出す。検索欄の下に開閉できる「絞り込み」の枠
 */
export function SearchPage() {
  const data = useLoadedData()
  const [query, setQuery] = useState('')
  const [themeIds, setThemeIds] = useState<string[]>([])
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [filterOpen, setFilterOpen] = useState(false)
  const [addingTopic, setAddingTopic] = useState(false)
  const panelId = useId()

  const themes = sortedThemes(data)
  // 消えたテーマ・トピック（別の端末で削除など）は選択から外して扱う
  const liveThemeIds = themeIds.filter((id) => data.themes.some((t) => t.id === id))
  const topicChips = topicChoices(data, liveThemeIds)
  const liveTopicIds = topicIds.filter((id) => topicChips.some((c) => c.topic.id === id))
  const result = searchSources(data, query, { themeIds: liveThemeIds, topicIds: liveTopicIds })

  const toggleTheme = (id: string) => {
    const next = liveThemeIds.includes(id) ? liveThemeIds.filter((x) => x !== id) : [...liveThemeIds, id]
    setThemeIds(next)
    // 選んだテーマの外になったトピックは選択から外す
    const allowed = new Set(topicChoices(data, next).map((c) => c.topic.id))
    setTopicIds(liveTopicIds.filter((x) => allowed.has(x)))
  }
  const toggleTopic = (id: string) =>
    setTopicIds(liveTopicIds.includes(id) ? liveTopicIds.filter((x) => x !== id) : [...liveTopicIds, id])
  const clear = () => {
    setThemeIds([])
    setTopicIds([])
  }

  // 選んでいるものの要約（「絞り込み」の横に小さく出す）。区切りは「/」（v18。それまでは「・」）
  // 並びはチップと同じ（選んだ順ではない）
  const selectedThemeNames = themes.filter((t) => liveThemeIds.includes(t.id)).map((t) => t.name)
  const selectedTopicNames = topicChips.filter((c) => liveTopicIds.includes(c.topic.id)).map((c) => c.topic.name)
  const summary = [
    selectedThemeNames.length > 0 && `テーマ: ${selectedThemeNames.join('、')}`,
    selectedTopicNames.length > 0 && `トピック: ${selectedTopicNames.join('、')}`,
  ]
    .filter(Boolean)
    .join(' / ')

  const hasQuery = query.trim() !== ''

  return (
    <main className="search-page">
      <label className="search-box">
        <span className="search-box-icon">
          <SearchIcon size={14} />
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ソース・テーマ・トピックを検索"
          aria-label="検索"
          autoFocus
          enterKeyHint="search"
        />
      </label>

      <div className="filter-toggle-row">
        <button
          type="button"
          className="filter-toggle"
          aria-expanded={filterOpen}
          aria-controls={panelId}
          onClick={() => setFilterOpen((o) => !o)}
        >
          絞り込み
          <span className="caret" aria-hidden="true">
            {filterOpen ? '▴' : '▾'}
          </span>
        </button>
        {summary && <span className="filter-summary">{summary}</span>}
      </div>

      {filterOpen && (
        <div className="filter-panel" id={panelId}>
          <p className="filter-label">テーマ（複数選べます）</p>
          <div className="chips">
            {themes.map((t) => {
              const on = liveThemeIds.includes(t.id)
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`chip${on ? ' selected' : ''}${t.favorite ? ' has-star' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleTheme(t.id)}
                >
                  {/* チップでは★を文字の前に（12px。v33 追補7） */}
                  {t.favorite && <FavoriteStar size={12} />}
                  {t.name}
                </button>
              )
            })}
          </div>
          <p className="filter-label">
            {liveThemeIds.length > 0 ? 'トピック（選んだテーマの中から、複数選べます）' : 'トピック（複数選べます）'}
          </p>
          {topicChips.length === 0 ? (
            <p className="filter-empty">トピックがありません</p>
          ) : (
            <div className="chips">
              {topicChips.map(({ topic, theme }) => {
                const on = liveTopicIds.includes(topic.id)
                return (
                  <button
                    key={topic.id}
                    type="button"
                    className={`chip${on ? ' selected' : ''}${topic.favorite ? ' has-star' : ''}`}
                    aria-pressed={on}
                    title={`${theme.name} ＞ ${topic.name}`}
                    onClick={() => toggleTopic(topic.id)}
                  >
                    {topic.favorite && <FavoriteStar size={12} />}
                    {topic.name}
                  </button>
                )
              })}
            </div>
          )}
          <button type="button" className="filter-clear" onClick={clear}>
            クリア
          </button>
        </div>
      )}

      {/* 検索語が空のときは結果を出さず、この端末で最近開いたソースを出す（v30。Muse の仕様書 v9 16.3） */}
      {!hasQuery && <RecentSources onRequestTopic={() => setAddingTopic(true)} />}
      {hasQuery && (
        <div className="search-results" aria-live="polite">
          {result.count === 0 ? (
            // 入力が止まって 200ms 後にフェードで出す（v22）。打つたびに作り直して、待ち時間をはじめから数え直す
            <p key={query} className="search-empty after-typing">
              見つかりませんでした
            </p>
          ) : (
            <>
              <p className="search-count">{result.count}件</p>
              {result.groups.map(({ theme, hits }) => (
                <section key={theme.id} className="search-group" style={{ ['--theme-color' as string]: theme.color }}>
                  {/* お気に入りのテーマはグループ名のすぐ右に★（v33 追補7） */}
                  <h2 className="search-group-title">
                    {theme.name}
                    {theme.favorite && <FavoriteStar size={14} />}
                  </h2>
                  <ul className="source-list">
                    {hits.map(({ source, topics }) => (
                      <SourceRow
                        key={source.id}
                        source={source}
                        topicNames={topics.map((t) => t.name)}
                        onRequestTopic={() => setAddingTopic(true)}
                        menu={{ kind: 'memberships', topics }}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      )}
      {addingTopic && <TopicForm onClose={() => setAddingTopic(false)} />}
    </main>
  )
}
