// データ全体の JSON 書き出し（仕様書 6章 9）。Drive 上のファイルと同じ形式。ファイル名の日付は日本時間
import type { DataFile } from './types'

export function backupFileName(date: Date): string {
  // sv-SE は YYYY-MM-DD 形式で日付を出す
  const ymd = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  return `knowledge-sources-${ymd}.json`
}

export function downloadJson(data: DataFile, now = new Date()): void {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName(now)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
