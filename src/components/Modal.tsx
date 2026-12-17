import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { errorText } from './errorText'
import { Icon } from './Icons'

/**
 * 開いているモーダルの重なり（v35。Muse の仕様書 v9 18.1 の実装上の注意）。
 * - 閉じる操作（Esc・スマホの戻る）は一番上の1枚だけを閉じる
 * - 「戻る」で閉じられるよう、モーダルが開いている間は履歴に1つ印を積む（URL は変えない）。
 *   戻るで一番上を閉じ、まだ下にモーダルが残っていれば印を積み直す。全部ボタンなどで閉じたら、積んだ印を戻して消す
 */
type StackEntry = { id: number; close: () => void }
const stack: StackEntry[] = []
let stackSeq = 0
let historyArmed = false
let ignorePops = 0
const HISTORY_MARK = 'knowledgeSourcesModal'

function syncHistory() {
  if (stack.length > 0 && !historyArmed) {
    history.pushState({ [HISTORY_MARK]: true }, '')
    historyArmed = true
  } else if (stack.length === 0 && historyArmed) {
    historyArmed = false
    // 閉じると同時に画面を移った（URL が変わった）ときは、移った先の履歴を戻さない
    if ((history.state as Record<string, unknown> | null)?.[HISTORY_MARK]) {
      ignorePops++
      history.back()
    }
  }
}
const scheduleSync = () => window.setTimeout(syncHistory, 0)

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--
      return
    }
    if (!historyArmed) return
    historyArmed = false
    stack.at(-1)?.close()
    // 閉じられないモーダル（保存中・競合の確認など）や、下に残ったモーダルのために印を積み直す
    scheduleSync()
  })
}

/**
 * 重なりの一番上として登録し、Esc・スマホの戻るで閉じられるようにする（Modal と下から出るシートで共通）。
 * 閉じたら開いたときの要素（または returnFocus）へフォーカスを戻す
 */
function useDialogStack(onClose: () => void, returnFocus?: () => HTMLElement | null) {
  const onCloseRef = useRef(onClose)
  const returnFocusRef = useRef(returnFocus)
  useLayoutEffect(() => {
    onCloseRef.current = onClose
    returnFocusRef.current = returnFocus
  })
  // 開いたときにフォーカスがあった要素（描画の時点で控える。autoFocus で中の欄に移る前）
  const [opener] = useState(() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null))
  const [id] = useState(() => ++stackSeq)

  useEffect(() => {
    const entry: StackEntry = { id, close: () => onCloseRef.current() }
    stack.push(entry)
    scheduleSync()
    return () => {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
      scheduleSync()
      // 閉じたら、下のモーダル（または画面）の元の位置にフォーカスを戻す。新しく開いたモーダルが取っていたら触らない
      window.setTimeout(() => {
        const target = returnFocusRef.current?.() ?? opener
        const active = document.activeElement
        if (target?.isConnected && (!active || active === document.body)) target.focus()
      }, 0)
    }
  }, [id, opener])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || stack.at(-1)?.id !== id) return
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id])
}

export function Modal({
  title,
  onClose,
  children,
  className,
  returnFocus,
  sheet = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  /** 枠に足すクラス（既存のソースから追加は、スマホで画面全体にする。v30 15.1） */
  className?: string
  /**
   * 閉じたときにフォーカスを戻す先（v35）。省略すると、開いたときにフォーカスがあった要素へ戻す。
   * 「テーマを追加」から続けて開いた「トピックを追加」のように、開いた元の要素がもう無いときに渡す
   */
  returnFocus?: () => HTMLElement | null
  /**
   * スマホで下から出るシートにする（v39 単位8。Figma「試作-スマホのソース追加」）。上につまみ、左上に「×」、
   * 下のボタンは画面下に固定。PC はこれまでどおり中央のモーダル。確認ダイアログには付けない
   */
  sheet?: boolean
}) {
  const titleId = useId()
  useDialogStack(onClose, returnFocus)

  const classes = ['modal', className, sheet && 'as-sheet'].filter(Boolean).join(' ')
  return (
    <div
      className={`modal-backdrop${className ? ` ${className}-backdrop` : ''}${sheet ? ' as-sheet-backdrop' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={classes} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        {sheet ? (
          <div className="modal-head">
            <button type="button" className="modal-close" aria-label="閉じる" onClick={onClose}>
              <Icon name="close20" size={20} />
            </button>
            <h2 id={titleId}>{title}</h2>
          </div>
        ) : (
          <h2 id={titleId}>{title}</h2>
        )}
        {children}
      </div>
    </div>
  )
}

/**
 * 下から出るシート（Muse の仕様書 v16 20.3。Figma「試作-スマホの追加メニュー」）。スマホの丸い「＋」から開く。
 * 幕を押す・Esc・戻るで閉じる。上につまみ（36×4）
 */
export function BottomSheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useDialogStack(onClose)
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <div className="sheet-handle" aria-hidden="true" />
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
