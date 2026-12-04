import { useState } from 'react'
import { useData } from '../data/DataContext'
import { isUrl } from '../lib/selectors'
import { KIND_LABELS, STATUS_CHOICES, STATUS_COLORS, STATUS_LABELS, type Source, type SourceStatus } from '../lib/types'
import { errorText } from './errorText'
import { Menu, MoreMenu } from './Menu'
import { ConfirmDialog } from './Modal'
import { SourceForm } from './SourceForm'

/** 状態の表示: 色の点（●）＋英語の文字（仕様書 v8 5.2） */
export function StatusLabel({ status }: { status: SourceStatus }) {
  return (
    <span className="status-label" style={{ color: STATUS_COLORS[status] }}>
      <span className="status-dot" aria-hidden="true">●</span>
      {STATUS_LABELS[status]}
    </span>
  )
}

/**
 * ソース1行（仕様書 v8 5.2）: 種類ラベル／タイトル／状態／一言メモ。テーマ画面と未所属一覧で共通。
 * タイトル自体が行き先へのリンク（URL でなければ押すと行き先をコピーする）。行き先の文字列は行に出さない
 */
export function SourceRow({ source, onRequestTopic }: { source: Source; onRequestTopic: () => void }) {
  const { save, notify } = useData()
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
  return (
    <li className="source-row">
      <span className="kind-chip" title={kindLabel}>
        {kindLabel}
      </span>
      <div className="source-body">
        {isUrl(source.destination) ? (
          <a className="source-title" href={source.destination} target="_blank" rel="noopener noreferrer">
            {source.title}
          </a>
        ) : (
          <button type="button" className="source-title as-text" onClick={copy} title="押すと行き先をコピーします">
            {source.title}
          </button>
        )}
        {source.memo && <div className="source-memo">{source.memo}</div>}
        {error && <p className="form-error">{error}</p>}
      </div>
      <div className="source-side">
        {statusBusy && <span className="saving">保存中…</span>}
        <Menu
          trigger={
            <>
              <StatusLabel status={source.status} />
              <span className="caret" aria-hidden="true">▾</span>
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
          onConfirm={() => save((repo) => repo.deleteSource(source.id))}
          onClose={() => setModal(null)}
        />
      )}
    </li>
  )
}
