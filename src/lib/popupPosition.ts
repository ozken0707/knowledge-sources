// 押すとその場に出る浮いた表示（⋮・状態・アカウント・「＋」のメニュー、メモのカード）の置き場所（仕様書 v19 5.7）。純粋関数
//
// - 画面（表示領域）の中に必ず収める。横は端から 12px 以上あけ、はみ出すならずらす
// - 縦は押したボタンの下に出し、下に収まらなければ上に出す。上下どちらにも収まらなければ、画面の中に収まる位置までずらす
// - 画面より大きいときは、幅・高さを画面に合わせて縮める（中はスクロール）
// - 押したボタンの近くに出す（画面の中央には寄せない）

export const POPUP_MARGIN = 12

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface PopupPlacement {
  left: number
  top: number
  /** 画面に入りきらないときだけ付く上限 */
  maxWidth?: number
  maxHeight?: number
  /** ボタンの上に出したとき true */
  above: boolean
}

export function placePopup({
  anchor,
  width,
  height,
  viewportWidth,
  viewportHeight,
  align,
  gap,
  margin = POPUP_MARGIN,
}: {
  /** 押したボタンの位置（表示領域の座標） */
  anchor: Rect
  /** 表示の大きさ（縮める前） */
  width: number
  height: number
  viewportWidth: number
  viewportHeight: number
  /** left: 表示の左端をボタンの左端に合わせる／right: 右端を右端に合わせる */
  align: 'left' | 'right'
  /** ボタンとのすき間 */
  gap: number
  margin?: number
}): PopupPlacement {
  const placement: PopupPlacement = { left: 0, top: 0, above: false }

  // 横
  const roomX = Math.max(0, viewportWidth - margin * 2)
  let w = width
  if (w > roomX) {
    w = roomX
    placement.maxWidth = roomX
  }
  const wantLeft = align === 'left' ? anchor.left : anchor.right - w
  placement.left = clamp(wantLeft, margin, viewportWidth - margin - w)

  // 縦
  const roomY = Math.max(0, viewportHeight - margin * 2)
  let h = height
  if (h > roomY) {
    h = roomY
    placement.maxHeight = roomY
  }
  const below = anchor.bottom + gap
  const above = anchor.top - gap - h
  if (below + h <= viewportHeight - margin) {
    placement.top = below
  } else if (above >= margin) {
    placement.top = above
    placement.above = true
  } else {
    // 上下どちらにも収まらない: 広いほうに寄せて、画面の中に収まるまでずらす
    const roomBelow = viewportHeight - anchor.bottom
    const roomAbove = anchor.top
    placement.above = roomAbove > roomBelow
    placement.top = placement.above ? above : below
  }
  // ボタン自体が画面の端から出かけているときも、表示は画面の中に収める
  placement.top = clamp(placement.top, margin, viewportHeight - margin - h)
  return placement
}

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), Math.max(min, max))
}

/**
 * 開いたあとのスクロールで、押したボタンが実際に動いたか（2px より大きく）。
 * スクロールの知らせは少し遅れて届くことがある（押す直前のスクロールの分が、開いた直後に届く）ので、
 * 知らせが来ただけでは閉じず、ボタンが動いたときだけ閉じるのに使う
 */
export function anchorMoved(before: { left: number; top: number }, now: { left: number; top: number }) {
  return Math.abs(now.left - before.left) > 2 || Math.abs(now.top - before.top) > 2
}
