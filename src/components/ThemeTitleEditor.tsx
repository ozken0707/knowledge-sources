import { useState } from 'react'
import { useData } from '../data/DataContext'
import type { Theme } from '../lib/types'
import { errorText } from './errorText'
import { FieldError } from './Modal'

/**
 * テーマ名の変更（v39 単位12c。Figma「試作-テーマ名の変更」）: 見出し帯の題名がそのまま入力欄になる。
 * 欄は 白・枠 #5E6AD2（藍）・角丸 8・題名と同じ大きさ。下に「Enter で保存・Esc で取り消し」（12px #6B7079）。
 * 欄の外を押したときも保存する（名前が空・変わっていなければ取り消し）。失敗は欄の下に出し、入力を残す
 */
export function ThemeTitleEditor({ theme, onDone }: { theme: Theme; onDone: () => void }) {
  const { save } = useData()
  const [name, setName] = useState(theme.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const commit = async () => {
    if (busy) return
    const next = name.trim()
    if (!next || next === theme.name) return onDone()
    setBusy(true)
    setError(null)
    try {
      await save((repo) => repo.renameTheme(theme.id, next))
      onDone()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <div className="theme-title-editor">
      <input
        className="theme-title-input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label="テーマ名"
        aria-invalid={!!error}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        disabled={busy}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') {
            e.preventDefault()
            void commit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onDone()
          }
        }}
        onBlur={() => void commit()}
      />
      {error ? <FieldError>{error}</FieldError> : <p className="theme-title-hint">Enter で保存・Esc で取り消し</p>}
    </div>
  )
}
