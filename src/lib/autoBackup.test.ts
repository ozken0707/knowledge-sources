import { describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/operations'
import { parseDataFile } from '../data/validate'
import {
  autoBackupFileName,
  isBackupSupported,
  oldBackups,
  restoreBackup,
  runBackup,
  stopBackup,
  type BackupDeps,
  type BackupFolder,
  type BackupRecord,
} from './autoBackup'
import { backupFileName, backupText } from './exportJson'
import type { DataFile } from './types'

const domError = (name: string) => new DOMException(name, name)

/** メモリ上のフォルダ。createWritable は本物と同じく、close したときに初めて中身が差し替わる */
function fakeFolder(files: Record<string, string> = {}) {
  const state = {
    files: new Map(Object.entries(files)),
    permission: 'granted' as 'granted' | 'prompt' | 'denied',
    missing: false,
    failWrite: null as Error | null,
    corrupt: false,
    failRemove: false,
    log: [] as string[],
  }
  const requestPermission = vi.fn(async () => state.permission)
  const folder: BackupFolder = {
    name: 'バックアップ',
    queryPermission: async () => state.permission,
    requestPermission,
    async getFileHandle(name, options) {
      if (state.missing) throw domError('NotFoundError')
      if (!state.files.has(name)) {
        if (!options?.create) throw domError('NotFoundError')
        state.files.set(name, '')
      }
      return {
        getFile: async () => ({ text: async () => state.files.get(name)! }),
        createWritable: async () => {
          let next = ''
          return {
            write: async (text) => {
              if (state.failWrite) throw state.failWrite
              next += text
            },
            close: async () => {
              state.log.push(`write ${name}`)
              state.files.set(name, state.corrupt ? next.slice(0, 5) : next)
            },
            abort: async () => {},
          }
        },
      }
    },
    async removeEntry(name) {
      if (state.failRemove) throw domError('NoModificationAllowedError')
      state.log.push(`remove ${name}`)
      state.files.delete(name)
    },
    async *values() {
      for (const name of [...state.files.keys()]) yield { kind: 'file' as const, name }
    },
  }
  return { folder, state, requestPermission }
}

const data: DataFile = createInitialData('2026-12-01T00:00:00.000Z', () => crypto.randomUUID())
const T = new Date('2026-12-23T03:00:00Z') // 日本時間 12/23 12:00
const TODAY = 'knowledge-sources-auto-2026-12-23.json'

function setup(folder: BackupFolder | null, options: { now?: Date; data?: DataFile | null; record?: Partial<BackupRecord> } = {}) {
  let record: BackupRecord | null = folder && { folder, lastSavedAt: null, failure: null, ...options.record }
  let queue: Promise<unknown> = Promise.resolve()
  const env = { now: options.now ?? T, data: options.data === undefined ? data : options.data }
  const deps: BackupDeps = {
    store: { get: async () => record, set: async (r) => void (record = r), clear: async () => void (record = null) },
    getData: () => env.data,
    now: () => env.now,
    lock: (task) => {
      const next = queue.then(task)
      queue = next.catch(() => undefined)
      return next
    },
  }
  return { deps, env, record: () => record }
}

/** 11月1日から n 日分の控え */
const past = (n: number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [autoBackupFileName(new Date(Date.UTC(2026, 9, 1 + i, 3))), 'old']))

describe('保存する日とファイル', () => {
  it('その日の最初の1回だけ保存する。中身は手動の書き出しと同じで、「データを読み込む」で読める', async () => {
    const { folder, state } = fakeFolder()
    const { deps, record } = setup(folder)
    expect((await runBackup(deps)).kind).toBe('saved')
    expect([...state.files.keys()]).toEqual([TODAY])
    expect(state.files.get(TODAY)).toBe(backupText(data))
    expect(parseDataFile(state.files.get(TODAY)!)).toMatchObject({ ok: true, data })
    expect(record()).toMatchObject({ lastSavedAt: T.toISOString(), failure: null })
    expect(await runBackup(deps)).toMatchObject({ kind: 'skipped', why: 'alreadySaved' })
    expect(state.log).toEqual([`write ${TODAY}`])
  })

  it('日付は日本時間で変わる（0時をまたいだら次の日の分を保存する）', async () => {
    const { folder, state } = fakeFolder()
    const { deps, env } = setup(folder, { now: new Date('2026-12-23T14:59:00Z') })
    await runBackup(deps)
    env.now = new Date('2026-12-23T15:00:00Z')
    await runBackup(deps)
    expect([...state.files.keys()]).toEqual([TODAY, 'knowledge-sources-auto-2026-12-24.json'])
  })

  it('2つの窓から同時に動いても、保存は1回', async () => {
    const { folder, state } = fakeFolder()
    const { deps } = setup(folder)
    await Promise.all([runBackup(deps), runBackup(deps)])
    expect(state.log).toEqual([`write ${TODAY}`])
  })

  it('フォルダを選んでいなければ何もしない', async () => {
    expect(await runBackup(setup(null).deps)).toMatchObject({ kind: 'skipped', why: 'notConfigured' })
  })
})

