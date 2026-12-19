import { useState, type ReactNode } from 'react'
import { linkKey } from '../data/changes'
import { useData, useLoadedData } from '../data/DataContext'
import { destinationAction, isMacDevice } from '../lib/destination'
import { recordOpened } from '../lib/recent'
import { entrancesOfSource, isUrl, sortEntrancesByName } from '../lib/selectors'
import { sortTopicsByName } from '../lib/sourceViews'
import { STATUS_CHOICES, STATUS_LABELS, type Source, type SourceEntrance, type SourceStatus, type Topic } from '../lib/types'
import { InsertTopicsModal } from './InsertTopicsModal'
import { Icon } from './Icons'
import { KindIcon, MultiEntranceIcon } from './KindIcon'
import { MemoButton } from './MemoButton'
import { Menu, MoreMenu, type MenuItem } from './Menu'
import { ConfirmDialog } from './Modal'
import { SourceForm } from './SourceForm'
import { StatusLabel } from './StatusLabel'

/**
 * 行の「⋮」の中身（v30。Muse の仕様書 v9 15.2・15.3）。削除には目的語を付ける（「ソースを削除」）。
 * - topic: テーマ画面のトピックの中の行。編集／このトピックから外す／ソースを削除
 * - memberships: 検索結果（そのテーマの中での所属）・進行中のソース・最近開いたソース（全部の所属）。
 *   所属が1つなら「『（トピック名）』から外す」、2つ以上なら「トピックから外す ›」の小さいメニューで選ぶ。所属が無ければ出さない
 * - orphan: 未所属の画面。編集／トピックに入れる／ソースを削除
 */
export type RowMenu = { kind: 'topic'; topic: Topic } | { kind: 'memberships'; topics: Topic[] } | { kind: 'orphan' }

const ON_MAC = isMacDevice()

/** 窓口のポップアップの種類アイコン: PC 18px／スマホ 20px（Figma「複数窓口-テーマ画面-ポップアップ-PC／SP」） */
const ENTRANCE_ICON_SIZE = () => (window.matchMedia('(max-width: 600px)').matches ? 20 : 18)


/**
 * 窓口が2つ以上のソース（v25 13.3・13.4）は、複数窓口アイコン＋タイトル＋「▾」＋メモの印。タイトルを押すと窓口のポップアップ
 * （種類アイコン＋窓口名、窓口名の辞書順）が出て、選んだ窓口の行き先を下の4通りで開く。行の下に行き先は出さない。
 * 窓口が1つのソースは今までどおり（種類と行き先はその窓口のもの）。
 *
 * ソース1行（仕様書 v13 5.2）: 種類アイコン（v18。それまでは種類ラベル）／タイトル／状態。テーマ画面・未所属一覧・検索結果で共通。
 * タイトルを押したときの動作は行き先の中身で決める（v14 5.2）: URL・アプリのリンクは開く、Mac のパスは Mac ではショートカット経由で開く、それ以外はコピー。
 * 行き先が URL でないときだけ、タイトルの下に行き先を小さく1行で出す。メモの本文は出さず、メモがあればタイトルの右に印を付け、押すとカードで見せる（v15）。
 * 検索結果では、所属トピックを小さなチップで添える（PC はタイトルの横、スマホはタイトルの下の行。v16 11.1）。⋮ メニュー（編集・削除）はどの画面の行にも置く
 */
