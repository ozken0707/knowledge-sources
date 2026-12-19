// キー操作の判定（Muse の仕様書 v18 21.1）

/**
 * 「/」の押下か。英数入力では e.key が「/」。Mac の日本語入力が「かな」のときは e.key が「・」などになるので、
 * キーの位置（e.code === 'Slash'）で Shift なしのときも受ける（Shift ありは「?」など別の文字のため受けない）
 */
export function isSlashKey(e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>): boolean {
  return e.key === '/' || (e.code === 'Slash' && !e.shiftKey)
}
