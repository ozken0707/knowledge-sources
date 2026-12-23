// 線のアイコン（Figma 画面案 E「試作の線アイコン（部品）」。v39）。
// SVG は Figma から書き出したまま src/assets/icons/ に置き、形だけを CSS の mask で使う（色は文字色。.icon）。
// 押している間・選択中のチップなどで色を変えられるようにするため（Figma の書き出しは色が固定）
import chevronDown from '../assets/icons/chevron-down.svg'
import chevronRight from '../assets/icons/chevron-right.svg'
import clock12 from '../assets/icons/clock-12.svg'
import chevronDownWhite from '../assets/icons/chevron-down-white.svg'
import menuDelete from '../assets/icons/menu-delete.svg'
import menuDelete16 from '../assets/icons/menu-delete-16.svg'
import menuEdit from '../assets/icons/menu-edit.svg'
import menuEdit16 from '../assets/icons/menu-edit-16.svg'
import menuPalette from '../assets/icons/menu-palette.svg'
import menuPin from '../assets/icons/menu-pin.svg'
import warning from '../assets/icons/toast-warning.svg'
import cloud from '../assets/icons/cloud.svg'
import plus14 from '../assets/icons/plus-14.svg'
import check from '../assets/icons/toast-check.svg'
import close18 from '../assets/icons/close-18.svg'
import close20 from '../assets/icons/close-20.svg'
import collapse from '../assets/icons/collapse.svg'
import filter from '../assets/icons/filter.svg'
import inbox from '../assets/icons/inbox.svg'
import inbox15 from '../assets/icons/inbox-15.svg'
import layers from '../assets/icons/layers.svg'
import layers24 from '../assets/icons/layers-24.svg'
import layers30 from '../assets/icons/layers-30.svg'
import menu from '../assets/icons/menu.svg'
import menu22 from '../assets/icons/menu-22.svg'
import more from '../assets/icons/more.svg'
import more18 from '../assets/icons/more-18.svg'
import pin from '../assets/icons/pin.svg'
import plus from '../assets/icons/plus.svg'
import plusAccent from '../assets/icons/plus-accent.svg'
import plusFab from '../assets/icons/plus-fab.svg'
import plusWhite from '../assets/icons/plus-white.svg'
import download from '../assets/icons/download.svg'
import folderDown from '../assets/icons/folder-down.svg'
import history from '../assets/icons/history.svg'
import lock from '../assets/icons/lock.svg'
import logout from '../assets/icons/logout.svg'
import search from '../assets/icons/search.svg'
import search18 from '../assets/icons/search-18.svg'
import search22 from '../assets/icons/search-22.svg'
import statusDone from '../assets/icons/status-done.svg'
import statusProgress from '../assets/icons/status-progress.svg'
import upload from '../assets/icons/upload.svg'

/**
 * アイコンの名前と Figma の部品の対応:
 * menu=icon/01（20）、menu22=icon/79（スマホ 22）、search=icon/03（16）、search22=icon/80（スマホ 22）、chevronDown=icon/04（14）、
 * collapse=icon/05（16）、close20=icon/85（ドロワー 20）、close18=icon/36（ダイアログの右上 18）、メニュー: menuEdit=icon/53・menuPin=icon/54・menuDelete=icon/55（ソース行 15）、menuEdit16=icon/33・menuPalette=icon/34・menuDelete16=icon/35（テーマ 16）、inbox=icon/06（14）、inbox15=icon/17（ドロワー 15）、plusAccent=icon/07（16）、plusWhite=icon/12（16）、more=icon/20（16）、more18=icon/83（スマホ 18）、
 * filter=icon/88（15）、statusProgress=icon/26（12）、statusDone=icon/23（12）、pin=icon/28（15）、plus=icon/51（15）、layers=icon/52（15、既存のソースから追加）、layers24=icon/30・layers30=icon/18（空の画面）、upload=icon/19（JSONを取り込む）、chevronRight=icon/08（14）、clock12=icon/13（トップのまとまりの進行中 12）、plusFab=icon/81（24）、folderDown=icon/89（16、自動バックアップ）
 */
const SRC = {
  chevronDown,
  chevronDownWhite,
  chevronRight,
  clock12,
  close18,
  check,
  cloud,
  plus14,
  warning,
  menuEdit,
  menuEdit16,
  menuPin,
  menuDelete,
  menuDelete16,
  menuPalette,
  close20,
  collapse,
  filter,
  inbox,
  inbox15,
  layers,
  layers24,
  layers30,
  menu,
  menu22,
  more,
  more18,
  pin,
  plus,
  plusAccent,
  plusFab,
  plusWhite,
  search,
  search18,
  history,
  folderDown,
  download,
  lock,
  logout,
  search22,
  statusDone,
  statusProgress,
  upload,
} as const
export type IconName = keyof typeof SRC

export function Icon({ name, size, className }: { name: IconName; size: number; className?: string }) {
  return (
    <span
      className={className ? `icon ${className}` : 'icon'}
      aria-hidden="true"
      style={{ width: size, height: size, ['--icon' as string]: `url("${SRC[name]}")` }}
    />
  )
}

/**
 * メモあり（書類の形、13×15。Muse の仕様書 v17 12.6。Figma の部品 icon/84）。メモのボタン（MemoButton）の中に置く。
 * 枠 10.5×13.5・角丸 1.9・線 1.5、横線3本（3本目は短い）。星でもピンでもない。読み上げはボタン側の名前で行う
 */
export function MemoIcon() {
  return (
    <svg className="memo-icon" width="13" height="15" viewBox="0 0 13 15" fill="none" aria-hidden="true">
      <path
        d="M3.1263 0.752595H9.8737C10.9088 0.752595 11.748 1.59174 11.748 2.62687V12.3731C11.748 13.4083 10.9088 14.2474 9.8737 14.2474H3.1263C2.09116 14.2474 1.25202 13.4083 1.25202 12.3731V2.62687C1.25202 1.59174 2.09116 0.752595 3.1263 0.752595Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M4.25 4.876H8.75M4.25 7.875H8.75M4.25 10.874H6.875" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/**
 * ピン留めの印（Muse の仕様書 v16 17章、2026-12-17 本人決定で★から変更。Figma の部品 icon/28＝Lucide の pin の塗り）。
 * 色は墨 #3A3E45（.pin-mark。選択中の藍のチップでは白）。金色は使わない。
 * 大きさ: トップのテーマ名 16px、トピック見出し 14px、サイドバー・チップ・テーマの見出し 12px。アイコンの箱は正方形のまま置く。
 * 読み上げでは「ピン留め」と読む
 */
export function PinMark({ size }: { size: 12 | 14 | 16 }) {
  return (
    <span
      className={`icon pin-mark pin-mark-${size}`}
      role="img"
      aria-label="ピン留め"
      style={{ width: size, height: size, ['--icon' as string]: `url("${SRC.pin}")` }}
    />
  )
}
