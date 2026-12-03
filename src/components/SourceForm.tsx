import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { OperationError } from '../data/operations'
import { sortedThemes, topicIdsOfSource, topicsOfTheme } from '../lib/selectors'
import { KIND_LABELS, SOURCE_KINDS, SOURCE_STATUSES, STATUS_LABELS, type Source, type SourceKind, type SourceStatus } from '../lib/types'
import { errorText } from './errorText'
import { Modal } from './Modal'

type Field = 'title' | 'kind' | 'destination' | 'topicIds' | 'status'
type Errors = Partial<Record<Field | 'form', string>>

/**
 * ソースの追加・編集（仕様書 5.3）。source を渡すと編集。
 * トピックが1件も無いときは保存できないので、トピック作成へ誘導する（onRequestTopic）
 */
export function SourceForm({
  source,
  onClose,
  onRequestTopic,
}: {
  source?: Source
  onClose: () => void
  onRequestTopic: () => void
}) {
  const data = useLoadedData()
  const { save } = useData()
  const [title, setTitle] = useState(source?.title ?? '')
  const [kind, setKind] = useState<SourceKind | ''>(source?.kind ?? '')
  const [destination, setDestination] = useState(source?.destination ?? '')
  const [topicIds, setTopicIds] = useState<string[]>(() => (source ? topicIdsOfSource(data, source.id) : []))
  const [status, setStatus] = useState<SourceStatus>(source?.status ?? 'unused')
  const [memo, setMemo] = useState(source?.memo ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  const hasTopics = data.topics.length > 0

  const toggleTopic = (id: string) =>
    setTopicIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // 足りない項目をすべてフォーム内に出す
    const missing: Errors = {}
    if (!title.trim()) missing.title = 'タイトルを入力してください'
    if (!kind) missing.kind = '種類を選んでください'
    if (!destination.trim()) missing.destination = '行き先を入力してください'
    if (topicIds.length === 0) missing.topicIds = '所属トピックを1つ以上選んでください'
    if (Object.keys(missing).length) return setErrors(missing)

    const input = { title, kind: kind as SourceKind, destination, memo: memo || null, status, topicIds }
    setBusy(true)
    setErrors({})
    try {
      await save((repo) => (source ? repo.updateSource(source.id, input) : repo.addSource(input)))
      onClose()
    } catch (err) {
      // 失敗しても入力は消さない
      const field = err instanceof OperationError ? (err.field as Field | null) : null
      setErrors(field ? { [field]: err instanceof Error ? err.message : '' } : { form: errorText(err) })
      setBusy(false)
    }
  }

  return (
    <Modal title={source ? 'ソースを編集' : 'ソースを追加'} onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} noValidate>
        <label className="field">
          <span>タイトル（必須）</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus aria-invalid={!!errors.title} />
          {errors.title && <span className="form-error">{errors.title}</span>}
        </label>

        <label className="field">
          <span>種類（必須）</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as SourceKind)} aria-invalid={!!errors.kind}>
            <option value="">選んでください</option>
            {SOURCE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
          {errors.kind && <span className="form-error">{errors.kind}</span>}
        </label>

        <label className="field">
          <span>行き先（必須）</span>
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="URL・フォルダのパス・本の置き場所など"
            aria-invalid={!!errors.destination}
          />
          {errors.destination && <span className="form-error">{errors.destination}</span>}
        </label>

        <fieldset className="field">
          <legend>所属トピック（必須・複数選択可）</legend>
          {hasTopics ? (
            <div className="topic-checklist">
              {sortedThemes(data).map((theme) => {
                const topics = topicsOfTheme(data, theme.id)
                if (topics.length === 0) return null
                return (
                  <div key={theme.id} className="topic-group">
                    <div className="topic-group-name">{theme.name}</div>
                    {topics.map((t) => (
                      <label key={t.id} className="check">
                        <input type="checkbox" checked={topicIds.includes(t.id)} onChange={() => toggleTopic(t.id)} />
                        {t.name}
                      </label>
                    ))}
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="form-error">
              先にトピックを作ってください。{' '}
              <button type="button" className="link-button" onClick={onRequestTopic}>
                トピックを追加
              </button>
            </p>
          )}
          {errors.topicIds && hasTopics && <span className="form-error">{errors.topicIds}</span>}
        </fieldset>

        <label className="field">
          <span>状態（必須）</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as SourceStatus)}>
            {SOURCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          {errors.status && <span className="form-error">{errors.status}</span>}
        </label>

        <label className="field">
          <span>一言メモ（任意）</span>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} />
        </label>

        {errors.form && <p className="form-error">{errors.form}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            キャンセル
          </button>
          <button type="submit" className="primary" disabled={busy || !hasTopics}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
