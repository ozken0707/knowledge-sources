// Drive 上の JSON ファイル1つを読み書きする repository の実装（仕様書 4章）。
// - 保存は1操作＝1回。同じ端末の保存はキューで1つずつ処理する（4.3）
// - 保存は読み込み時の etag を If-Match に付けて行い、412 なら最新を読み直して自分の1操作を再適用する（4.3）
// - 削除の連鎖は operations.ts（この実装から使う。画面には書かない）（4.2・4.4）

import { DriveHttpError, type DriveApi, type DriveFileInfo } from '../lib/googleDrive'
import type { DataFile, SourceStatus } from '../lib/types'
import { decideAfterConflict } from './conflict'
import { applyOperation, createInitialData, sourceEditConflicts, withEntranceIds, type Operation, type SourceInput } from './operations'
import { AuthError, ConflictError, DataFileError, type Repository } from './repository'
import { parseDataFile } from './validate'

export type LocateResult =
  | { kind: 'one'; file: DriveFileInfo }
  | { kind: 'none' }
  | { kind: 'many'; files: DriveFileInfo[] }

export interface DriveRepository extends Repository {
  /** 印の付いたファイルを探す（4.5）。0件でも自動で作成しない */
  locate(): Promise<LocateResult>
  /** 使うファイルを決める */
  open(fileId: string): void
  /** 本人が確認したあとで、選んだフォルダにファイルを作って使う。直前にもう一度探し、二重作成しない */
  createAndOpen(folderId: string): Promise<LocateResult | null>
}

const MAX_ATTEMPTS = 5
const serialize = (data: DataFile) => JSON.stringify(data, null, 2) + '\n'
const clone = (data: DataFile) => structuredClone(data)
const now = () => new Date().toISOString()

/**
 * onUnauthorized: API が 401 を返したときに呼ぶ。サイレント更新で取り直せたら true（元の操作を1回だけやり直す）。
 * false ならログイン切れとして AuthError を投げる（画面は入力を保持したまま再ログインを促す。4.6）
 */
