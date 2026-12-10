import { describe, expect, it } from 'vitest'
import type { DataFile, Source } from './types'
import { existingCandidates, inProgressSources, locationLabel, rowMenuOf, normalizeDestination, sameDestinationSources } from './sourceViews'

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
