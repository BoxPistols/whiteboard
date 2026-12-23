import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useSaveShortcut } from '@/hooks/useSaveShortcut'
import { useShortcutRecorder } from '@/hooks/useShortcutRecorder'
import { DEFAULT_SHORTCUTS } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

const SAVE_KEY = { key: 's', code: 'KeyS', ctrlKey: true }

const store = () => useCanvasStore.getState()
const press = (target: EventTarget, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => void target.dispatchEvent(event))
  return event
}
const createInput = () => document.body.appendChild(document.createElement('input'))

setupCanvasContext()

describe('保存のキー', () => {
  const saveNow = vi.fn().mockResolvedValue(undefined)

  beforeEach(() => {
    saveNow.mockClear()
    const canvas = new fabric.Canvas(document.createElement('canvas'))
    useCanvasStore.setState({ fabricCanvas: canvas, shortcuts: DEFAULT_SHORTCUTS, saveNow })
    renderHook(() => useSaveShortcut())
  })
  afterEach(() => {
    document.body.replaceChildren()
    useCanvasStore.setState({ fabricCanvas: null, shortcuts: DEFAULT_SHORTCUTS })
  })

  it('文字を打っている途中でも保存し、ブラウザには渡さない', () => {
    expect(press(createInput(), SAVE_KEY).defaultPrevented).toBe(true)
    expect(saveNow).toHaveBeenCalledTimes(1)
  })

  it('押し続けても、保存は1回だけ', () => {
    press(document.body, SAVE_KEY)
    expect(press(document.body, { ...SAVE_KEY, repeat: true }).defaultPrevented).toBe(true)
    expect(saveNow).toHaveBeenCalledTimes(1)
  })

  it('⌘ を使わないキーに変えてあるときは、文字の入力を妨げない', () => {
    store().updateShortcut('edit-save', 'j', {})
    expect(press(createInput(), { key: 'j', code: 'KeyJ' }).defaultPrevented).toBe(false)
    expect(saveNow).not.toHaveBeenCalled()
  })

  it('ほかの操作のキーを変えている間は、新しいキーとして受け取られ、保存しない', () => {
    const { result } = renderHook(() => useShortcutRecorder())
    const button = document.body.appendChild(document.createElement('button'))
    act(() => result.current.start('tool-rectangle', button))
    press(button, SAVE_KEY)
    expect(result.current.waiting?.usedBy).toBe('保存')
    expect(saveNow).not.toHaveBeenCalled()
  })
})
