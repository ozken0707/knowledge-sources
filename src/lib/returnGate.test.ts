import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { handleReturn, makeReturnGate, RETURN_GAP_MS } from './returnGate'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup() {
  const gate = makeReturnGate()
  const state = { busy: false }
  const calls: string[] = []
  const deps = {
    gate,
    isBusy: () => state.busy,
    refresh: async () => void calls.push('refresh'),
    reload: async () => void calls.push('reload'),
  }
  return { gate, state, calls, deps, back: () => handleReturn(deps) }
}

it('戻ってきたら、取り直しを確かめてから読み直す。60秒以内の2回目は何もしない', async () => {
  const { calls, back } = setup()
  await Promise.all([back(), back()]) // visibilitychange と focus が続けて来る
  expect(calls).toEqual(['refresh', 'reload'])
  vi.advanceTimersByTime(RETURN_GAP_MS - 1)
  await back()
  expect(calls).toHaveLength(2)
  vi.advanceTimersByTime(1)
  await back()
  expect(calls).toHaveLength(4)
})

it('ほかの読み込み（起動・再試行・ログイン）から60秒以内も何もしない', async () => {
  const { gate, calls, back } = setup()
  gate.mark(Date.now())
  await back()
  expect(calls).toEqual([])
})

it('操作の途中は何もせず、終わったあとに戻ってきたら読み直す', async () => {
  const { state, calls, back } = setup()
  state.busy = true
  await back()
  expect(calls).toEqual([])
  state.busy = false
  await back()
  expect(calls).toEqual(['refresh', 'reload'])
})

it('取り直しを待つ間に保存が始まったら、読み直さない', async () => {
  const { state, calls, deps } = setup()
  await handleReturn({ ...deps, refresh: async () => void (state.busy = true) })
  expect(calls).toEqual([])
})
