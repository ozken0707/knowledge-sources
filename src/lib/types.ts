// データ形式（仕様書 4章）。各配列は将来の Supabase テーブルと1対1で対応する（9章）

export const SCHEMA_VERSION = 1

export const SOURCE_KINDS = ['book', 'site', 'pdf', 'video', 'folder', 'notion', 'obsidian', 'other'] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]

export const SOURCE_STATUSES = ['unused', 'using', 'done'] as const
export type SourceStatus = (typeof SOURCE_STATUSES)[number]

export const KIND_LABELS: Record<SourceKind, string> = {
  book: '本',
  site: 'サイト',
  pdf: 'PDF',
  video: '動画',
  folder: 'フォルダ',
  notion: 'Notion',
  obsidian: 'Obsidian',
  other: 'その他',
}

export const STATUS_LABELS: Record<SourceStatus, string> = {
  unused: '未使用',
  using: '使用中',
  done: '済み',
}

export interface Theme {
  id: string
  name: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface Topic {
  id: string
  themeId: string
  name: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface Source {
  id: string
  title: string
  kind: SourceKind
  destination: string
  memo: string | null
  status: SourceStatus
  createdAt: string
  updatedAt: string
}

export interface SourceTopic {
  sourceId: string
  topicId: string
}

export interface DataFile {
  schemaVersion: number
  updatedAt: string
  themes: Theme[]
  topics: Topic[]
  sources: Source[]
  sourceTopics: SourceTopic[]
}

export const INITIAL_THEME_NAMES = ['機械学習・深層学習', 'アルゴリズム', 'プログラミング', '数学', '語学', 'セキュリティ・CTF']
