// 読み込んだファイルの検査（仕様書 4.5）。
// 異常があれば読み取り専用のエラー状態にするため、理由を集めて返す。保存・初回作成はしない。

import { normalizeThemeColors } from '../lib/themeColors'
import type { DataFile } from '../lib/types'
import { SCHEMA_VERSION, SOURCE_KINDS, SOURCE_STATUSES } from '../lib/types'
import { migrateToLatest, needsMigration, type AnyVersionDataFile } from './migrate'

export type ValidationResult =
  /**
   * data は最新の形式に変換済み。migrated が true なら古い版から変換したか、テーマの色を読み替えたので、保存して確定させる（4.1）。
   * converted は古い版（schemaVersion 3 より前）から形式を変換したとき。
   * recolored はパレット外の色を新しい8色に読み替えたとき（v39。Muse の仕様書 v16 5.4。読み替えた色はファイルに書き戻してよい）
   */
  | { ok: true; data: DataFile; migrated: boolean; converted: boolean; recolored: boolean }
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
  // v1 はテーマに color が無い。v2 からは color 必須（文字列）。パレット外の色は弾かずに読み替える（v39。5.4）。v1 は検査のあとで変換する（4.1）
  const hasColor = (version as number) >= 2
  // v2 まではソースが destination と kind を持つ。v3 は sourceEntrances に持つ（v25 13.1）。v2 は検査のあとで変換する
  const hasEntrances = (version as number) >= 3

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
  const sourceEntrances = hasEntrances ? arr('sourceEntrances') : []

  const timestamps = (x: Record<string, unknown>) => isStr(x.createdAt) && isStr(x.updatedAt)
  themes.forEach((t, i) => {
    if (!(isObj(t) && isNonEmpty(t.id) && isNonEmpty(t.name) && (!hasColor || isStr(t.color)) && isInt(t.sortOrder) && timestamps(t)))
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
        (hasEntrances || (SOURCE_KINDS.includes(s.kind as never) && isNonEmpty(s.destination))) &&
        (s.memo === null || isStr(s.memo)) &&
        SOURCE_STATUSES.includes(s.status as never) &&
        timestamps(s)
      )
    )
      errors.push(`sources[${i}] の形式が不正です`)
  })
  sourceEntrances.forEach((e, i) => {
    if (
      !(
        isObj(e) &&
        isNonEmpty(e.id) &&
        isNonEmpty(e.sourceId) &&
        isNonEmpty(e.name) &&
        isNonEmpty(e.destination) &&
        SOURCE_KINDS.includes(e.kind as never) &&
        timestamps(e)
      )
    )
      errors.push(`sourceEntrances[${i}] の形式が不正です`)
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
  if (hasEntrances) {
    // 窓口: 存在するソースに属し、どのソースにも1つ以上あり、同じソースの中で名前が重複しない（v25 13.1・13.5）
    const entrances = data.sourceEntrances ?? []
    dupIds('sourceEntrances', entrances.map((e) => e.id))
    const names = new Set<string>()
    const withEntrance = new Set<string>()
    for (const e of entrances) {
      if (!sourceIds.has(e.sourceId)) refErrors.push(`存在しないソースの窓口があります: ${e.id}`)
      const key = `${e.sourceId}\n${e.name}`
      if (names.has(key)) refErrors.push(`同じソースに同じ名前の窓口があります: ${e.name}`)
      names.add(key)
      withEntrance.add(e.sourceId)
    }
    for (const s of data.sources) {
      if (!withEntrance.has(s.id)) refErrors.push(`ソース「${s.title}」に窓口がありません`)
    }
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

  const latest = withFavorites(migrateToLatest(data))
  const { themes: colored, changed: recolored } = normalizeThemeColors(latest.themes)
  return { ok: true, data: recolored ? { ...latest, themes: colored } : latest, migrated: needsMigration(data) || recolored, converted: needsMigration(data), recolored }
}

/**
 * テーマ・トピックの favorite を整える（v33。Muse の仕様書 v9 17章 追補7）。
 * 無いとき・true／false 以外のときは false として読む（はじかない）。schemaVersion は上げない（3 のまま）。
 * 読み込みの都度そろえるだけなので、これだけでは保存しない（次の保存で項目が書き込まれる）
 */
function withFavorites(data: DataFile): DataFile {
  const fix = <T extends { favorite?: unknown }>(x: T): T & { favorite: boolean } =>
    typeof x.favorite === 'boolean' ? (x as T & { favorite: boolean }) : { ...x, favorite: false }
  return { ...data, themes: data.themes.map(fix), topics: data.topics.map(fix) }
}
