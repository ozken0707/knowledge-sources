import { useEffect, useId, useState, type ReactNode } from 'react'
import { errorText } from './errorText'

export function Modal({
  title,
  onClose,
  children,
  className,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  /** 枠に足すクラス（既存のソースから追加は、スマホで画面全体にする。v30 15.1） */
  className?: string
}) {
  const titleId = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className={`modal-backdrop${className ? ` ${className}-backdrop` : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={className ? `modal ${className}` : 'modal'} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

/**
 * フォームの下のボタン。保存を押した直後に小さく「保存中…」を出す（仕様書 v8 5.3）。
 * モーダルを閉じるのは保存に成功してから（呼び出し側）
 */
export function FormActions({
  busy,
  onCancel,
  submitLabel = '保存',
  submitType = 'submit',
  onSubmit,
  danger = false,
  submitDisabled = false,
}: {
  busy: boolean
  onCancel: () => void
  submitLabel?: string
  submitType?: 'submit' | 'button'
  onSubmit?: () => void
  danger?: boolean
  submitDisabled?: boolean
}) {
  return (
    <div className="modal-actions">
      <button type="button" onClick={onCancel} disabled={busy}>
        キャンセル
      </button>
      <button type={submitType} className={danger ? 'danger' : 'primary'} onClick={onSubmit} disabled={busy || submitDisabled}>
        {submitLabel}
      </button>
      {busy && (
        <span className="saving" role="status">
          保存中…
        </span>
      )}
    </div>
  )
}

/** 削除などの確認ダイアログ（画面案 D-削除確認）。失敗したらダイアログ内に出し、再試行できる */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string
  message: ReactNode
  confirmLabel: string
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <div className="confirm-message">{message}</div>
      {error && <p className="form-error">{error}</p>}
      <FormActions busy={busy} onCancel={onClose} submitType="button" onSubmit={run} submitLabel={confirmLabel} danger />
    </Modal>
  )
}
