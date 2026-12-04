import { OperationError } from '../data/operations'

/** 保存の失敗をフォームに出す文に変える。「保存できませんでした」と理由を短く（仕様書 v8 5.3） */
export function errorText(e: unknown): string {
  if (e instanceof OperationError) return `保存できませんでした。${e.message}`
  return `保存できませんでした（${e instanceof Error ? e.message : String(e)}）`
}
