import { useState } from 'react'
import { useData } from '../data/DataContext'
import { isUrl } from '../lib/selectors'
import { KIND_LABELS, SOURCE_STATUSES, STATUS_LABELS, type Source, type SourceStatus } from '../lib/types'
import { errorText } from './errorText'
import { ConfirmDialog } from './Modal'
import { SourceForm } from './SourceForm'

/** ソース1行（仕様書 5.2）: 種類ラベル／タイトル／状態／一言メモ。テーマ画面と未所属一覧で共通 */
export function SourceRow({ source, onRequestTopic }: { source: Source; onRequestTopic: () => void }) {
  const { save } = useData()
  const [modal, setModal] = useState<'edit' | 'delete' | null>(null)
  const [statusBusy, setStatusBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const changeStatus = async (status: SourceStatus) => {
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
    try {
      await navigator.clipboard.writeText(source.destination)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('コピーできませんでした。行き先を長押し（右クリック）して選択してください')
    }
  }

  return (
    <li className={`source-row status-${source.status}`}>
      <div className="source-main">
        <span className="kind-label">{KIND_LABELS[source.kind]}</span>
        <span className="source-title">
          {isUrl(source.destination) ? (
            <a href={source.destination} target="_blank" rel="noopener noreferrer">
              {source.title}
            </a>
          ) : (
            source.title
          )}
        </span>
        <select
          className="status-select"
          value={source.status}
          disabled={statusBusy}
          onChange={(e) => void changeStatus(e.target.value as SourceStatus)}
          aria-label={`「${source.title}」の状態`}
        >
          {SOURCE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      {source.memo && <div className="source-memo">{source.memo}</div>}
      {!isUrl(source.destination) && (
        <div className="source-destination">
          <span className="destination-text">{source.destination}</span>
          <button type="button" className="small" onClick={copy}>
            {copied ? 'コピーしました' : 'コピー'}
          </button>
        </div>
      )}
      <div className="row-actions">
        <button type="button" className="small" onClick={() => setModal('edit')}>
          編集
        </button>
        <button type="button" className="small" onClick={() => setModal('delete')}>
          削除
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}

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
          title="ソースを削除"
          message={<p>ソース「{source.title}」を削除します。所属しているすべてのトピックから消えます。</p>}
          confirmLabel="削除する"
          onConfirm={() => save((repo) => repo.deleteSource(source.id))}
          onClose={() => setModal(null)}
        />
      )}
    </li>
  )
}
