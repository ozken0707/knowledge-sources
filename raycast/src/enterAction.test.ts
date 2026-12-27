import { expect, it } from 'vitest'
import { enterAction } from './enterAction'

it.each(['javascript:alert(1)', 'javascript://example.com/%0aalert(1)', 'file:///example.txt', 'vscode://file/example', '架空の棚 2段目'])(
  '%s は開かずにコピーになる',
  (destination) => {
    expect(enterAction(destination)).toEqual({ kind: 'copy', text: destination })
  },
)

it.each(['https://example.com/', 'http://example.com/', 'obsidian://open?vault=example', 'notion://example', 'shortcuts://run-shortcut?name=example'])(
  '%s はそのまま開く',
  (destination) => {
    expect(enterAction(destination)).toEqual({ kind: 'open', target: destination })
  },
)

it('Mac のパスは、前後の空白を除いて直接開く', () => {
  expect(enterAction(' /example/資料 1.pdf ')).toEqual({ kind: 'openPath', path: '/example/資料 1.pdf' })
})
