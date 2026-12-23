// データ全体の JSON 書き出し（仕様書 6章 9）。Drive 上のファイルと同じ形式。ファイル名の日付は日本時間
import type { DataFile } from './types'

/** 日本時間の日付（YYYY-MM-DD） */
export function tokyoDate(date: Date): string {
  // sv-SE は YYYY-MM-DD 形式で日付を出す
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export function backupFileName(date: Date): string {
  return `knowledge-sources-${tokyoDate(date)}.json`
}

/** 書き出しの中身。手動の書き出しと自動バックアップ（autoBackup.ts）で同じものを使う */
export function backupText(data: DataFile): string {
  return JSON.stringify(data, null, 2) + '\n'
}

export function downloadJson(data: DataFile, now = new Date()): void {
  const blob = new Blob([backupText(data)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName(now)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
