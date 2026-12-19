import { useId, useState } from 'react'
import { Icon, PinMark } from '../components/Icons'
import { RecentSources } from '../components/RecentSources'
import { SourceRow } from '../components/SourceRow'
import { useLoadedData } from '../data/DataContext'
import { searchSources, topicChoices } from '../lib/search'
import { sortedThemes } from '../lib/selectors'
import { themeStyle } from '../lib/themeColors'

/**
 * 専用の検索画面（仕様書 v13 11.1・11.2。画面案 D-検索画面）。入口はヘッダーの検索アイコン。
 * 入力するたびに結果を更新し、テーマごとにまとめて出す。検索欄の下に開閉できる「絞り込み」の枠
 */
export function SearchPage({ initialQuery }: { initialQuery?: string }) {
  const data = useLoadedData()
  const [query, setQuery] = useState(initialQuery ?? '')
  const [themeIds, setThemeIds] = useState<string[]>([])
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [filterOpen, setFilterOpen] = useState(false)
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

  // 件数の横に出す条件チップ（Muse の仕様書 v17。Figma「試作-検索」）。×で1つずつ外す。並びはチップと同じ（テーマ → トピック）
  const conditions = [
    ...themes.filter((t) => liveThemeIds.includes(t.id)).map((t) => ({ key: `t-${t.id}`, name: t.name, remove: () => toggleTheme(t.id) })),
    ...topicChips
      .filter((c) => liveTopicIds.includes(c.topic.id))
      .map((c) => ({ key: `p-${c.topic.id}`, name: c.topic.name, remove: () => toggleTopic(c.topic.id) })),
  ]
  const conditionChips = conditions.length > 0 && (
    <ul className="condition-chips" aria-label="絞り込みの条件">
      {conditions.map((c) => (
        <li key={c.key} className="condition-chip">
          {c.name}
          <button type="button" className="condition-remove" aria-label={`「${c.name}」の条件を外す`} onClick={c.remove}>
            <Icon name="close18" size={10} />
          </button>
        </li>
      ))}
    </ul>
  )

  const hasQuery = query.trim() !== ''

  return (
    <main className="search-page">
      {/* 検索欄（Figma「試作-検索」）: 高さ 46・枠 藍・角丸 10、虫めがね 18px 藍、案内 16px。入力があれば右に × */}
      <label className="search-box">
        <span className="search-box-icon">
          <Icon name="search18" size={18} />
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="タイトル・メモ・テーマ名で探す"
          aria-label="検索"
          autoFocus
          enterKeyHint="search"
        />
        {hasQuery && (
          <button type="button" className="search-clear" aria-label="検索語を消す" onClick={() => setQuery('')}>
            <Icon name="close18" size={16} />
          </button>
        )}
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
      </div>

      {filterOpen && (
        <div className="filter-panel" id={panelId}>
          {/* 枠の上に「絞り込み」13px Bold と、右に藍の「条件をリセット」（Figma「試作-検索」） */}
          <div className="filter-panel-head">
            <span className="filter-panel-title">絞り込み</span>
            <button type="button" className="filter-clear" onClick={clear}>
              条件をリセット
            </button>
          </div>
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
                  {/* 選んだら先頭にチェック、色の点 8px → 6px → テーマ名（Figma「試作-検索」） */}
                  {on && <Icon name="check" size={12} className="chip-check" />}
                  <span className="group-dot" style={{ background: t.color }} aria-hidden="true" />
                  {t.name}
                </button>
              )
            })}
          </div>
          <p className="filter-label">
            {liveThemeIds.length > 0 ? 'トピック（選んだテーマの中から）' : 'トピック（複数選べます）'}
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
                    {on && <Icon name="check" size={12} className="chip-check" />}
                    {topic.name}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* 検索語が空のときは結果を出さず、この端末で最近開いたソースを出す（v30。Muse の仕様書 v9 16.3） */}
      {!hasQuery && <RecentSources />}
      {hasQuery && (
        <div className="search-results" aria-live="polite">
          {result.count === 0 ? (
            // 入力が止まって 200ms 後にフェードで出す（v22）。打つたびに作り直して、待ち時間をはじめから数え直す
            <>
              <p key={query} className="search-empty after-typing">
                見つかりませんでした
              </p>
              {conditionChips && <div className="search-count-row">{conditionChips}</div>}
            </>
          ) : (
            <>
              <div className="search-count-row">
                <p className="search-count">{result.count}件</p>
                {conditionChips}
              </div>
              {result.groups.map(({ theme, hits }) => (
                <section key={theme.id} className="search-group" style={themeStyle(theme.color)}>
                  {/* お気に入りのテーマはグループ名のすぐ右に★（v33 追補7） */}
                  <h2 className="search-group-title">
                    <span className="group-square" aria-hidden="true" />
                    {theme.name}
                    {theme.favorite && <PinMark size={14} />}
                    <span className="count num" aria-label={`${hits.length}件`}>
                      {hits.length}
                    </span>
                  </h2>
                  <ul className="source-list">
                    {hits.map(({ source, topics }) => (
                      <SourceRow
                        key={source.id}
                        source={source}
                        topicNames={topics.map((t) => t.name)}
                        menu={{ kind: 'memberships', topics }}
                        highlight={query}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </main>
  )
}
