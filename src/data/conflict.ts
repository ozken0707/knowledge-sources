// 競合を検知した（保存が 412 になった）あとの判断（仕様書 4.3）。I/O を持たない純粋関数。
import type { DataFile } from '../lib/types'
import { applyOperation, isAlreadyDeleted, OperationError, sourceEditConflicts, touchedElements, type Operation } from './operations'

export type ConflictDecision =
  /** 相手は別の要素を変えただけ。最新に自分の1操作を当てたもの（これを保存し直す） */
  | { kind: 'reapply'; data: DataFile }
  /** 削除しようとした要素を相手が先に削除していた。保存し直す必要はない */
  | { kind: 'alreadyDone' }
  /**
   * 相手が同じ要素を変更・削除していた。本人に選ばせる。
   * overwrite は「自分の変更を残す」を選んだときに保存するデータ。参照先が無く当てられないときは null
   */
  | { kind: 'ask'; reason: 'changed' | 'missing'; message: string; overwrite: DataFile | null }

export function decideAfterConflict(base: DataFile, latest: DataFile, op: Operation, now: string): ConflictDecision {
  if (isAlreadyDeleted(latest, op) && !isAlreadyDeleted(base, op)) return { kind: 'alreadyDone' }

  const tryApply = (): DataFile | OperationError => {
    try {
      return applyOperation(latest, op, now)
    } catch (e) {
      if (e instanceof OperationError) return e
      throw e
    }
  }

  const applied = tryApply()
  if (applied instanceof OperationError) {
    // 入力の不備・名前の重複は、ふつうのフォームのエラーとして返す
    if (applied.kind === 'invalid') throw applied
    // 参照先が消えていた: 参照切れは書き込まない
    return {
      kind: 'ask',
      reason: 'missing',
      message: `ほかの端末での変更と重なりました。${applied.message}`,
      overwrite: null,
    }
  }

  // ソースの編集でフォームを開いた時点の値があるときは、本人が変えた項目を相手も変えていたときだけ選ばせる（急ぎ4点 2）。
  // それ以外の項目の相手の変更は、applyOperation が残したまま当てている
  const sameElementChanged =
    op.type === 'updateSource' && op.before ? sourceEditConflicts(latest, op) : touchedElements(base, op) !== touchedElements(latest, op)
  if (sameElementChanged) {
    return {
      kind: 'ask',
      reason: 'changed',
      message: 'ほかの端末で、同じ項目が先に変更されていました。どちらの変更を残しますか？',
      overwrite: applied,
    }
  }
  return { kind: 'reapply', data: applied }
}
