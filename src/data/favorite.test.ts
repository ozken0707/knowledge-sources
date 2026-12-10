// 追補7（Muse の仕様書 v9 17章・4.2。Claude Code の v33）: テーマ・トピックのお気に入り
import { describe, expect, it } from 'vitest'
import { changedIds } from './changes'
import { applyOperation, createInitialData, snapshotForDelete, touchedElements, type Operation } from './operations'
import { validateDataFile } from './validate'
import { searchSources, topicChoices } from '../lib/search'
import { sortedThemes, sortSources, topicsOfTheme } from '../lib/selectors'
import { existingCandidates, locationLabel } from '../lib/sourceViews'
import type { DataFile } from '../lib/types'

const T = (i: number) => `2026-12-10T00:00:0${i}.000Z`
const apply = (d: DataFile, ...ops: Operation[]) => ops.reduce((acc, op, i) => applyOperation(acc, op, T(i + 1)), d)
let n = 0
const src = (id: string, title: string, topicIds: string[]): Operation => ({
  type: 'addSource', id,
  input: { title, memo: null, status: 'using', topicIds, entrances: [{ id: `${id}-e`, name: '', kind: 'book', destination: `棚${++n}` }] },
})

/** テーマ: アルゴリズム・数学・語学。トピックは数学に 確率・線形代数・幾何、語学に 英語 */
function base() {
  const d0 = createInitialData(T(0), (() => { let i = 0; return () => `th-${++i}` })())
  const d1: DataFile = { ...d0, themes: d0.themes.filter((t) => ['アルゴリズム', '数学', '語学'].includes(t.name)) }
  const id = (name: string) => d1.themes.find((t) => t.name === name)!.id
  const [algo, math, lang] = [id('アルゴリズム'), id('数学'), id('語学')]
  const d = apply(d1,
    { type: 'addTopic', id: 'prob', themeId: math, name: '確率' },
    { type: 'addTopic', id: 'la', themeId: math, name: '線形代数' },
    { type: 'addTopic', id: 'geo', themeId: math, name: '幾何' },
    { type: 'addTopic', id: 'en', themeId: lang, name: '英語' },
    src('s1', 'A 本', ['prob', 'la', 'en']),
  )
  return { d, algo, math, lang }
}

