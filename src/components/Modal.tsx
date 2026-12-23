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

/**
 * スマホの下から出るシートの閉じる動き（v39 単位10。Muse の仕様書 v16 20.2）。
 * 閉じた瞬間の見た目を複製して body に置き、220ms で下へ戻して幕も消す（どの閉じ方でも同じ。×・幕・Esc・戻る・保存の成功）。
 * - 複製は押せない（閉じている途中は幕を押せない）
 * - 同じ描画で次のシートが開いたら（追加メニュー → フォーム）、幕は消さずにメニューだけを消し、フォームの幕は出し直さない
 * - 閉じている途中にもう一度開いたら、閉じる動きをやめてそのまま開く
 * - PC 幅・「動きを減らす」のときは何もしない（すぐ消える）
 */
const SHEET_OUT_MS = 220
type Ghost = { el: HTMLElement; source: HTMLElement; fresh: boolean; timer: number }
const ghosts: Ghost[] = []

function removeGhost(g: Ghost) {
  window.clearTimeout(g.timer)
  g.el.remove()
  const i = ghosts.indexOf(g)
  if (i >= 0) ghosts.splice(i, 1)
}

function sheetMotionOn() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 767px)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function useSheetExit(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    // 開くとき: 同じ描画で閉じたシートがあれば幕を引き継ぐ。前から閉じかけていたものは消してそのまま開く
    for (const g of [...ghosts]) {
      if (g.source === el) continue
      if (!g.fresh) removeGhost(g)
      else g.el.classList.add('handoff')
      el.classList.add('scrim-kept')
    }
    return () => {
      if (!sheetMotionOn()) return
      const clone = el.cloneNode(true) as HTMLElement
      // 入力中の値は属性に無いので写す
      const from = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select')
      clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select').forEach((c, i) => {
        if (from[i]) c.value = from[i].value
      })
      clone.classList.remove('scrim-kept')
      clone.classList.add('sheet-ghost')
      clone.setAttribute('aria-hidden', 'true')
      clone.inert = true
      clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'))
      const g: Ghost = { el: clone, source: el, fresh: true, timer: 0 }
      ghosts.push(g)
      // 本当に閉じた（要素が外れた）ときだけ出す。開発時の二重実行では要素が残る
      queueMicrotask(() => {
        if (el.isConnected) {
          removeGhost(g)
          return
        }
        document.body.appendChild(clone)
        g.timer = window.setTimeout(() => removeGhost(g), SHEET_OUT_MS + 40)
      })
      window.setTimeout(() => {
        g.fresh = false
      }, 0)
    }
  }, [enabled])
  return ref
}

export function Modal({
  title,
  onClose,
  children,
  className,
  returnFocus,
  sheet = false,
  closable = true,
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
  /** 右上の「×」を出すか（v39 単位12a。Figma のダイアログは右上に「×」）。閉じられない確認（競合・再ログイン）は false */
  closable?: boolean
}) {
  const titleId = useId()
  useDialogStack(onClose, returnFocus)
  // 既存のソースから追加（画面全体）は下から出るシートではないので、閉じる動きを付けない
  const exitRef = useSheetExit(sheet && !className?.includes('picker-modal'))

  const classes = ['modal', className, sheet && 'as-sheet'].filter(Boolean).join(' ')
  return (
    <div
      ref={exitRef}
      className={`modal-backdrop${className ? ` ${className}-backdrop` : ''}${sheet ? ' as-sheet-backdrop' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={classes} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        {/* 題名と「×」（PC は題名 → 右端に「×」18px、スマホのシートは左に「×」20px → 題名） */}
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {closable && (
            <button type="button" className="modal-close" aria-label="閉じる" onClick={onClose}>
              <Icon name="close20" size={20} className="close-sp" />
              <Icon name="close18" size={18} className="close-pc" />
            </button>
          )}
        </div>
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
  const exitRef = useSheetExit(true)
  return (
    <div ref={exitRef} className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <div className="sheet-handle" aria-hidden="true" />
        {children}
      </div>
    </div>
  )
}

/** 欄の下の誤り（Figma: 警告の印 14px → 6px → 12px #B03030） */
export function FieldError({ children }: { children: ReactNode }) {
  return (
    <span className="form-error field-error">
      <Icon name="warning" size={14} />
      {children}
    </span>
  )
}

/**
 * フォームのいちばん上の帯（Figma「試作-フォームの保存失敗」「試作-選んでいたトピックが消えたフォーム」）。
 * 失敗は 地 #FBEDED・文字 #8E2424 Medium（最初の一文は Bold）・印 #B03030、注意は 地 #FDF3DC・文字 #7A5300。警告の印 16px → 10px → 13px
 */
export function FormBanner({ tone, children }: { tone: 'danger' | 'warning'; children: string }) {
  const i = children.indexOf('。')
  const head = tone === 'danger' && i >= 0 ? children.slice(0, i + 1) : ''
  const rest = head ? children.slice(i + 1) : children
  return (
    <div className={`form-banner ${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name="warning" size={16} />
      <p>
        {head && <strong>{head}</strong>}
        {rest}
      </p>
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
  extra,
}: {
  /** 左端に置く副のボタン（データの読み込み確認の「今のデータを書き出す」。押してもダイアログは閉じない。v40） */
  extra?: ReactNode
  busy: boolean
  onCancel: () => void
  submitLabel?: string
  submitType?: 'submit' | 'button'
  onSubmit?: () => void
  danger?: boolean
  submitDisabled?: boolean
}) {
  return (
    <div className={extra ? 'modal-actions has-extra' : 'modal-actions'}>
      {extra}
      <button type="button" onClick={onCancel} disabled={busy}>
        キャンセル
      </button>
      <button type={submitType} className={danger ? 'danger' : 'primary'} onClick={onSubmit} disabled={busy || submitDisabled}>
        {submitLabel}
      </button>
      {busy && (
        <span className="saving" role="status">
          <span className="spinner" aria-hidden="true" />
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
  note,
  extra,
}: {
  /** ボタン列の左端の副のボタン（FormActions の extra） */
  extra?: ReactNode
  /** 本文の下の小さな補足（12px #6B7079。Figma「試作-削除の確認」の「削除した直後の5秒間は…」） */
  note?: ReactNode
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
      {note && <p className="confirm-note">{note}</p>}
      {error && <p className="form-error">{error}</p>}
      <FormActions busy={busy} onCancel={onClose} submitType="button" onSubmit={run} submitLabel={confirmLabel} danger extra={extra} />
    </Modal>
  )
}
