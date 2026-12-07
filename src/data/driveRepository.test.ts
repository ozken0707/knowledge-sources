import { toV1 as legacyV1, toV2 as legacyV2 } from './legacyFiles.testutil'
import { describe, expect, it, vi } from 'vitest'
import { DriveHttpError, type DriveApi, type DriveFileInfo } from '../lib/googleDrive'
import type { DataFile } from '../lib/types'
import { createDriveRepository } from './driveRepository'
import { AuthError, ConflictError, DataFileError } from './repository'

/** etag と If-Match を本物の Drive v2 と同じように扱う偽物 */
function fakeDrive() {
  const files = new Map<string, { content: string; etag: number; trashed: boolean }>()
  let seq = 0
  let unauthorized = false
  const calls = { updates: 0, creates: 0 }
  const check = () => {
    if (unauthorized) throw new DriveHttpError(401, '')
  }
  const api: DriveApi = {
    async getAccountEmail() { return 'me@example.com' },
    async findMainFiles() {
      check()
      return [...files.entries()].filter(([, f]) => !f.trashed)
        .map(([id]): DriveFileInfo => ({ id, name: 'knowledge-sources.json', modifiedTime: '2026-12-03T00:00:00Z' }))
    },
    async getEtag(id) {
      check()
      const f = files.get(id)
      if (!f) throw new DriveHttpError(404, '')
      return { etag: `"${f.etag}"`, trashed: f.trashed }
    },
    async getContent(id) { check(); return files.get(id)!.content },
    async createMainFile(_folder, content) {
      check()
      calls.creates++
      const id = `file-${++seq}`
      files.set(id, { content, etag: ++seq, trashed: false })
      return id
    },
    async updateContentIfMatch(id, content, etag) {
      check()
      calls.updates++
      const f = files.get(id)!
      if (`"${f.etag}"` !== etag) throw new DriveHttpError(412, 'Precondition Failed')
      f.content = content
      f.etag = ++seq
      return `"${f.etag}"`
    },
  }
  return {
    api, files, calls,
    setUnauthorized: (v: boolean) => { unauthorized = v },
    read: (id: string) => JSON.parse(files.get(id)!.content) as DataFile,
  }
}

async function setup() {
  const drive = fakeDrive()
  const pc = createDriveRepository(drive.api, () => false)
  expect(await pc.locate()).toEqual({ kind: 'none' })
  expect(await pc.createAndOpen('folder')).toBeNull()
  const fileId = [...drive.files.keys()][0]
  const phone = createDriveRepository(drive.api, () => false)
  const found = await phone.locate()
  expect(found.kind).toBe('one')
  phone.open(fileId)
  const d0 = await pc.loadAll()
  await phone.loadAll()
  return { drive, pc, phone, fileId, themeId: d0.themes[0].id }
}

