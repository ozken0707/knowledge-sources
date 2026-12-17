import { describe, expect, it } from 'vitest'
import { destinationAction, inferKind, isMacDevice, kindOfDriveItem, shortcutUrl } from './destination'

describe('行き先のタップ動作（v14 5.2）', () => {
  it('URL・アプリのリンクはそのまま開く', () => {
    expect(destinationAction('https://drive.google.com/file/d/x/view', false)).toEqual({ kind: 'url', href: 'https://drive.google.com/file/d/x/view' })
    expect(destinationAction('obsidian://open?vault=study', false)).toEqual({ kind: 'app', href: 'obsidian://open?vault=study' })
    expect(destinationAction('notion://www.notion.so/abc', true).kind).toBe('app')
  })
  it('Mac のパスは Mac ではショートカット経由、Mac 以外ではコピー', () => {
    const a = destinationAction('/Users/me/勉強 ノート', true)
    expect(a).toEqual({ kind: 'macPath', href: shortcutUrl('/Users/me/勉強 ノート') })
    expect(destinationAction('/Users/me/勉強', false)).toEqual({ kind: 'copy' })
  })
  it('ショートカットの URL は Apple の書き方（input=text と text=）で、名前とパスをエンコードする', () => {
    expect(shortcutUrl('/Users/me/a b&c.pdf')).toBe(
      'shortcuts://run-shortcut?name=%E3%83%95%E3%82%A1%E3%82%A4%E3%83%AB%E3%82%92%E9%96%8B%E3%81%8F&input=text&text=%2FUsers%2Fme%2Fa%20b%26c.pdf',
    )
  })
  it('開いてよいスキームは許可リストだけ。javascript: や data: は開かずコピー（急ぎ4点 3）', () => {
    for (const bad of [
      'javascript://%0Aalert(1)',
      'JavaScript://%0Aalert(1)',
      '  javascript://%0Aalert(1)',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'data://text/html,x',
      'vbscript://x',
      'file:///etc/passwd',
      'blob://x',
      'zotero://select/items/1', // 許可リストに無いアプリは、開かずコピー
    ]) {
      expect(destinationAction(bad, true)).toEqual({ kind: 'copy' })
      expect(destinationAction(bad, false)).toEqual({ kind: 'copy' })
    }
    expect(destinationAction('OBSIDIAN://open?vault=x', false).kind).toBe('app')
    expect(destinationAction('shortcuts://run-shortcut?name=x', false).kind).toBe('app')
    // http(s) の判定もそのまま（https を装った別のスキームは通らない）
    expect(destinationAction('https-evil://x', false)).toEqual({ kind: 'copy' })
  })
  it('それ以外はコピー', () => {
    expect(destinationAction('本棚・右の段', true)).toEqual({ kind: 'copy' })
    expect(destinationAction('C:\\Users\\me', true)).toEqual({ kind: 'copy' })
  })
  it('Mac の判定（iPad のデスクトップ用サイトは除く）', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'
    expect(isMacDevice({ userAgent: mac, maxTouchPoints: 0 })).toBe(true)
    expect(isMacDevice({ userAgent: mac, maxTouchPoints: 5 })).toBe(false)
    expect(isMacDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 })).toBe(false)
    expect(isMacDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 })).toBe(false)
  })
})

describe('種類の推定（v14 5.3）', () => {
  it('推定表のとおり', () => {
    expect(inferKind('https://www.youtube.com/watch?v=1')).toBe('video')
    expect(inferKind('https://youtu.be/abc')).toBe('video')
    expect(inferKind('https://www.notion.so/page-1')).toBe('notion')
    expect(inferKind('https://me.notion.site/page')).toBe('notion')
    expect(inferKind('obsidian://open?vault=x')).toBe('obsidian')
    expect(inferKind('https://arxiv.org/pdf/1706.03762.PDF')).toBe('pdf')
    expect(inferKind('https://example.com/a.pdf?dl=1')).toBe('pdf')
    expect(inferKind('https://drive.google.com/drive/folders/abc')).toBe('folder')
    expect(inferKind('https://drive.google.com/drive/u/0/folders/abc')).toBe('folder')
    expect(inferKind('https://drive.google.com/file/d/abc/view')).toBe('site')
    expect(inferKind('https://example.com/')).toBe('site')
    expect(inferKind('/Users/me/勉強')).toBe('folder')
    expect(inferKind('/Users/me/勉強/')).toBe('folder')
    expect(inferKind('/Users/me/note.md')).toBe('other')
    expect(inferKind('本棚・右の段')).toBe('other')
    expect(inferKind('  ')).toBeNull()
  })
  it('Drive から選んだものは形式（MIME タイプ）から', () => {
    expect(kindOfDriveItem('application/vnd.google-apps.folder', 'https://drive.google.com/drive/folders/x')).toBe('folder')
    expect(kindOfDriveItem('application/pdf', 'https://drive.google.com/file/d/x/view')).toBe('pdf')
    expect(kindOfDriveItem('video/mp4', 'https://drive.google.com/file/d/x/view')).toBe('video')
    expect(kindOfDriveItem('application/vnd.google-apps.document', 'https://docs.google.com/document/d/x/edit')).toBe('site')
  })
})
