// テーマ色（Muse の仕様書 v16 5.4）。パレット8色から選ぶ
import type { CSSProperties } from 'react'
import { INITIAL_THEME_COLORS, LEGACY_THEME_COLORS, THEME_COLORS, THEME_COLOR_VALUES } from './types'

/**
 * 新しく作るテーマの色の初期値。まだどのテーマにも使われていない色のうち、パレットで先頭のもの。
 * 未使用の色が無ければ（9件目以降）重複を許してパレットの先頭の色
 */
export function defaultThemeColor(usedColors: Iterable<string>): string {
  const used = new Set(usedColors)
  return THEME_COLOR_VALUES.find((c) => !used.has(c)) ?? THEME_COLOR_VALUES[0]
}

export function isThemeColor(v: unknown): v is string {
  return typeof v === 'string' && THEME_COLOR_VALUES.includes(v)
}

const entry = (color: string) => THEME_COLORS.find((c) => c.value === color)

/** 淡い背景（トップのまとまり・テーマ画面の見出し帯）。パレット外なら本体の色を薄くしたもの */
export function themeSoftColor(color: string): string {
  return entry(color)?.soft ?? `color-mix(in srgb, ${color} 10%, white)`
}

/** テーマ色で書く文字の色（黄は #7C6702）。パレット外なら本体の色 */
export function themeTextColor(color: string): string {
  return entry(color)?.text ?? color
}

/** 見出し帯の下線・スマホの絞り込み欄の枠。パレット外なら淡い背景に本体を少し混ぜたもの */
export function themeLineColor(color: string): string {
  return entry(color)?.line ?? `color-mix(in srgb, ${color} 22%, white)`
}

/** テーマ色の CSS 変数（--theme-color 本体・--theme-soft 淡い背景・--theme-text 文字色・--theme-line 線）をまとめて付ける */
export function themeStyle(color: string): CSSProperties {
  return {
    ['--theme-color' as string]: color,
    ['--theme-soft' as string]: themeSoftColor(color),
    ['--theme-text' as string]: themeTextColor(color),
    ['--theme-line' as string]: themeLineColor(color),
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

/** いちばん近いパレットの色（RGB の距離）。色として読めなければ null */
function nearestThemeColor(color: string): string | null {
  const rgb = hexToRgb(color)
  if (!rgb) return null
  let best: string | null = null
  let bestD = Infinity
  for (const c of THEME_COLOR_VALUES) {
    const [r, g, b] = hexToRgb(c)!
    const d = (r - rgb[0]) ** 2 + (g - rgb[1]) ** 2 + (b - rgb[2]) ** 2
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

/**
 * パレット外の色をパレットの色に読み替える（Muse の仕様書 v16 5.4、2026-12-17 本人決定。v39）。
 * - パレットの色（大文字・小文字は問わない）はそのまま
 * - 初期6テーマは名前で 5.4 の割り当ての色
 * - 旧パレットの色は決まった読み替え（金→黄、赤→ピンク など）。色の名前（「黄」など）で書かれていればその色
 * - それ以外の色は RGB でいちばん近い色。色として読めなければ未使用の色（無ければ先頭）
 * パレット外の色でデータを弾かない。決める順番を固定して、同じファイルからは必ず同じ結果にする（競合で読み直しても同じ中身）
 */
export function normalizeThemeColors<T extends { id: string; name: string; color: string; sortOrder: number }>(
  themes: T[],
): { themes: T[]; changed: boolean } {
  const ordered = [...themes].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
  const colors = new Map<string, string>()
  const pending: T[] = []
  for (const t of ordered) {
    const raw = typeof t.color === 'string' ? t.color.trim() : ''
    const upper = raw.toUpperCase()
    const byLabel = THEME_COLORS.find((c) => c.label === raw)?.value
    const fixed =
      (isThemeColor(upper) ? upper : undefined) ??
      INITIAL_THEME_COLORS[t.name] ??
      LEGACY_THEME_COLORS[upper] ??
      byLabel ??
      nearestThemeColor(raw)
    if (fixed) colors.set(t.id, fixed)
    else pending.push(t)
  }
  for (const t of pending) colors.set(t.id, defaultThemeColor(colors.values()))
  let changed = false
  const next = themes.map((t) => {
    const c = colors.get(t.id)!
    if (c === t.color) return t
    changed = true
    return { ...t, color: c }
  })
  return { themes: next, changed }
}
