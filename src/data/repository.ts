// データアクセス層のインターフェース（仕様書 4.4・9章）。
// 画面側はこれだけを使い、Drive API を直接呼ばない。移行時は実装を差し替えるだけで画面はそのまま使う。
// 各操作は保存が成功してから、保存後の最新データを返す（成功前に「保存しました」としないため。4.3）。

import type { DataFile, SourceStatus, SourceTopic } from '../lib/types'
import type { DeletedSnapshot, SourceInput } from './operations'

export type { DeletedSnapshot, SourceInput }

export interface Repository {
  /** 表示用の読み取り */
  loadAll(): Promise<DataFile>

  addTheme(name: string, color: string): Promise<DataFile>
  renameTheme(id: string, name: string): Promise<DataFile>
  setThemeColor(id: string, color: string): Promise<DataFile>
  /** テーマのトピックも消え、ソースの所属だけ外れる（ソースは消えない） */
  deleteTheme(id: string): Promise<DataFile>

  addTopic(themeId: string, name: string): Promise<DataFile>
  /** 名前の変更と、所属テーマの変更 */
  renameTopic(id: string, themeId: string, name: string): Promise<DataFile>
  /** トピックへの所属だけが外れる */
  deleteTopic(id: string): Promise<DataFile>
  /** テーマ・トピックをお気に入りに入れる・外す（v33。追補7） */
  setFavorite(target: 'theme' | 'topic', id: string, favorite: boolean): Promise<DataFile>

  addSource(input: SourceInput): Promise<DataFile>
  /**
   * ソースの編集。before はフォームを開いた時点の値。渡すと、本人が変えた項目だけを最新に当て、ほかの端末や Muse が
   * 直接書いたほかの項目の変更は残す。本人が変えた項目を相手も変えていたら ConflictError（急ぎ4点 2）
   */
  updateSource(id: string, input: SourceInput, before?: SourceInput): Promise<DataFile>
  deleteSource(id: string): Promise<DataFile>
  setSourceStatus(id: string, status: SourceStatus): Promise<DataFile>

  /** 削除の取り消し（v14 5.6）: 控えた要素を戻す */
  restoreDeleted(snapshot: DeletedSnapshot): Promise<DataFile>
  /** データの読み込み（v14 6章 11）: ファイル全体を置き換える。data は検査・変換済み */
  replaceAll(data: DataFile): Promise<DataFile>

  /**
   * 所属を足す（v30。既存のソースから追加・トピックに入れる・同じ行き先のソースを追加・「外す」の取り消し）。
   * undo: 「外す」の取り消し。ソースかトピックが消えていたら、何もせず OperationError（field が GONE）
   */
  addLinks(links: SourceTopic[], options?: { undo?: boolean }): Promise<DataFile>
  /** 所属を外す（v30。トピックから外す・「入れる」の取り消し）。ソースもトピックも消さない */
  removeLinks(links: SourceTopic[]): Promise<DataFile>
}

/** ログインが切れた（401）。画面は入力を保持したまま再ログインを促す（仕様書 4.6） */
export class AuthError extends Error {
  constructor(message = 'ログインの有効期限が切れました') {
    super(message)
    this.name = 'AuthError'
  }
}

/** 読み込んだデータが壊れている・新しすぎる。読み取り専用のエラー状態にし、保存しない（仕様書 4.5） */
export class DataFileError extends Error {
  readonly messages: string[]
  constructor(messages: string[]) {
    super(messages.join('\n'))
    this.name = 'DataFileError'
    this.messages = messages
  }
}

/**
 * 相手が同じ要素を変更・削除していた（仕様書 4.3）。本人に、どちらの変更を残すかを選ばせる。
 * keepMine が null のときは、参照先が無く自分の変更を当てられない
 */
export class ConflictError extends Error {
  readonly keepMine: (() => Promise<DataFile>) | null
  readonly keepTheirs: () => Promise<DataFile>
  constructor(message: string, keepMine: (() => Promise<DataFile>) | null, keepTheirs: () => Promise<DataFile>) {
    super(message)
    this.name = 'ConflictError'
    this.keepMine = keepMine
    this.keepTheirs = keepTheirs
  }
}
