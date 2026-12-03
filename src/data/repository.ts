// データアクセス層のインターフェース（仕様書 4.4・9章）。
// 画面側はこれだけを使い、Drive API を直接呼ばない。移行時は実装を差し替えるだけで画面はそのまま使う。
// 各操作は保存が成功してから、保存後の最新データを返す（成功前に「保存しました」としないため。4.3）。

import type { DataFile, SourceStatus } from '../lib/types'
import type { SourceInput } from './operations'

export type { SourceInput }

export interface Repository {
  /** 表示用の読み取り */
  loadAll(): Promise<DataFile>

  addTheme(name: string): Promise<DataFile>
  renameTheme(id: string, name: string): Promise<DataFile>
  /** テーマのトピックも消え、ソースの所属だけ外れる（ソースは消えない） */
  deleteTheme(id: string): Promise<DataFile>

  addTopic(themeId: string, name: string): Promise<DataFile>
  /** 名前の変更と、所属テーマの変更 */
  renameTopic(id: string, themeId: string, name: string): Promise<DataFile>
  /** トピックへの所属だけが外れる */
  deleteTopic(id: string): Promise<DataFile>

  addSource(input: SourceInput): Promise<DataFile>
  updateSource(id: string, input: SourceInput): Promise<DataFile>
  deleteSource(id: string): Promise<DataFile>
  setSourceStatus(id: string, status: SourceStatus): Promise<DataFile>
}
