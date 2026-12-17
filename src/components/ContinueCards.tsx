import { useData, useLoadedData } from '../data/DataContext'
import { destinationAction, isMacDevice } from '../lib/destination'
import { recordOpened } from '../lib/recent'
import { paths } from '../lib/router'
import { entrancesOfSource } from '../lib/selectors'
import { membershipsOfSource } from '../lib/sourceViews'
import type { Source } from '../lib/types'
import { Icon } from './Icons'
import { KindIcon } from './KindIcon'

const ON_MAC = isMacDevice()
/** 「続きから」に出す枚数（PC 3 枚。スマホは CSS で 2 枚に絞る。Figma「試作-トップ」「試作-スマホのトップ」） */
const SHOWN = 3

/**
 * トップの「続きから」（Muse の仕様書 v16 5.1・16.2。Figma「試作-トップ」）。
 * In Progress のソースを、最近変更した順に小さなカードで並べる。右上にリンク「In Progress のソース n件 ›」（0件なら出さない）。
 * カードを押すと、ソース行のタイトルと同じくソースを開く（窓口が2つ以上のときは、そのソースのテーマ画面へ）
 */
export function ContinueCards() {
  const data = useLoadedData()
  const all = data.sources.filter((s) => s.status === 'using')
  if (all.length === 0) return null
  const recent = [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, SHOWN)
  return (
    <section className="continue">
      <div className="continue-head">
        <h2 className="continue-title">続きから</h2>
        <a className="continue-link" href={paths.inProgress}>
          In Progress のソース<span className="num">{all.length}</span>件
          <Icon name="chevronRight" size={14} />
        </a>
      </div>
      <ul className="continue-cards">
        {recent.map((s) => (
          <li key={s.id}>
            <ContinueCard source={s} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function ContinueCard({ source }: { source: Source }) {
  const data = useLoadedData()
  const { notifyCopy, notify } = useData()
  const entrances = entrancesOfSource(data, source.id)
  const theme = membershipsOfSource(data, source.id)[0]?.theme
  const body = (
    <>
      {entrances.length === 1 && <KindIcon kind={entrances[0].kind} size={15} />}
      <span className="continue-text">
        <span className="continue-name">{source.title}</span>
        {theme && (
          <span className="continue-theme">
            <span className="continue-dot" style={{ background: theme.color }} aria-hidden="true" />
            {theme.name}
          </span>
        )}
      </span>
    </>
  )
  if (entrances.length !== 1) {
    return (
      <a className="continue-card" href={theme ? paths.theme(theme.id) : paths.inProgress}>
        {body}
      </a>
    )
  }
  const entrance = entrances[0]
  const action = destinationAction(entrance.destination, ON_MAC)
  const opened = () => recordOpened(source.id)
  if (action.kind === 'url') {
    return (
      <a className="continue-card" href={action.href} target="_blank" rel="noopener noreferrer" onClick={opened}>
        {body}
      </a>
    )
  }
  if (action.kind === 'app' || action.kind === 'macPath') {
    return (
      <a className="continue-card" href={action.href} onClick={opened}>
        {body}
      </a>
    )
  }
  // URL でない行き先はコピーする（ソース行のタイトルと同じ。5.2）
  return (
    <button
      type="button"
      className="continue-card"
      onClick={async () => {
        opened()
        try {
          await navigator.clipboard.writeText(entrance.destination)
          notifyCopy(entrance.destination)
        } catch {
          notify(`コピーできませんでした。行き先: ${entrance.destination}`)
        }
      }}
    >
      {body}
    </button>
  )
}
