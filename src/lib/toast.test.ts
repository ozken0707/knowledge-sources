import { describe, expect, it } from 'vitest'
import { shouldShowToast, TOAST_MS } from './toast'

describe('画面下の通知', () => {
  it('取り消しの通知が出ている間は、コピーの通知を出さない', () => {
    expect(shouldShowToast('undo', 'copy')).toBe(false)
  })

  it('それ以外は新しい通知で置き換える', () => {
    expect(shouldShowToast(null, 'copy')).toBe(true)
    expect(shouldShowToast('copy', 'copy')).toBe(true)
    expect(shouldShowToast('undo', 'error')).toBe(true)
    expect(shouldShowToast('undo', 'undo')).toBe(true)
    expect(shouldShowToast('error', 'copy')).toBe(true)
  })

  it('コピーは 1.5 秒、取り消しは 5 秒', () => {
    expect(TOAST_MS.copy).toBe(1500)
    expect(TOAST_MS.undo).toBe(5000)
  })
})