describe('driveRepository', () => {
  it('初回作成は大テーマ6件。2回目の作成は二重に作らない', async () => {
    const { drive, pc } = await setup()
    expect((await pc.loadAll()).themes).toHaveLength(6)
    expect(await pc.createAndOpen('folder')).toMatchObject({ kind: 'one' })
    expect(drive.calls.creates).toBe(1)
  })

  it('PC で追加したものが別端末で見え、逆向きも同様', async () => {
    const { pc, phone, themeId } = await setup()
    await pc.addTopic(themeId, 'CNN')
    expect((await phone.loadAll()).topics.map((t) => t.name)).toEqual(['CNN'])
    await phone.addTopic(themeId, 'RNN')
    expect((await pc.loadAll()).topics.map((t) => t.name)).toEqual(['CNN', 'RNN'])
  })

  it('別々の要素を保存すると、自動で再適用されて両方残る（確認は出ない）', async () => {
    const { drive, pc, phone, themeId, fileId } = await setup()
    await pc.addTopic(themeId, 'CNN') // phone はこれを知らない
    const after = await phone.addTopic(themeId, 'RNN') // 412 → 読み直して再適用
    expect(after.topics.map((t) => t.name)).toEqual(['CNN', 'RNN'])
    expect(drive.read(fileId).topics.map((t) => t.name)).toEqual(['CNN', 'RNN'])
  })

  it('同じ要素を変更したときだけ確認が出て、黙って上書きしない', async () => {
    const { drive, pc, phone, themeId, fileId } = await setup()
    await pc.renameTheme(themeId, 'ML（PC）')
    const err = await phone.renameTheme(themeId, 'ML（スマホ）').catch((e) => e)
    expect(err).toBeInstanceOf(ConflictError)
    expect(drive.read(fileId).themes[0].name).toBe('ML（PC）') // まだ上書きされていない
    // 相手を残す
    expect((await (err as ConflictError).keepTheirs()).themes[0].name).toBe('ML（PC）')
  })

  it('確認で「自分の変更」を選ぶと上書きする', async () => {
    const { drive, pc, phone, themeId, fileId } = await setup()
    await pc.renameTheme(themeId, 'ML（PC）')
    const err = (await phone.renameTheme(themeId, 'ML（スマホ）').catch((e) => e)) as ConflictError
    await err.keepMine!()
    expect(drive.read(fileId).themes[0].name).toBe('ML（スマホ）')
  })

  it('参照先が消えていたら参照切れを書き込まず、上書きの選択肢も出さない', async () => {
    const { drive, pc, phone, themeId, fileId } = await setup()
    const d = await pc.addTopic(themeId, 'CNN')
    const topicId = d.topics[0].id
    await phone.loadAll()
    await pc.deleteTopic(topicId)
    const err = await phone
      .addSource({ title: 'x', memo: null, status: 'unused', topicIds: [topicId], entrances: [{ name: '', kind: 'site', destination: 'https://x' }] })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ConflictError)
    expect((err as ConflictError).keepMine).toBeNull()
    expect(drive.read(fileId).sources).toEqual([])
  })

  it('相手が先に削除していた要素の削除は、そのまま成功扱い', async () => {
    const { pc, phone, themeId } = await setup()
    const topicId = (await pc.addTopic(themeId, 'CNN')).topics[0].id
    await phone.loadAll()
    await pc.deleteTopic(topicId)
    expect((await phone.deleteTopic(topicId)).topics).toEqual([])
  })

  it('同じ端末の連続保存は直列で、自分の前回の保存を競合と誤検知しない', async () => {
    const { drive, pc, themeId } = await setup()
    const results = await Promise.all(['A', 'B', 'C', 'D'].map((n) => pc.addTopic(themeId, n)))
    expect(results[3].topics.map((t) => t.name)).toEqual(['A', 'B', 'C', 'D'])
    expect(drive.calls.updates).toBe(4) // 412 による読み直しが無い
  })

  it('壊れたファイルは読み取り専用（保存しない）', async () => {
    const { drive, pc, fileId } = await setup()
    drive.files.get(fileId)!.content = '{ broken'
    await expect(pc.loadAll()).rejects.toBeInstanceOf(DataFileError)
    const before = drive.calls.updates
    await expect(pc.addTheme('x', '#C9A227')).rejects.toBeInstanceOf(DataFileError)
    expect(drive.calls.updates).toBe(before)
  })

  it('新しい schemaVersion のファイルは読み取り専用', async () => {
    const { drive, pc, fileId } = await setup()
    const f = drive.files.get(fileId)!
    f.content = JSON.stringify({ ...JSON.parse(f.content), schemaVersion: 99 })
    await expect(pc.loadAll()).rejects.toBeInstanceOf(DataFileError)
  })

  it('401 は AuthError にしてログイン切れを伝える。再ログイン後は続けられる', async () => {
    const drive = fakeDrive()
    const onUnauthorized = vi.fn(() => false)
    const repo = createDriveRepository(drive.api, onUnauthorized)
    await repo.createAndOpen('folder')
    const d = await repo.loadAll()
    drive.setUnauthorized(true)
    await expect(repo.renameTheme(d.themes[0].id, 'X')).rejects.toBeInstanceOf(AuthError)
    expect(onUnauthorized).toHaveBeenCalled()
    drive.setUnauthorized(false)
    expect((await repo.renameTheme(d.themes[0].id, 'X')).themes[0].name).toBe('X')
  })

  it('401 でサイレント更新できたら、元の操作を1回やり直して保存する', async () => {
    const drive = fakeDrive()
    const onUnauthorized = vi.fn(async () => {
      drive.setUnauthorized(false) // 取り直せた
      return true
    })
    const repo = createDriveRepository(drive.api, onUnauthorized)
    await repo.createAndOpen('folder')
    const d = await repo.loadAll()
    drive.setUnauthorized(true)
    expect((await repo.renameTheme(d.themes[0].id, 'X')).themes[0].name).toBe('X')
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(JSON.parse(drive.files.get([...drive.files.keys()][0])!.content).themes[0].name).toBe('X')
  })

  it('取り直した直後にまた 401 なら、それ以上は試さずに AuthError', async () => {
    const drive = fakeDrive()
    const onUnauthorized = vi.fn(async () => true) // 取り直せたと言うが 401 が続く
    const repo = createDriveRepository(drive.api, onUnauthorized)
    await repo.createAndOpen('folder')
    const d = await repo.loadAll()
    drive.setUnauthorized(true)
    await expect(repo.renameTheme(d.themes[0].id, 'X')).rejects.toBeInstanceOf(AuthError)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('入力の不備は保存せずに返す', async () => {
    const { drive, pc } = await setup()
    const before = drive.calls.updates
    await expect(pc.addTheme('数学', '#C9A227')).rejects.toThrow('すでにあります')
    expect(drive.calls.updates).toBe(before)
  })

  describe('v1 のファイルの変換（仕様書 v8 4.1）', () => {
    const toV1 = (d: DataFile) => JSON.stringify(legacyV1(d))

    it('v1 を開くと最新（v3）へ変換して保存し、テーマに色が付く', async () => {
      const { drive, pc, fileId } = await setup()
      const f = drive.files.get(fileId)!
      f.content = toV1(JSON.parse(f.content))
      const before = drive.calls.updates
      const d = await pc.loadAll()
      expect(d.schemaVersion).toBe(3)
      expect(drive.calls.updates).toBe(before + 1)
      const saved = drive.read(fileId)
      expect(saved.schemaVersion).toBe(3)
      expect(saved.themes.find((t) => t.name === '数学')?.color).toBe('#4CA257')
      // もう一度開いても変換し直さない
      await pc.loadAll()
      expect(drive.calls.updates).toBe(before + 1)
    })

    it('v2（今の実データの形）を開くと v3 へ変換して保存し、各ソースは窓口1つになる', async () => {
      const { drive, pc, phone, fileId, themeId } = await setup()
      const topicId = (await pc.addTopic(themeId, 'CNN')).topics[0].id
      await pc.addSource({ title: '本', memo: null, status: 'unused', topicIds: [topicId], entrances: [{ name: '', kind: 'book', destination: '本棚・右の段' }] })
      await pc.addSource({ title: '動画', memo: 'm', status: 'using', topicIds: [topicId], entrances: [{ name: '', kind: 'video', destination: 'https://www.youtube.com/watch?v=1' }] })
      const f = drive.files.get(fileId)!
      f.content = JSON.stringify(legacyV2(JSON.parse(f.content)))
      expect(JSON.parse(f.content).schemaVersion).toBe(2)
      const before = drive.calls.updates
      const d = await phone.loadAll()
      expect(d.schemaVersion).toBe(3)
      expect(drive.calls.updates).toBe(before + 1)
      const saved = drive.read(fileId)
      expect(saved.schemaVersion).toBe(3)
      expect(saved.sources.map((s) => Object.keys(s).sort())).toEqual(saved.sources.map(() => ['createdAt', 'id', 'memo', 'status', 'title', 'updatedAt']))
      expect(saved.sourceEntrances.map((e) => [e.name, e.kind, e.destination])).toEqual([
        ['本棚・右の段', 'book', '本棚・右の段'],
        ['YouTube', 'video', 'https://www.youtube.com/watch?v=1'],
      ])
    })

    it('変換の保存が競合したら読み直し、最新がすでに v2 なら変換し直さない', async () => {
      const { drive, fileId } = await setup()
      const f = drive.files.get(fileId)!
      const v2 = JSON.parse(f.content) as DataFile
      f.content = toV1(v2)
      // 変換の保存の直前に、別の端末が v2（色を変えたもの）を保存した
      const otherDevice = { ...v2, themes: v2.themes.map((t, i) => (i === 0 ? { ...t, color: '#DE6A1F' } : t)) }
      const api = { ...drive.api }
      let raced = false
      api.updateContentIfMatch = async (id, content, etag) => {
        if (!raced) {
          raced = true
          const file = drive.files.get(id)!
          file.content = JSON.stringify(otherDevice)
          file.etag += 1000
        }
        return drive.api.updateContentIfMatch(id, content, etag)
      }
      const repo = createDriveRepository(api, () => false)
      repo.open(fileId)
      const d = await repo.loadAll()
      expect(d.themes[0].color).toBe('#DE6A1F')
      expect(drive.read(fileId).themes[0].color).toBe('#DE6A1F')
    })

    it('v1 を開いたままの別端末の操作は、変換後の最新に再適用され v3 のまま保存される', async () => {
      const { drive, pc, phone, fileId, themeId } = await setup()
      const f = drive.files.get(fileId)!
      f.content = toV1(JSON.parse(f.content))
      await phone.loadAll().catch(() => undefined)
      await pc.loadAll() // pc が変換して保存
      await phone.addTopic(themeId, 'CNN') // phone は古い基準のまま → 412 → 最新に再適用
      const saved = drive.read(fileId)
      expect(saved.schemaVersion).toBe(3)
      expect(saved.topics.map((t) => t.name)).toEqual(['CNN'])
      expect(saved.themes.every((t) => typeof t.color === 'string')).toBe(true)
    })
  })
})

