// 読み込んだファイルの検査（仕様書 4.5）。
// 異常があれば読み取り専用のエラー状態にするため、理由を集めて返す。保存・初回作成はしない。

import { isThemeColor } from '../lib/themeColors'
import type { DataFile } from '../lib/types'
import { SCHEMA_VERSION, SOURCE_KINDS, SOURCE_STATUSES } from '../lib/types'
import { migrateToLatest, needsMigration, type AnyVersionDataFile } from './migrate'

export type ValidationResult =
  /** data は最新の形式に変換済み。migrated が true なら古い版から変換したので、保存して確定させる（4.1） */
  | { ok: true; data: DataFile; migrated: boolean }
  | { ok: false; reason: 'syntax' | 'schema' | 'reference' | 'newerVersion'; messages: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNonEmpty = (v: unknown) => isStr(v) && v.trim() !== ''
const isInt = (v: unknown) => Number.isInteger(v)

export function parseDataFile(text: string): ValidationResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, reason: 'syntax', messages: [`JSON の構文エラー: ${(e as Error).message}`] }
  }
  return validateDataFile(raw)
}

export function validateDataFile(raw: unknown): ValidationResult {
  if (!isObj(raw)) return { ok: false, reason: 'schema', messages: ['ファイルの中身がオブジェクトではありません'] }

  const version = raw.schemaVersion
  if (!isInt(version)) return { ok: false, reason: 'schema', messages: ['schemaVersion がありません'] }
  if ((version as number) > SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'newerVersion',
      messages: [`このアプリより新しい形式（schemaVersion ${version}）のファイルです。アプリを更新してください`],
    }
  }
  if ((version as number) < 1) return { ok: false, reason: 'schema', messages: [`schemaVersion ${version} は不正です`] }
  // v1 はテーマに color が無い。v2 は color 必須（パレット8色のいずれか）。v1 は検査のあとで変換する（4.1）
  const hasColor = (version as number) >= 2

  const errors: string[] = []
  const arr = (key: string): unknown[] => {
    const v = raw[key]
    if (!Array.isArray(v)) {
      errors.push(`${key} が配列ではありません`)
      return []
    }
    return v
  }
  if (!isStr(raw.updatedAt)) errors.push('updatedAt がありません')

  const themes = arr('themes')
  const topics = arr('topics')
  const sources = arr('sources')
  const sourceTopics = arr('sourceTopics')

  const timestamps = (x: Record<string, unknown>) => isStr(x.createdAt) && isStr(x.updatedAt)
  themes.forEach((t, i) => {
    if (!(isObj(t) && isNonEmpty(t.id) && isNonEmpty(t.name) && (!hasColor || isThemeColor(t.color)) && isInt(t.sortOrder) && timestamps(t)))
      errors.push(`themes[${i}] の形式が不正です`)
  })
  topics.forEach((t, i) => {
    if (!(isObj(t) && isNonEmpty(t.id) && isNonEmpty(t.themeId) && isNonEmpty(t.name) && isInt(t.sortOrder) && timestamps(t)))
      errors.push(`topics[${i}] の形式が不正です`)
  })
  sources.forEach((s, i) => {
    if (
      !(
        isObj(s) &&
        isNonEmpty(s.id) &&
        isNonEmpty(s.title) &&
        SOURCE_KINDS.includes(s.kind as never) &&
        isNonEmpty(s.destination) &&
        (s.memo === null || isStr(s.memo)) &&
        SOURCE_STATUSES.includes(s.status as never) &&
        timestamps(s)
      )
    )
      errors.push(`sources[${i}] の形式が不正です`)
  })
  sourceTopics.forEach((st, i) => {
    if (!(isObj(st) && isNonEmpty(st.sourceId) && isNonEmpty(st.topicId))) errors.push(`sourceTopics[${i}] の形式が不正です`)
  })
  if (errors.length) return { ok: false, reason: 'schema', messages: errors }

  const data = raw as unknown as AnyVersionDataFile
  const refErrors: string[] = []
  const dupIds = (label: string, ids: string[]) => {
    const seen = new Set<string>()
    for (const id of ids) {
      if (seen.has(id)) refErrors.push(`${label} の id が重複しています: ${id}`)
      seen.add(id)
    }
    return seen
  }
  const themeIds = dupIds('themes', data.themes.map((t) => t.id))
  const topicIds = dupIds('topics', data.topics.map((t) => t.id))
  const sourceIds = dupIds('sources', data.sources.map((s) => s.id))
  for (const t of data.topics) {
    if (!themeIds.has(t.themeId)) refErrors.push(`トピック「${t.name}」の所属テーマが存在しません`)
  }
  const pairs = new Set<string>()
  for (const st of data.sourceTopics) {
    if (!sourceIds.has(st.sourceId)) refErrors.push(`存在しないソースへの所属があります: ${st.sourceId}`)
    if (!topicIds.has(st.topicId)) refErrors.push(`存在しないトピックへの所属があります: ${st.topicId}`)
    const key = `${st.sourceId}/${st.topicId}`
    if (pairs.has(key)) refErrors.push(`所属が重複しています: ${key}`)
    pairs.add(key)
  }
  if (refErrors.length) return { ok: false, reason: 'reference', messages: refErrors }

  return { ok: true, data: migrateToLatest(data), migrated: needsMigration(data) }
}
