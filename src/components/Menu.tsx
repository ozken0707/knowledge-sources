// 小さな選択メニュー（⋮メニュー、「＋」の追加メニュー、アカウントメニュー、状態のプルダウン）。
// ボタンを押すと下に開き、外側を押すか Escape で閉じる。
// 置き場所は画面（表示領域）の座標で決める（v19 5.7）: 画面の中に必ず収め、横は端から 12px 以上、下に入らなければ上に出す。
// 画面がスクロールして押したボタンが動いたとき・リサイズしたときは閉じる（位置がずれるため。メモのカードと同じ）
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { anchorMoved, placePopup, POPUP_MARGIN } from '../lib/popupPosition'
import { Icon } from './Icons'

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
  /** 項目の左に出すアイコン（見出し帯の「＋ 追加 ▾」のメニュー。Figma「試作-見出し帯の追加メニュー」） */
  icon?: ReactNode
  /** この項目の上に区切り線を引く（「トピックを追加」の上。v39 単位3） */
  separatorBefore?: boolean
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
  header,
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
  /** 項目の上に出す、押せない見出し（アカウントメニューの「ログイン中／メールアドレス」。v39 単位12e） */
  header?: ReactNode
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
          {header && (
            <li role="presentation" className="menu-header">
              {header}
            </li>
          )}
          {items.map((item, i) => (
            <li key={i} role="none" className={item.separatorBefore ? 'menu-separated' : undefined}>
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
                {item.icon}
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
 * 右端の「⋮」メニュー（Figma の部品 icon/20、PC 16px／スマホ 18px の icon/83。v39）。
 * 押せる範囲は 44px 四方（.more-button）
 */
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  return (
    <Menu
      trigger={
        <>
          <Icon name="more" size={16} className="more-pc" />
          <Icon name="more18" size={18} className="more-sp" />
        </>
      }
      triggerLabel={label}
      triggerClassName="more-button"
      items={items}
    />
  )
}

/** 小さな「＋」アイコン（Figma の部品 icon/51、15px）。トピックの追加ボタン（PC 28px／スマホ 24px の枠）の中に置く */
export function PlusIcon() {
  return <Icon name="plus" size={15} />
}
