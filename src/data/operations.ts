// データ操作の本体（純粋関数）。1操作＝1回の保存（仕様書 4.3）の「1操作」をここで表す。
// 操作はデータとして持つので、競合時は最新ファイルに同じ操作をもう一度当てる（再適用）ことができる。
// 削除の連鎖（4.2）もここに置き、画面側には書かない（4.4）。

import type { DataFile, Source, SourceKind, SourceStatus, Theme, Topic } from '../lib/types'
import { INITIAL_THEME_NAMES, SCHEMA_VERSION, SOURCE_KINDS, SOURCE_STATUSES } from '../lib/types'

export interface SourceInput {
  title: string
  kind: SourceKind
  destination: string
  memo: string | null
  status: SourceStatus
  topicIds: string[]
}

export type Operation =
  | { type: 'addTheme'; id: string; name: string }
  | { type: 'renameTheme'; id: string; name: string }
  | { type: 'deleteTheme'; id: string }
  | { type: 'addTopic'; id: string; themeId: string; name: string }
  | { type: 'renameTopic'; id: string; themeId: string; name: string }
  | { type: 'deleteTopic'; id: string }
  | { type: 'addSource'; id: string; input: SourceInput }
  | { type: 'updateSource'; id: string; input: SourceInput }
  | { type: 'deleteSource'; id: string }
  | { type: 'setSourceStatus'; id: string; status: SourceStatus }

/** 入力の不備・参照切れなど、保存してはいけない操作。field はフォームのどの項目かを示す */
export class OperationError extends Error {
  readonly field: string | null
  constructor(message: string, field: string | null = null) {
    super(message)
    this.name = 'OperationError'
    this.field = field
  }
}

export function createInitialData(now: string, newId: () => string): DataFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    themes: INITIAL_THEME_NAMES.map((name, i) => ({
      id: newId(),
      name,
      sortOrder: (i + 1) * 10,
      createdAt: now,
      updatedAt: now,
    })),
    topics: [],
    sources: [],
    sourceTopics: [],
  }
}

function nextSortOrder(items: { sortOrder: number }[]): number {
  return items.reduce((max, x) => Math.max(max, x.sortOrder), 0) + 10
}

function requireName(raw: string, label: string): string {
  const name = raw.trim()
  if (!name) throw new OperationError(`${label}を入力してください`, 'name')
  return name
}

function checkThemeName(data: DataFile, name: string, selfId: string | null) {
  if (data.themes.some((t) => t.name === name && t.id !== selfId)) {
    throw new OperationError(`「${name}」という名前のテーマはすでにあります`, 'name')
  }
}

function checkTopicName(data: DataFile, themeId: string, name: string, selfId: string | null) {
  if (data.topics.some((t) => t.themeId === themeId && t.name === name && t.id !== selfId)) {
    throw new OperationError(`このテーマには「${name}」という名前のトピックがすでにあります`, 'name')
  }
}

function findTheme(data: DataFile, id: string): Theme {
  const theme = data.themes.find((t) => t.id === id)
  if (!theme) throw new OperationError('対象のテーマが見つかりません（ほかの端末で削除された可能性があります）')
  return theme
}

function findTopic(data: DataFile, id: string): Topic {
  const topic = data.topics.find((t) => t.id === id)
  if (!topic) throw new OperationError('対象のトピックが見つかりません（ほかの端末で削除された可能性があります）')
  return topic
}

function findSource(data: DataFile, id: string): Source {
  const source = data.sources.find((s) => s.id === id)
  if (!source) throw new OperationError('対象のソースが見つかりません（ほかの端末で削除された可能性があります）')
  return source
}

/** ソース入力の検証と整形（仕様書 5.3）。前後の空白を取り、必須の不足は項目つきで返す */
export function normalizeSourceInput(data: DataFile, input: SourceInput): SourceInput {
  const title = input.title.trim()
  const destination = input.destination.trim()
  const memo = input.memo?.trim() ? input.memo.trim() : null
  if (!title) throw new OperationError('タイトルを入力してください', 'title')
  if (!SOURCE_KINDS.includes(input.kind)) throw new OperationError('種類を選んでください', 'kind')
  if (!destination) throw new OperationError('行き先を入力してください', 'destination')
  if (!SOURCE_STATUSES.includes(input.status)) throw new OperationError('状態を選んでください', 'status')
  const topicIds = [...new Set(input.topicIds)]
  if (topicIds.length === 0) throw new OperationError('所属トピックを1つ以上選んでください', 'topicIds')
  for (const topicId of topicIds) {
    if (!data.topics.some((t) => t.id === topicId)) {
      throw new OperationError('選んだトピックが見つかりません（ほかの端末で削除された可能性があります）', 'topicIds')
    }
  }
  return { ...input, title, destination, memo, topicIds }
}

