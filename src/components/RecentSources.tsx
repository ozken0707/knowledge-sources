import { useLoadedData } from '../data/DataContext'
import { RECENT_SHOWN, useRecent } from '../lib/recent'
import { locationLabel, membershipsOfSource, rowMenuOf } from '../lib/sourceViews'
import { Icon } from './Icons'
import { SourceRow } from './SourceRow'

/**
 * 最近開いたソース（この端末）（v30。Muse の仕様書 v9 16.3。Figma「全体3-最近開いた-検索-PC／SP」）。
 * 検索画面で検索語が空のときに最大5件。新しく開いた順。削除されたソースは出さない。記録がなければ欄ごと出さない。
 * 行の形は In Progress のソースの画面と同じ（種類アイコン＋タイトル＋「テーマ › トピック」＋状態＋⋮）
 */
export function RecentSources() {
  const data = useLoadedData()
  const recent = useRecent()
  const sources = recent
    .map((e) => data.sources.find((s) => s.id === e.id))
    .filter((s) => s !== undefined)
    .slice(0, RECENT_SHOWN)
  if (sources.length === 0) return null
  return (
    <section className="recent-sources">
      <h2 className="recent-title">
        <Icon name="history" size={16} className="recent-icon" />
        最近開いたソース<span className="recent-note">この端末</span>
      </h2>
      <ul className="source-list">
        {sources.map((s) => (
          <SourceRow
            key={s.id}
            source={s}
            location={locationLabel(data, s.id)}
            locationColor={membershipsOfSource(data, s.id)[0]?.theme.color}
            menu={rowMenuOf(data, s.id)}
          />
        ))}
      </ul>
    </section>
  )
}
