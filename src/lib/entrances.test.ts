// 複数窓口（仕様書 v25 13章）のテスト
import { describe, expect, it } from 'vitest'
import { decideAfterConflict } from '../data/conflict'
import { changedIds } from '../data/changes'
import { toV1, toV2 } from '../data/legacyFiles.testutil'
import { applyOperation, createInitialData, OperationError, snapshotForDelete, type EntranceInput, type Operation, type SourceInput } from '../data/operations'
import { parseDataFile, validateDataFile } from '../data/validate'
import { defaultEntranceName, ENTRANCE_NAME_MAX } from './destination'
import { changeDraftDestination, checkDrafts, draftFromEntrance, emptyDraft, pickDraftFromDrive } from './entranceDraft'
import { entrancesOfSource, sortEntrancesByName } from './selectors'
import type { DataFile } from './types'

let n = 0
const newId = () => `id-${++n}`
const T = (i: number) => new Date(Date.UTC(2026, 11, 7, 0, 0, i)).toISOString()
const apply = (d: DataFile, ...ops: Operation[]) => ops.reduce((acc, op, i) => applyOperation(acc, op, T(i + 1)), d)
const ent = (id: string, destination: string, name = '', kind: EntranceInput['kind'] = 'site'): EntranceInput => ({ id, name, destination, kind })
const input = (entrances: EntranceInput[], extra: Partial<SourceInput> = {}): SourceInput => ({
  title: '講義', memo: null, status: 'unused', topicIds: ['tp1'], entrances, ...extra,
})

function base() {
  const init = createInitialData(T(0), newId)
  const d = apply(
    init,
    { type: 'addTopic', id: 'tp1', themeId: init.themes[0].id, name: 'CNN' },
    { type: 'addSource', id: 's1', input: input([ent('e1', 'https://lms.example.ac.jp/c/1', 'LMS'), ent('e2', 'https://drive.google.com/drive/folders/x', '資料', 'folder')]) },
    { type: 'addSource', id: 's2', input: input([ent('e3', '本棚・左の段', '', 'book')], { title: '教科書' }) },
  )
  return d
}

describe('窓口名の初期値（13.2）', () => {
  it('行き先の種類ごとの規則', () => {
    expect(defaultEntranceName('https://drive.google.com/drive/folders/abc')).toBe('Drive')
    expect(defaultEntranceName('https://www.notion.so/page-123')).toBe('Notion')
    expect(defaultEntranceName('notion://www.notion.so/abc')).toBe('Notion')
    expect(defaultEntranceName('https://www.youtube.com/watch?v=x')).toBe('YouTube')
    expect(defaultEntranceName('obsidian://open?vault=study')).toBe('Obsidian')
    expect(defaultEntranceName('https://www.example.com/a/b')).toBe('example.com')
    expect(defaultEntranceName('https://lms.example.ac.jp/course/123')).toBe('lms.example.ac.jp')
    expect(defaultEntranceName('/Users/me/勉強/機械学習/')).toBe('機械学習')
    expect(defaultEntranceName('/Users/me/勉強/ノート.pdf')).toBe('ノート.pdf')
    expect(defaultEntranceName(' 本棚・右の段 ')).toBe('本棚・右の段')
    const long = 'あ'.repeat(ENTRANCE_NAME_MAX + 5)
    expect(defaultEntranceName(long)).toBe(`${'あ'.repeat(ENTRANCE_NAME_MAX - 1)}…`)
    expect([...defaultEntranceName(long)]).toHaveLength(ENTRANCE_NAME_MAX)
    expect(defaultEntranceName('あ'.repeat(ENTRANCE_NAME_MAX))).toBe('あ'.repeat(ENTRANCE_NAME_MAX))
  })
})

