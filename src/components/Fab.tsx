import { Icon } from './Icons'

/**
 * スマホの右下の丸い「＋」（Figma の部品「追加ボタン（丸）」。Muse の仕様書 v16 5.4「追加ボタン」・20.3）。
 * 56px 四方・角丸 18・藍・影 0 6px 9px 35%、右 16px・下 28px。PC では出さない（CSS）。
 * これがある画面は、リストの末尾に 110px の余白を入れる（.has-fab）
 */
export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="fab" aria-label={label} onClick={onClick}>
      <Icon name="plusFab" size={24} />
    </button>
  )
}
