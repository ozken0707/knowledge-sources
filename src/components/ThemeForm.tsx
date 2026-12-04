import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { OperationError } from '../data/operations'
import { defaultThemeColor } from '../lib/themeColors'
import { THEME_COLORS, type Theme } from '../lib/types'
import { errorText } from './errorText'
import { FormActions, Modal } from './Modal'

/**
 * テーマの追加・名前変更・色の変更（仕様書 v8 5.3。画面案 D-テーマ追加）。
 * - add: 名前と色。色の初期値は未使用の色のうちパレットで先頭のもの（無ければ先頭の色）
 * - rename: 名前だけ／ color: 色だけ（⋮ メニューの「名前変更」「色の変更」）
 */
export function ThemeForm({ mode, theme, onClose }: { mode: 'add' | 'rename' | 'color'; theme?: Theme; onClose: () => void }) {
  const data = useLoadedData()
  const { save } = useData()
  const [name, setName] = useState(theme?.name ?? '')
  const [color, setColor] = useState(() => theme?.color ?? defaultThemeColor(data.themes.map((t) => t.color)))
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const showName = mode !== 'color'
  const showColor = mode !== 'rename'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (showName && !name.trim()) return setErrors({ name: 'テーマ名を入力してください' })
    setBusy(true)
    setErrors({})
    try {
      await save((repo) =>
        mode === 'add'
          ? repo.addTheme(name, color)
          : mode === 'rename'
            ? repo.renameTheme(theme!.id, name)
            : repo.setThemeColor(theme!.id, color),
      )
      onClose()
    } catch (err) {
      // 失敗しても入力は消さない
      setErrors(err instanceof OperationError && err.field === 'name' ? { name: err.message, form: errorText(err) } : { form: errorText(err) })
      setBusy(false)
    }
  }

  const title = mode === 'add' ? 'テーマを追加' : mode === 'rename' ? 'テーマの名前を変更' : 'テーマの色を変更'
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <form onSubmit={submit} noValidate>
        {showName && (
          <label className="field">
            <span className="field-label">名前</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="テーマ名"
              autoFocus
              aria-invalid={!!errors.name}
            />
            {errors.name && !errors.form && <span className="form-error">{errors.name}</span>}
          </label>
        )}
        {showColor && (
          <fieldset className="field">
            <legend className="field-label">色</legend>
            <div className="swatches" role="radiogroup">
              {THEME_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={color === c.value}
                  aria-label={c.label}
                  title={c.label}
                  className="swatch"
                  style={{ background: c.value }}
                  onClick={() => setColor(c.value)}
                />
              ))}
            </div>
          </fieldset>
        )}
        {errors.form && <p className="form-error">{errors.form}</p>}
        <FormActions busy={busy} onCancel={onClose} />
      </form>
    </Modal>
  )
}
