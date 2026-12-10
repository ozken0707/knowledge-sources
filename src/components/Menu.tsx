// 小さな選択メニュー（⋮メニュー、「＋」の追加メニュー、アカウントメニュー、状態のプルダウン）。
// ボタンを押すと下に開き、外側を押すか Escape で閉じる。
// 置き場所は画面（表示領域）の座標で決める（v19 5.7）: 画面の中に必ず収め、横は端から 12px 以上、下に入らなければ上に出す。
// 画面がスクロールして押したボタンが動いたとき・リサイズしたときは閉じる（位置がずれるため。メモのカードと同じ）
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { anchorMoved, placePopup, POPUP_MARGIN } from '../lib/popupPosition'

export interface MenuItem {
  label: ReactNode
  /** submenu があるときは使わない */
  onSelect?: () => void
  /** 選択中の項目（状態のプルダウン） */
  current?: boolean
  danger?: boolean
  /** 押せない項目（トピックが0件のテーマの「既存のソースから追加」。v30 15.1） */
  disabled?: boolean
  /** 押すと横に出る小さいメニュー（検索結果の「トピックから外す ›」。v30 15.2） */
  submenu?: MenuItem[]
}

export function Menu({
  trigger,
  triggerLabel,
  triggerClassName,
  items,
  align = 'right',
  disabled = false,
  listClassName,
  offsetX = 0,
}: {
  trigger: ReactNode
  /** 読み上げ用の名前 */
  triggerLabel: string
  triggerClassName?: string
  items: MenuItem[]
  align?: 'left' | 'right'
  disabled?: boolean
  /** 開いたメニューの枠に足すクラス（窓口のポップアップ。v25） */
  listClassName?: string
  /** 左そろえのとき、ボタンの左端からずらす量（窓口のポップアップは -12px。Figma で枠の左端がタイトルの 12px 左） */
  offsetX?: number
}) {
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<CSSProperties | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const menuId = useId()
  const anchorAt = useRef<{ left: number; top: number } | null>(null)
  // 横に出す小さいメニュー（v30）。開いた項目の番号と置き場所
  const [sub, setSub] = useState<{ index: number; anchor: DOMRect } | null>(null)
  const [subStyle, setSubStyle] = useState<CSSProperties | null>(null)
  const subList = useRef<HTMLUListElement>(null)

  // 開いたら、まず見えない状態で大きさを測ってから置く
  useLayoutEffect(() => {
    if (!open || !button.current || !list.current) return
    const rect = button.current.getBoundingClientRect()
    anchorAt.current = { left: rect.left, top: rect.top }
    const anchor = { left: rect.left + offsetX, top: rect.top, right: rect.right, bottom: rect.bottom }
    const p = placePopup({
      anchor,
      width: list.current.offsetWidth,
      height: list.current.offsetHeight,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      align,
      gap: 4,
    })
    setStyle({ left: p.left, top: p.top, maxWidth: p.maxWidth, maxHeight: p.maxHeight })
  }, [open, align, offsetX])

  // 小さいメニューは、項目の右に、項目の上端にそろえて出す（入らなければ画面の中に収める。5.7）
  useLayoutEffect(() => {
    if (!sub || !subList.current) return
    const r = sub.anchor
    const w = subList.current.offsetWidth
    const vw = document.documentElement.clientWidth
    // 右に入らなければ、元のメニューの左に出す（元のメニューに重ねない）
    const menuLeft = list.current?.getBoundingClientRect().left ?? r.left
    const x = r.right + 6 + w <= vw - POPUP_MARGIN || menuLeft - 6 - w < POPUP_MARGIN ? r.right + 6 : menuLeft - 6 - w
    const p = placePopup({
      anchor: { left: x, top: r.top, right: x, bottom: r.top },
      width: w,
      height: subList.current.offsetHeight,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      align: 'left',
      gap: 0,
    })
    setSubStyle({ left: p.left, top: p.top - 6, maxWidth: p.maxWidth, maxHeight: p.maxHeight })
  }, [sub])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // モーダルの中のメニュー（フォームの状態）では、メニューだけを閉じ、モーダルは閉じない
      e.stopPropagation()
      setOpen(false)
    }
    // メニューの中のスクロール（画面より高くて縮めたとき）では閉じない
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && (list.current?.contains(e.target) || subList.current?.contains(e.target))) return
      if (button.current && anchorAt.current && !anchorMoved(anchorAt.current, button.current.getBoundingClientRect())) return
      setOpen(false)
    }
    const onResize = () => setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  return (
    <div className="menu" ref={ref}>
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => {
          setStyle(null)
          setSub(null)
          setOpen((v) => !v)
        }}
      >
        {trigger}
      </button>
      {open && (
        <ul
          ref={list}
          className={listClassName ? `menu-list ${listClassName}` : 'menu-list'}
          role="menu"
          id={menuId}
          style={style ?? { visibility: 'hidden', left: 0, top: 0 }}
        >
          {items.map((item, i) => (
            <li key={i} role="none">
              <button
                type="button"
                role="menuitem"
                className={`menu-item${item.danger ? ' danger' : ''}${item.current ? ' current' : ''}${item.submenu ? ' has-submenu' : ''}${sub?.index === i ? ' open' : ''}`}
                aria-current={item.current || undefined}
                aria-haspopup={item.submenu ? 'menu' : undefined}
                aria-expanded={item.submenu ? sub?.index === i : undefined}
                disabled={item.disabled}
                onClick={(e) => {
                  if (item.submenu) {
                    const anchor = e.currentTarget.getBoundingClientRect()
                    setSubStyle(null)
                    setSub((cur) => (cur?.index === i ? null : { index: i, anchor }))
                    return
                  }
                  setOpen(false)
                  item.onSelect?.()
                }}
              >
                {item.label}
                {item.submenu && (
                  <span className="submenu-caret" aria-hidden="true">
                    ›
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && sub && items[sub.index]?.submenu && (
        <ul ref={subList} className="menu-list submenu-list" role="menu" style={subStyle ?? { visibility: 'hidden', left: 0, top: 0 }}>
          {items[sub.index].submenu!.map((item, i) => (
            <li key={i} role="none">
              <button
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={() => {
                  setOpen(false)
                  item.onSelect?.()
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * 行の右端の「⋮」メニュー（縦の3点）。
 * 点は文字ではなく図形で描く（v18）。文字の「⋮」は端末のフォントで縦の位置が変わり、行の中央からずれたため。
 * 大きさは 16px の「⋮」の字形に合わせた（点の直径 1.8px・間隔 4.4px）
 */
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  return (
    <Menu
      trigger={
        <svg className="more-dots" width="6" height="16" viewBox="0 0 6 16" aria-hidden="true" focusable="false">
          <circle cx="3" cy="3.6" r="0.9" fill="currentColor" />
          <circle cx="3" cy="8" r="0.9" fill="currentColor" />
          <circle cx="3" cy="12.4" r="0.9" fill="currentColor" />
        </svg>
      }
      triggerLabel={label}
      triggerClassName="more-button"
      items={items}
    />
  )
}

/** 小さな「＋」アイコンだけのボタン（仕様書 v8 5.4 追加ボタン） */
export function PlusIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}
