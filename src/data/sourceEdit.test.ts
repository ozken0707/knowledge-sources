// ソースの編集で、変えた項目だけを最新に当てる（急ぎ4点 2）。ほかの端末や Muse が Drive の JSON に直接書いた変更を上書きしない
import { describe, expect, it } from 'vitest'
import { DriveHttpError, type DriveApi } from '../lib/googleDrive'
import type { DataFile } from '../lib/types'
import { createDriveRepository } from './driveRepository'
import { currentSourceInput, mergeSourceEdit, type SourceInput } from './operations'
import { ConflictError } from './repository'

/** etag と If-Match を本物の Drive v2 と同じように扱う偽物。museWrite は Drive の JSON を直接書き換える（etag も変わる） */
function fakeDrive() {
  const files = new Map<string, { content: string; etag: number }>()
  let seq = 0
  const api: DriveApi = {
    async getAccountEmail() { return 'me@example.com' },
    async findMainFiles() { return [...files.keys()].map((id) => ({ id, name: 'knowledge-sources.json', modifiedTime: '' })) },
    async getEtag(id) { return { etag: `"${files.get(id)!.etag}"`, trashed: false } },
    async getContent(id) { return files.get(id)!.content },
    async createMainFile(_folder, content) { files.set('f', { content, etag: ++seq }); return 'f' },
    async updateContentIfMatch(id, content, etag) {
      const f = files.get(id)!
      if (`"${f.etag}"` !== etag) throw new DriveHttpError(412, 'Precondition Failed')
      f.content = content
      f.etag = ++seq
      return `"${f.etag}"`
    },
  }
  return {
    api,
    read: () => JSON.parse(files.get('f')!.content) as DataFile,
    museWrite: (fn: (d: DataFile) => void) => {
      const f = files.get('f')!
      const d = JSON.parse(f.content) as DataFile
      fn(d)
      f.content = JSON.stringify(d, null, 2)
      f.etag = ++seq
    },
  }
}

async function setup() {
  const drive = fakeDrive()
  const pc = createDriveRepository(drive.api, () => false)
  await pc.createAndOpen('folder')
  let d = await pc.loadAll()
  d = await pc.addTopic(d.themes[0].id, 'CNN')
  d = await pc.addTopic(d.themes[0].id, 'RNN')
  const [cnn, rnn] = d.topics.map((t) => t.id)
  d = await pc.addSource({
    title: '講義', memo: null, status: 'unused', topicIds: [cnn],
    entrances: [{ name: 'LMS', kind: 'site', destination: 'https://lms.example/' }, { name: '資料', kind: 'folder', destination: 'https://drive.google.com/drive/folders/x' }],
  })
  const sourceId = d.sources[0].id
  // フォームを開いた時点の値
  const before = currentSourceInput(d, sourceId)
  return { drive, pc, sourceId, before, cnn, rnn }
}

const edit = (before: SourceInput, change: Partial<SourceInput>): SourceInput => ({ ...structuredClone(before), ...change })

