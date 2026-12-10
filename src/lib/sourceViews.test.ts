import { describe, expect, it } from 'vitest'
import type { DataFile, Source } from './types'
import {
  addedId,
  existingCandidates,
  initialThemeForNewTopic,
  inProgressGroups,
  inProgressSources,
  locationLabel,
  rowMenuOf,
  normalizeDestination,
  sameDestinationSources,
} from './sourceViews'

const t = '2026-12-10T00:00:00Z'
const theme = (id: string, name: string) => ({ id, name, color: '#2B5CE6', sortOrder: 0, favorite: false, createdAt: t, updatedAt: t })
const topic = (id: string, themeId: string, name: string) => ({ id, themeId, name, sortOrder: 0, favorite: false, createdAt: t, updatedAt: t })
const source = (id: string, title: string, status: Source['status'] = 'unused'): Source => ({ id, title, memo: 'メモの言葉', status, createdAt: t, updatedAt: t })
const entrance = (id: string, sourceId: string, destination: string) => ({ id, sourceId, name: id, destination, kind: 'site' as const, createdAt: t, updatedAt: t })

const data: DataFile = {
  schemaVersion: 3,
  updatedAt: t,
  themes: [theme('ml', '機械学習'), theme('math', '数学'), theme('algo', 'アルゴリズム')],
  topics: [topic('stat', 'ml', '確率・統計'), topic('opt', 'ml', '最適化'), topic('la', 'math', '線形代数'), topic('sort', 'algo', '整列')],
  sources: [
    source('a', 'B 確率分布', 'done'),
    source('b', 'A 勾配降下法', 'using'),
    source('c', '線形代数の教科書', 'using'),
    source('d', 'あとで整理'),
    source('e', '両方にある', 'using'),
    source('f', 'クイックソート'),
  ],
  sourceEntrances: [
    entrance('ea', 'a', 'https://example.jp/a/'),
    entrance('eb1', 'b', 'https://example.jp/b'),
    entrance('eb2', 'b', '／Users／me'),
    entrance('ec', 'c', '本棚'),
    entrance('ed', 'd', 'x'),
    entrance('ee', 'e', 'y'),
    entrance('ef', 'f', 'z'),
  ],
  sourceTopics: [
    { sourceId: 'a', topicId: 'stat' },
    { sourceId: 'b', topicId: 'opt' },
    { sourceId: 'c', topicId: 'la' },
    { sourceId: 'e', topicId: 'la' },
    { sourceId: 'e', topicId: 'sort' },
    { sourceId: 'f', topicId: 'sort' },
  ],
}

describe('既存のソースから追加の候補（15.1）', () => {
  it('並びは 開いているテーマ → 未所属 → ほかのテーマ（辞書順）。選んだトピックに入っているものは出さない', () => {
    const groups = existingCandidates(data, 'ml', 'stat', '')
    expect(groups.map((g) => g.label)).toEqual(['機械学習', '未所属', 'アルゴリズム', '数学'])
    expect(groups[0].rows.map((r) => r.source.id)).toEqual(['b'])
    expect(groups[0].rows[0].topicNames).toEqual(['最適化'])
  })

  it('同じソースが複数のテーマにあっても1回だけ（開いているテーマに無ければ辞書順で最初のテーマ）', () => {
    const groups = existingCandidates(data, 'ml', 'stat', '')
    const all = groups.flatMap((g) => g.rows.map((r) => [g.label, r.source.id]))
    expect(all.filter(([, id]) => id === 'e')).toEqual([['アルゴリズム', 'e']])
  })

  it('開いているテーマにあればそこに出す', () => {
    const groups = existingCandidates(data, 'math', 'la', '')
    // e は数学の線形代数にすでに入っているので候補にならない。f はアルゴリズム
    expect(groups.map((g) => g.label)).toEqual(['未所属', 'アルゴリズム', '機械学習'])
    const groups2 = existingCandidates({ ...data, topics: [...data.topics, topic('geo', 'math', '幾何')] }, 'math', 'geo', '')
    expect(groups2[0].label).toBe('数学')
    expect(groups2[0].rows.map((r) => r.source.id)).toEqual(['c', 'e']) // 辞書順（Intl.Collator('ja')）
  })

  it('絞り込み: グループ名に一致したらグループ全部、そうでなければタイトル。メモは対象にしない', () => {
    expect(existingCandidates(data, 'ml', 'stat', '数学').map((g) => g.label)).toEqual(['数学'])
    expect(existingCandidates(data, 'ml', 'stat', 'ソート').flatMap((g) => g.rows.map((r) => r.source.id))).toEqual(['f'])
    expect(existingCandidates(data, 'ml', 'stat', 'メモ')).toEqual([])
  })
})