describe('お気に入り（追補7）', () => {
  it('新しく作るテーマ・トピックは favorite: false。schemaVersion は 3 のまま', () => {
    const { d } = base()
    expect(d.schemaVersion).toBe(3)
    expect(d.themes.every((t) => t.favorite === false)).toBe(true)
    expect(d.topics.every((t) => t.favorite === false)).toBe(true)
  })

  it('読み込み: 項目が無い・true／false 以外なら false として読む（はじかない）。true はそのまま', () => {
    const { d } = base()
    const raw = JSON.parse(JSON.stringify(d))
    delete raw.themes[0].favorite
    raw.themes[1].favorite = 'yes'
    raw.themes[2].favorite = true
    raw.topics[0].favorite = 1
    raw.topics[1].favorite = null
    raw.topics[2].favorite = true
    const r = validateDataFile(raw)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.migrated).toBe(false)
    expect(r.data.schemaVersion).toBe(3)
    expect(r.data.themes.map((t) => t.favorite)).toEqual([false, false, true])
    expect(r.data.topics.map((t) => t.favorite)).toEqual([false, false, true, false])
  })

  it('並び: テーマ・トピックはお気に入りが先、その中と残りはそれぞれ辞書順。ソースは辞書順のまま', () => {
    const { d, math, lang } = base()
    // Intl.Collator('ja') の辞書順: アルゴリズム・語学・数学
    expect(sortedThemes(d).map((t) => t.name)).toEqual(['アルゴリズム', '語学', '数学'])
    const f = apply(d,
      { type: 'setFavorite', target: 'theme', id: lang, favorite: true },
      { type: 'setFavorite', target: 'theme', id: math, favorite: true },
      { type: 'setFavorite', target: 'topic', id: 'la', favorite: true },
      { type: 'setFavorite', target: 'topic', id: 'prob', favorite: true },
    )
    expect(sortedThemes(f).map((t) => t.name)).toEqual(['語学', '数学', 'アルゴリズム'])
    expect(topicsOfTheme(f, math).map((t) => t.name)).toEqual(['確率', '線形代数', '幾何'])
    const s = apply(f, src('s2', 'C', ['geo']), src('s3', 'B', ['geo']))
    expect(sortSources(s.sources).map((x) => x.title)).toEqual(['A 本', 'B', 'C'])
  })

  it('検索結果のグループ・絞り込みのトピックのチップ（topicChoices）もお気に入りが先', () => {
    const { d, lang } = base()
    const f = apply(d,
      { type: 'setFavorite', target: 'theme', id: lang, favorite: true },
      { type: 'setFavorite', target: 'topic', id: 'en', favorite: true },
      { type: 'setFavorite', target: 'topic', id: 'la', favorite: true },
    )
    const r = searchSources(f, 'A 本', { themeIds: [], topicIds: [] })
    expect(r.groups.map((g) => g.theme.name)).toEqual(['語学', '数学'])
    expect(r.groups[1].hits[0].topics.map((t) => t.name)).toEqual(['線形代数', '確率'])
    // お気に入り（英語・線形代数）が先で辞書順、残り（確率・幾何）も辞書順
    expect(topicChoices(f, []).map((c) => c.topic.name)).toEqual(['英語', '線形代数', '確率', '幾何'].sort((a, b) => {
      const fav = (x: string) => (x === '英語' || x === '線形代数' ? 0 : 1)
      return fav(a) - fav(b) || new Intl.Collator('ja').compare(a, b)
    }))
    expect(topicChoices(f, []).slice(0, 2).every((c) => c.topic.favorite)).toBe(true)
  })

  it('選択モーダルのグループ: 開いているテーマ → 未所属 → ほかのテーマ（お気に入りが先）', () => {
    const { d, algo, math, lang } = base()
    const g = apply(d, { type: 'addTopic', id: 'dp', themeId: algo, name: 'DP' }, src('s2', 'X', ['dp']), src('s3', 'Y', ['geo']), { type: 'addTopic', id: 'tr', themeId: lang, name: '翻訳' })
    expect(existingCandidates(g, lang, 'tr', '').map((x) => x.label)).toEqual(['語学', 'アルゴリズム', '数学'])
    const f = apply(g, { type: 'setFavorite', target: 'theme', id: math, favorite: true })
    expect(existingCandidates(f, lang, 'tr', '').map((x) => x.label)).toEqual(['語学', '数学', 'アルゴリズム'])
  })

  it('例外: 「テーマ › トピック」の代表表示は辞書順のまま（お気に入りを効かせない）', () => {
    const { d, math } = base()
    expect(locationLabel(d, 's1')).toBe('語学 › 英語')
    const f = apply(d,
      { type: 'setFavorite', target: 'theme', id: math, favorite: true },
      { type: 'setFavorite', target: 'topic', id: 'la', favorite: true },
    )
    expect(sortedThemes(f)[0].id).toBe(math)
    expect(locationLabel(f, 's1')).toBe('語学 › 英語')
    expect(locationLabel(apply(f, { type: 'removeLinks', links: [{ sourceId: 's1', topicId: 'en' }] }), 's1')).toBe('数学 › 確率')
  })

  it('付け外しで更新日時が変わり、変わった行として光る。参照先が無ければ保存しない', () => {
    const { d, math } = base()
    const f = applyOperation(d, { type: 'setFavorite', target: 'theme', id: math, favorite: true }, T(9))
    expect(f.themes.find((t) => t.id === math)).toMatchObject({ favorite: true, updatedAt: T(9) })
    expect(changedIds(d, f)).toEqual([math])
    const g = applyOperation(f, { type: 'setFavorite', target: 'topic', id: 'geo', favorite: true }, T(8))
    expect(changedIds(f, g)).toEqual(['geo'])
    const h = applyOperation(g, { type: 'setFavorite', target: 'theme', id: math, favorite: false }, T(7))
    expect(h.themes.find((t) => t.id === math)!.favorite).toBe(false)
    expect(() => applyOperation(d, { type: 'setFavorite', target: 'topic', id: 'none', favorite: true }, T(9))).toThrow()
    expect(validateDataFile(h).ok).toBe(true)
  })

  it('競合の判定はほかの変更と同じ（その要素を相手が変えていたら違いが出る）', () => {
    const { d, math } = base()
    const op: Operation = { type: 'setFavorite', target: 'theme', id: math, favorite: true }
    const other = apply(d, { type: 'renameTheme', id: math, name: '数学2' })
    expect(touchedElements(d, op)).not.toBe(touchedElements(other, op))
    const unrelated = apply(d, { type: 'setFavorite', target: 'topic', id: 'geo', favorite: true })
    expect(touchedElements(d, op)).toBe(touchedElements(unrelated, op))
  })

  it('お気に入りのテーマ・トピックを削除して元に戻すと、お気に入りのまま戻る', () => {
    const { d, math } = base()
    const f = apply(d,
      { type: 'setFavorite', target: 'theme', id: math, favorite: true },
      { type: 'setFavorite', target: 'topic', id: 'la', favorite: true },
    )
    const snap = snapshotForDelete(f, { kind: 'theme', id: math })
    const back = apply(f, { type: 'deleteTheme', id: math }, { type: 'restoreDeleted', snapshot: snap })
    expect(back.themes.find((t) => t.id === math)!.favorite).toBe(true)
    expect(back.topics.find((t) => t.id === 'la')!.favorite).toBe(true)
    expect(sortedThemes(back)[0].id).toBe(math)
    const snap2 = snapshotForDelete(back, { kind: 'topic', id: 'la' })
    const back2 = apply(back, { type: 'deleteTopic', id: 'la' }, { type: 'restoreDeleted', snapshot: snap2 })
    expect(back2.topics.find((t) => t.id === 'la')!.favorite).toBe(true)
    expect(topicsOfTheme(back2, math)[0].id).toBe('la')
  })
})
