import { describe, expect, it } from 'vitest'
import { anchorMoved, placePopup, type Rect } from './popupPosition'

const VW = 390
const VH = 844
const button = (left: number, top: number, w = 20, h = 20): Rect => ({ left, top, right: left + w, bottom: top + h })
const base = { viewportWidth: VW, viewportHeight: VH, gap: 4 }

describe('placePopup', () => {
  it('収まるときはボタンの下・右端そろえ', () => {
    const p = placePopup({ ...base, anchor: button(300, 100), width: 140, height: 120, align: 'right' })
    expect(p).toEqual({ left: 180, top: 124, above: false })
  })

  it('左端のボタンから右端そろえで出すと左にはみ出す → 端から 12px にずらす', () => {
    const p = placePopup({ ...base, anchor: button(20, 100), width: 240, height: 80, align: 'right' })
    expect(p.left).toBe(12)
  })

  it('右端のボタンから左端そろえで出すと右にはみ出す → 右端から 12px に収める', () => {
    const p = placePopup({ ...base, anchor: button(360, 100), width: 140, height: 80, align: 'left' })
    expect(p.left).toBe(VW - 12 - 140)
  })

  it('下に収まらなければボタンの上に出す', () => {
    const p = placePopup({ ...base, anchor: button(300, 800), width: 140, height: 120, align: 'right' })
    expect(p.above).toBe(true)
    expect(p.top).toBe(800 - 4 - 120)
  })

  it('上下どちらにも収まらなければ、画面の中に収まる位置までずらす', () => {
    const p = placePopup({ ...base, anchor: button(300, 400), width: 140, height: 600, align: 'right' })
    expect(p.top).toBeGreaterThanOrEqual(12)
    expect(p.top + 600).toBeLessThanOrEqual(VH - 12)
  })

  it('画面より大きいときは幅・高さを縮める', () => {
    const p = placePopup({ ...base, anchor: button(300, 400), width: 500, height: 1000, align: 'right' })
    expect(p).toMatchObject({ left: 12, top: 12, maxWidth: VW - 24, maxHeight: VH - 24 })
  })

  it('ボタンが画面の外に出かけていても、表示は画面の中', () => {
    const p = placePopup({ ...base, anchor: button(380, -10), width: 140, height: 100, align: 'right' })
    expect(p.left + 140).toBeLessThanOrEqual(VW - 12)
    expect(p.top).toBeGreaterThanOrEqual(12)
    const q = placePopup({ ...base, anchor: button(300, -40), width: 140, height: 100, align: 'right' })
    expect(q.top).toBe(12)
  })
})

describe('anchorMoved', () => {
  it('2px までは動いていない扱い、それより大きければ動いた', () => {
    expect(anchorMoved({ left: 10, top: 100 }, { left: 10, top: 102 })).toBe(false)
    expect(anchorMoved({ left: 10, top: 100 }, { left: 10, top: 85 })).toBe(true)
    expect(anchorMoved({ left: 10, top: 100 }, { left: 13, top: 100 })).toBe(true)
  })
})