describe('残す数', () => {
  it('30個を超えた古い控えだけを、保存のあとに消す', async () => {
    const { folder, state } = fakeFolder(past(31))
    await runBackup(setup(folder).deps)
    expect(state.files.size).toBe(30)
    expect(state.files.has(TODAY)).toBe(true)
    expect(state.log).toEqual([
      `write ${TODAY}`,
      'remove knowledge-sources-auto-2026-10-02.json',
      'remove knowledge-sources-auto-2026-10-01.json',
    ])
  })

  it('手動の書き出し・似た名前・ほかのファイルは数えず、消さない', async () => {
    const others = {
      [backupFileName(new Date('2020-01-01T00:00:00Z'))]: 'manual',
      'knowledge-sources-auto-2020-01-01 のコピー.json': 'x',
      'knowledge-sources-auto-2020-01-01.json.bak': 'x',
      'knowledge-sources.json': 'x',
    }
    const { folder, state } = fakeFolder({ ...past(30), ...others })
    await runBackup(setup(folder).deps)
    for (const name of Object.keys(others)) expect(state.files.has(name)).toBe(true)
    expect(state.files.size).toBe(30 + Object.keys(others).length)
  })

  it('日数では消さない（30個以下なら古くても残す）', () => {
    expect(oldBackups(['knowledge-sources-auto-2001-01-01.json', TODAY], TODAY)).toEqual([])
  })

  it('時計のずれで未来の日付の控えがあっても、今日の分は消さない', () => {
    const future = Array.from({ length: 31 }, (_, i) => `knowledge-sources-auto-2030-01-${String(i + 1).padStart(2, '0')}.json`)
    const old = oldBackups([...future, TODAY], TODAY)
    expect(old).not.toContain(TODAY)
    expect(old).toHaveLength(2)
  })

  it('古い控えを消せなくても、保存は成功として扱い、消せなかったことを返す', async () => {
    const { folder, state } = fakeFolder(past(30))
    state.failRemove = true
    expect(await runBackup(setup(folder).deps)).toMatchObject({ kind: 'saved', cleanupFailed: true })
  })
})

