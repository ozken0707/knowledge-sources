import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { REPLACE_WAIT_MS, replaceWaitingVersion, UPDATE_CHECK_MS } from './pwa'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup(waiting: boolean, delay = 0) {
  const postMessage = vi.fn()
  let change = () => {}
  const reg = { waiting: waiting ? { postMessage } : null }
  const sw = {
    controller: {},
    getRegistration: () => new Promise((r) => setTimeout(() => r(reg), delay)),
    addEventListener: (_: string, l: () => void) => (change = l),
  } as unknown as Parameters<typeof replaceWaitingVersion>[0]
  const reload = vi.fn()
  const done = vi.fn()
  void replaceWaitingVersion(sw, '/', reload).then(done)
  return { postMessage, reload, done, change: () => change() }
}

it('待っている版が無ければ、すぐ続ける', async () => {
  const { done } = setup(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(done).toHaveBeenCalled()
})

it('待っている版があれば差し替えて読み込み直し、自動ログインには進まない', async () => {
  const { postMessage, reload, done, change } = setup(true)
  await vi.advanceTimersByTimeAsync(1)
  expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  change()
  await vi.advanceTimersByTimeAsync(REPLACE_WAIT_MS)
  expect(reload).toHaveBeenCalledOnce()
  expect(done).not.toHaveBeenCalled()
})

it('確認が1秒で終わらなければ続け、遅れて見つかった版では読み込み直さない', async () => {
  const { postMessage, done } = setup(true, UPDATE_CHECK_MS + 500)
  await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS)
  expect(done).toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(postMessage).not.toHaveBeenCalled()
})

it('差し替えが終わらなければ今の版で続け、そのあとは読み込み直さない', async () => {
  const { reload, done, change } = setup(true)
  await vi.advanceTimersByTimeAsync(REPLACE_WAIT_MS + 1)
  expect(done).toHaveBeenCalled()
  change()
  expect(reload).not.toHaveBeenCalled()
})
