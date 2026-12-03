import { OperationError } from '../data/operations'

/** 保存エラーをフォームに出す文に変える */
export function errorText(e: unknown): string {
  if (e instanceof OperationError) return e.message
  return `保存に失敗しました。もう一度お試しください。（${e instanceof Error ? e.message : String(e)}）`
}