/**
 * 操作を1つ当てた新しいデータを返す（元のデータは変えない）。
 * 参照先が無い・入力が不正な場合は OperationError を投げ、参照切れを書き込まない（4.3）。
 */
export function applyOperation(data: DataFile, op: Operation, now: string): DataFile {
  const d: DataFile = { ...data, updatedAt: now }
  switch (op.type) {
    case 'addTheme': {
      const name = requireName(op.name, 'テーマ名')
      checkThemeName(data, name, null)
      d.themes = [...data.themes, { id: op.id, name, sortOrder: nextSortOrder(data.themes), createdAt: now, updatedAt: now }]
      return d
    }
    case 'renameTheme': {
      findTheme(data, op.id)
      const name = requireName(op.name, 'テーマ名')
      checkThemeName(data, name, op.id)
      d.themes = data.themes.map((t) => (t.id === op.id ? { ...t, name, updatedAt: now } : t))
      return d
    }
    case 'deleteTheme': {
      findTheme(data, op.id)
      // テーマの topics も消し、その topics への所属を外す。sources 自体は消さない（4.2）
      const topicIds = new Set(data.topics.filter((t) => t.themeId === op.id).map((t) => t.id))
      d.themes = data.themes.filter((t) => t.id !== op.id)
      d.topics = data.topics.filter((t) => !topicIds.has(t.id))
      d.sourceTopics = data.sourceTopics.filter((st) => !topicIds.has(st.topicId))
      return d
    }
    case 'addTopic': {
      findTheme(data, op.themeId)
      const name = requireName(op.name, 'トピック名')
      checkTopicName(data, op.themeId, name, null)
      d.topics = [
        ...data.topics,
        { id: op.id, themeId: op.themeId, name, sortOrder: nextSortOrder(data.topics), createdAt: now, updatedAt: now },
      ]
      return d
    }
    case 'renameTopic': {
      findTopic(data, op.id)
      findTheme(data, op.themeId)
      const name = requireName(op.name, 'トピック名')
      // 名前を変えるとき・所属テーマを変えるときも重複を判定する（5.3）
      checkTopicName(data, op.themeId, name, op.id)
      d.topics = data.topics.map((t) => (t.id === op.id ? { ...t, name, themeId: op.themeId, updatedAt: now } : t))
      return d
    }
    case 'deleteTopic': {
      findTopic(data, op.id)
      d.topics = data.topics.filter((t) => t.id !== op.id)
      d.sourceTopics = data.sourceTopics.filter((st) => st.topicId !== op.id)
      return d
    }
    case 'addSource': {
      const input = normalizeSourceInput(data, op.input)
      const { topicIds, ...fields } = input
      d.sources = [...data.sources, { id: op.id, ...fields, createdAt: now, updatedAt: now }]
      d.sourceTopics = [...data.sourceTopics, ...topicIds.map((topicId) => ({ sourceId: op.id, topicId }))]
      return d
    }
    case 'updateSource': {
      findSource(data, op.id)
      const input = normalizeSourceInput(data, op.input)
      const { topicIds, ...fields } = input
      d.sources = data.sources.map((s) => (s.id === op.id ? { ...s, ...fields, updatedAt: now } : s))
      d.sourceTopics = [
        ...data.sourceTopics.filter((st) => st.sourceId !== op.id),
        ...topicIds.map((topicId) => ({ sourceId: op.id, topicId })),
      ]
      return d
    }
    case 'deleteSource': {
      findSource(data, op.id)
      d.sources = data.sources.filter((s) => s.id !== op.id)
      d.sourceTopics = data.sourceTopics.filter((st) => st.sourceId !== op.id)
      return d
    }
    case 'setSourceStatus': {
      findSource(data, op.id)
      if (!SOURCE_STATUSES.includes(op.status)) throw new OperationError('状態の値が不正です', 'status')
      d.sources = data.sources.map((s) => (s.id === op.id ? { ...s, status: op.status, updatedAt: now } : s))
      return d
    }
  }
}
