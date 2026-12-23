import { act, renderHook } from '@testing-library/react'
import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBoardDrop } from '@/hooks/canvas/useBoardDrop'
import { COMPONENT_DRAG_TYPE } from '@/lib/components/componentConstants'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'
import { openFiles } from '@/lib/editor/openFiles'
import { useCanvasStore } from '@/lib/store'

vi.mock('@/lib/editor/openFiles', () => ({ openFiles: vi.fn() }))

const FILE = new File(['x'], 'a.png', { type: 'image/png' })
const insertInstance = vi.fn()
const original = useCanvasStore.getState().insertInstance

let isFileOver: () => boolean
let board: Element

// types に入っているものだけを運んでいるドラッグを、画面の (x, y) に起こす
const send = (
  type: 'dragover' | 'dragleave' | 'drop',
  { types = ['Files'], x = 400, y = 300, target = document.body as Element } = {}
) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y })
  const dataTransfer = {
    types,
    files: types.includes('Files') ? [FILE] : [],
    getData: (kind: string) => (types.includes(kind) ? 'component-1' : ''),
    dropEffect: '',
  }
  Object.assign(event, { dataTransfer })
  act(() => void target.dispatchEvent(event))
  return { isPrevented: event.defaultPrevented, effect: dataTransfer.dropEffect }
}

beforeEach(() => {
  vi.mocked(openFiles).mockClear()
  insertInstance.mockClear()
  useCanvasStore.setState({ insertInstance, showShortcutsModal: false, showTokenManager: false })
  const canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  // 左に 200px のパネルがあるとき
  vi.spyOn(canvas.getSelectionElement(), 'getBoundingClientRect').mockReturnValue(
    new DOMRect(200, 0, 800, 600)
  )
  vi.spyOn(canvas, 'getPointer').mockImplementation((e) => {
    const { clientX, clientY } = e as MouseEvent
    return { x: clientX - 200, y: clientY }
  })
  board = canvas.getSelectionElement()
  document.body.append(board)
  const { result } = renderHook(() => useBoardDrop(canvas))
  isFileOver = () => result.current
})
afterEach(() => {
  document.body.replaceChildren()
  useCanvasStore.setState({
    insertInstance: original,
    showShortcutsModal: false,
    showTokenManager: false,
  })
})

describe('ファイルと部品を落とす', () => {
  it('ボードの上なら、浮かせた道具の上でも、その場所に置く', () => {
    const guide = document.body.appendChild(document.createElement('button'))
    expect(send('dragover', { target: guide })).toEqual({ isPrevented: true, effect: 'copy' })
    expect(send('drop', { target: guide }).isPrevented).toBe(true)
    expect(openFiles).toHaveBeenCalledWith([FILE], { x: 200, y: 300 })
    send('drop', { types: [COMPONENT_DRAG_TYPE] })
    expect(insertInstance).toHaveBeenCalledWith('component-1', { x: 200, y: 300 })
  })

  it('パネルや開いているメニューの上なら、場所を決めずに置く', () => {
    send('drop', { x: 100 })
    const menu = document.body.appendChild(document.createElement('div'))
    menu.setAttribute(FLOATING_ATTRIBUTE, '')
    send('drop', { target: menu })
    expect(vi.mocked(openFiles).mock.calls.map(([, at]) => at)).toEqual([undefined, undefined])
  })

  it('画面を覆う表示が出ている間は、置かないが、ブラウザにも開かせない', () => {
    useCanvasStore.setState({ showTokenManager: true })
    expect(send('dragover')).toEqual({ isPrevented: true, effect: 'none' })
    expect(send('drop').isPrevented).toBe(true)
    expect(openFiles).not.toHaveBeenCalled()
    expect(isFileOver()).toBe(false)
  })

  it('レイヤーや文字のドラッグと、ほかが受け取ったものには関わらない', () => {
    expect(send('drop', { types: ['application/x-twb-layer'] }).isPrevented).toBe(false)
    expect(send('drop', { types: ['text/plain'] }).isPrevented).toBe(false)
    const own = document.body.appendChild(document.createElement('div'))
    own.addEventListener('drop', (e) => e.preventDefault())
    send('drop', { target: own })
    expect(openFiles).not.toHaveBeenCalled()
  })

  it('ファイルがボードの上にある間だけ、枠を出す', () => {
    expect(send('dragover', { target: board }).effect).toBe('copy')
    expect(isFileOver()).toBe(true)
    send('dragover', { x: 100 })
    expect(isFileOver()).toBe(false)
    send('dragover')
    send('dragleave')
    expect(isFileOver()).toBe(false)
    send('dragover', { types: [COMPONENT_DRAG_TYPE] })
    expect(isFileOver()).toBe(false)
    send('dragover')
    send('drop')
    expect(isFileOver()).toBe(false)
  })
})
