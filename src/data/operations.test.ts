import { describe, expect, it } from 'vitest'
import { applyOperation, createInitialData, OperationError, type Operation, type SourceInput } from './operations'
import { validateDataFile, parseDataFile } from './validate'
import { sortSources, themeCounts, orphanSources } from '../lib/selectors'
import type { DataFile } from '../lib/types'

let n = 0
const newId = () => `id-${++n}`
const T = (i: number) => `2026-12-03T00:00:0${i}.000Z`
const apply = (d: DataFile, ...ops: Operation[]) => ops.reduce((acc, op, i) => applyOperation(acc, op, T(i)), d)
const src = (topicIds: string[], extra: Partial<SourceInput> = {}): SourceInput => ({
  title: ' 本 ', kind: 'book', destination: ' 本棚 ', memo: '', status: 'unused', topicIds, ...extra,
})

function base() {
  const d = createInitialData(T(0), newId)
  const [ml, algo] = d.themes
  return {
    ml, algo,
    d: apply(d,
      { type: 'addTopic', id: 'tp1', themeId: ml.id, name: 'CNN' },
      { type: 'addTopic', id: 'tp2', themeId: ml.id, name: 'RNN' },
      { type: 'addTopic', id: 'tp3', themeId: algo.id, name: 'DP' },
      { type: 'addSource', id: 's1', input: src(['tp1', 'tp3']) },
    ),
  }
}

describe('operations', () => {
  it('初期データは大テーマ6件', () => {
    const d = createInitialData(T(0), newId)
    expect(d.themes.map((t) => t.name)).toEqual(['機械学習・深層学習', 'アルゴリズム', 'プログラミング', '数学', '語学', 'セキュリティ・CTF'])
    expect(d.themes.map((t) => t.sortOrder)).toEqual([10, 20, 30, 40, 50, 60])
    expect(validateDataFile(d).ok).toBe(true)
  })

  it('ソースは空白を取り、メモ空は null、2トピックに所属する', () => {
    const { d } = base()
    expect(d.sources[0]).toMatchObject({ title: '本', destination: '本棚', memo: null })
    expect(d.sourceTopics).toEqual([{ sourceId: 's1', topicId: 'tp1' }, { sourceId: 's1', topicId: 'tp3' }])
  })

  it('テーマ削除: トピックも消え、所属だけ外れ、ソースは残る', () => {
    const { d, ml } = base()
    const after = apply(d, { type: 'deleteTheme', id: ml.id })
    expect(after.topics.map((t) => t.id)).toEqual(['tp3'])
    expect(after.sources).toHaveLength(1)
    expect(after.sourceTopics).toEqual([{ sourceId: 's1', topicId: 'tp3' }])
    expect(validateDataFile(after).ok).toBe(true)
  })

  it('トピック削除で全所属が外れたソースは未所属になる', () => {
    const { d } = base()
    const after = apply(d, { type: 'deleteTopic', id: 'tp1' }, { type: 'deleteTopic', id: 'tp3' })
    expect(orphanSources(after).map((s) => s.id)).toEqual(['s1'])
  })

  it('ソース削除で所属も消える', () => {
    const { d } = base()
    const after = apply(d, { type: 'deleteSource', id: 's1' })
    expect(after.sourceTopics).toEqual([])
  })

  it('トピック名は同じテーマ内で重複禁止、別テーマなら可。名前変更・テーマ移動でも判定', () => {
    const { d, ml, algo } = base()
    expect(() => apply(d, { type: 'addTopic', id: 'x', themeId: ml.id, name: ' CNN ' })).toThrow(OperationError)
    expect(() => apply(d, { type: 'addTopic', id: 'x', themeId: algo.id, name: 'CNN' })).not.toThrow()
    expect(() => apply(d, { type: 'renameTopic', id: 'tp2', themeId: ml.id, name: 'CNN' })).toThrow(OperationError)
    expect(() => apply(d, { type: 'renameTopic', id: 'tp3', themeId: ml.id, name: 'CNN' })).toThrow(OperationError)
    expect(() => apply(d, { type: 'renameTopic', id: 'tp1', themeId: ml.id, name: 'CNN' })).not.toThrow()
  })

  it('テーマ名は全体で重複禁止', () => {
    const { d, algo } = base()
    expect(() => apply(d, { type: 'addTheme', id: 'x', name: '数学' })).toThrow(OperationError)
    expect(() => apply(d, { type: 'renameTheme', id: algo.id, name: '数学' })).toThrow(OperationError)
  })

  it('存在しないトピックへの所属は書き込まない（参照切れ）', () => {
    const { d } = base()
    const err = (() => { try { apply(d, { type: 'addSource', id: 's2', input: src(['gone']) }) } catch (e) { return e } })()
    expect(err).toBeInstanceOf(OperationError)
    expect((err as OperationError).field).toBe('topicIds')
    expect(() => apply(d, { type: 'setSourceStatus', id: 'gone', status: 'done' })).toThrow(OperationError)
  })

  it('必須が空なら項目つきで拒否', () => {
    const { d } = base()
    for (const [extra, field] of [[{ title: ' ' }, 'title'], [{ destination: '' }, 'destination']] as const) {
      try { apply(d, { type: 'addSource', id: 'z', input: src(['tp1'], extra) }); expect.fail() }
      catch (e) { expect((e as OperationError).field).toBe(field) }
    }
    expect(() => apply(d, { type: 'addSource', id: 'z', input: src([]) })).toThrow('所属トピック')
  })

  it('元のデータは変えない', () => {
    const { d } = base()
    const snapshot = JSON.stringify(d)
    apply(d, { type: 'deleteSource', id: 's1' }, { type: 'renameTopic', id: 'tp1', themeId: d.themes[0].id, name: 'X' })
    expect(JSON.stringify(d)).toBe(snapshot)
  })
})

describe('selectors', () => {
  it('状態順（使用中→未使用→済み）、同じ状態は古い順', () => {
    const mk = (id: string, status: 'unused' | 'using' | 'done', createdAt: string) =>
      ({ id, status, createdAt, title: id, kind: 'site', destination: 'x', memo: null, updatedAt: createdAt }) as const
    const sorted = sortSources([mk('a', 'done', T(1)), mk('b', 'unused', T(3)), mk('c', 'using', T(5)), mk('d', 'unused', T(2))])
    expect(sorted.map((s) => s.id)).toEqual(['c', 'd', 'b', 'a'])
  })

  it('テーマのソース数は同じソースを1件と数える', () => {
    const { d, ml } = base()
    const after = apply(d, { type: 'updateSource', id: 's1', input: src(['tp1', 'tp2']) })
    expect(themeCounts(after, ml.id)).toEqual({ topics: 2, sources: 1 })
  })
})

describe('validate', () => {
  it('構文エラー・新しい版・参照切れ・重複所属を検出する', () => {
    expect(parseDataFile('{').ok).toBe(false)
    const { d } = base()
    expect(validateDataFile({ ...d, schemaVersion: 2 })).toMatchObject({ ok: false, reason: 'newerVersion' })
    expect(validateDataFile({ ...d, sourceTopics: [{ sourceId: 's1', topicId: 'gone' }] })).toMatchObject({ ok: false, reason: 'reference' })
    expect(validateDataFile({ ...d, sourceTopics: [...d.sourceTopics, d.sourceTopics[0]] })).toMatchObject({ ok: false, reason: 'reference' })
    expect(validateDataFile({ ...d, sources: [{ ...d.sources[0], kind: 'tape' }] })).toMatchObject({ ok: false, reason: 'schema' })
    expect(parseDataFile(JSON.stringify(d)).ok).toBe(true)
  })
})
