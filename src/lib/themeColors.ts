// テーマ色（仕様書 v8 5.4）。パレット8色から選ぶ
import { THEME_COLOR_VALUES } from './types'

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
