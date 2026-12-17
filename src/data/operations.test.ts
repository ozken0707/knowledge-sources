import { describe, expect, it } from 'vitest'
import { applyOperation, createInitialData, OperationError, type Operation, type SourceInput } from './operations'
import { validateDataFile, parseDataFile } from './validate'
import { sortedThemes, sortSources, themeCounts, orphanSources, topicsOfTheme } from '../lib/selectors'
import { defaultThemeColor } from '../lib/themeColors'
import { THEME_COLOR_VALUES } from '../lib/types'
import type { DataFile } from '../lib/types'
import { toV1 } from './legacyFiles.testutil'

let n = 0
const newId = () => `id-${++n}`
const T = (i: number) => `2026-12-03T00:00:0${i}.000Z`
const apply = (d: DataFile, ...ops: Operation[]) => ops.reduce((acc, op, i) => applyOperation(acc, op, T(i)), d)
let e = 0
const src = (topicIds: string[], extra: Partial<SourceInput> & { destination?: string } = {}): SourceInput => {
  const { destination = ' 本棚 ', ...rest } = extra
  return { title: ' 本 ', memo: '', status: 'unused', topicIds, entrances: [{ id: `e${++e}`, name: '', kind: 'book', destination }], ...rest }
}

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
  it('初期データはテーマ6件。5.4 の割り当て色つき', () => {
    const d = createInitialData(T(0), newId)
    expect(d.schemaVersion).toBe(3)
    expect(d.themes.map((t) => t.name)).toEqual(['機械学習・深層学習', 'アルゴリズム', 'プログラミング', '数学', '語学', 'セキュリティ・CTF'])
    expect(d.themes.map((t) => t.color)).toEqual(['#2279DC', '#EE7A1F', '#41BA5D', '#F1CB1C', '#925AC9', '#E96CAD'])
    expect(d.themes.map((t) => t.sortOrder)).toEqual([10, 20, 30, 40, 50, 60])
    expect(validateDataFile(d).ok).toBe(true)
  })

  it('ソースは空白を取り、メモ空は null、2トピックに所属する', () => {
    const { d } = base()
    expect(d.sources[0]).toMatchObject({ title: '本', memo: null })
    expect(d.sourceEntrances).toMatchObject([{ sourceId: 's1', name: '本棚', destination: '本棚', kind: 'book' }])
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
    expect(() => apply(d, { type: 'addTheme', id: 'x', name: '数学', color: '#068C8C' })).toThrow(OperationError)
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

  it('テーマの色: パレット外は拒否、色の変更は1操作', () => {
    const { d, algo } = base()
    expect(() => apply(d, { type: 'addTheme', id: 'x', name: '物理', color: '#000000' })).toThrow('色')
    expect(() => apply(d, { type: 'addTheme', id: 'x', name: '物理', color: '#C9A227' })).toThrow('色') // 旧パレットの色では作らない
    const after = apply(d, { type: 'addTheme', id: 'x', name: '物理', color: '#068C8C' }, { type: 'setThemeColor', id: algo.id, color: '#485669' })
    expect(after.themes.find((t) => t.id === 'x')?.color).toBe('#068C8C')
    expect(after.themes.find((t) => t.id === algo.id)?.color).toBe('#485669')
    expect(validateDataFile(after).ok).toBe(true)
  })

  it('色の初期値: 未使用の色のうちパレットで先頭。未使用が無ければ先頭の色（重複を許す）', () => {
    const { d } = base()
    expect(defaultThemeColor(d.themes.map((t) => t.color))).toBe('#068C8C') // 青緑（初期6件でオレンジ・ピンク・緑・青・紫・黄が使用済み）
    expect(defaultThemeColor([...d.themes.map((t) => t.color), '#068C8C'])).toBe('#485669') // スレート
    expect(defaultThemeColor(THEME_COLOR_VALUES)).toBe('#EE7A1F')
  })

  it('元のデータは変えない', () => {
    const { d } = base()
    const snapshot = JSON.stringify(d)
    apply(d, { type: 'deleteSource', id: 's1' }, { type: 'renameTopic', id: 'tp1', themeId: d.themes[0].id, name: 'X' })
    expect(JSON.stringify(d)).toBe(snapshot)
  })
})

