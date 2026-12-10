// 追補7（Muse の仕様書 v9 17章。Claude Code の v33）: テーマ・トピックの favorite。
// 更新前のアプリ（favorite を知らない版）が保存しても favorite が消えないことを確かめるテスト。
// このファイルは型に favorite が無い版（d99de9f）でもそのまま動くように、データは JSON の生の値で扱う。
// d99de9f のコードに当てて通ることを確かめた（報告に記録）。今のコードでも同じ結果になることを確かめ続ける
import { describe, expect, it } from 'vitest'
import { DriveHttpError, type DriveApi, type DriveFileInfo } from '../lib/googleDrive'
import { createDriveRepository } from './driveRepository'
import { snapshotForDelete } from './operations'

/** etag と If-Match を本物の Drive v2 と同じように扱う偽物（driveRepository.test.ts と同じ作り） */
function fakeDrive(initial: string) {
  const files = new Map<string, { content: string; etag: number }>([['file-1', { content: initial, etag: 1 }]])
  let seq = 1
  const api: DriveApi = {
    async getAccountEmail() { return 'me@example.com' },
    async findMainFiles() {
      return [...files.keys()].map((id): DriveFileInfo => ({ id, name: 'knowledge-sources.json', modifiedTime: '2026-12-10T00:00:00Z' }))
    },
    async getEtag(id) {
      const f = files.get(id)
      if (!f) throw new DriveHttpError(404, '')
      return { etag: `"${f.etag}"`, trashed: false }
    },
    async getContent(id) { return files.get(id)!.content },
    async createMainFile() { throw new Error('作らない') },
    async updateContentIfMatch(id, content, etag) {
      const f = files.get(id)!
      if (`"${f.etag}"` !== etag) throw new DriveHttpError(412, 'Precondition Failed')
      f.content = content
      f.etag = ++seq
      return `"${f.etag}"`
    },
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { api, read: () => JSON.parse(files.get('file-1')!.content) as any }
}

const T0 = '2026-12-10T00:00:00.000Z'
const theme = (id: string, name: string, favorite: boolean) => ({
  id, name, color: '#7B3FD4', sortOrder: 10, createdAt: T0, updatedAt: T0, favorite,
})
const topic = (id: string, themeId: string, name: string, favorite: boolean) => ({
  id, themeId, name, sortOrder: 10, createdAt: T0, updatedAt: T0, favorite,
})

/** 新しいアプリで保存したファイル（favorite あり、schemaVersion 3 のまま） */
function newAppFile() {
  return {
    schemaVersion: 3,
    updatedAt: T0,
    themes: [theme('th-a', 'アルゴリズム', true), theme('th-b', '数学', false), theme('th-c', '語学', true)],
    topics: [topic('tp-1', 'th-a', 'DP', true), topic('tp-2', 'th-a', 'グラフ', false), topic('tp-3', 'th-b', '線形代数', true)],
    sources: [{ id: 's1', title: '本', memo: null, status: 'unused', createdAt: T0, updatedAt: T0 }],
    sourceEntrances: [{ id: 'e1', sourceId: 's1', name: '本棚', destination: '本棚', kind: 'book', createdAt: T0, updatedAt: T0 }],
    sourceTopics: [{ sourceId: 's1', topicId: 'tp-1' }, { sourceId: 's1', topicId: 'tp-3' }],
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const favorites = (d: any) => ({
  themes: Object.fromEntries(d.themes.map((t: { id: string; favorite?: unknown }) => [t.id, t.favorite])),
  topics: Object.fromEntries(d.topics.map((t: { id: string; favorite?: unknown }) => [t.id, t.favorite])),
})

async function open(initial: object) {
  const drive = fakeDrive(JSON.stringify(initial, null, 2))
  const repo = createDriveRepository(drive.api, () => false)
  repo.open('file-1')
  await repo.loadAll()
  return { drive, repo }
}

describe('favorite（追補7）: 項目を知らない版の保存でも消えない', () => {
  it('読み込み・名前の変更・色の変更・トピックの名前とテーマの変更・追加で、favorite が残る', async () => {
    const { drive, repo } = await open(newAppFile())
    await repo.renameTheme('th-a', 'アルゴリズム2')
    await repo.setThemeColor('th-c', '#B03030')
    await repo.renameTopic('tp-1', 'th-a', 'DP2')
    await repo.renameTopic('tp-3', 'th-a', '線形代数') // 所属テーマの変更
    await repo.addTopic('th-b', '確率')
    const d = drive.read()
    expect(d.schemaVersion).toBe(3)
    expect(d.themes.find((t: { id: string }) => t.id === 'th-a').name).toBe('アルゴリズム2')
    expect(favorites(d).themes).toMatchObject({ 'th-a': true, 'th-b': false, 'th-c': true })
    expect(favorites(d).topics).toMatchObject({ 'tp-1': true, 'tp-2': false, 'tp-3': true })
  })

  it('ソースの編集・状態の変更・所属の付け外し・ソースの削除で、favorite が残る', async () => {
    const { drive, repo } = await open(newAppFile())
    await repo.updateSource('s1', {
      title: '本2', memo: null, status: 'using', topicIds: ['tp-2'],
      entrances: [{ id: 'e1', name: '本棚', destination: '本棚', kind: 'book' }],
    })
    await repo.setSourceStatus('s1', 'done')
    await repo.addLinks([{ sourceId: 's1', topicId: 'tp-1' }])
    await repo.removeLinks([{ sourceId: 's1', topicId: 'tp-2' }])
    await repo.deleteSource('s1')
    expect(favorites(drive.read())).toEqual(favorites(newAppFile()))
  })

  it('お気に入りのテーマ・トピックを削除して元に戻すと、お気に入りのまま戻る', async () => {
    const { drive, repo } = await open(newAppFile())
    const before = await repo.loadAll()
    const snapTheme = snapshotForDelete(before, { kind: 'theme', id: 'th-a' })
    await repo.deleteTheme('th-a')
    await repo.restoreDeleted(snapTheme)
    const mid = await repo.loadAll()
    const snapTopic = snapshotForDelete(mid, { kind: 'topic', id: 'tp-3' })
    await repo.deleteTopic('tp-3')
    await repo.restoreDeleted(snapTopic)
    const d = drive.read()
    expect(favorites(d)).toEqual(favorites(newAppFile()))
    expect(d.sourceTopics).toHaveLength(2)
  })

  it('ほかの端末の保存と重なって当て直したとき（412）も、favorite が残る', async () => {
    const drive = fakeDrive(JSON.stringify(newAppFile()))
    const pc = createDriveRepository(drive.api, () => false)
    const phone = createDriveRepository(drive.api, () => false)
    pc.open('file-1')
    phone.open('file-1')
    await pc.loadAll()
    await phone.loadAll()
    await phone.renameTopic('tp-2', 'th-a', 'グラフ2')
    await pc.renameTheme('th-b', '数学2') // 古い etag で保存 → 読み直して当て直す
    const d = drive.read()
    expect(d.themes.find((t: { id: string }) => t.id === 'th-b').name).toBe('数学2')
    expect(favorites(d)).toEqual(favorites(newAppFile()))
  })

  it('バックアップの読み込み（置き換え）でも、favorite が残る', async () => {
    const { drive, repo } = await open(newAppFile())
    const backup = newAppFile()
    backup.themes[1].favorite = true
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await repo.replaceAll(backup as any)
    expect(favorites(drive.read()).themes).toEqual({ 'th-a': true, 'th-b': true, 'th-c': true })
  })
})
