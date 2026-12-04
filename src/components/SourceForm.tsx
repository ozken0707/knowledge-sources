import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { OperationError } from '../data/operations'
import { sortedThemes, topicIdsOfSource, topicsOfTheme } from '../lib/selectors'
import { KIND_LABELS, SOURCE_KINDS, STATUS_CHOICES, STATUS_LABELS, type Source, type SourceKind, type SourceStatus } from '../lib/types'
import { errorText } from './errorText'
import { FormActions, Modal } from './Modal'

type Field = 'title' | 'kind' | 'destination' | 'topicIds' | 'status'
type Errors = Partial<Record<Field | 'form', string>>

/** 選択肢を丸い札で並べる（画面案 D-ソース追加） */
function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`choice${selected ? ' selected' : ''}`} aria-pressed={selected} onClick={onClick}>
      {children}
    </button>
  )
}

/**
 * ソースの追加・編集（仕様書 v8 5.3。画面案 D-ソース追加）。source を渡すと編集。
 * 所属トピックはテーマ名付きで一覧し、並びは辞書順（テーマ名→トピック名）。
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
    if (topicIds.length === 0) missing.topicIds = 'トピックを1つ以上選んでください'
    if (Object.keys(missing).length) return setErrors(missing)

    const input = { title, kind: kind as SourceKind, destination, memo: memo || null, status, topicIds }
    setBusy(true)
    setErrors({})
    try {
      await save((repo) => (source ? repo.updateSource(source.id, input) : repo.addSource(input)))
      onClose()
    } catch (err) {
      // 失敗しても入力は消さない。「保存できませんでした」と理由を短く出す
      const field = err instanceof OperationError ? (err.field as Field | null) : null
      setErrors(field ? { [field]: (err as Error).message, form: errorText(err) } : { form: errorText(err) })
      setBusy(false)
    }
  }

  return (
    <Modal title={source ? 'ソースを編集' : 'ソースを追加'} onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">タイトル</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ソースのタイトル"
            autoFocus
            aria-invalid={!!errors.title}
          />
          {errors.title && <span className="form-error">{errors.title}</span>}
        </label>

        <fieldset className="field">
          <legend className="field-label">種類</legend>
          <div className="choices">
            {SOURCE_KINDS.map((k) => (
              <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>
                {KIND_LABELS[k]}
              </Chip>
            ))}
          </div>
          {errors.kind && <span className="form-error">{errors.kind}</span>}
        </fieldset>

        <label className="field">
          <span className="field-label">行き先</span>
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="URL やパス"
            aria-invalid={!!errors.destination}
          />
          {errors.destination && <span className="form-error">{errors.destination}</span>}
        </label>

        <fieldset className="field">
          <legend className="field-label">トピック（複数えらべます）</legend>
          {hasTopics ? (
            <div className="topic-choices">
              {sortedThemes(data).map((theme) => {
                const topics = topicsOfTheme(data, theme.id)
                if (topics.length === 0) return null
                return (
                  <div key={theme.id} className="topic-group">
                    <div className="topic-group-name">
                      <span className="mini-bar" style={{ background: theme.color }} aria-hidden="true" />
                      {theme.name}
                    </div>
                    <div className="choices">
                      {topics.map((t) => (
                        <Chip key={t.id} selected={topicIds.includes(t.id)} onClick={() => toggleTopic(t.id)}>
                          {t.name}
                        </Chip>
                      ))}
                    </div>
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

        <fieldset className="field">
          <legend className="field-label">状態</legend>
          <div className="choices">
            {STATUS_CHOICES.map((s) => (
              <Chip key={s} selected={status === s} onClick={() => setStatus(s)}>
                {STATUS_LABELS[s]}
              </Chip>
            ))}
          </div>
          {errors.status && <span className="form-error">{errors.status}</span>}
        </fieldset>

        <label className="field">
          <span className="field-label">一言メモ（任意）</span>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={2} placeholder="メモ" />
        </label>

        {errors.form && <p className="form-error">{errors.form}</p>}
        <FormActions busy={busy} onCancel={onClose} submitDisabled={!hasTopics} />
      </form>
    </Modal>
  )
}
