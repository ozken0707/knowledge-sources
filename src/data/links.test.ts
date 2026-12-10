// 追補5（v30）: 所属の付け外しと、その取り消し（削除の取り消しとは別の処理）
import { describe, expect, it } from 'vitest'
import type { DataFile } from '../lib/types'
import { decideAfterConflict } from './conflict'
import { applyOperation, GONE, OperationError } from './operations'

const T = (n: number) => `2026-12-10T00:00:${String(n).padStart(2, '0')}Z`
const base: DataFile = {
  schemaVersion: 3,
  updatedAt: T(0),
  themes: [{ id: 'th', name: 'A', color: '#2B5CE6', sortOrder: 0, favorite: false, createdAt: T(0), updatedAt: T(0) }],
  topics: [
    { id: 'tp1', themeId: 'th', name: 'T1', sortOrder: 0, favorite: false, createdAt: T(0), updatedAt: T(0) },
    { id: 'tp2', themeId: 'th', name: 'T2', sortOrder: 1, favorite: false, createdAt: T(0), updatedAt: T(0) },
  ],
  sources: [
    { id: 's1', title: 'S1', memo: null, status: 'unused', createdAt: T(0), updatedAt: T(0) },
    { id: 's2', title: 'S2', memo: null, status: 'unused', createdAt: T(0), updatedAt: T(0) },
  ],
  sourceEntrances: [],
  sourceTopics: [
    { sourceId: 's1', topicId: 'tp1' },
    { sourceId: 's1', topicId: 'tp2' },
  ],
}

describe('所属の付け外し（v30）', () => {
  it('外すと、その所属1件だけが消える（ソース・トピックは残る）', () => {
    const d = applyOperation(base, { type: 'removeLinks', links: [{ sourceId: 's1', topicId: 'tp1' }] }, T(1))
    expect(d.sourceTopics).toEqual([{ sourceId: 's1', topicId: 'tp2' }])
    expect(d.sources).toEqual(base.sources)
    expect(d.topics).toEqual(base.topics)
  })

  it('最後のトピックを外すと未所属になる', () => {
    const d = applyOperation(
      base,
      { type: 'removeLinks', links: [{ sourceId: 's1', topicId: 'tp1' }, { sourceId: 's1', topicId: 'tp2' }] },
      T(1),
    )
    expect(d.sourceTopics.filter((st) => st.sourceId === 's1')).toEqual([])
    expect(d.sources.map((s) => s.id)).toEqual(['s1', 's2'])
  })

  it('足すときは、すでにある所属を二重にしない', () => {
    const d = applyOperation(
      base,
      { type: 'addLinks', links: [{ sourceId: 's1', topicId: 'tp1' }, { sourceId: 's2', topicId: 'tp1' }] },
      T(1),
    )
    expect(d.sourceTopics).toHaveLength(3)
  })

  it('外したものの取り消しは、所属1件だけを付け直し、そのあとのほかの変更には触れない', () => {
    const removed = applyOperation(base, { type: 'removeLinks', links: [{ sourceId: 's1', topicId: 'tp1' }] }, T(1))
    // 取り消しまでの間に、別の変更（状態の変更・別のソースの所属）があった
    let other = applyOperation(removed, { type: 'setSourceStatus', id: 's2', status: 'done' }, T(2))
    other = applyOperation(other, { type: 'addLinks', links: [{ sourceId: 's2', topicId: 'tp2' }] }, T(3))
    const undone = applyOperation(other, { type: 'addLinks', links: [{ sourceId: 's1', topicId: 'tp1' }], undo: true }, T(4))
    expect(undone.sources.find((s) => s.id === 's2')?.status).toBe('done')
    expect(undone.sourceTopics).toContainEqual({ sourceId: 's2', topicId: 'tp2' })
    expect(undone.sourceTopics).toContainEqual({ sourceId: 's1', topicId: 'tp1' })
  })

  it('取り消しの時点でソースかトピックが消えていたら、何もせず GONE で止める（作り直さない）', () => {
    const removed = applyOperation(base, { type: 'removeLinks', links: [{ sourceId: 's1', topicId: 'tp1' }] }, T(1))
    const noTopic = applyOperation(removed, { type: 'deleteTopic', id: 'tp1' }, T(2))
    const noSource = applyOperation(removed, { type: 'deleteSource', id: 's1' }, T(2))
    for (const d of [noTopic, noSource]) {
      try {
        applyOperation(d, { type: 'addLinks', links: [{ sourceId: 's1', topicId: 'tp1' }], undo: true }, T(3))
        expect.unreachable()
      } catch (e) {
        expect(e).toBeInstanceOf(OperationError)
        expect((e as OperationError).field).toBe(GONE)
        expect((e as OperationError).message).toBe('すでに削除されています')
      }
    }
  })

  it('競合のあとでソースが消えていたら、取り消しは確認を出さずに GONE を投げる', () => {
    const removed = applyOperation(base, { type: 'removeLinks', links: [{ sourceId: 's1', topicId: 'tp1' }] }, T(1))
    const theirs = applyOperation(removed, { type: 'deleteSource', id: 's1' }, T(2))
    expect(() =>
      decideAfterConflict(removed, theirs, { type: 'addLinks', links: [{ sourceId: 's1', topicId: 'tp1' }], undo: true }, T(3)),
    ).toThrow('すでに削除されています')
  })

  it('既存のソースから追加は、相手の別の変更と重なっても当て直す', () => {
    const theirs = applyOperation(base, { type: 'renameTopic', id: 'tp2', themeId: 'th', name: 'T2b' }, T(2))
    const decision = decideAfterConflict(base, theirs, { type: 'addLinks', links: [{ sourceId: 's2', topicId: 'tp1' }] }, T(3))
    expect(decision.kind).toBe('reapply')
  })
})
