import { describe, expect, it } from 'vitest'
import { isSlashKey } from './keys'

describe('「/」キー（v18 21.1）', () => {
  it('英数入力の「/」', () => {
    expect(isSlashKey({ key: '/', code: 'Slash', shiftKey: false })).toBe(true)
  })
  it('かな入力で e.key が「・」でも、Slash の位置なら受ける', () => {
    expect(isSlashKey({ key: '・', code: 'Slash', shiftKey: false })).toBe(true)
  })
  it('Shift ありの Slash（「?」など）は受けない', () => {
    expect(isSlashKey({ key: '?', code: 'Slash', shiftKey: true })).toBe(false)
  })
  it('ほかのキーは受けない', () => {
    expect(isSlashKey({ key: 'a', code: 'KeyA', shiftKey: false })).toBe(false)
  })
})
