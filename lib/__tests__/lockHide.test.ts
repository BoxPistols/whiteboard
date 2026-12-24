import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { canRunCommand, runCommand } from '../commands/commands'
import { createLayersFor } from '../editor/layerFactory'
import { selectLayers } from '../editor/layerSelection'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const isVisible = (id: string) => store().layers.find((l) => l.id === id)?.visible
const isLocked = (id: string) => store().layers.find((l) => l.id === id)?.locked
const selected = () => canvas.getActiveObjects().map((o) => o.data?.id)

let canvas: fabric.Canvas

describe('ロックと隠すは、同じ操作のくり返しで戻せる', () => {
  beforeEach(() => {
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    const objects = ['a', 'b', 'c'].map(
      (id, i) => new fabric.Rect({ left: i * 100, width: 50, height: 50, data: { id } })
    )
    canvas.add(...objects)
    useCanvasStore.setState({
      fabricCanvas: canvas,
      layers: [...objects].reverse().flatMap((o) => createLayersFor(o)),
      selectedLayerIds: [],
      openGroupIds: [],
      notice: null,
    })
    // ボードの選択を一覧へ伝える処理は、画面の側にある
    canvas.on('selection:cleared', () => store().setSelectedLayerIds([]))
  })
  afterEach(() => {
    canvas.dispose()
  })

  it('選んだものを隠し、もう一度行うと表示して選び直す', () => {
    selectLayers(['a', 'b'])
    runCommand('hide')
    expect([isVisible('a'), isVisible('b'), isVisible('c')]).toEqual([false, false, true])
    expect(selected()).toEqual([])
    expect(store().notice?.text).toBe('隠しました')

    runCommand('hide')
    expect([isVisible('a'), isVisible('b')]).toEqual([true, true])
    expect(selected().sort()).toEqual(['a', 'b'])
    expect(canRunCommand('hide')).toBe(true)
  })

  it('ロックも、同じように外せる', () => {
    selectLayers(['a'])
    runCommand('lock')
    expect(isLocked('a')).toBe(true)
    runCommand('lock')
    expect(isLocked('a')).toBe(false)
    expect(selected()).toEqual(['a'])
  })

  it('別のものを選んだ後は、そちらに効く', () => {
    selectLayers(['a'])
    runCommand('hide')
    selectLayers(['b'])
    runCommand('hide')
    expect([isVisible('a'), isVisible('b')]).toEqual([false, false])
    // 戻すのは、直前に隠したものだけ
    runCommand('hide')
    expect([isVisible('a'), isVisible('b')]).toEqual([false, true])
  })

  it('一部だけ隠れているときは、残りも隠してそろえる', () => {
    store().setLayersVisible(['a'], false)
    store().setSelectedLayerIds(['a', 'b'])
    runCommand('hide')
    expect([isVisible('a'), isVisible('b')]).toEqual([false, false])
  })

  it('何も選んでおらず、直前に隠したものも無ければ使えない', () => {
    expect(canRunCommand('hide')).toBe(false)
    selectLayers(['a'])
    runCommand('hide')
    store().removeLayers(['a'])
    expect(canRunCommand('hide')).toBe(false)
  })

  it('知らせのボタンからも戻せる。すでに表示し直したものには何もしない', () => {
    selectLayers(['a'])
    runCommand('hide')
    store().runNoticeAction()
    expect(isVisible('a')).toBe(true)
    expect(selected()).toEqual(['a'])

    runCommand('hide')
    store().setLayersVisible(['a'], true)
    selectLayers(['b'])
    store().runNoticeAction()
    expect(selected()).toEqual(['b'])
  })
})
