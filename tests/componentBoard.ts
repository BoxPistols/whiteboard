import { afterEach, beforeEach, vi } from 'vitest'
import { fabric } from 'fabric'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { isInstance, listEditableNodes } from '@/lib/components/nodePaths'
import { selectObjects } from '@/lib/editor/objectGraph'
import {
  createBoxShape,
  createLinear,
  type BoxTool,
  type DrawStyle,
} from '@/lib/editor/shapeFactory'
import type { SceneBox } from '@/lib/geometry/absolute'
import { LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import { createTextObject } from '@/lib/text/textObject'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'
import { setupCanvasContext } from './canvasContext'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 0, textFill: '', stickyColor: '' },
  theme: 'light',
}

const TEXT_STYLE = { fill: '#000000', fontSize: 20, theme: 'light' } as const

const store = () => useCanvasStore.getState()

export const childrenOf = (obj: fabric.Object | undefined): fabric.Object[] =>
  obj?.type === 'group' ? (obj as fabric.Group).getObjects() : []

// 取り消しとやり直しは、順番を待ってから行われる
const stepHistory = async (step: () => void): Promise<void> => {
  const { historyIndex } = store()
  step()
  await vi.waitFor(() => {
    if (store().historyIndex === historyIndex || store().isUndoRedoAction) {
      throw new Error('履歴が動いていない')
    }
  })
}

// 部品のテストで使う、何も描かないボードと、よく使う手順。
// 使う側のファイルで、保存（lib/storage）を差し替えておく
export const setupComponentBoard = () => {
  const board = {
    canvas: null as unknown as fabric.Canvas,
    // ボードに置き、レイヤーの一覧にも載せる
    add: <T extends fabric.Object>(obj: T, id: string): T => {
      obj.data = { ...obj.data, id }
      store().insertObjects([obj], { select: false })
      return obj
    },
    shape: (id: string, box: SceneBox, tool: BoxTool = 'rectangle') =>
      board.add(createBoxShape(tool, box, STYLE), id),
    arrow: (id: string, from: [number, number], to: [number, number]) =>
      board.add(
        createLinear('arrow', { x: from[0], y: from[1] }, { x: to[0], y: to[1] }, STYLE),
        id
      ),
    // 枠の中に収まっている要素は、その中身になる
    frame: (id: string, box: SceneBox): fabric.Object => {
      const frame = createBoxShape('frame', box, STYLE)
      frame.data = { ...frame.data, id }
      store().addFrame(frame)
      return frame
    },
    text: (id: string, text: string, left: number, top: number) =>
      board.add(createTextObject({ x: left, y: top }, TEXT_STYLE, { text }), id),
    find: (id: string): fabric.Object => {
      const found = board.canvas.getObjects().find((o) => o.data?.id === id)
      if (!found) throw new Error(`ボードに無い: ${id}`)
      return found
    },
    select: (...ids: string[]) => selectObjects(board.canvas, ids.map(board.find)),
    active: (): fabric.Object => board.canvas.getActiveObject()!,
    instances: () => board.canvas.getObjects().filter(isInstance),
    // 選んだ要素から部品を作り、その定義を返す
    create: async (...ids: string[]): Promise<ComponentDefinition> => {
      board.select(...ids)
      await store().createComponentFromSelection()
      return store().components[store().components.length - 1]
    },
    definition: (id: string): ComponentDefinition => store().components.find((c) => c.id === id)!,
    undo: () => stepHistory(store().undo),
    redo: () => stepHistory(store().redo),
    // 部品の中で index 番目の要素を、上書きに使うキーで表す
    key: (definition: ComponentDefinition, index = 0): string =>
      listEditableNodes(definition.node)[index].key,
  }
  setupCanvasContext()
  beforeEach(() => {
    vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    const canvas = new fabric.Canvas(null, { width: 1200, height: 900 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    board.canvas = canvas
    localStorage.clear()
    useCanvasStore.setState({
      fabricCanvas: canvas,
      theme: 'light',
      canvasBackground: LIGHT_CANVAS_BG,
      layers: [],
      components: [],
      componentEdit: null,
      openGroupIds: [],
      selectedLayerIds: [],
      history: [],
      historyIndex: -1,
      tokensData: createEmptyTokensData(),
    })
  })
  afterEach(() => useCanvasStore.setState({ fabricCanvas: null, componentEdit: null }))
  return board
}
