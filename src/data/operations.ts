// データ操作の本体（純粋関数）。1操作＝1回の保存（仕様書 4.3）の「1操作」をここで表す。
// 操作はデータとして持つので、競合時は最新ファイルに同じ操作をもう一度当てる（再適用）ことができる。
// 削除の連鎖（4.2）もここに置き、画面側には書かない（4.4）。

import type { DataFile, Source, SourceKind, SourceStatus, Theme, Topic } from '../lib/types'
import { isThemeColor } from '../lib/themeColors'
import { INITIAL_THEME_COLORS, INITIAL_THEME_NAMES, SCHEMA_VERSION, SOURCE_KINDS, SOURCE_STATUSES } from '../lib/types'

export interface SourceInput {
  title: string
  kind: SourceKind
  destination: string
  memo: string | null
  status: SourceStatus
  topicIds: string[]
}

export type Operation =
  | { type: 'addTheme'; id: string; name: string; color: string }
  | { type: 'renameTheme'; id: string; name: string }
  | { type: 'setThemeColor'; id: string; color: string }
  | { type: 'deleteTheme'; id: string }
  | { type: 'addTopic'; id: string; themeId: string; name: string }
  | { type: 'renameTopic'; id: string; themeId: string; name: string }
  | { type: 'deleteTopic'; id: string }
  | { type: 'addSource'; id: string; input: SourceInput }
  | { type: 'updateSource'; id: string; input: SourceInput }
  | { type: 'deleteSource'; id: string }
  | { type: 'setSourceStatus'; id: string; status: SourceStatus }

/**
 * 保存してはいけない操作。field はフォームのどの項目かを示す。
 * kind: invalid = 入力の不備・名前の重複、missing = 参照先（テーマ・トピック・ソース）が存在しない。
 * 競合時の再適用で missing になったら「同じ要素の競合」として扱う（仕様書 4.3）
 */
export class OperationError extends Error {
  readonly field: string | null
  readonly kind: 'invalid' | 'missing'
  constructor(message: string, field: string | null = null, kind: 'invalid' | 'missing' = 'invalid') {
    super(message)
    this.name = 'OperationError'
    this.field = field
    this.kind = kind
  }
}

export function createInitialData(now: string, newId: () => string): DataFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    themes: INITIAL_THEME_NAMES.map((name, i) => ({
      id: newId(),
      name,
      color: INITIAL_THEME_COLORS[name],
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

function requireColor(color: string): string {
  if (!isThemeColor(color)) throw new OperationError('色を選んでください', 'color')
  return color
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
  if (!theme) throw new OperationError('対象のテーマが見つかりません（ほかの端末で削除された可能性があります）', null, 'missing')
  return theme
}

function findTopic(data: DataFile, id: string): Topic {
  const topic = data.topics.find((t) => t.id === id)
  if (!topic) throw new OperationError('対象のトピックが見つかりません（ほかの端末で削除された可能性があります）', null, 'missing')
  return topic
}

function findSource(data: DataFile, id: string): Source {
  const source = data.sources.find((s) => s.id === id)
  if (!source) throw new OperationError('対象のソースが見つかりません（ほかの端末で削除された可能性があります）', null, 'missing')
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
      throw new OperationError('選んだトピックが見つかりません（ほかの端末で削除された可能性があります）', 'topicIds', 'missing')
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
      const color = requireColor(op.color)
      d.themes = [...data.themes, { id: op.id, name, color, sortOrder: nextSortOrder(data.themes), createdAt: now, updatedAt: now }]
      return d
    }
    case 'setThemeColor': {
      findTheme(data, op.id)
      const color = requireColor(op.color)
      d.themes = data.themes.map((t) => (t.id === op.id ? { ...t, color, updatedAt: now } : t))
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

/**
 * 操作が触る要素の中身（競合判定用）。読み込み時点と最新とでこれが違えば「相手が同じ要素を変更した」（仕様書 4.3）。
 * 追加の操作は新しい id なので同じ要素は無い（参照先の有無と名前の重複は applyOperation が見る）
 */
export function touchedElements(data: DataFile, op: Operation): string {
  const theme = (id: string) => data.themes.find((t) => t.id === id) ?? null
  const topic = (id: string) => data.topics.find((t) => t.id === id) ?? null
  const source = (id: string) => data.sources.find((s) => s.id === id) ?? null
  const linksOfSource = (id: string) => data.sourceTopics.filter((st) => st.sourceId === id).map((st) => st.topicId).sort()
  const linksOfTopic = (id: string) => data.sourceTopics.filter((st) => st.topicId === id).map((st) => st.sourceId).sort()
  switch (op.type) {
    case 'addTheme':
    case 'addTopic':
    case 'addSource':
      return ''
    case 'renameTheme':
    case 'setThemeColor':
      return JSON.stringify(theme(op.id))
    case 'deleteTheme':
      // テーマと一緒に消えるトピック（相手が足したトピックを黙って消さない）
      return JSON.stringify([theme(op.id), data.topics.filter((t) => t.themeId === op.id).sort((a, b) => a.id.localeCompare(b.id))])
    case 'renameTopic':
      return JSON.stringify(topic(op.id))
    case 'deleteTopic':
      return JSON.stringify([topic(op.id), linksOfTopic(op.id)])
    case 'updateSource':
    case 'deleteSource':
      return JSON.stringify([source(op.id), linksOfSource(op.id)])
    case 'setSourceStatus':
      return JSON.stringify(source(op.id))
  }
}

/** 削除の操作で、対象がすでに無い（相手が先に削除した）か */
export function isAlreadyDeleted(data: DataFile, op: Operation): boolean {
  switch (op.type) {
    case 'deleteTheme':
      return !data.themes.some((t) => t.id === op.id)
    case 'deleteTopic':
      return !data.topics.some((t) => t.id === op.id)
    case 'deleteSource':
      return !data.sources.some((s) => s.id === op.id)
    default:
      return false
  }
}
