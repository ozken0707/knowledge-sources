import { useState, type FormEvent } from 'react'
import { useData } from '../data/DataContext'
import type { Theme } from '../lib/types'
import { errorText } from './errorText'
import { Modal } from './Modal'

/** テーマの追加・名前変更（仕様書 5.3）。theme を渡すと名前変更 */
export function ThemeForm({ theme, onClose }: { theme?: Theme; onClose: () => void }) {
  const { save } = useData()
  const [name, setName] = useState(theme?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('テーマ名を入力してください')
    setBusy(true)
    setError(null)
    try {
      await save((repo) => (theme ? repo.renameTheme(theme.id, name) : repo.addTheme(name)))
      onClose()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={theme ? 'テーマの名前を変更' : 'テーマを追加'} onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} noValidate>
        <label className="field">
          <span>テーマ名（必須）</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={!!error} />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={busy}>
            キャンセル
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
