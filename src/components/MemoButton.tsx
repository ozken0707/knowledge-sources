import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { anchorMoved, placePopup, POPUP_MARGIN } from '../lib/popupPosition'
import { MemoIcon } from './Icons'

const WIDTH = 320

/** カードの幅: 320px。画面が狭いときは左右 12px を残して縮める */
const cardWidth = () => Math.min(WIDTH, document.documentElement.clientWidth - POPUP_MARGIN * 2)

/**
 * メモの印（ボタン）と、押すとその場に出るカード（仕様書 v15 5.2。画面案 D-メモポップアップ）。
 * 印の見た目は v13 のまま。カードにはソースのタイトルとメモ本文を出し、編集はしない。
 * 外側を押すか Esc で閉じる。画面がスクロールして印が動いたとき・リサイズしたときも閉じる（位置がずれるため）
 */
export function MemoButton({ title, memo }: { title: string; memo: string }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight?: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const cardId = useId()
  const anchorAt = useRef<{ left: number; top: number } | null>(null)

  // 印の下に出す（カードの左端は印の 8px 左）。置き方はメニューと同じ基準（v19 5.7）: 画面の中に収め、
  // 横は端から 12px 以上、下に入らなければ印の上、上下どちらにも入らなければ画面の中に収まるまでずらす。
  // 高さは、出す幅（cardWidth）で見えない状態のまま測る
  useLayoutEffect(() => {
    if (!open || !button.current || !card.current) return
    const r = button.current.getBoundingClientRect()
    anchorAt.current = { left: r.left, top: r.top }
    const width = cardWidth()
    const p = placePopup({
      anchor: { left: r.left - 8, top: r.top, right: r.right, bottom: r.bottom },
      width,
      height: card.current.offsetHeight,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      align: 'left',
      gap: 6,
    })
    setPos({ left: p.left, top: p.top, width, maxHeight: p.maxHeight })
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
    // カードの中のスクロール（画面より高くて縮めたとき）では閉じない
    const onScroll = (e: Event) => {
      if (card.current && e.target instanceof Node && card.current.contains(e.target)) return
      if (button.current && anchorAt.current && !anchorMoved(anchorAt.current, button.current.getBoundingClientRect())) return
      close()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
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
          style={
            pos
              ? { left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight }
              : { visibility: 'hidden', left: 0, top: 0, width: cardWidth() }
          }
        >
          <p className="memo-card-title">{title}</p>
          <p className="memo-card-body">{memo}</p>
        </div>
      )}
    </>
  )
}
