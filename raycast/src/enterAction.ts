// Enter を押したときの動き。判定と許可リストはアプリの destinationAction に任せ、ここでは増やさない
import { destinationAction } from '../../src/lib/destination'

export type EnterAction = { kind: 'open'; target: string } | { kind: 'openPath'; path: string } | { kind: 'copy'; text: string }

export function enterAction(destination: string): EnterAction {
  const action = destinationAction(destination, true)
  switch (action.kind) {
    case 'url':
    case 'app':
      return { kind: 'open', target: action.href }
    case 'macPath':
      // アプリはショートカット経由で開くが、拡張からはパスを直接開ける
      return { kind: 'openPath', path: destination.trim() }
    case 'copy':
      return { kind: 'copy', text: destination }
  }
}
