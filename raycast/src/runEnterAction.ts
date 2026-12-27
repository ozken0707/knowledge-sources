import { stat } from 'node:fs/promises'
import { Clipboard, closeMainWindow, open, PopToRootType, showHUD, showToast, Toast } from '@raycast/api'
import type { EnterAction } from './enterAction'

// 閉じるときに最初の画面へ戻す。次に開いたとき、前に読んだデータが残らず読み直しになる
const popToRootType = PopToRootType.Immediate

async function assertExists(path: string): Promise<void> {
  try {
    await stat(path)
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    if (code === 'ENOENT' || code === 'ENOTDIR') throw new Error('ファイルが見つかりませんでした', { cause: error })
    throw error
  }
}

export async function runEnterAction(action: EnterAction): Promise<void> {
  try {
    if (action.kind === 'copy') {
      await Clipboard.copy(action.text)
      await showHUD(`コピーしました: ${action.text}`, { popToRootType })
      return
    }
    if (action.kind === 'openPath') {
      await assertExists(action.path)
      await open(action.path)
    } else {
      await open(action.target)
    }
    await closeMainWindow({ popToRootType })
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: action.kind === 'copy' ? 'コピーできませんでした。' : '開けませんでした。',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