describe('同じ行き先（15.4）', () => {
  it('NFKC・前後の空白・末尾の「/」の違いは同じとみなす', () => {
    expect(normalizeDestination(' https://example.jp/a/ ')).toBe('https://example.jp/a')
    expect(sameDestinationSources(data, 'https://example.jp/a').map((s) => s.id)).toEqual(['a'])
    expect(sameDestinationSources(data, 'ｈｔｔｐｓ://example.jp/a//').map((s) => s.id)).toEqual(['a'])
  })

  it('窓口が2つ以上なら、どれかの窓口が同じなら出す。編集中のソース自身は除く', () => {
    expect(sameDestinationSources(data, '/Users/me').map((s) => s.id)).toEqual(['b'])
    expect(sameDestinationSources(data, '/Users/me', 'b')).toEqual([])
    expect(sameDestinationSources(data, '')).toEqual([])
  })
})

describe('In Progress・テーマ › トピック（16.2）', () => {
  it('In Progress は辞書順で全件', () => {
    expect(inProgressSources(data).map((s) => s.id)).toEqual(['b', 'c', 'e'])
  })
  it('所属が複数なら辞書順で最初、未所属なら「未所属」', () => {
    expect(locationLabel(data, 'e')).toBe('アルゴリズム › 整列')
    expect(locationLabel(data, 'd')).toBe('未所属')
  })
})

describe('In Progress・最近開いたの行の ⋮（v31）', () => {
  it('未所属なら「トピックに入れる」の形、所属があれば全部の所属', () => {
    expect(rowMenuOf(data, 'd')).toEqual({ kind: 'orphan' })
    const m = rowMenuOf(data, 'e')
    expect(m.kind === 'memberships' && m.topics.map((t) => t.id)).toEqual(['sort', 'la'])
  })
})

describe('フォームの中の「＋ トピックを追加」のテーマの初期選択（v35 18.1）', () => {
  it('テーマ画面から開いたフォームなら、選んでいるトピックに関係なくそのテーマ', () => {
    expect(initialThemeForNewTopic(data, 'algo', ['stat', 'la'])).toBe('algo')
  })
  it('選んでいるトピックが全部同じテーマなら、そのテーマ（1つでも複数でも）', () => {
    expect(initialThemeForNewTopic(data, undefined, ['la'])).toBe('math')
    expect(initialThemeForNewTopic(data, undefined, ['stat', 'opt'])).toBe('ml')
  })
  it('選んでいるトピックが0、またはテーマがまたがるときは未選択', () => {
    expect(initialThemeForNewTopic(data, undefined, [])).toBeNull()
    expect(initialThemeForNewTopic(data, undefined, ['stat', 'la'])).toBeNull()
  })
  it('消えたテーマ・トピックは数えない', () => {
    expect(initialThemeForNewTopic(data, 'gone', ['la', 'gone-topic'])).toBe('math')
  })
})

describe('保存で増えた要素（v35 18.1）', () => {
  it('前に無かった id のうち、条件に合うもの', () => {
    const before = data.topics
    const after = [...before, topic('new', 'math', '微積分')]
    expect(addedId(before, after, (x) => x.themeId === 'math')).toBe('new')
    expect(addedId(before, after, (x) => x.themeId === 'ml')).toBeNull()
  })
})

describe('In Progress のソースのテーマ見出し（v35 18.2）', () => {
  const d: DataFile = {
    ...data,
    themes: [...data.themes.map((x) => (x.id === 'math' ? { ...x, favorite: true } : x))],
    sources: [...data.sources, source('g', '統計と最適化', 'using'), source('h', 'あとで読む', 'using')],
    sourceTopics: [...data.sourceTopics, { sourceId: 'g', topicId: 'stat' }, { sourceId: 'g', topicId: 'opt' }],
  }
  const using = d.sources.filter((x) => x.status === 'using')
  const groups = inProgressGroups(d, using)
  it('テーマはお気に入りが先・辞書順、未所属は最後', () => {
    expect(groups.map((g) => g.theme?.name ?? '未所属')).toEqual(['数学', 'アルゴリズム', '機械学習', '未所属'])
  })
  it('複数のテーマに属するソースはそれぞれのグループに出る', () => {
    const where = groups.filter((g) => g.rows.some((r) => r.source.id === 'e')).map((g) => g.theme?.id)
    expect(where).toEqual(['math', 'algo'])
  })
  it('同じテーマの中で2つのトピックに入っていても1行で、ラベルは2つ', () => {
    const ml = groups.find((g) => g.theme?.id === 'ml')!
    expect(ml.rows.filter((r) => r.source.id === 'g')).toHaveLength(1)
    expect(ml.rows.find((r) => r.source.id === 'g')!.topics.map((x) => x.name).sort()).toEqual(['最適化', '確率・統計'].sort())
  })
  it('グループの中はタイトルの辞書順。未所属の行にラベルは無い', () => {
    const math = groups.find((g) => g.theme?.id === 'math')!
    expect(math.rows.map((r) => r.source.title)).toEqual(['線形代数の教科書', '両方にある'])
    const orphans = groups.at(-1)!
    expect(orphans.rows.map((r) => [r.source.id, r.topics.length])).toEqual([['h', 0]])
  })
  it('見出しの件数のもとになるソースの数は重複を数えない（行の数とは別）', () => {
    const rows = groups.reduce((n, g) => n + g.rows.length, 0)
    expect(using.length).toBe(5)
    expect(rows).toBe(6)
  })
})
