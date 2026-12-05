// 小さな選択メニュー（⋮メニュー、「＋」の追加メニュー、アカウントメニュー、状態のプルダウン）。
// ボタンを押すと下に開き、外側を押すか Escape で閉じる
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export interface MenuItem {
  label: ReactNode
  onSelect: () => void
  /** 選択中の項目（状態のプルダウン） */
  current?: boolean
  danger?: boolean
}

export function Menu({
  trigger,
  triggerLabel,
  triggerClassName,
  items,
  align = 'right',
  disabled = false,
}: {
  trigger: ReactNode
  /** 読み上げ用の名前 */
  triggerLabel: string
  triggerClassName?: string
  items: MenuItem[]
  align?: 'left' | 'right'
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuId = useId()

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
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open && (
        <ul className={`menu-list align-${align}`} role="menu" id={menuId}>
          {items.map((item, i) => (
            <li key={i} role="none">
              <button
                type="button"
                role="menuitem"
                className={`menu-item${item.danger ? ' danger' : ''}${item.current ? ' current' : ''}`}
                aria-current={item.current || undefined}
                onClick={() => {
                  setOpen(false)
                  item.onSelect()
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