export function SourceRow({
  source,
  topicNames,
  location,
  locationColor,
  highlight,
  menu,
  faded = false,
}: {
  source: Source
  topicNames?: string[]
  /** 「テーマ › トピック」（最近開いたソース。v30 16.3。進行中のソースは v35 でテーマ見出しにしたので使わない）。PC はタイトルの横、スマホはタイトルの下 */
  location?: string
  /** 場所の前に出す色の点（テーマの色。最近開いたソースの2行目。Figma「試作-検索（検索語が空）」） */
  locationColor?: string
  /** 検索語。タイトルの一致した部分に黄色の地を敷く（Figma「試作-検索」） */
  highlight?: string
  menu: RowMenu
  /** 進行中のソースの画面で、状態を 進行中 以外に変えた行（状態の表示以外を薄くする。v30 16.2） */
  faded?: boolean
}) {
  const data = useLoadedData()
  const { saveListChange, notifyCopy, remove, isPending, rowRef, unlink } = useData()
  const [modal, setModal] = useState<'edit' | 'delete' | 'insert' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 状態の変更・削除の保存中（300ms を超えたら行を薄くする。失敗は画面下の通知。v22）
  // 状態の変更・削除はソースそのものが変わるので、ソースの id で見る（どのトピックの行も同じに変わる）。
  // 「トピックから外す」は所属1件だけの変更なので、その所属を表す行だけを薄くする（v32。所属の鍵 linkKey）
  const rowTopics = menu.kind === 'topic' ? [menu.topic] : menu.kind === 'memberships' ? menu.topics : []
  const pending = isPending(source.id) || rowTopics.some((t) => isPending(linkKey(source.id, t.id)))
  const entrances = entrancesOfSource(data, source.id)

  const changeStatus = (status: SourceStatus) => {
    if (status === source.status) return
    void saveListChange(source.id, (repo) => repo.setSourceStatus(source.id, status))
  }

  const copy = async (destination: string) => {
    setError(null)
    try {
      await navigator.clipboard.writeText(destination)
      // 画面下中央の通知で「『（行き先）』をコピーしました」（1.5 秒。v22）
      notifyCopy(destination)
    } catch {
      // コピーできないときだけ、手で選べるよう行き先を出す
      setError(`コピーできませんでした。行き先: ${destination}`)
    }
  }

  /** 窓口のポップアップで選んだ行き先を開く（v25 13.4。タイトルを押したときと同じ4通り） */
  const openEntrance = (entrance: SourceEntrance) => {
    recordOpened(source.id)
    const action = destinationAction(entrance.destination, ON_MAC)
    if (action.kind === 'url') window.open(action.href, '_blank', 'noopener,noreferrer')
    else if (action.kind === 'app' || action.kind === 'macPath') window.location.href = action.href
    else void copy(entrance.destination)
  }

  // 最近開いたソース（v30 16.3）: ソースを開く入口の動作（タイトルを押す。窓口が2つ以上なら窓口を選ぶ）で、この端末に記録する
  const opened = () => recordOpened(source.id)

  const single = entrances.length === 1 ? entrances[0] : null
  const memo = source.memo && <MemoButton title={source.title} memo={source.memo} />
  const place = location && (
    <span className="source-location">
      {locationColor && <span className="location-dot" style={{ background: locationColor }} aria-hidden="true" />}
      {location}
    </span>
  )
  const titleText = highlight ? highlightText(source.title, highlight) : source.title
  const topics = topicNames && topicNames.length > 0 && (
    <span className="source-topics">
      {topicNames.map((name, i) => (
        <span key={i} className="topic-chip">
          {name}
        </span>
      ))}
    </span>
  )

  let icon: ReactNode
  let titleLine: ReactNode
  let destinationLine: ReactNode = null
  if (single) {
    const action = destinationAction(single.destination, ON_MAC)
    icon = <KindIcon kind={single.kind} size={16} />
    titleLine = (
      <>
        {action.kind === 'url' ? (
          <a className="source-title" href={action.href} target="_blank" rel="noopener noreferrer" onClick={opened}>
            {titleText}
          </a>
        ) : action.kind === 'app' || action.kind === 'macPath' ? (
          // アプリのリンクと、Mac でのパス（ショートカット「ファイルを開く」経由）は、そのまま開く（v14 5.2）
          <a
            className="source-title"
            href={action.href}
            title={action.kind === 'macPath' ? 'ショートカット「ファイルを開く」で開きます' : undefined}
            onClick={opened}
          >
            {titleText}
          </a>
        ) : (
          // 文中の要素として折り返す（ボタン要素だと、折り返したときにメモの印が次の行へ押し出されるため）
          <a
            className="source-title as-text"
            role="button"
            tabIndex={0}
            onClick={() => {
              opened()
              void copy(single.destination)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                opened()
                void copy(single.destination)
              }
            }}
            title="押すと行き先をコピーします"
          >
            {titleText}
          </a>
        )}
        {memo}
        {topics}
        {place}
      </>
    )
    if (!isUrl(single.destination)) {
      destinationLine = (
        <span className="source-destination" title={single.destination}>
          {single.destination}
        </span>
      )
    }
  } else {
    // 窓口が2つ以上: 複数窓口アイコン＋タイトル＋「▾」＋メモの印（v25 13.3）。部品と動きは ⋮ メニューと同じ（Menu）
    icon = <MultiEntranceIcon />
    const chars = [...source.title]
    const titleHead = chars.slice(0, -1).join('')
    const titleTail = chars.at(-1)
    titleLine = (
      <>
        <Menu
          trigger={
            <>
              {/* ▾ だけが次の行に送られないよう、タイトルの最後の1文字とつなげる */}
              <span className="source-title">
                {highlight ? highlightText(titleHead, highlight) : titleHead}
                <span className="nowrap">
                  {titleTail}
                  <Icon name="chevronDown" size={12} className="entrance-caret" />
                </span>
              </span>
            </>
          }
          triggerLabel={`「${source.title}」の窓口を選ぶ（${entrances.length}件）`}
          triggerClassName="entrance-button"
          listClassName="entrance-list"
          align="left"
          offsetX={-12}
          items={sortEntrancesByName(entrances).map((e) => ({
            label: (
              <span className="entrance-item">
                <KindIcon kind={e.kind} size={ENTRANCE_ICON_SIZE()} decorative />
                <span className="entrance-name">{e.name}</span>
              </span>
            ),
            onSelect: () => openEntrance(e),
          }))}
        />
        {memo}
        {topics}
        {place}
      </>
    )
  }

  const moreItems: MenuItem[] = [{ label: '編集', icon: <Icon name="menuEdit" size={15} />, onSelect: () => setModal('edit') }]
  if (menu.kind === 'topic') {
    moreItems.push({ label: 'このトピックから外す', icon: <Icon name="menuPin" size={15} />, onSelect: () => void unlink(source.id, menu.topic) })
  } else if (menu.kind === 'orphan') {
    moreItems.push({ label: 'トピックに入れる', icon: <Icon name="plus" size={15} />, onSelect: () => setModal('insert') })
  } else if (menu.topics.length === 1) {
    const topic = menu.topics[0]
    moreItems.push({ label: `「${topic.name}」から外す`, icon: <Icon name="menuPin" size={15} />, onSelect: () => void unlink(source.id, topic) })
  } else if (menu.topics.length >= 2) {
    moreItems.push({
      label: 'トピックから外す',
      icon: <Icon name="menuPin" size={15} />,
      submenu: sortTopicsByName(menu.topics).map((topic) => ({ label: topic.name, onSelect: () => void unlink(source.id, topic) })),
    })
  }
  moreItems.push({
    label: 'ソースを削除',
    icon: <Icon name="menuDelete" size={15} />,
    onSelect: () => setModal('delete'),
    danger: true,
    separatorBefore: true,
  })

  // 変わった行を光らせる鍵: ソースの id と、トピックの中の行なら所属（ソース × トピック）の鍵（v30。追加された所属の行だけを光らせる）
  const linkTopics = menu.kind === 'topic' ? [menu.topic] : menu.kind === 'memberships' && !location ? menu.topics : []
  const keys = [source.id, ...linkTopics.map((t) => linkKey(source.id, t.id))]
  const refs = (el: HTMLElement | null) => {
    const cleanups = keys.map((k) => rowRef(k)(el))
    return () => cleanups.forEach((c) => c?.())
  }

  return (
    <li className={`source-row${pending ? ' is-pending' : ''}${faded ? ' is-faded' : ''}`} ref={refs}>
      {icon}
      <div className="source-body">
        <div className="source-title-line">{titleLine}</div>
        {error && <p className="form-error">{error}</p>}
      </div>
      {/* 行き先が URL でないときは、タイトルの右に 12px で（スマホは2段目。Figma の部品「ソース行」） */}
      {destinationLine}
      {/*
       * スマホの2段目（Muse の仕様書 v18 21.6）: 行き先・トピックのチップ・「テーマ › トピック」のどれかがある行だけに出す。
       * PC ではタイトルの行の中に出すので、ここは CSS でスマホのときだけ見せる
       */}
      {(destinationLine || topics || place) && (
        <div className="source-sub">
          {destinationLine}
          {topics}
          {place}
        </div>
      )}
      <div className="source-side">
        {/* 「保存中…」は 300ms たっても終わらないときだけフェードで出る（CSS の .wait） */}
        {pending && <span className="saving wait">保存中…</span>}
        <Menu
          // 状態バッジそのものがプルダウンのボタン（▾ は付けない。Figma の部品「ソース行」）
          trigger={<StatusLabel status={source.status} />}
          triggerLabel={`「${source.title}」の状態: ${STATUS_LABELS[source.status]}`}
          triggerClassName="status-button"
          disabled={pending}
          items={STATUS_CHOICES.map((s) => ({
            label: <StatusLabel status={s} />,
            current: s === source.status,
            onSelect: () => void changeStatus(s),
          }))}
        />
        {/* 未所属の画面では、状態の右に藍の「トピックに入れる」を出す（Figma「試作-未所属」） */}
        {menu.kind === 'orphan' && (
          <button type="button" className="insert-link" onClick={() => setModal('insert')} disabled={pending}>
            トピックに入れる
          </button>
        )}
        <MoreMenu label={`「${source.title}」のメニュー`} items={moreItems} />
      </div>

      {modal === 'edit' && (
        <SourceForm source={source} onClose={() => setModal(null)} />
      )}
      {modal === 'insert' && (
        <InsertTopicsModal source={source} onClose={() => setModal(null)} />
      )}
      {modal === 'delete' && (
        <ConfirmDialog
          title="ソースを削除しますか"
          message={<p>「{source.title}」を削除します。所属しているすべてのトピックから消えます。</p>}
          confirmLabel="削除"
          note="削除した直後の5秒間は「元に戻す」で戻せます。"
          // 押したらすぐ閉じる。保存中は行が薄くなり、失敗は画面下の通知で知らせる（v22）
          onConfirm={async () => void remove({ kind: 'source', id: source.id })}
          onClose={() => setModal(null)}
        />
      )}
    </li>
  )
}

/** 文字列の中の検索語（大文字・小文字は区別しない）を <mark> で囲む。見つからなければそのまま */
function highlightText(text: string, query: string): ReactNode {
  const q = query.trim().toLowerCase()
  if (!q) return text
  const lower = text.toLowerCase()
  if (lower.length !== text.length) return text
  const parts: ReactNode[] = []
  let from = 0
  for (let i = lower.indexOf(q); i >= 0; i = lower.indexOf(q, from)) {
    if (i > from) parts.push(text.slice(from, i))
    parts.push(
      <mark key={i} className="hit">
        {text.slice(i, i + q.length)}
      </mark>,
    )
    from = i + q.length
  }
  if (parts.length === 0) return text
  if (from < text.length) parts.push(text.slice(from))
  return parts
}
