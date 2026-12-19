import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { OperationError } from '../data/operations'
import { sortedThemes } from '../lib/selectors'
import { addedId } from '../lib/sourceViews'
import type { Topic } from '../lib/types'
import { errorText } from './errorText'
import { Icon, PinMark } from './Icons'
import { FormActions, Modal } from './Modal'

/**
 * トピックの追加・名前変更（仕様書 v8 5.3）。
 * - 追加（v35。Muse の仕様書 v9 18.1。Figma「追補8-トピックを追加（テーマ画面から・チップに統一）」）: 小さいモーダル（幅 480px）。
 *   テーマをチップで1つ選び（お気に入りのテーマには★）、名前を入れて「追加」。どの入口から開いても同じ形。
 *   defaultThemeId があればそのテーマを選んだ状態、無ければ未選択。作ったら onCreated に新しいトピックの id を渡す
 * - 名前変更: 名前と所属テーマ（プルダウン）。今までどおり
 * 保存の失敗（名前の重複・競合でほかの画面の変更を残したときなど）はモーダルの中に出し、入力を残して開いたままにする
 */
export function TopicForm({
  topic,
  defaultThemeId,
  onClose,
  onCreated,
  returnFocus,
}: {
  topic?: Topic
  defaultThemeId?: string | null
  onClose: () => void
  /** 作ったトピックの id（フォームの中から開いたとき、そのトピックを選んだ状態に戻すため。v35） */
  onCreated?: (topicId: string) => void
  returnFocus?: () => HTMLElement | null
}) {
  const data = useLoadedData()
  const { save } = useData()
  const themes = sortedThemes(data)
  const [name, setName] = useState(topic?.name ?? '')
  const [themeId, setThemeId] = useState<string>(topic?.themeId ?? defaultThemeId ?? (topic ? (themes[0]?.id ?? '') : ''))
  const [errors, setErrors] = useState<{ name?: string; themeId?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  // 選んでいたテーマが別の端末で消えたら、未選択として扱う
  const liveThemeId = themes.some((t) => t.id === themeId) ? themeId : ''

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // 重ねて開いたとき、下のフォーム（ソースのフォーム）に送信を伝えない（v35）
    e.stopPropagation()
    const missing: typeof errors = {}
    if (!liveThemeId) missing.themeId = topic ? '所属テーマを選んでください' : 'テーマを選んでください'
    if (!name.trim()) missing.name = 'トピック名を入力してください'
    if (missing.name || missing.themeId) return setErrors(missing)
    setBusy(true)
    setErrors({})
    const before = data.topics
    try {
      const after = await save((repo) => (topic ? repo.renameTopic(topic.id, liveThemeId, name) : repo.addTopic(liveThemeId, name)))
      const createdId = topic ? null : addedId(before, after.topics, (t) => t.themeId === liveThemeId)
      onClose()
      if (createdId) onCreated?.(createdId)
    } catch (err) {
      // 失敗しても入力は消さず、モーダルも閉じない
      // 名前の重複は欄の下に（Figma「試作-フォームの上でトピックを追加」）。それ以外の失敗はボタンの上に
      setErrors(err instanceof OperationError && err.field === 'name' ? { name: err.message } : { form: errorText(err) })
      setBusy(false)
    }
  }

  const close = busy ? () => {} : onClose

  if (themes.length === 0) {
    return (
      <Modal title={topic ? 'トピックの名前を変更' : 'トピックを追加'} onClose={close} className={topic ? undefined : 'small-modal'} returnFocus={returnFocus} sheet>
        <p className="confirm-message">先にテーマを作ってください。</p>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            閉じる
          </button>
        </div>
      </Modal>
    )
  }

  const nameField = (
    <label className="field">
      <span className="field-label">{topic ? '名前' : 'トピック名'}</span>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="トピック名" autoFocus aria-invalid={!!errors.name} />
      {errors.name && !errors.form && (
        <span className="form-error field-error">
          <Icon name="warning" size={14} />
          {errors.name}
        </span>
      )}
    </label>
  )

  if (topic) {
    return (
      <Modal title="トピックの名前を変更" onClose={close} sheet>
        <form onSubmit={submit} noValidate>
          {nameField}
          <label className="field">
            <span className="field-label">テーマ</span>
            <select value={liveThemeId} onChange={(e) => setThemeId(e.target.value)} aria-invalid={!!errors.themeId}>
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {errors.themeId && <span className="form-error">{errors.themeId}</span>}
          </label>
          {errors.form && <p className="form-error">{errors.form}</p>}
          <FormActions busy={busy} onCancel={onClose} />
        </form>
      </Modal>
    )
  }

  return (
    <Modal title="トピックを追加" onClose={close} className="small-modal" returnFocus={returnFocus} sheet>
      <form onSubmit={submit} noValidate>
        <fieldset className="field">
          <legend className="field-label">テーマ</legend>
          <div className="choices">
            {themes.map((t) => {
              const on = liveThemeId === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`choice${on ? ' selected' : ''}${t.favorite ? ' has-star' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    setThemeId(t.id)
                    setErrors((er) => ({ ...er, themeId: undefined }))
                  }}
                >
                  {/* お気に入りのテーマは文字の前に★（12px。追補7のチップと同じ） */}
                  {on && <Icon name="check" size={12} className="choice-check" />}
                  {t.favorite && <PinMark size={12} />}
                  {t.name}
                </button>
              )
            })}
          </div>
          {errors.themeId && <span className="form-error">{errors.themeId}</span>}
        </fieldset>
        {nameField}
        {errors.form && <p className="form-error">{errors.form}</p>}
        <FormActions busy={busy} onCancel={onClose} submitLabel="作成" />
      </form>
    </Modal>
  )
}
