import { useState } from 'react'
import { useData } from '../data/DataContext'
import { destinationAction, isMacDevice } from '../lib/destination'
import { isUrl } from '../lib/selectors'
import { KIND_LABELS, STATUS_CHOICES, STATUS_COLORS, STATUS_LABELS, type Source, type SourceStatus } from '../lib/types'
import { errorText } from './errorText'
import { MemoButton } from './MemoButton'
import { Menu, MoreMenu } from './Menu'
import { ConfirmDialog } from './Modal'
import { SourceForm } from './SourceForm'
import { StatusLabel } from './StatusLabel'

const ON_MAC = isMacDevice()


/**
 * ソース1行（仕様書 v13 5.2）: 種類ラベル／タイトル／状態。テーマ画面・未所属一覧・検索結果で共通。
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
  const { save, notify, remove } = useData()
  const [modal, setModal] = useState<'edit' | 'delete' | null>(null)
  const [statusBusy, setStatusBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changeStatus = async (status: SourceStatus) => {
    if (status === source.status) return
    setStatusBusy(true)
    setError(null)
    try {
      await save((repo) => repo.setSourceStatus(source.id, status))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setStatusBusy(false)
    }
  }

  const copy = async () => {
    setError(null)
    try {
      await navigator.clipboard.writeText(source.destination)
      notify('コピーしました')
    } catch {
      // コピーできないときだけ、手で選べるよう行き先を出す
      setError(`コピーできませんでした。行き先: ${source.destination}`)
    }
  }

  const kindLabel = KIND_LABELS[source.kind]
  const url = isUrl(source.destination)
  const action = destinationAction(source.destination, ON_MAC)
  return (
    <li className="source-row">
      <span className="kind-chip" title={kindLabel}>
        {kindLabel}
      </span>
      <div className="source-body">
        <div className="source-title-line">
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
              onClick={() => void copy()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  void copy()
                }
              }}
              title="押すと行き先をコピーします"
            >
              {source.title}
            </a>
          )}
          {source.memo && <MemoButton title={source.title} memo={source.memo} />}
          {topicNames && topicNames.length > 0 && (
            <span className="source-topics">
              {topicNames.map((name, i) => (
                <span key={i} className="topic-chip">
                  {name}
                </span>
              ))}
            </span>
          )}
        </div>
        {!url && (
          <div className="source-destination" title={source.destination}>
            {source.destination}
          </div>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
      <div className="source-side">
        {statusBusy && <span className="saving">保存中…</span>}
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
          disabled={statusBusy}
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
          onConfirm={() => remove({ kind: 'source', id: source.id })}
          onClose={() => setModal(null)}
        />
      )}
    </li>
  )
}
