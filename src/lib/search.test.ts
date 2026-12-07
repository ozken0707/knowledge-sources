import { describe, expect, it } from 'vitest'
import { applyOperation, createInitialData, type Operation, type SourceInput } from '../data/operations'
import type { DataFile } from './types'
import { filterThemes, filterThemeTopics, searchSources, topicChoices } from './search'
import { sortedThemes } from './selectors'

let n = 0
const newId = () => `id-${++n}`
const T = (i: number) => new Date(Date.UTC(2026, 11, 4, 0, 0, i)).toISOString()
let e = 0
const src = (title: string, topicIds: string[], extra: Partial<SourceInput> & { destination?: string } = {}): SourceInput => {
  const { destination = 'https://example.com/', ...rest } = extra
  return { title, memo: null, status: 'unused', topicIds, entrances: [{ id: `e${++e}`, name: '', kind: 'book', destination }], ...rest }
}

function fixture() {
  const init = createInitialData(T(0), newId)
  const ml = init.themes.find((t) => t.name === '機械学習・深層学習')!.id
  const math = init.themes.find((t) => t.name === '数学')!.id
  const ops: Operation[] = [
    { type: 'addTopic', id: 'stat', themeId: ml, name: '確率・統計' },
    { type: 'addTopic', id: 'opt', themeId: ml, name: '最適化' },
    { type: 'addTopic', id: 'la', themeId: math, name: '線形代数' },
    { type: 'addSource', id: 'a', input: src('統計の基礎まとめ', ['stat']) },
    { type: 'addSource', id: 'b', input: src('勾配降下法の可視化', ['opt'], { memo: 'アニメーションが分かりやすい' }) },
    { type: 'addSource', id: 'c', input: src('行列の本', ['la', 'opt', 'stat'], { destination: '本棚・右の段' }) },
    { type: 'addSource', id: 'd', input: src('ＡＢＣ入門', ['la']) },
    { type: 'addTopic', id: 'tmp', themeId: math, name: '仮' },
    { type: 'addSource', id: 'orphan', input: src('統計の未整理メモ', ['tmp']) },
    { type: 'deleteTopic', id: 'tmp' },
  ]
  const d: DataFile = ops.reduce((acc, op, i) => applyOperation(acc, op, T(i + 1)), init)
  return { d, ml, math }
}
const none = { themeIds: [], topicIds: [] }
const ids = (r: ReturnType<typeof searchSources>) => r.groups.map((g) => [g.theme.name, g.hits.map((h) => h.source.id)])

describe('検索画面（11.1・11.2）', () => {
  it('タイトル・メモ・テーマ名・トピック名のそれぞれに当たる', () => {
    const { d } = fixture()
    expect(ids(searchSources(d, '基礎', none))).toEqual([['機械学習・深層学習', ['a']]])
    expect(ids(searchSources(d, 'アニメーション', none))).toEqual([['機械学習・深層学習', ['b']]])
    expect(ids(searchSources(d, '数学', none))).toEqual([['数学', ['d', 'c']]])
    expect(ids(searchSources(d, '最適化', none))).toEqual([['機械学習・深層学習', ['b', 'c']]])
  })

  it('行き先には当たらない（v25 13.6。窓口の名前にも当てない）', () => {
    const { d } = fixture()
    expect(searchSources(d, '右の段', none).count).toBe(0) // 「行列の本」の行き先「本棚・右の段」
    expect(searchSources(d, 'example.com', none).count).toBe(0) // ほかのソースの行き先
    expect(ids(searchSources(d, '行列', none))).toEqual([['機械学習・深層学習', ['c']], ['数学', ['c']]]) // タイトルには当たる
  })

  it('テーマごとにまとめ、1つのテーマの中では同じソースは1回だけ。トピックは複数並ぶ。件数は重複を数えない', () => {
    const { d } = fixture()
    const r = searchSources(d, '行列', none)
    expect(ids(r)).toEqual([['機械学習・深層学習', ['c']], ['数学', ['c']]])
    expect(r.groups[0].hits[0].topics.map((t) => t.name)).toEqual(['確率・統計', '最適化'])
    expect(r.groups[1].hits[0].topics.map((t) => t.name)).toEqual(['線形代数'])
    expect(r.count).toBe(1)
  })

  it('検索語が空なら結果なし。全角・半角と大文字・小文字は区別しない。未所属のソースは出ない', () => {
    const { d } = fixture()
    expect(searchSources(d, '  ', none)).toEqual({ groups: [], count: 0 })
    expect(ids(searchSources(d, 'abc', none))).toEqual([['数学', ['d']]])
    expect(searchSources(d, '未整理', none).count).toBe(0)
    expect(searchSources(d, 'みつからない', none).count).toBe(0)
  })

  it('絞り込み: テーマ・トピックは複数選べ（その中は OR）、テキスト検索と AND でかかる', () => {
    const { d, ml, math } = fixture()
    expect(ids(searchSources(d, '統計', { themeIds: [math], topicIds: [] }))).toEqual([])
    expect(ids(searchSources(d, '行列', { themeIds: [math], topicIds: [] }))).toEqual([['数学', ['c']]])
    expect(ids(searchSources(d, '行列', { themeIds: [ml, math], topicIds: [] }))).toEqual([['機械学習・深層学習', ['c']], ['数学', ['c']]])
    expect(ids(searchSources(d, '機械学習', { themeIds: [], topicIds: ['opt'] }))).toEqual([['機械学習・深層学習', ['b', 'c']]])
    expect(ids(searchSources(d, '機械学習', { themeIds: [], topicIds: ['opt', 'stat'] }))).toEqual([['機械学習・深層学習', ['b', 'c', 'a']]])
    expect(ids(searchSources(d, '可視化', { themeIds: [], topicIds: ['stat'] }))).toEqual([])
  })

  it('トピックのチップ: テーマを選べばその中だけ、未選択なら全部', () => {
    const { d, math } = fixture()
    expect(topicChoices(d, []).map((c) => c.topic.name)).toEqual(['確率・統計', '最適化', '線形代数'])
    expect(topicChoices(d, [math]).map((c) => c.topic.name)).toEqual(['線形代数'])
  })
})

describe('一覧の絞り込み欄（11.3）', () => {
  it('トップ: テーマ名だけに当たる。空なら全部', () => {
    const { d } = fixture()
    const themes = sortedThemes(d)
    expect(filterThemes(themes, '学').map((t) => t.name)).toEqual(['機械学習・深層学習', '語学', '数学'])
    expect(filterThemes(themes, '統計')).toEqual([]) // トピック名・ソース名には当てない
    expect(filterThemes(themes, '')).toEqual(themes)
  })

  it('テーマ画面: トピック名に一致したらそのソースは全部、ソース名に一致したらそのソースだけ。メモ・行き先には当てない', () => {
    const { d, ml } = fixture()
    const view = (q: string) => filterThemeTopics(d, ml, q).map((x) => [x.topic.name, x.sources.map((s) => s.id)])
    expect(view('')).toEqual([['確率・統計', ['c', 'a']], ['最適化', ['b', 'c']]])
    expect(view('最適')).toEqual([['最適化', ['b', 'c']]])
    expect(view('行列')).toEqual([['確率・統計', ['c']], ['最適化', ['c']]])
    expect(view('アニメーション')).toEqual([])
    expect(view('右の段')).toEqual([])
  })
})