describe('selectors', () => {
  it('並びはすべて Intl.Collator(ja) の順（テーマ・トピック・ソース）。状態・作成順は使わない', () => {
    const collator = new Intl.Collator('ja')
    const d = createInitialData(T(0), newId)
    expect(sortedThemes(d).map((t) => t.name)).toEqual([...d.themes.map((t) => t.name)].sort(collator.compare))
    const mk = (id: string, title: string, status: 'unused' | 'using' | 'done', createdAt: string) =>
      ({ id, status, createdAt, title, memo: null, updatedAt: createdAt }) as const
    const sorted = sortSources([mk('a', 'ゼロから作る', 'using', T(1)), mk('b', 'Attention', 'done', T(3)), mk('c', 'あとで読む', 'unused', T(5)), mk('d', '確率分布', 'using', T(2))])
    expect(sorted.map((s) => s.title)).toEqual(['Attention', 'あとで読む', 'ゼロから作る', '確率分布'].sort(collator.compare))
    const ml = d.themes[0].id
    const withTopics = apply(d, { type: 'addTopic', id: 'z1', themeId: ml, name: '線形回帰' }, { type: 'addTopic', id: 'z2', themeId: ml, name: '最適化' }, { type: 'addTopic', id: 'z3', themeId: ml, name: 'ニューラルネットワーク' })
    expect(topicsOfTheme(withTopics, ml).map((t) => t.name)).toEqual(['線形回帰', '最適化', 'ニューラルネットワーク'].sort(collator.compare))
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
    expect(validateDataFile({ ...d, schemaVersion: 4 })).toMatchObject({ ok: false, reason: 'newerVersion' })
    // パレット外の色は弾かずに読み替える（v39。5.4）。色が文字列でなければ形式の誤り
    expect(validateDataFile({ ...d, themes: d.themes.map((t, i) => (i === 0 ? { ...t, color: '#123456' } : t)) })).toMatchObject({ ok: true, recolored: true })
    expect(validateDataFile({ ...d, themes: [{ ...d.themes[0], color: 123 }] })).toMatchObject({ ok: false, reason: 'schema' })
    expect(validateDataFile({ ...d, sourceTopics: [{ sourceId: 's1', topicId: 'gone' }] })).toMatchObject({ ok: false, reason: 'reference' })
    expect(validateDataFile({ ...d, sourceTopics: [...d.sourceTopics, d.sourceTopics[0]] })).toMatchObject({ ok: false, reason: 'reference' })
    expect(validateDataFile({ ...d, sourceEntrances: [{ ...d.sourceEntrances[0], kind: 'tape' }] })).toMatchObject({ ok: false, reason: 'schema' })
    expect(parseDataFile(JSON.stringify(d)).ok).toBe(true)
  })
})

describe('v1 → v3 の変換', () => {
  const v1 = () => {
    const { d } = base()
    const v1 = toV1(d)
    return {
      ...v1,
      themes: [
        ...v1.themes,
        { id: 'own1', name: '物理', sortOrder: 70, createdAt: T(1), updatedAt: T(1) },
        { id: 'own2', name: '化学', sortOrder: 80, createdAt: T(1), updatedAt: T(1) },
      ],
    }
  }

  it('初期テーマの名前には割り当て色、それ以外には未使用色を付けて v3 にする', () => {
    const r = validateDataFile(v1())
    expect(r.ok && r.migrated).toBe(true)
    if (!r.ok) return
    expect(r.data.schemaVersion).toBe(3)
    const color = (name: string) => r.data.themes.find((t) => t.name === name)?.color
    expect(color('機械学習・深層学習')).toBe('#2279DC')
    expect(color('セキュリティ・CTF')).toBe('#E96CAD')
    expect(color('物理')).toBe('#068C8C')
    expect(color('化学')).toBe('#485669')
    expect(validateDataFile(r.data)).toMatchObject({ ok: true, migrated: false })
  })

  it('未使用色が無ければ先頭の色。変換は冪等（最新はそのまま）', () => {
    const many = v1()
    many.themes = [...many.themes, ...[1, 2, 3].map((i) => ({ id: `x${i}`, name: `追加${i}`, sortOrder: 100 + i, createdAt: T(1), updatedAt: T(1) }))]
    const r = validateDataFile(many)
    if (!r.ok) throw new Error('変換できない')
    expect(r.data.themes.find((t) => t.name === '追加2')?.color).toBe('#EE7A1F')
    const again = validateDataFile(JSON.parse(JSON.stringify(r.data)))
    expect(again).toMatchObject({ ok: true, migrated: false })
    if (again.ok) expect(again.data).toEqual(r.data)
  })

  it('v1 にも color が無いことだけを許し、v2 では color 必須', () => {
    const r = validateDataFile({ ...v1(), schemaVersion: 2 })
    expect(r).toMatchObject({ ok: false, reason: 'schema' })
  })
})

