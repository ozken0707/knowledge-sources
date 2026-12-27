// データファイルの読み込み。読むだけで、書き込み・保存・ログ出力はしない
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { parseDataFile } from '../../src/data/validate'
import type { DataFile } from '../../src/lib/types'

const DATA_FILE_NAME = 'knowledge-sources.json'
const TIMEOUT_MS = 10_000
const RETRY_WAIT_MS = 1_500

export type LoadResult = { ok: true; data: DataFile } | { ok: false; message: string }

const MESSAGES = {
  wrongName: '選んだファイルは KnowledgeSources の本体ではないようです。Googleドライブの knowledge-sources.json を選び直してください。',
  notFound: 'データファイルが見つかりませんでした。移動していないか、Googleドライブが動いているかを確かめてください。',
  notAllowed:
    'データファイルを読む許可がありません。Macの「システム設定」の「プライバシーとセキュリティ」で、Raycastの許可を確かめてください。',
  timeout:
    'データファイルを読み込めませんでした。まだMacにダウンロードされていないようです。ネットの接続と、Googleドライブが動いているかを確かめてください。',
  syntax: 'データファイルを読み込めませんでした。同期の途中かもしれません。少し待って、読み直してください。',
  newerVersion: 'データの形式が新しくなっています。拡張を新しくする必要があります。',
}

/** 本体のファイルか。控え（-auto-日付）や書き出し（-日付）を選んだときに弾く。場所では弾かない */
export function isDataFileName(path: string): boolean {
  return basename(path) === DATA_FILE_NAME
}

type ReadText = (path: string, signal: AbortSignal) => Promise<string>

const readText: ReadText = (path, signal) => readFile(path, { encoding: 'utf8', signal })

class TimeoutError extends Error {}

/** Googleドライブのファイルは、読むときにダウンロードされて止まることがあるので、待つ時間に上限を付ける */
async function readWithTimeout(path: string, read: ReadText, timeoutMs: number): Promise<string> {
  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TimeoutError())
      controller.abort()
    }, timeoutMs)
  })
  try {
    return await Promise.race([read(path, controller.signal), timeout])
  } finally {
    clearTimeout(timer)
  }
}

function readErrorMessage(error: unknown): string {
  if (error instanceof TimeoutError) return MESSAGES.timeout
  const { code, message } = error as NodeJS.ErrnoException
  if (code === 'ENOENT') return MESSAGES.notFound
  if (code === 'EACCES' || code === 'EPERM') return MESSAGES.notAllowed
  return `データファイルを読み込めませんでした。${message ?? String(error)}`
}

export async function loadData(
  path: string,
  { read = readText, timeoutMs = TIMEOUT_MS, retryWaitMs = RETRY_WAIT_MS } = {},
): Promise<LoadResult> {
  if (!isDataFileName(path)) return { ok: false, message: MESSAGES.wrongName }
  try {
    let result = parseDataFile(await readWithTimeout(path, read, timeoutMs))
    if (!result.ok && result.reason === 'syntax') {
      // 空のファイルもここに入る。同期の途中かもしれないので、1回だけ読み直す
      await new Promise((resolve) => setTimeout(resolve, retryWaitMs))
      result = parseDataFile(await readWithTimeout(path, read, timeoutMs))
    }
    if (result.ok) return { ok: true, data: result.data }
    if (result.reason === 'syntax') return { ok: false, message: MESSAGES.syntax }
    if (result.reason === 'newerVersion') return { ok: false, message: MESSAGES.newerVersion }
    return { ok: false, message: `データファイルに問題があります。${result.messages[0]}` }
  } catch (error) {
    return { ok: false, message: readErrorMessage(error) }
  }
}
