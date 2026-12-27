import { describe, expect, it, vi } from 'vitest'
import { isDataFileName, loadData } from './loadData'

const PATH = '/example/knowledge-sources.json'
const EMPTY = { schemaVersion: 3, updatedAt: '2026-01-01T00:00:00.000Z', themes: [], topics: [], sources: [], sourceEntrances: [], sourceTopics: [] }
const GOOD = JSON.stringify(EMPTY)
const load = (read: () => Promise<string>, path = PATH) => loadData(path, { read, retryWaitMs: 1, timeoutMs: 50 })
const failWith = (code: string) => () => Promise.reject(Object.assign(new Error(`${code}: 作り物の失敗`), { code }))

it('ファイル名: 本体は通り、控えと書き出しは弾く。場所では弾かない', () => {
  expect(isDataFileName(PATH)).toBe(true)
  expect(isDataFileName('/another/place/knowledge-sources.json')).toBe(true)
  expect(isDataFileName('/example/knowledge-sources-auto-2026-01-01.json')).toBe(false)
  expect(isDataFileName('/example/knowledge-sources-2026-01-01.json')).toBe(false)
})

describe('読み込み', () => {
  it('名前が違えば読まない', async () => {
    const read = vi.fn(async () => GOOD)
    expect(await load(read, '/example/knowledge-sources-2026-01-01.json')).toMatchObject({ ok: false, message: expect.stringContaining('本体ではない') })
    expect(read).not.toHaveBeenCalled()
  })

  it('空や途中までの JSON は1回だけ読み直す', async () => {
    const recovered = vi.fn(async () => GOOD).mockResolvedValueOnce('')
    expect(await load(recovered)).toMatchObject({ ok: true })
    expect(recovered).toHaveBeenCalledTimes(2)

    const broken = vi.fn(async () => '{"schemaVersion":')
    expect(await load(broken)).toMatchObject({ ok: false, message: expect.stringContaining('同期の途中') })
    expect(broken).toHaveBeenCalledTimes(2)
  })

  it('形式の問題は読み直さず、最初の理由を出す', async () => {
    const read = vi.fn(async () => JSON.stringify({ ...EMPTY, themes: null, topics: null }))
    expect(await load(read)).toEqual({ ok: false, message: 'データファイルに問題があります。themes が配列ではありません' })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('新しい形式', async () => {
    expect(await load(async () => JSON.stringify({ ...EMPTY, schemaVersion: 99 }))).toMatchObject({
      message: expect.stringContaining('形式が新しくなっています'),
    })
  })

  it('読めない理由ごとに文を変える', async () => {
    expect(await load(failWith('ENOENT'))).toMatchObject({ message: expect.stringContaining('見つかりませんでした') })
    expect(await load(failWith('EPERM'))).toMatchObject({ message: expect.stringContaining('許可がありません') })
    expect(await load(failWith('EACCES'))).toMatchObject({ message: expect.stringContaining('許可がありません') })
    expect(await load(failWith('EIO'))).toEqual({ ok: false, message: 'データファイルを読み込めませんでした。EIO: 作り物の失敗' })
    expect(await load(() => new Promise(() => {}))).toMatchObject({ message: expect.stringContaining('ダウンロードされていない') })
  })
})
