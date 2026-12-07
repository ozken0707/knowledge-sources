import { describe, expect, it } from 'vitest'
import { decideAfterConflict } from './conflict'
import { applyOperation, createInitialData, OperationError, snapshotForDelete, type Operation } from './operations'
import { parseDataFile, validateDataFile } from './validate'
import type { DataFile } from '../lib/types'
import { toV1 } from './legacyFiles.testutil'

let n = 0
const newId = () => `id-${++n}`
const T = (i: number) => new Date(Date.UTC(2026, 11, 4, 1, 0, i)).toISOString()
const apply = (d: DataFile, ...ops: Operation[]) => ops.reduce((acc, op, i) => applyOperation(acc, op, T(i + 1)), d)
const src = (title: string, topicIds: string[]) => ({
  title, memo: 'm', status: 'using' as const, topicIds,
  entrances: [{ id: `e-${title}`, name: '', kind: 'book' as const, destination: '本棚' }],
})

function base() {
  const init = createInitialData(T(0), newId)
  const ml = init.themes[0].id
  const algo = init.themes[1].id
  const d = apply(
    init,
    { type: 'addTopic', id: 'tp1', themeId: ml, name: 'CNN' },
    { type: 'addTopic', id: 'tp2', themeId: ml, name: 'RNN' },
    { type: 'addTopic', id: 'tp3', themeId: algo, name: 'DP' },
    { type: 'addSource', id: 's1', input: src('本1', ['tp1', 'tp3']) },
    { type: 'addSource', id: 's2', input: src('本2', ['tp2']) },
  )
  return { d, ml, algo }
}
// updatedAt はファイル全体の保存時刻なので、比べるときは外す
const body = (d: DataFile) => ({ ...d, updatedAt: '' })

describe('削除の取り消し（v14 5.6）', () => {
  it('テーマ・トピック・ソースのどれも、削除前の状態に完全に戻る', () => {
    const { d, ml } = base()
    for (const target of [
      { kind: 'theme', id: ml },
      { kind: 'topic', id: 'tp1' },
      { kind: 'source', id: 's1' },
    ] as const) {
      const snap = snapshotForDelete(d, target)
      const op: Operation = target.kind === 'theme' ? { type: 'deleteTheme', id: target.id } : target.kind === 'topic' ? { type: 'deleteTopic', id: target.id } : { type: 'deleteSource', id: target.id }
      const deleted = applyOperation(d, op, T(20))
      const restored = applyOperation(deleted, { type: 'restoreDeleted', snapshot: snap }, T(21))
      const sort = (x: DataFile) => ({
        ...body(x),
        themes: [...x.themes].sort((a, b) => a.id.localeCompare(b.id)),
        topics: [...x.topics].sort((a, b) => a.id.localeCompare(b.id)),
        sources: [...x.sources].sort((a, b) => a.id.localeCompare(b.id)),
        sourceEntrances: [...x.sourceEntrances].sort((a, b) => a.id.localeCompare(b.id)),
        sourceTopics: [...x.sourceTopics].sort((a, b) => (a.sourceId + a.topicId).localeCompare(b.sourceId + b.topicId)),
      })
      expect(sort(restored)).toEqual(sort(d))
      expect(validateDataFile(restored).ok).toBe(true)
      // 2回当てても変わらない（二重に戻さない）
      expect(body(applyOperation(restored, { type: 'restoreDeleted', snapshot: snap }, T(22)))).toEqual(body(restored))
    }
  })

  it('同じ名前が先に作られていたら戻さない。消えた相手への所属は書き込まない', () => {
    const { d, ml } = base()
    const snap = snapshotForDelete(d, { kind: 'theme', id: ml })
    const deleted = apply(d, { type: 'deleteTheme', id: ml }, { type: 'addTheme', id: 'x', name: d.themes[0].name, color: '#2B5CE6' })
    expect(() => applyOperation(deleted, { type: 'restoreDeleted', snapshot: snap }, T(30))).toThrow(OperationError)

    const topicSnap = snapshotForDelete(d, { kind: 'topic', id: 'tp1' })
    const after = apply(d, { type: 'deleteTopic', id: 'tp1' }, { type: 'deleteSource', id: 's1' })
    const restored = applyOperation(after, { type: 'restoreDeleted', snapshot: topicSnap }, T(31))
    expect(restored.topics.some((t) => t.id === 'tp1')).toBe(true)
    expect(restored.sourceTopics.some((st) => st.sourceId === 's1')).toBe(false)
    expect(validateDataFile(restored).ok).toBe(true)
  })

  it('取り消しの保存が別の端末の保存と重なっても、再適用して両方残る', () => {
    const { d } = base()
    const snap = snapshotForDelete(d, { kind: 'source', id: 's2' })
    const mine = applyOperation(d, { type: 'deleteSource', id: 's2' }, T(40))
    const theirs = applyOperation(mine, { type: 'addTopic', id: 'tp9', themeId: d.themes[2].id, name: '新' }, T(41))
    const decision = decideAfterConflict(mine, theirs, { type: 'restoreDeleted', snapshot: snap }, T(42))
    expect(decision.kind).toBe('reapply')
    if (decision.kind !== 'reapply') return
    expect(decision.data.sources.some((s) => s.id === 's2')).toBe(true)
    expect(decision.data.topics.some((t) => t.id === 'tp9')).toBe(true)
  })
})

describe('データの読み込み（v14 6章 11）', () => {
  it('丸ごと置き換える。v1 のファイルは最新（v3）に変換したものを取り込む', () => {
    const { d } = base()
    const other = createInitialData(T(50), newId)
    const replaced = applyOperation(d, { type: 'replaceAll', data: other }, T(51))
    expect(body(replaced)).toEqual(body(other))
    expect(replaced.updatedAt).toBe(T(51))

    const v1 = toV1(other)
    const parsed = parseDataFile(JSON.stringify(v1))
    expect(parsed.ok && parsed.migrated).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.schemaVersion).toBe(3)
    expect(parsed.data.themes.every((t) => t.color)).toBe(true)
  })

  it('壊れた・新しすぎるファイルは取り込まない', () => {
    expect(parseDataFile('{').ok).toBe(false)
    expect(parseDataFile(JSON.stringify({ hello: 1 })).ok).toBe(false)
    const newer = parseDataFile(JSON.stringify({ ...createInitialData(T(60), newId), schemaVersion: 99 }))
    expect(!newer.ok && newer.reason).toBe('newerVersion')
    const { d } = base()
    expect(() => applyOperation(d, { type: 'replaceAll', data: { ...d, themes: [{ id: '' }] } as unknown as DataFile }, T(61))).toThrow(OperationError)
  })
})