export function createDriveRepository(api: DriveApi, onUnauthorized: () => Promise<boolean> | boolean): DriveRepository {
  let fileId: string | null = null
  /** 最後に読んだ（または保存した）内容と、その etag。再適用の基準 */
  let base: DataFile | null = null
  let etag: string | null = null
  let queue: Promise<unknown> = Promise.resolve()

  /** 1つずつ直列に処理する（4.3） */
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(() => guard(task))
    queue = next.catch(() => undefined)
    return next
  }

  /** 401 はまずサイレント更新を1回試し、取り直せたら元の操作をやり直す。駄目ならログイン切れとして画面に伝える（4.6） */
  async function guard<T>(task: () => Promise<T>, retried = false): Promise<T> {
    try {
      return await task()
    } catch (e) {
      if (e instanceof DriveHttpError && e.status === 401) {
        // 1つの操作でやり直すのは1回だけ（取り直した直後にまた 401 なら、それ以上は試さない）
        if (!retried && (await onUnauthorized())) return guard(task, true)
        throw new AuthError()
      }
      if (e instanceof DriveHttpError && e.status === 404) {
        throw new DataFileError(['データファイルが見つかりません（削除された、またはアクセスできません）。再読み込みしてください'])
      }
      throw e
    }
  }

  function requireFile(): string {
    if (!fileId) throw new Error('データファイルが選ばれていません')
    return fileId
  }

  /**
   * 最新の中身と、それに対応する etag を読む。前後の etag が一致したときだけ採用する。
   * 古い形式（v1）なら変換した中身を返し、migrated を立てる（保存して確定させるのは呼び出し側。4.1）
   */
  async function readLatest(): Promise<{ data: DataFile; etag: string; migrated: boolean }> {
    const id = requireFile()
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      const before = await api.getEtag(id)
      if (before.trashed) throw new DataFileError(['データファイルがゴミ箱に入っています。Drive で元に戻してから再読み込みしてください'])
      const text = await api.getContent(id)
      const after = await api.getEtag(id)
      if (before.etag !== after.etag) continue // 読んでいる間に別の端末が保存した。読み直す
      const result = parseDataFile(text)
      if (!result.ok) throw new DataFileError(result.messages)
      return { data: result.data, etag: after.etag, migrated: result.migrated }
    }
    throw new Error('ほかの端末の保存が続いているため読み込めませんでした。少し待って再試行してください')
  }

  /**
   * 最新を読み直して基準にする。v1 のファイルなら v2 へ変換して保存する（4.1）。
   * 変換の保存も If-Match 付き。412 なら読み直し、最新がすでに v2 なら変換し直さずそれを使う（冪等）
   */
  async function refresh(): Promise<DataFile> {
    base = null
    etag = null
    const id = requireFile()
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const latest = await readLatest()
      if (latest.migrated) {
        const converted: DataFile = { ...latest.data, updatedAt: now() }
        try {
          etag = await api.updateContentIfMatch(id, serialize(converted), latest.etag)
          base = converted
          return base
        } catch (e) {
          if (e instanceof DriveHttpError && e.status === 412) continue
          throw e
        }
      }
      base = latest.data
      etag = latest.etag
      return base
    }
    throw new Error('ほかの端末の保存と何度も重なったため、データの形式を更新できませんでした。少し待って再試行してください')
  }

  /** 1操作を保存する。force は「自分の変更を残す」を選んだあと */
  function run(op: Operation, force = false): Promise<DataFile> {
    return enqueue(async () => {
      const id = requireFile()
      if (!base || !etag) await refresh()
      // ソースの編集: フォームを開いたあとに、手元の基準（base）がすでに相手の変更を含んでいることがある（画面に戻ったときの読み直しなど）。
      // その場合も、本人が変えた項目を相手も変えていたら黙って上書きせず、どちらを残すか選ばせる（急ぎ4点 2）
      if (!force && sourceEditConflicts(base!, op)) {
        const latestData = base!
        throw new ConflictError(
          'ほかの端末で、同じ項目が先に変更されていました。どちらの変更を残しますか？',
          () => run(op, true),
          async () => clone(latestData),
        )
      }
      let next = applyOperation(base!, op, now()) // 入力の不備はここで止まり、保存しない

      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        try {
          etag = await api.updateContentIfMatch(id, serialize(next), etag!)
          base = next
          return clone(next)
        } catch (e) {
          if (!(e instanceof DriveHttpError && e.status === 412)) throw e
        }
        // 競合を検知した: 最新を読み直して判断する（4.3）
        const previous = base!
        const latest = await readLatest()
        base = latest.data
        etag = latest.etag
        const decision = decideAfterConflict(previous, latest.data, op, now())
        if (decision.kind === 'alreadyDone') return clone(base)
        if (decision.kind === 'reapply') {
          next = decision.data
          continue
        }
        if (force && decision.overwrite) {
          next = decision.overwrite
          continue
        }
        const latestData = base
        throw new ConflictError(
          decision.message,
          decision.overwrite ? () => run(op, true) : null,
          async () => clone(latestData),
        )
      }
      throw new Error('ほかの端末の保存と何度も重なったため、保存できませんでした。もう一度お試しください')
    })
  }

  const newId = () => crypto.randomUUID()

  return {
    locate: () =>
      enqueue(async () => {
        const files = await api.findMainFiles()
        if (files.length === 0) return { kind: 'none' }
        if (files.length === 1) return { kind: 'one', file: files[0] }
        return { kind: 'many', files }
      }),

    open(id) {
      fileId = id
      base = null
      etag = null
    },

    createAndOpen: (folderId) =>
      enqueue(async () => {
        // 確認の間に別の端末が作っていないか、もう一度探す（二重作成しない）
        const files = await api.findMainFiles()
        if (files.length === 1) return { kind: 'one', file: files[0] } as const
        if (files.length > 1) return { kind: 'many', files } as const
        const initial = createInitialData(now(), newId)
        fileId = await api.createMainFile(folderId, serialize(initial))
        base = null
        etag = null
        return null
      }),

    loadAll: () => enqueue(async () => clone(await refresh())),

    addTheme: (name, color) => run({ type: 'addTheme', id: newId(), name, color }),
    renameTheme: (id, name) => run({ type: 'renameTheme', id, name }),
    setThemeColor: (id, color) => run({ type: 'setThemeColor', id, color }),
    deleteTheme: (id) => run({ type: 'deleteTheme', id }),
    addTopic: (themeId, name) => run({ type: 'addTopic', id: newId(), themeId, name }),
    renameTopic: (id, themeId, name) => run({ type: 'renameTopic', id, themeId, name }),
    deleteTopic: (id) => run({ type: 'deleteTopic', id }),
    setFavorite: (target, id, favorite) => run({ type: 'setFavorite', target, id, favorite }),
    // 新しい窓口の id は操作を作るときに付ける（競合で当て直しても同じ id になるように。v25）
    addSource: (input: SourceInput) => run({ type: 'addSource', id: newId(), input: withEntranceIds(input, newId) }),
    // before（フォームを開いた時点の値）があれば、変えた項目だけを最新に当てる（急ぎ4点 2）
    updateSource: (id, input, before) => run({ type: 'updateSource', id, input: withEntranceIds(input, newId), before }),
    deleteSource: (id) => run({ type: 'deleteSource', id }),
    setSourceStatus: (id, status: SourceStatus) => run({ type: 'setSourceStatus', id, status }),
    restoreDeleted: (snapshot) => run({ type: 'restoreDeleted', snapshot }),
    replaceAll: (data) => run({ type: 'replaceAll', data }),
    addLinks: (links, options) => run({ type: 'addLinks', links, undo: options?.undo }),
    removeLinks: (links) => run({ type: 'removeLinks', links }),
  }
}