describe('失敗したとき（古い控えは消さない）', () => {
  const cases: [string, (s: ReturnType<typeof fakeFolder>['state']) => void, string][] = [
    ['許可が切れている', (s) => (s.permission = 'prompt'), 'permission'],
    ['フォルダが無い', (s) => (s.missing = true), 'notFound'],
    ['書き込めない', (s) => (s.failWrite = domError('QuotaExceededError')), 'other'],
    ['書いた中身が違う', (s) => (s.corrupt = true), 'other'],
  ]
  it.each(cases)('%s', async (_, breakIt, reason) => {
    const { folder, state, requestPermission } = fakeFolder(past(31))
    breakIt(state)
    const { deps, record } = setup(folder, { record: { lastSavedAt: '2026-12-22T03:00:00.000Z' } })
    expect(await runBackup(deps)).toMatchObject({ kind: 'failed', failure: { reason } })
    // 書きかけの今日の分も残さない
    expect([...state.files.keys()]).toEqual(Object.keys(past(31)))
    expect(record()).toMatchObject({ lastSavedAt: '2026-12-22T03:00:00.000Z', failure: { reason } })
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('同じ日の控えがあるときに書き込みが失敗しても、その控えは元のまま', async () => {
    const { folder, state } = fakeFolder({ [TODAY]: 'before' })
    state.failWrite = new Error('disk')
    await runBackup(setup(folder).deps, { force: true })
    expect(state.files.get(TODAY)).toBe('before')
  })

  it('次に動いたときに保存できれば、失敗の記録は消える', async () => {
    const { folder, state } = fakeFolder()
    const { deps, record } = setup(folder)
    state.permission = 'prompt'
    await runBackup(deps)
    state.permission = 'granted'
    expect((await runBackup(deps)).kind).toBe('saved')
    expect(record()!.failure).toBeNull()
  })
})

describe('データファイルに異常があるとき', () => {
  it('控えを作らず、古い控えも消さない（押して保存するときも同じ）', async () => {
    const { folder, state } = fakeFolder(past(31))
    const { deps } = setup(folder, { data: null })
    expect(await runBackup(deps)).toMatchObject({ kind: 'skipped', why: 'noData' })
    expect(await runBackup(deps, { force: true })).toMatchObject({ kind: 'skipped', why: 'noData' })
    expect(state.log).toEqual([])
    expect(state.files.size).toBe(31)
  })

  it('書いている間に異常が分かったら、古い控えは消さない', async () => {
    const { folder, state } = fakeFolder(past(31))
    const { deps, env } = setup(folder)
    const getFileHandle = folder.getFileHandle
    folder.getFileHandle = (name, options) => {
      env.data = null
      return getFileHandle(name, options)
    }
    await runBackup(deps)
    expect(state.log).toEqual([`write ${TODAY}`])
  })
})

describe('止める・元に戻す', () => {
  const before = { lastSavedAt: '2026-12-22T03:00:00.000Z' }

  it('消えるのは記録だけで、控えは1つも減らない。止めたあとは保存も失敗もしない', async () => {
    const { folder, state } = fakeFolder(past(31))
    const { deps, record } = setup(folder, { record: before })
    expect(await stopBackup(deps)).toMatchObject({ folder, ...before })
    expect(record()).toBeNull()
    expect(await runBackup(deps)).toMatchObject({ kind: 'skipped', why: 'notConfigured', record: null })
    expect(state.log).toEqual([])
    expect(state.files.size).toBe(31)
  })

  it('元に戻すと記録がそのまま戻り、次の保存が動く', async () => {
    const { folder, state } = fakeFolder()
    const { deps, record } = setup(folder, { record: before })
    const original = record()
    const stopped = await stopBackup(deps)
    expect(await restoreBackup(deps, stopped!)).toBe(true)
    expect(record()).toEqual(original)
    expect((await runBackup(deps)).kind).toBe('saved')
    expect(state.files.has(TODAY)).toBe(true)
  })

  it('保存の途中で止めたら、保存が終わってから止まる（記録が書き戻らない）', async () => {
    const { folder, state } = fakeFolder()
    const { deps, record } = setup(folder)
    await Promise.all([runBackup(deps), stopBackup(deps)])
    expect(record()).toBeNull()
    expect(state.files.has(TODAY)).toBe(true)
  })

  it.each(['permission', 'notFound'] as const)('保存できていない状態（%s）からも止められ、失敗の記録ごと戻せる', async (reason) => {
    const { folder, state } = fakeFolder()
    if (reason === 'permission') state.permission = 'prompt'
    else state.missing = true
    const { deps, record } = setup(folder, { record: before })
    await runBackup(deps)
    const stopped = await stopBackup(deps)
    expect(record()).toBeNull()
    await restoreBackup(deps, stopped!)
    expect(record()).toMatchObject({ ...before, failure: { reason } })
  })

  it('止めたあとに別のフォルダを選んでいたら、元に戻しても上書きしない', async () => {
    const { deps, record } = setup(fakeFolder().folder)
    const stopped = await stopBackup(deps)
    const other = { folder: fakeFolder().folder, lastSavedAt: null, failure: null }
    await deps.store.set(other)
    expect(await restoreBackup(deps, stopped!)).toBe(false)
    expect(record()).toBe(other)
  })
})

describe('出す端末', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36'
  const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36'
  const linux = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36'
  it.each([
    ['Mac の Chrome', { hasPicker: true, userAgent: mac, maxTouchPoints: 0, uaData: { mobile: false, platform: 'macOS' } }, true],
    ['API の無い Mac（Safari）', { hasPicker: false, userAgent: mac, maxTouchPoints: 0 }, false],
    ['Android の Chrome（API はある）', { hasPicker: true, userAgent: android, maxTouchPoints: 5, uaData: { mobile: true, platform: 'Android' } }, false],
    ['Android の「PC 版サイト」', { hasPicker: true, userAgent: linux, maxTouchPoints: 5, uaData: { mobile: false, platform: 'Linux' } }, false],
    ['iPad（Mac と名乗る）', { hasPicker: true, userAgent: mac, maxTouchPoints: 5 }, false],
  ])('%s', (_, env, expected) => {
    expect(isBackupSupported(env)).toBe(expected)
  })
})
