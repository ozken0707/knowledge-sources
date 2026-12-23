import { expect, it } from 'vitest'
import { OperationError } from '../data/operations'
import { DriveHttpError, NetworkError } from '../lib/googleDrive'
import { errorText } from './errorText'

it.each([
  ['入力の不備など', new OperationError('同じ名前のトピックがあります')],
  ['Drive のエラー（理由に「。」が無い）', new DriveHttpError(500, 'x')],
  ['通信の失敗（理由に「。」がある）', new NetworkError()],
  ['Error 以外', '不明'],
])('%s: 最初の一文は「保存できませんでした。」だけ', (_, e) => {
  const text = errorText(e)
  expect(text.slice(0, text.indexOf('。') + 1)).toBe('保存できませんでした。')
  expect(text).toBe(`保存できませんでした。${e instanceof Error ? e.message : e}`)
})
