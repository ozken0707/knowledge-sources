import { describe, expect, it } from 'vitest'
import type { DataFile } from '../lib/types'
import { changedIds, linkKey } from './changes'

const base: DataFile = {
  schemaVersion: 3,
  updatedAt: '2026-12-05T00:00:00Z',
  themes: [{ id: 'th1', name: 'A', color: '#2B5CE6', sortOrder: 0, favorite: false, createdAt: 't0', updatedAt: 't0' }],
  topics: [{ id: 'tp1', themeId: 'th1', name: 'T', sortOrder: 0, favorite: false, createdAt: 't0', updatedAt: 't0' }],
  sources: [
    { id: 's1', title: 'S1', memo: null, status: 'unused', createdAt: 't0', updatedAt: 't0' },
    { id: 's2', title: 'S2', memo: null, status: 'unused', createdAt: 't0', updatedAt: 't0' },
  ],
  sourceEntrances: [
    { id: 'e1', sourceId: 's1', name: 'x', destination: 'x', kind: 'book', createdAt: 't0', updatedAt: 't0' },
    { id: 'e2', sourceId: 's2', name: 'y', destination: 'y', kind: 'book', createdAt: 't0', updatedAt: 't0' },
  ],
  sourceTopics: [{ sourceId: 's1', topicId: 'tp1' }],
}

describe('changedIds', () => {
  it('前のデータが無ければ何も光らせない', () => {
    expect(changedIds(null, base)).toEqual([])
  })

  it('変化が無ければ空', () => {
    expect(changedIds(base, structuredClone(base))).toEqual([])
  })

  it('状態の変更・編集（更新日時が変わったもの）を拾う', () => {
    const next = structuredClone(base)
    next.sources[1] = { ...next.sources[1], status: 'done', updatedAt: 't1' }
    next.themes[0] = { ...next.themes[0], name: 'B', updatedAt: 't1' }
    expect(changedIds(base, next).sort()).toEqual(['s2', 'th1'])
  })

  it('追加されたものを拾う', () => {
    const next = structuredClone(base)
    next.topics.push({ id: 'tp2', themeId: 'th1', name: 'U', sortOrder: 1, favorite: false, createdAt: 't1', updatedAt: 't1' })
    expect(changedIds(base, next)).toEqual(['tp2'])
  })

  it('増えた所属を、ソース × トピックの鍵で拾う（既存のソースから追加・取り消しでトピックごと戻ったとき。v30）', () => {
    const next = structuredClone(base)
    next.sourceTopics.push({ sourceId: 's2', topicId: 'tp1' })
    expect(changedIds(base, next)).toEqual([linkKey('s2', 'tp1')])
  })

  it('削除されたものは含めない', () => {
    const next = structuredClone(base)
    next.sources = next.sources.filter((s) => s.id !== 's2')
    expect(changedIds(base, next)).toEqual([])
  })
})
