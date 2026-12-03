import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { sortedThemes } from '../lib/selectors'
import type { Topic } from '../lib/types'
import { errorText } from './errorText'
import { Modal } from './Modal'

/**
 * トピックの追加・名前変更（仕様書 5.3）。名前と所属テーマを選ぶ。
 * テーマ画面から追加する場合は defaultThemeId をそのテーマにする
 */
export function TopicForm({ topic, defaultThemeId, onClose }: { topic?: Topic; defaultThemeId?: string; onClose: () => void }) {
  const data = useLoadedData()
  const { save } = useData()
  const themes = sortedThemes(data)
  const [name, setName] = useState(topic?.name ?? '')
  const [themeId, setThemeId] = useState(topic?.themeId ?? defaultThemeId ?? themes[0]?.id ?? '')
  const [errors, setErrors] = useState<{ name?: string; themeId?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const missing: typeof errors = {}
    if (!name.trim()) missing.name = 'トピック名を入力してください'
    if (!themeId) missing.themeId = '所属テーマを選んでください'
    if (missing.name || missing.themeId) return setErrors(missing)
    setBusy(true)
    setErrors({})
    try {
      await save((repo) => (topic ? repo.renameTopic(topic.id, themeId, name) : repo.addTopic(themeId, name)))
      onClose()
    } catch (err) {
      setErrors({ form: errorText(err) })
      setBusy(false)
    }
  }

  return (
    <Modal title={topic ? 'トピックを編集' : 'トピックを追加'} onClose={busy ? () => {} : onClose}>
      {themes.length === 0 ? (
        <>
          <p>先にテーマを作ってください。</p>
          <div className="modal-actions">
            <button type="button" onClick={onClose}>
              閉じる
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span>トピック名（必須）</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={!!errors.name} />
            {errors.name && <span className="form-error">{errors.name}</span>}
          </label>
          <label className="field">
            <span>所属テーマ（必須）</span>
            <select value={themeId} onChange={(e) => setThemeId(e.target.value)} aria-invalid={!!errors.themeId}>
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {errors.themeId && <span className="form-error">{errors.themeId}</span>}
          </label>
          {errors.form && <p className="form-error">{errors.form}</p>}
          <div className="modal-actions">
            <button type="button" onClick={onClose} disabled={busy}>
              キャンセル
            </button>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
