import { useState, type FormEvent } from 'react'
import { useData, useLoadedData } from '../data/DataContext'
import { OperationError } from '../data/operations'
import { addedId } from '../lib/sourceViews'
import { defaultThemeColor } from '../lib/themeColors'
import { THEME_COLORS, type Theme } from '../lib/types'
import { errorText } from './errorText'
import { Icon } from './Icons'
import { FieldError, FormActions, Modal } from './Modal'

/**
 * テーマの追加・名前変更・色の変更（仕様書 v8 5.3。画面案 D-テーマ追加）。
 * - add: 名前と色。色の初期値は未使用の色のうちパレットで先頭のもの（無ければ先頭の色）
 * - rename: 名前だけ／ color: 色だけ（⋮ メニューの「名前変更」「色の変更」）
 * - onCreated（v35 18.1）: 追加で作ったテーマの id を渡す（ソースのフォームから開いたとき、続けて「トピックを追加」を開くため）
 */
export function ThemeForm({
  mode,
  theme,
  onClose,
  onCreated,
}: {
  mode: 'add' | 'rename' | 'color'
  theme?: Theme
  onClose: () => void
  onCreated?: (themeId: string) => void
}) {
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
    // 重ねて開いたとき、下のフォーム（ソースのフォーム）に送信を伝えない（v35）
    e.stopPropagation()
    if (showName && !name.trim()) return setErrors({ name: 'テーマ名を入力してください' })
    setBusy(true)
    setErrors({})
    const before = data.themes
    try {
      const after = await save((repo) =>
        mode === 'add'
          ? repo.addTheme(name, color)
          : mode === 'rename'
            ? repo.renameTheme(theme!.id, name)
            : repo.setThemeColor(theme!.id, color),
      )
      const createdId = mode === 'add' ? addedId(before, after.themes, () => true) : null
      onClose()
      if (createdId) onCreated?.(createdId)
    } catch (err) {
      // 失敗しても入力は消さない
      setErrors(err instanceof OperationError && err.field === 'name' ? { name: err.message, form: errorText(err) } : { form: errorText(err) })
      setBusy(false)
    }
  }

  const title = mode === 'add' ? 'テーマを追加' : mode === 'rename' ? 'テーマの名前を変更' : 'テーマの色を変更'
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose} className="theme-modal" sheet>
      <form onSubmit={submit} noValidate>
        {/* 色の変更: どのテーマかを 縦線（テーマの色）＋名前 14px Bold で示す（Figma「試作-テーマの色を変更」） */}
        {mode === 'color' && theme && (
          <p className="theme-modal-subject" style={{ ['--bar' as string]: color }}>
            {theme.name}
          </p>
        )}
        {showName && (
          <label className="field">
            <span className="field-label">{mode === 'add' ? 'テーマ名' : '名前'}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="テーマ名"
              autoFocus
              aria-invalid={!!errors.name}
            />
            {errors.name && !errors.form && <FieldError>{errors.name}</FieldError>}
          </label>
        )}
        {showColor && (
          <fieldset className="field">
            <legend className={mode === 'color' ? 'field-label visually-hidden' : 'field-label'}>色</legend>
            <div className="swatches" role="radiogroup">
              {THEME_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={color === c.value}
                  className="swatch-choice"
                  onClick={() => setColor(c.value)}
                >
                  {/* 色の四角 32px・角丸 8。選んだ色には白いチェック。下に色の名前 11px（Figma の色見本） */}
                  <span className="swatch" style={{ background: c.value }}>
                    {color === c.value && <Icon name="check" size={16} />}
                  </span>
                  <span className="swatch-label">{c.label}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {mode !== 'rename' && (
        <p className="theme-modal-note">
          {mode === 'color'
            ? '「変更」を押すと一覧の色が変わります。同じ色のテーマがあってもかまいません。'
            : mode === 'add'
              ? `色はほかのテーマと同じでもかまいません。テーマは名前で見分けます。${onCreated ? '作ったあと、続けてこのテーマのトピックを作れます。' : ''}`
              : null}
        </p>
        )}
        {errors.form && <p className="form-error">{errors.form}</p>}
        <FormActions busy={busy} onCancel={onClose} submitLabel={mode === 'add' ? '作成' : mode === 'color' ? '変更' : '保存'} />
      </form>
    </Modal>
  )
}
