import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCommand } from '@/lib/commands/commands'
import { DEFAULT_SHORTCUTS } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import NumberInput from '../NumberInput'
import TextInput from '../TextInput'

vi.mock('@/lib/commands/commands', () => ({ runCommand: vi.fn() }))

const UNDO = { key: 'z', code: 'KeyZ', ctrlKey: true }
const REDO = { ...UNDO, shiftKey: true }

const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: '欄' })
const type = (value: string) => fireEvent.change(input(), { target: { value } })
// ブラウザに渡さず、ここで受け取ったら true
const press = (init: KeyboardEventInit) => !fireEvent.keyDown(input(), init)

beforeEach(() => vi.mocked(runCommand).mockClear())
afterEach(() => useCanvasStore.setState({ shortcuts: DEFAULT_SHORTCUTS, showTokenManager: false }))

describe.each([
  ['数値', '100', <NumberInput key="number" label="欄" value={100} onChange={vi.fn()} />],
  ['文字', '四角', <TextInput key="text" label="欄" value="四角" onCommit={vi.fn()} />],
])('%sの欄での取り消し', (_name, original, field) => {
  beforeEach(() => void render(field))

  it.each([
    ['取り消し', UNDO, 'undo'],
    ['やり直し', REDO, 'redo'],
  ])('打ちかけが無ければ、%sはボードに効く', (_label, key, command) => {
    expect(press(key)).toBe(true)
    expect(vi.mocked(runCommand).mock.calls).toEqual([[command]])
  })

  it('打ちかけがあるときは、打った文字だけを取り消し、やり直す', () => {
    type('240')
    expect(press(UNDO)).toBe(false)
    expect(press(REDO)).toBe(false)
    expect(runCommand).not.toHaveBeenCalled()
  })

  it('打った文字をすべて取り消したら、次の1回からボードに効く', () => {
    type('240')
    type(original)
    expect(press({ ...UNDO, repeat: true })).toBe(false)
    expect(runCommand).not.toHaveBeenCalled()
    expect(press(UNDO)).toBe(true)
    expect(runCommand).toHaveBeenCalledWith('undo')
  })

  it('打った文字をすべて取り消した後のやり直しは、打った文字に効く', () => {
    type('240')
    type(original)
    expect(press(REDO)).toBe(false)
    expect(runCommand).not.toHaveBeenCalled()
  })

  it('⌘ を使わないキーに変えてあるときは、文字の入力を妨げない', () => {
    useCanvasStore.getState().updateShortcut('edit-undo', 'u', {})
    expect(press({ key: 'u', code: 'KeyU' })).toBe(false)
    expect(runCommand).not.toHaveBeenCalled()
  })

  it('画面を覆う表示の中では、背後のボードを変えない', () => {
    useCanvasStore.setState({ showTokenManager: true })
    expect(press(UNDO)).toBe(false)
    expect(runCommand).not.toHaveBeenCalled()
  })
})
