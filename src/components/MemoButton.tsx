import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { MemoIcon } from './Icons'

const WIDTH = 320
const MARGIN = 12

/**
 * メモの印（ボタン）と、押すとその場に出るカード（仕様書 v15 5.2。画面案 D-メモポップアップ）。
 * 印の見た目は v13 のまま。カードにはソースのタイトルとメモ本文を出し、編集はしない。
 * 外側を押すか Esc で閉じる。画面がスクロール・リサイズしたときも閉じる（位置がずれるため）
 */
export function MemoButton({ title, memo }: { title: string; memo: string }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const cardId = useId()

  // 印の下に出す。画面の端からはみ出さないよう、左右を詰める。下に入らなければ印の上に出す
  useLayoutEffect(() => {
    if (!open || !button.current) return
    const r = button.current.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const width = Math.min(WIDTH, vw - MARGIN * 2)
    const left = Math.min(Math.max(MARGIN, r.left - 8), vw - MARGIN - width)
    let top = r.bottom + 6
    const h = card.current?.offsetHeight ?? 0
    if (h && top + h > window.innerHeight - MARGIN && r.top - 6 - h >= MARGIN) top = r.top - 6 - h
    setPos({ left, top, width })
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!card.current?.contains(t) && !button.current?.contains(t)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  return (
    <>
      <button
        ref={button}
        type="button"
        className="memo-button"
        aria-label={`「${title}」のメモを見る`}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        title="メモを見る"
        onClick={() => {
          setPos(null)
          setOpen((o) => !o)
        }}
      >
        <MemoIcon />
      </button>
      {open && (
        <div
          ref={card}
          id={cardId}
          className="memo-card"
          role="dialog"
          aria-label={`「${title}」のメモ`}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: 'hidden', left: 0, top: 0 }}
        >
          <p className="memo-card-title">{title}</p>
          <p className="memo-card-body">{memo}</p>
        </div>
      )}
    </>
  )
}
