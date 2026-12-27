import { describe, expect, it } from 'vitest'
import type { DataFile, SourceKind } from '../../src/lib/types'
import { buildRows, filterEntrances, formatUpdatedAt, searchRows } from './rows'

// すべて作り物のデータ
const at = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
const theme = (id: string, name: string) => ({ id, name, color: '#2279DC', sortOrder: 0, favorite: false, ...at })
const topic = (id: string, themeId: string, name: string) => ({ id, themeId, name, sortOrder: 0, favorite: false, ...at })
const source = (id: string, title: string, memo: string | null = null) => ({ id, title, memo, status: 'unused' as const, ...at })
const entrance = (id: string, sourceId: string, name: string, destination: string, kind: SourceKind = 'site') => ({
  id,
  sourceId,
  name,
  destination,
  kind,
  ...at,
})

const data: DataFile = {
  schemaVersion: 3,
  updatedAt: at.updatedAt,
  themes: [theme('t1', 'Zoo 図鑑'), theme('t2', '料理')],
  topics: [topic('p1', 't1', '鳥'), topic('p2', 't2', 'スープ')],
  sources: [
    source('s1', 'A の本', 'めも書き'),
    source('s2', 'ZOO の歩き方'),
    source('s3', '未所属の記事'),
    source('s4', 'ﾊﾟﾝ ABC'),
  ],
  sourceEntrances: [
    entrance('e1', 's1', '窓口B', 'https://example.com/secret-path'),
    entrance('e2', 's1', '窓口A', '架空の棚', 'book'),
    entrance('e3', 's2', 'example.com', 'https://example.com/'),
    entrance('e4', 's3', 'example.com', 'https://example.com/'),
    entrance('e5', 's4', 'example.com', 'https://example.com/'),
  ],
  sourceTopics: [
    { sourceId: 's1', topicId: 'p1' },
    { sourceId: 's1', topicId: 'p2' },
    { sourceId: 's2', topicId: 'p2' },
    { sourceId: 's4', topicId: 'p2' },
  ],
}
const rows = buildRows(data)
const find = (query: string) => searchRows(rows, query).map((row) => row.id)

describe('一覧と検索', () => {
  it('全角・半角、大文字・小文字が違っても見つかる', () => {
    expect(find('パン ａｂｃ')).toEqual(['s4'])
    expect(find('  abc ')).toEqual(['s4'])
  })

  it('タイトルに一致した行が、テーマ名だけに一致した行より先に来る', () => {
    expect(rows.findIndex((r) => r.id === 's1')).toBeLessThan(rows.findIndex((r) => r.id === 's2'))
    expect(find('zoo')).toEqual(['s2', 's1'])
  })

  it('メモとトピック名でも見つかる', () => {
    expect(find('めも')).toEqual(['s1'])
    expect(find('鳥')).toEqual(['s1'])
  })

  it('2つのテーマに入っているソースが1回だけ出る', () => {
    expect(rows).toHaveLength(4)
    expect(find('').filter((id) => id === 's1')).toHaveLength(1)
    expect(find('料理').filter((id) => id === 's1')).toHaveLength(1)
  })

  it('未所属のソースが出る', () => {
    expect(find('')).toContain('s3')
    expect(find('記事')).toEqual(['s3'])
    expect(rows.find((r) => r.id === 's3')?.location).toBe('未所属')
  })

  it('窓口名と行き先では見つからない', () => {
    expect(find('窓口A')).toEqual([])
    expect(find('example.com')).toEqual([])
    expect(find('secret-path')).toEqual([])
    expect(find('架空の棚')).toEqual([])
  })

  it('窓口は名前の順に並び、窓口の画面では名前だけで絞り込める', () => {
    const { entrances } = rows.find((r) => r.id === 's1')!
    expect(entrances.map((e) => e.name)).toEqual(['窓口A', '窓口B'])
    expect(filterEntrances(entrances, 'ｂ').map((e) => e.id)).toEqual(['e1'])
    expect(filterEntrances(entrances, 'secret')).toEqual([])
    expect(filterEntrances(entrances, ' ')).toHaveLength(2)
  })
})

it('更新日時を日本時間で出す', () => {
  expect(formatUpdatedAt('2026-12-27T05:07:00.000Z')).toBe('12/27 14:07')
  expect(formatUpdatedAt('2026-01-04T15:05:00.000Z')).toBe('1/5 00:05')
})