describe('旧パレットの色の読み替え（v39。Muse の仕様書 v16 5.4）', () => {
  const legacy = (): DataFile => {
    const d = createInitialData(T(0), newId)
    // v38 までの初期色（名前で割り当てる）と、自分で作ったテーマの旧色
    const old: Record<string, string> = {
      '機械学習・深層学習': '#7B3FD4', アルゴリズム: '#1E8296', プログラミング: '#2B5CE6', 数学: '#4CA257', 語学: '#D63384', 'セキュリティ・CTF': '#B03030',
    }
    const t = (id: string, name: string, color: string, sortOrder: number) => ({ id, name, color, sortOrder, favorite: false, createdAt: T(1), updatedAt: T(1) })
    return {
      ...d,
      themes: [
        ...d.themes.map((x) => ({ ...x, color: old[x.name] })),
        t('a', '物理', '#2B5CE6', 70), t('b', '化学', '#7B3FD4', 71), t('c', '地学', '#1E8296', 72), t('d', '生物', '#4CA257', 73),
        t('e', '歴史', '#C9A227', 74), t('f', '地理', '#DE6A1F', 75), t('g', '美術', '#D63384', 76), t('h', '音楽', '#B03030', 77),
      ],
    }
  }

  it('初期6テーマは名前で、それ以外は近い色へ読み替え、保存して書き戻す（エラーにしない）', () => {
    const r = validateDataFile(legacy())
    expect(r).toMatchObject({ ok: true, migrated: true, converted: false, recolored: true })
    if (!r.ok) return
    const color = (name: string) => r.data.themes.find((t) => t.name === name)?.color
    expect(['機械学習・深層学習', 'アルゴリズム', 'プログラミング', '数学', '語学', 'セキュリティ・CTF'].map(color)).toEqual([
      '#2279DC', '#EE7A1F', '#41BA5D', '#F1CB1C', '#925AC9', '#E96CAD',
    ])
    expect(['物理', '化学', '地学', '生物', '歴史', '地理', '美術', '音楽'].map(color)).toEqual([
      '#2279DC', '#925AC9', '#068C8C', '#41BA5D', '#F1CB1C', '#EE7A1F', '#E96CAD', '#E96CAD',
    ])
    // 読み替えた結果をもう一度読んでも変わらない（冪等）
    expect(validateDataFile(JSON.parse(JSON.stringify(r.data)))).toMatchObject({ ok: true, migrated: false, recolored: false })
  })

  it('新しい8色・小文字・色の名前・パレット外の色も読める', () => {
    const d = createInitialData(T(0), newId)
    const r = validateDataFile({
      ...d,
      themes: d.themes.map((x, i) => ({ ...x, name: `T${i}`, color: ['#ee7a1f', '黄', '#123456', 'なにか', '#485669', '#E96CAD'][i] })),
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.themes.map((t) => t.color)).toEqual(['#EE7A1F', '#F1CB1C', '#485669', '#41BA5D', '#485669', '#E96CAD'])
  })
})
