import { describe, expect, it } from 'vitest'
import { pushRecent } from './recent'
import { bookmarklet, parseShared } from './share'

const p = (o: Record<string, string>) => new URLSearchParams(o)

describe('共有の受け取り（16.1）', () => {
  it('共有の値が無ければ null', () => {
    expect(parseShared(p({}))).toBeNull()
  })
  it('タイトルと URL が来たらそのまま', () => {
    expect(parseShared(p({ share_title: 'NumPy 入門', share_url: 'https://example.jp/n' }))).toEqual({ title: 'NumPy 入門', destination: 'https://example.jp/n' })
  })
  it('URL が文章の中にしか無ければ取り出し、残りの文章をタイトルにする', () => {
    expect(parseShared(p({ share_text: '配列の基本 https://example.jp/n?a=1' }))).toEqual({ title: '配列の基本', destination: 'https://example.jp/n?a=1' })
  })
  it('タイトルが来ないときは文章をタイトルに入れる', () => {
    expect(parseShared(p({ share_text: 'メモの文章', share_url: 'https://example.jp/n' }))).toEqual({ title: 'メモの文章', destination: 'https://example.jp/n' })
  })
  it('タイトルがあれば文章はタイトルにしない', () => {
    expect(parseShared(p({ share_title: '題', share_text: 'https://example.jp/n' }))).toEqual({ title: '題', destination: 'https://example.jp/n' })
  })
  it('ブックマークレットは同じ受け口に share_title と share_url を付けて開く', () => {
    const b = bookmarklet('https://ozken0707.github.io/knowledge-sources/')
    expect(b.startsWith('javascript:')).toBe(true)
    expect(b).toContain("'https://ozken0707.github.io/knowledge-sources/?'+'share_title='+encodeURIComponent(document.title)")
    expect(b).toContain("'share_url='+encodeURIComponent(location.href)")
  })
})

describe('最近開いたソース（16.3）', () => {
  it('新しく開いたものを先頭にし、同じものは1つにまとめる', () => {
    const a = pushRecent([], 'a', 't1')
    const b = pushRecent(a, 'b', 't2')
    expect(pushRecent(b, 'a', 't3')).toEqual([
      { id: 'a', openedAt: 't3' },
      { id: 'b', openedAt: 't2' },
    ])
  })
})