describe('データ（13.1）', () => {
  it('窓口はソースとは別の配列に持ち、ソースには destination・kind が無い。名前が空なら初期値', () => {
    const d = base()
    expect(d.schemaVersion).toBe(3)
    expect(d.sources.every((s) => !('destination' in s) && !('kind' in s))).toBe(true)
    expect(entrancesOfSource(d, 's1').map((e) => e.name)).toEqual(['LMS', '資料'])
    expect(entrancesOfSource(d, 's2')).toMatchObject([{ id: 'e3', name: '本棚・左の段', kind: 'book', destination: '本棚・左の段' }])
    expect(validateDataFile(d)).toMatchObject({ ok: true, migrated: false })
  })

  it('行き先が空の窓口は捨て、最低1つは必須。同じソース内の名前の重複は禁止（別のソースなら可）', () => {
    const d = base()
    const after = apply(d, { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://a.example/', 'LMS'), ent('new', '  ', 'x')]) })
    expect(entrancesOfSource(after, 's1').map((e) => e.id)).toEqual(['e1'])
    expect(() => apply(d, { type: 'updateSource', id: 's1', input: input([ent('e1', ' ')]) })).toThrow('行き先を入力してください')
    const dup = (() => { try { apply(d, { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://a/', 'LMS'), ent('e2', 'https://b/', ' LMS ')]) }) } catch (e) { return e } })()
    expect(dup).toBeInstanceOf(OperationError)
    expect((dup as OperationError).field).toBe('entranceName')
    expect(() => apply(d, { type: 'updateSource', id: 's2', input: input([ent('e3', 'https://x/', 'LMS')]) })).not.toThrow()
  })

  it('編集: id で対応させ、作った日時を保つ。変わった窓口だけ更新日時が変わる。消した窓口は消え、足した窓口は後ろ（作った順）', () => {
    const d = base()
    const after = applyOperation(d, { type: 'updateSource', id: 's1', input: input([ent('e4', 'https://new.example/', 'シラバス'), ent('e1', 'https://lms.example.ac.jp/c/1', 'LMS'), ent('e2', 'https://drive.google.com/drive/folders/x', '資料フォルダ', 'folder')]) }, T(50))
    const es = entrancesOfSource(after, 's1')
    expect(es.map((e) => e.id)).toEqual(['e1', 'e2', 'e4'])
    expect(es[0].updatedAt).toBe(d.sourceEntrances.find((e) => e.id === 'e1')!.updatedAt)
    expect(es[1]).toMatchObject({ name: '資料フォルダ', updatedAt: T(50) })
    expect(es[2]).toMatchObject({ createdAt: T(50), sourceId: 's1' })
    const removed = applyOperation(after, { type: 'updateSource', id: 's1', input: input([ent('e2', 'https://drive.google.com/drive/folders/x', '資料フォルダ', 'folder')]) }, T(51))
    expect(entrancesOfSource(removed, 's1').map((e) => e.id)).toEqual(['e2'])
    expect(validateDataFile(removed).ok).toBe(true)
  })

  it('ソースを削除したら窓口も消え、取り消しで窓口も一緒に戻る', () => {
    const d = base()
    const snap = snapshotForDelete(d, { kind: 'source', id: 's1' })
    expect(snap.sourceEntrances.map((e) => e.id)).toEqual(['e1', 'e2'])
    const deleted = apply(d, { type: 'deleteSource', id: 's1' })
    expect(deleted.sourceEntrances.map((e) => e.id)).toEqual(['e3'])
    const restored = apply(deleted, { type: 'restoreDeleted', snapshot: snap })
    expect(entrancesOfSource(restored, 's1')).toEqual(entrancesOfSource(d, 's1'))
    expect(validateDataFile(restored).ok).toBe(true)
  })

  it('検査: 窓口の無いソース・存在しないソースの窓口・同じソース内の名前の重複は読み取り専用のエラー', () => {
    const d = base()
    expect(validateDataFile({ ...d, sourceEntrances: d.sourceEntrances.filter((e) => e.sourceId !== 's2') })).toMatchObject({ ok: false, reason: 'reference' })
    expect(validateDataFile({ ...d, sourceEntrances: [...d.sourceEntrances, { ...d.sourceEntrances[2], id: 'x', sourceId: 'gone' }] })).toMatchObject({ ok: false, reason: 'reference' })
    expect(validateDataFile({ ...d, sourceEntrances: [...d.sourceEntrances, { ...d.sourceEntrances[0], id: 'x' }] })).toMatchObject({ ok: false, reason: 'reference' })
    const { sourceEntrances: _omit, ...noEntrances } = d
    expect(validateDataFile(noEntrances)).toMatchObject({ ok: false, reason: 'schema' })
  })
})

describe('v2 → v3 の変換（13.1）', () => {
  it('各ソースの destination と kind を窓口1つに移し、名前は初期値の規則で作る。同じファイルからは同じ結果', () => {
    const d = base()
    // v2 では1ソース1行き先なので、窓口1つのソースで作る
    const one = apply(d, { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://drive.google.com/drive/folders/x', '', 'folder')]) })
    const v2 = JSON.parse(JSON.stringify(toV2(one)))
    expect(v2.sources[0]).toMatchObject({ kind: 'folder', destination: 'https://drive.google.com/drive/folders/x' })
    const r = parseDataFile(JSON.stringify(v2))
    expect(r.ok && r.migrated).toBe(true)
    if (!r.ok) return
    expect(r.data.schemaVersion).toBe(3)
    expect(r.data.sources.every((s) => !('destination' in s) && !('kind' in s))).toBe(true)
    expect(r.data.sourceEntrances).toEqual([
      { id: 's1-entrance-1', sourceId: 's1', name: 'Drive', destination: 'https://drive.google.com/drive/folders/x', kind: 'folder', createdAt: one.sources[0].createdAt, updatedAt: one.sources[0].updatedAt },
      { id: 's2-entrance-1', sourceId: 's2', name: '本棚・左の段', destination: '本棚・左の段', kind: 'book', createdAt: one.sources[1].createdAt, updatedAt: one.sources[1].updatedAt },
    ])
    const again = parseDataFile(JSON.stringify(v2))
    expect(again.ok && again.data).toEqual(r.data)
    expect(validateDataFile(r.data)).toMatchObject({ ok: true, migrated: false })
  })

  it('v1 も v3 まで一度に変換する。v2 で kind・destination が無いソースはエラー', () => {
    const d = apply(base(), { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://x.example/')]) })
    const r = validateDataFile(JSON.parse(JSON.stringify(toV1(d))))
    expect(r).toMatchObject({ ok: true, migrated: true })
    if (r.ok) expect(r.data.sourceEntrances.map((e) => e.name)).toEqual(['x.example', '本棚・左の段'])
    const broken = toV2(d)
    expect(validateDataFile({ ...broken, sources: broken.sources.map(({ kind: _k, ...s }) => s) })).toMatchObject({ ok: false, reason: 'schema' })
  })

  it('バックアップの読み込み（replaceAll）も v2 を受け付けて v3 に変換する', () => {
    const d = apply(base(), { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://x.example/')]) })
    const after = applyOperation(createInitialData(T(0), newId), { type: 'replaceAll', data: toV2(d) as unknown as DataFile }, T(60))
    expect(after.schemaVersion).toBe(3)
    expect(after.sourceEntrances).toHaveLength(2)
  })
})

describe('競合（13.1）: ソースと窓口をまとめて1つの要素として比べる', () => {
  it('相手が同じソースの窓口を変えていたら「同じ要素の競合」、別のソースなら自動で再適用', () => {
    const d = base()
    const mine: Operation = { type: 'setSourceStatus', id: 's1', status: 'done' }
    const theirsSame = apply(d, { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://lms.example.ac.jp/c/1', 'LMS（新）'), ent('e2', 'https://drive.google.com/drive/folders/x', '資料', 'folder')]) })
    expect(decideAfterConflict(d, theirsSame, mine, T(70)).kind).toBe('ask')
    const theirsOther = apply(d, { type: 'updateSource', id: 's2', input: input([ent('e3', '本棚・左の段', '置き場所', 'book'), ent('e9', 'https://x/', 'サイト')], { title: '教科書' }) })
    const decision = decideAfterConflict(d, theirsOther, mine, T(70))
    expect(decision.kind).toBe('reapply')
    if (decision.kind === 'reapply') expect(entrancesOfSource(decision.data, 's2').map((e) => e.name)).toEqual(['置き場所', 'サイト'])
  })

  it('窓口の追加・変更・削除も自動の再適用の対象（相手が別の要素を変えただけなら当て直す）', () => {
    const d = base()
    const mine: Operation = { type: 'updateSource', id: 's1', input: input([ent('e1', 'https://lms.example.ac.jp/c/1', 'LMS'), ent('e5', 'https://syllabus.example/', 'シラバス')]) }
    const theirs = apply(d, { type: 'addTopic', id: 'tp2', themeId: d.themes[1].id, name: 'DP' })
    const decision = decideAfterConflict(d, theirs, mine, T(80))
    expect(decision.kind).toBe('reapply')
    if (decision.kind !== 'reapply') return
    expect(entrancesOfSource(decision.data, 's1').map((e) => e.id)).toEqual(['e1', 'e5'])
    expect(decision.data.topics.map((t) => t.id)).toContain('tp2')
  })
})

describe('変わった行を光らせる（13.5）', () => {
  it('窓口の追加・削除・名前の変更で、そのソースの行が光る', () => {
    const d = base()
    const renamed = structuredClone(d)
    renamed.sourceEntrances[0] = { ...renamed.sourceEntrances[0], name: 'LMS2', updatedAt: T(90) }
    expect(changedIds(d, renamed)).toEqual(['s1'])
    const removed = { ...d, sourceEntrances: d.sourceEntrances.filter((e) => e.id !== 'e2') }
    expect(changedIds(d, removed)).toEqual(['s1'])
    const added = { ...d, sourceEntrances: [...d.sourceEntrances, { ...d.sourceEntrances[2], id: 'e9', name: 'x' }] }
    expect(changedIds(d, added)).toEqual(['s2'])
    // ソースごと消えたときは光らせない（行が無い）
    expect(changedIds(d, apply(d, { type: 'deleteSource', id: 's1' }))).toEqual([])
  })
})

describe('ポップアップの並び（13.4）', () => {
  it('窓口名の辞書順（Intl.Collator ja）', () => {
    const d = apply(base(), { type: 'updateSource', id: 's1', input: input([ent('a', 'https://1/', 'シラバス'), ent('b', 'https://2/', 'LMS'), ent('c', 'https://3/', 'あとで'), ent('d', 'https://4/', '資料')]) })
    const names = sortEntrancesByName(entrancesOfSource(d, 's1')).map((e) => e.name)
    expect(names).toEqual(['シラバス', 'LMS', 'あとで', '資料'].sort(new Intl.Collator('ja').compare))
  })
})

describe('フォームの窓口（13.2・13.5）', () => {
  it('行き先を変えたとき: 名前・種類が初期値のままなら作り直し、本人が直したものはそのまま', () => {
    let x = changeDraftDestination(emptyDraft('k'), 'https://www.youtube.com/watch?v=1')
    expect(x).toMatchObject({ name: 'YouTube', kind: 'video' })
    x = changeDraftDestination(x, 'https://drive.google.com/drive/folders/a')
    expect(x).toMatchObject({ name: 'Drive', kind: 'folder' })
    x = { ...x, name: '資料', kind: 'other' }
    x = changeDraftDestination(x, 'https://example.com/')
    expect(x).toMatchObject({ name: '資料', kind: 'other' })
  })

  it('既存の窓口: 名前が行き先からの初期値なら追従、直した名前は保つ', () => {
    const d = base()
    const [lms] = entrancesOfSource(d, 's1')
    expect(changeDraftDestination(draftFromEntrance(lms), 'https://other.example/').name).toBe('LMS')
    const [shelf] = entrancesOfSource(d, 's2')
    expect(changeDraftDestination(draftFromEntrance(shelf), '本棚・右の段')).toMatchObject({ name: '本棚・右の段', kind: 'book' })
  })

  it('GoogleDriveから選ぶ: 選んだファイル・フォルダの名前が初期値', () => {
    const x = pickDraftFromDrive(emptyDraft('k'), { name: '第3回スライド.pdf', url: 'https://drive.google.com/file/d/1/view', mimeType: 'application/pdf' })
    expect(x).toMatchObject({ name: '第3回スライド.pdf', kind: 'pdf', destination: 'https://drive.google.com/file/d/1/view' })
    // 選び直しても、初期値のままなら新しい名前に
    expect(pickDraftFromDrive(x, { name: '資料', url: 'https://drive.google.com/drive/folders/2', mimeType: 'application/vnd.google-apps.folder' })).toMatchObject({ name: '資料', kind: 'folder' })
  })

  it('検査: 空の行き先は捨て、全部空なら行き先のエラー。2つ以上では名前必須・重複はエラー', () => {
    const a = changeDraftDestination(emptyDraft('a'), 'https://lms.example/')
    expect(checkDrafts([emptyDraft('a')])).toEqual({ a: { destination: '行き先を入力してください' } })
    expect(checkDrafts([a])).toEqual({})
    expect(checkDrafts([a, emptyDraft('b')])).toEqual({})
    const b = { ...changeDraftDestination(emptyDraft('b'), 'https://lms.example/x') }
    expect(Object.keys(checkDrafts([a, b]))).toEqual(['a', 'b']) // 同じ初期値 lms.example
    expect(checkDrafts([a, { ...b, name: ' ' }])).toEqual({ b: { name: '名前を入力してください' } })
    expect(checkDrafts([a, { ...b, name: 'シラバス', kind: '' }])).toEqual({ b: { kind: '種類を選んでください' } })
  })
})
