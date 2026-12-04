import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { OperationError } from '../data/operations'
import { inferKind, kindOfDriveItem } from '../lib/destination'
import { sortedThemes, topicIdsOfSource, topicsOfTheme } from '../lib/selectors'
import { KIND_LABELS, SOURCE_KINDS, STATUS_CHOICES, STATUS_LABELS, type Source, type SourceKind, type SourceStatus } from '../lib/types'
import { errorText } from './errorText'
import { Menu } from './Menu'
import { FormActions, Modal } from './Modal'
import { StatusLabel } from './StatusLabel'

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
 * ソースの追加・編集（仕様書 v14 5.3。画面案 D-ソース追加）。source を渡すと編集。
 * 所属トピックはテーマ名付きで一覧し、並びは辞書順（テーマ名→トピック名）。テーマ画面から開いたとき（contextThemeId）は
 * そのテーマを先頭に出し、そのテーマのトピックが1つだけならそれを初期選択する（2026-12-04 本人決定）。
 * 種類は行き先から推定して初期選択する（本人が種類を選んだあとは変えない）。
 * トピックが1件も無いときは保存できないので、トピック作成へ誘導する（onRequestTopic）
 */
export function SourceForm({
  source,
  contextThemeId,
  onClose,
  onRequestTopic,
}: {
  source?: Source
  /** 追加を開いた画面のテーマ（テーマ画面から開いたとき） */
  contextThemeId?: string
  onClose: () => void
  onRequestTopic: () => void
}) {
  const data = useLoadedData()
  const { save, pickDriveItem } = useData()
  const [title, setTitle] = useState(source?.title ?? '')
  const [kind, setKind] = useState<SourceKind | ''>(source?.kind ?? '')
  // 種類を本人が選んだら、行き先からの推定で上書きしない（編集のときは最初から本人の選択）
  const [kindTouched, setKindTouched] = useState(!!source)
  const [destination, setDestination] = useState(source?.destination ?? '')
  const [picking, setPicking] = useState(false)
  const [topicIds, setTopicIds] = useState<string[]>(() => {
    if (source) return topicIdsOfSource(data, source.id)
    const own = contextThemeId ? topicsOfTheme(data, contextThemeId) : []
    return own.length === 1 ? [own[0].id] : []
  })
  const [status, setStatus] = useState<SourceStatus>(source?.status ?? 'unused')
  const [memo, setMemo] = useState(source?.memo ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  const hasTopics = data.topics.length > 0
  const themes = sortedThemes(data)
  const orderedThemes = contextThemeId
    ? [...themes.filter((t) => t.id === contextThemeId), ...themes.filter((t) => t.id !== contextThemeId)]
    : themes

  const changeDestination = (value: string) => {
    setDestination(value)
    if (!kindTouched) setKind(inferKind(value) ?? '')
  }

  const pickFromDrive = async () => {
    if (!pickDriveItem) return
    setPicking(true)
    setErrors((e) => ({ ...e, destination: undefined }))
    try {
      const item = await pickDriveItem()
      if (!item) return
      // 行き先だけを入れる。タイトルは自動で入れない（本人が指定する）
      setDestination(item.url)
      if (!kindTouched) setKind(kindOfDriveItem(item.mimeType, item.url))
    } catch (err) {
      setErrors((e) => ({ ...e, destination: errorText(err) }))
    } finally {
      setPicking(false)
    }
  }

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
              <Chip
                key={k}
                selected={kind === k}
                onClick={() => {
                  setKind(k)
                  setKindTouched(true)
                }}
              >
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
            onChange={(e) => changeDestination(e.target.value)}
            placeholder="URL やパス"
            aria-invalid={!!errors.destination}
          />
        </label>
        {/* API キーなどが無いときは出さない（v14 5.3） */}
        {pickDriveItem && (
          <div className="field drive-pick">
            <button type="button" className="drive-pick-button" onClick={() => void pickFromDrive()} disabled={picking || busy}>
              {picking ? '開いています…' : 'GoogleDriveから選ぶ'}
            </button>
          </div>
        )}
        {errors.destination && <p className="form-error field-error-after">{errors.destination}</p>}

        <fieldset className="field">
          <legend className="field-label">トピック（複数えらべます）</legend>
          {hasTopics ? (
            <div className="topic-choices">
              {orderedThemes.map((theme) => {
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

        {/* 状態は一覧のプルダウンと同じ見た目（色の点＋英語。v14 5.3） */}
        <div className="field">
          <span className="field-label" id="source-status-label">
            状態
          </span>
          <div className="status-field">
            <Menu
              trigger={
                <>
                  <StatusLabel status={status} />
                  <span className="caret" aria-hidden="true">▾</span>
                </>
              }
              triggerLabel={`状態: ${STATUS_LABELS[status]}`}
              triggerClassName="status-button"
              align="left"
              items={STATUS_CHOICES.map((s) => ({
                label: <StatusLabel status={s} />,
                current: s === status,
                onSelect: () => setStatus(s),
              }))}
            />
          </div>
          {errors.status && <span className="form-error">{errors.status}</span>}
        </div>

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
