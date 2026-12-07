import { useState, type ReactNode } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { destinationAction, isMacDevice } from '../lib/destination'
import { entrancesOfSource, isUrl, sortEntrancesByName } from '../lib/selectors'
import { STATUS_CHOICES, STATUS_COLORS, STATUS_LABELS, type Source, type SourceEntrance, type SourceStatus } from '../lib/types'
import { KindIcon, MultiEntranceIcon } from './KindIcon'
import { MemoButton } from './MemoButton'
import { Menu, MoreMenu } from './Menu'
import { ConfirmDialog } from './Modal'
import { SourceForm } from './SourceForm'
import { StatusLabel } from './StatusLabel'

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
  onRequestTopic,
  topicNames,
}: {
  source: Source
  onRequestTopic: () => void
  topicNames?: string[]
}) {
  const data = useLoadedData()
  const { saveListChange, notifyCopy, remove, isPending, rowRef } = useData()
  const [modal, setModal] = useState<'edit' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 状態の変更・削除の保存中（300ms を超えたら行を薄くする。失敗は画面下の通知。v22）
  const pending = isPending(source.id)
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
    const action = destinationAction(entrance.destination, ON_MAC)
    if (action.kind === 'url') window.open(action.href, '_blank', 'noopener,noreferrer')
    else if (action.kind === 'app' || action.kind === 'macPath') window.location.href = action.href
    else void copy(entrance.destination)
  }

  const single = entrances.length === 1 ? entrances[0] : null
  const memo = source.memo && <MemoButton title={source.title} memo={source.memo} />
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
    icon = <KindIcon kind={single.kind} />
    titleLine = (
      <>
        {action.kind === 'url' ? (
          <a className="source-title" href={action.href} target="_blank" rel="noopener noreferrer">
            {source.title}
          </a>
        ) : action.kind === 'app' || action.kind === 'macPath' ? (
          // アプリのリンクと、Mac でのパス（ショートカット「ファイルを開く」経由）は、そのまま開く（v14 5.2）
          <a
            className="source-title"
            href={action.href}
            title={action.kind === 'macPath' ? 'ショートカット「ファイルを開く」で開きます' : undefined}
          >
            {source.title}
          </a>
        ) : (
          // 文中の要素として折り返す（ボタン要素だと、折り返したときにメモの印が次の行へ押し出されるため）
          <a
            className="source-title as-text"
            role="button"
            tabIndex={0}
            onClick={() => void copy(single.destination)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                void copy(single.destination)
              }
            }}
            title="押すと行き先をコピーします"
          >
            {source.title}
          </a>
        )}
        {memo}
        {topics}
      </>
    )
    if (!isUrl(single.destination)) {
      destinationLine = (
        <div className="source-destination" title={single.destination}>
          {single.destination}
        </div>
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
                {titleHead}
                <span className="nowrap">
                  {titleTail}
                  <span className="caret entrance-caret" aria-hidden="true">
                    ▾
                  </span>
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
      </>
    )
  }

  return (
    <li className={`source-row${pending ? ' is-pending' : ''}`} ref={rowRef(source.id)}>
      {icon}
      <div className="source-body">
        <div className="source-title-line">{titleLine}</div>
        {destinationLine}
        {error && <p className="form-error">{error}</p>}
      </div>
      <div className="source-side">
        {/* 「保存中…」は 300ms たっても終わらないときだけフェードで出る（CSS の .wait） */}
        {pending && <span className="saving wait">保存中…</span>}
        <Menu
          trigger={
            <>
              <StatusLabel status={source.status} />
              {/* ▾ も状態色（v17。画面案 D-状態プルダウン） */}
              <span className="caret" aria-hidden="true" style={{ color: STATUS_COLORS[source.status] }}>
                ▾
              </span>
            </>
          }
          triggerLabel={`「${source.title}」の状態: ${STATUS_LABELS[source.status]}`}
          triggerClassName="status-button"
          disabled={pending}
          items={STATUS_CHOICES.map((s) => ({
            label: <StatusLabel status={s} />,
            current: s === source.status,
            onSelect: () => void changeStatus(s),
          }))}
        />
        <MoreMenu
          label={`「${source.title}」のメニュー`}
          items={[
            { label: '編集', onSelect: () => setModal('edit') },
            { label: '削除', onSelect: () => setModal('delete'), danger: true },
          ]}
        />
      </div>

      {modal === 'edit' && (
        <SourceForm
          source={source}
          onClose={() => setModal(null)}
          onRequestTopic={() => {
            setModal(null)
            onRequestTopic()
          }}
        />
      )}
      {modal === 'delete' && (
        <ConfirmDialog
          title="ソースを削除しますか"
          message={<p>「{source.title}」を削除します。所属しているすべてのトピックから消えます。</p>}
          confirmLabel="削除"
          // 押したらすぐ閉じる。保存中は行が薄くなり、失敗は画面下の通知で知らせる（v22）
          onConfirm={async () => void remove({ kind: 'source', id: source.id })}
          onClose={() => setModal(null)}
        />
      )}
    </li>
  )
}