describe('ソースの編集は、変えた項目だけを当てる（急ぎ4点 2）', () => {
  it('フォームを開いたあとに Muse がメモを書き、画面に戻って読み直してから保存しても、メモは残る', async () => {
    const { drive, pc, sourceId, before } = await setup()
    drive.museWrite((d) => { d.sources[0].memo = 'Muse のメモ' })
    await pc.loadAll() // 画面に戻った（visibilitychange の読み直し）
    await pc.updateSource(sourceId, edit(before, { title: '講義（直した）' }), before)
    const saved = drive.read()
    expect(saved.sources[0].title).toBe('講義（直した）')
    expect(saved.sources[0].memo).toBe('Muse のメモ')
  })

  it('読み直しが無くても（保存が 412 になって最新を読んでも）同じ。確認は出ない', async () => {
    const { drive, pc, sourceId, before } = await setup()
    drive.museWrite((d) => { d.sources[0].status = 'done' })
    await pc.updateSource(sourceId, edit(before, { memo: '自分のメモ' }), before)
    const saved = drive.read()
    expect(saved.sources[0].status).toBe('done')
    expect(saved.sources[0].memo).toBe('自分のメモ')
  })

  it('同じ項目を相手も変えていたら、読み直しのあとでも黙って上書きせず選ばせる。「自分の変更」を選べば上書き', async () => {
    const { drive, pc, sourceId, before } = await setup()
    drive.museWrite((d) => { d.sources[0].title = 'Muse の題' })
    await pc.loadAll()
    const err = (await pc.updateSource(sourceId, edit(before, { title: '自分の題' }), before).catch((e) => e)) as ConflictError
    expect(err).toBeInstanceOf(ConflictError)
    expect(drive.read().sources[0].title).toBe('Muse の題')
    expect((await err.keepTheirs()).sources[0].title).toBe('Muse の題')
    await err.keepMine!()
    expect(drive.read().sources[0].title).toBe('自分の題')
  })

  it('読み直しなしで同じ項目が重なったとき（412 のあと）も選ばせる', async () => {
    const { drive, pc, sourceId, before } = await setup()
    drive.museWrite((d) => { d.sources[0].memo = 'Muse' })
    const err = await pc.updateSource(sourceId, edit(before, { memo: '自分' }), before).catch((e) => e)
    expect(err).toBeInstanceOf(ConflictError)
    expect(drive.read().sources[0].memo).toBe('Muse')
  })

  it('所属: 本人が足した・外したものだけを当て、相手が足した所属は残す', async () => {
    const { drive, pc, sourceId, before, cnn, rnn } = await setup()
    drive.museWrite((d) => { d.sourceTopics.push({ sourceId, topicId: rnn }) })
    await pc.loadAll()
    // 本人は CNN のまま、タイトルだけ変える
    await pc.updateSource(sourceId, edit(before, { title: 'x' }), before)
    expect(drive.read().sourceTopics.filter((l) => l.sourceId === sourceId).map((l) => l.topicId).sort()).toEqual([cnn, rnn].sort())
  })

  it('窓口: 相手が別の窓口を変えた・足したものは残し、本人が変えた窓口の欄だけを当てる', async () => {
    const { drive, pc, sourceId, before } = await setup()
    drive.museWrite((d) => {
      d.sourceEntrances[1].name = '資料（Muse）'
      d.sourceEntrances.push({ ...d.sourceEntrances[0], id: 'muse-e', name: 'シラバス', destination: 'https://syllabus.example/' })
    })
    await pc.loadAll()
    const mine = edit(before, { entrances: before.entrances.map((e, i) => (i === 0 ? { ...e, destination: 'https://lms.example/new' } : e)) })
    await pc.updateSource(sourceId, mine, before)
    const es = drive.read().sourceEntrances.filter((e) => e.sourceId === sourceId)
    expect(es.map((e) => [e.name, e.destination])).toEqual([
      ['LMS', 'https://lms.example/new'],
      ['資料（Muse）', 'https://drive.google.com/drive/folders/x'],
      ['シラバス', 'https://syllabus.example/'],
    ])
  })

  it('窓口: 本人が変えた窓口を相手が消していたら選ばせる', async () => {
    const { drive, pc, sourceId, before } = await setup()
    drive.museWrite((d) => { d.sourceEntrances = d.sourceEntrances.filter((e) => e.name !== 'LMS') })
    await pc.loadAll()
    const mine = edit(before, { entrances: before.entrances.map((e, i) => (i === 0 ? { ...e, name: 'LMS2' } : e)) })
    expect(await pc.updateSource(sourceId, mine, before).catch((e) => e)).toBeInstanceOf(ConflictError)
  })

  it('before を渡さない古い呼び方は、これまでどおり入力どおりに置き換える', async () => {
    const { drive, pc, sourceId, before } = await setup()
    await pc.updateSource(sourceId, edit(before, { memo: 'a' }))
    expect(drive.read().sources[0].memo).toBe('a')
  })
})

describe('mergeSourceEdit', () => {
  const base: SourceInput = {
    title: 'A', memo: null, status: 'unused', topicIds: ['t1', 't2'],
    entrances: [{ id: 'e1', name: 'LMS', destination: 'https://a/', kind: 'site' }],
  }
  it('前後の空白だけの違いは「変えた」とみなさない', () => {
    const cur = { ...base, title: 'B（Muse）' }
    expect(mergeSourceEdit(cur, base, { ...base, title: ' A ' }).title).toBe('B（Muse）')
  })
  it('外した所属は外し、足した所属は足す', () => {
    const cur = { ...base, topicIds: ['t1', 't2', 't3'] }
    expect(mergeSourceEdit(cur, base, { ...base, topicIds: ['t2', 't4'] }).topicIds).toEqual(['t2', 't3', 't4'])
  })
  it('本人が消した窓口は消え、新しい窓口は後ろに足す', () => {
    const mine = { ...base, entrances: [{ id: 'n1', name: '', destination: 'https://n/', kind: 'site' as const }] }
    expect(mergeSourceEdit(base, base, mine).entrances.map((e) => e.id)).toEqual(['n1'])
  })
})
