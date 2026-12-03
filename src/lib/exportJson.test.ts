import { expect, it } from 'vitest'
import { backupFileName } from './exportJson'

it('ファイル名の日付は日本時間', () => {
  // UTC 12/02 15:30 = 日本時間 12/03 00:30
  expect(backupFileName(new Date('2026-12-02T15:30:00Z'))).toBe('knowledge-sources-2026-12-03.json')
  expect(backupFileName(new Date('2026-12-02T14:59:00Z'))).toBe('knowledge-sources-2026-12-02.json')
})
