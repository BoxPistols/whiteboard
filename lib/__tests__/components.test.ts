import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { recordInstanceResize } from '../components/instanceChanges'
import { useCanvasStore } from '../store'
import { createLayersFor } from '../editor/layerFactory'
import { getSelectedRoots, selectObjects } from '../editor/objectGraph'
import { isAspectLocked } from '../editor/objectProps'
import { getSceneCenter } from '../geometry/absolute'
import { applyResize, captureGeometry, getObjectSize } from '../geometry/resize'
import { createEmptyTokensData } from '../tokens/tokenConstants'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const childrenOf = (o: fabric.Object) => (o as fabric.Group).getObjects()

// jsdom には 2D 描画が無いため、描画だけを無効にする（検証するのは要素とレイヤーの状態）
const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 800, height: 600 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

let canvas: fabric.Canvas

const addShape = (id: string, left: number, fill = '#111111') => {
  const rect = new fabric.Rect({ left, top: 0, width: 100, height: 50, strokeWidth: 0, fill })
  rect.data = { id }
  canvas.add(rect)
  useCanvasStore.setState((s) => ({ layers: [...createLayersFor(rect), ...s.layers] }))
  return rect
}

const registerButton = async () => {
  selectObjects(canvas, [addShape('bg', 0), addShape('badge', 120)])
  await store().createComponentFromSelection()
}

describe('コンポーネント', () => {
  beforeEach(() => {
    // サムネイル生成は描画環境に依存するため固定値にする
    vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    canvas = createCanvas()
    localStorage.clear()
    useCanvasStore.setState({
      fabricCanvas: canvas,
      layers: [],
      components: [],
      componentEdit: null,
      tokensData: createEmptyTokensData(),
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    useCanvasStore.setState({ fabricCanvas: null })
  })

  it('選択した要素を登録すると、その場でインスタンスに置き換わる', async () => {
    await registerButton()
    expect(store().components).toHaveLength(1)
    const [instance] = canvas.getObjects()
    expect(canvas.getObjects()).toHaveLength(1)
    expect(instance.data?.componentId).toBe(store().components[0].id)
    expect([instance.left, instance.width]).toEqual([0, 220])
    expect(store().layers.map((l) => l.type)).toEqual(['INSTANCE'])
  })

  it('元を編集すると全インスタンスに反映され、個別の上書きは残る', async () => {
    await registerButton()
    const { id } = store().components[0]
    await store().insertInstance(id)
    const inserted = canvas.getActiveObject()!
    const badgeNode = childrenOf(inserted)[1].data!.nodeId!
    store().setInstanceOverride(badgeNode, { fill: '#ff0000' })

    selectObjects(canvas, [canvas.getObjects()[0]])
    await store().startComponentEdit()
    expect(store().componentEdit?.componentId).toBe(id)
    canvas
      .getObjects()
      .filter((o) => o.data?.type !== 'instance')
      .forEach((o) => o.set('fill', '#00ff00'))
    await store().finishComponentEdit()

    expect(store().componentEdit).toBeNull()
    const fills = canvas.getObjects().map((o) => childrenOf(o).map((c) => c.fill))
    expect(fills).toContainEqual(['#00ff00', '#00ff00'])
    expect(fills).toContainEqual(['#00ff00', '#ff0000'])
  })

  it('編集をやめると、元の内容に戻る', async () => {
    await registerButton()
    await store().startComponentEdit()
    canvas.getObjects()[0].set('fill', '#00ff00')
    await store().cancelComponentEdit()
    expect(canvas.getObjects()).toHaveLength(1)
    expect(childrenOf(canvas.getObjects()[0])[0].fill).toBe('#111111')
    expect(store().components[0].version).toBe(1)
  })

  it('編集中に描き足しても、ほかの要素との重なり順は変わらない', async () => {
    const back = addShape('back', 0)
    await registerButton()
    const front = addShape('front', 40)
    selectObjects(canvas, [canvas.getObjects()[1]])
    await store().startComponentEdit()
    store().insertObjects([addShape('added', 200)])
    await store().finishComponentEdit()
    const [first, instance, last] = canvas.getObjects()
    expect([first, last]).toEqual([back, front])
    expect(childrenOf(instance)).toHaveLength(3)
  })

  it.each([
    ['大きさだけを変えた', 'resize'],
    ['線や文字も一緒に拡大した', 'scale'],
  ] as const)('グループの中で%s部品は、元を編集しても大きさを保つ', async (_, mode) => {
    await registerButton()
    const { id } = store().components[0]
    selectObjects(canvas, [canvas.getObjects()[0], addShape('other', 300)])
    store().groupSelection()
    const group = canvas.getActiveObject()!
    const origin = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' } as const
    applyResize(captureGeometry(group), 2, 2, mode, origin)
    recordInstanceResize(group, mode === 'scale' ? 2 : undefined)
    const resized = getObjectSize(group)

    await store().insertInstance(id)
    await store().startComponentEdit()
    canvas.getObjects().forEach((o) => o.type === 'rect' && o.set('fill', '#00ff00'))
    await store().finishComponentEdit()

    const updated = canvas.getObjects().find((o) => o.data?.id === group.data?.id)!
    const instance = childrenOf(updated).find((o) => o.data?.componentId === id)!
    expect(childrenOf(instance)[0].fill).toBe('#00ff00')
    expect(getObjectSize(instance)).toEqual({ width: 440, height: 100 })
    expect(getObjectSize(updated)).toEqual(resized)
  })

  it('まとめて選んでいる部品を新しい内容に作り直しても、動かず、選んだままになる', async () => {
    await registerButton()
    await store().insertInstance(store().components[0].id, { x: 600, y: 400 })
    const placesOf = () => canvas.getObjects().map((o) => [o.data?.id, getSceneCenter(o)])
    const before = placesOf()
    selectObjects(canvas, canvas.getObjects())
    useCanvasStore.setState((s) => ({
      components: s.components.map((c) => ({ ...c, version: 2 })),
    }))
    await store().syncCanvasInstances()
    const versions = canvas.getObjects().map((o) => o.data?.componentVersion)
    expect(versions).toEqual([2, 2])
    expect(placesOf()).toEqual(before)
    expect(getSelectedRoots(canvas)).toEqual(canvas.getObjects())
  })

  describe('大きさを変えて置いたもの', () => {
    const addPen = (id: string, left: number) => {
      const pen = new fabric.Path('M 0 0 L 100 50', { left, fill: '', stroke: '#111' })
      pen.set({ strokeWidth: 20, data: { id } })
      canvas.add(pen)
      useCanvasStore.setState((s) => ({ layers: [...createLayersFor(pen), ...s.layers] }))
      return pen
    }
    const registerSketch = async () => {
      selectObjects(canvas, [addShape('bg', 0), addPen('pen', 90)])
      await store().createComponentFromSelection()
      return canvas.getObjects()[0]
    }
    const penOf = (instance: fabric.Object) => childrenOf(instance)[1]

    it('幅や高さは入れた値になり、元の部品を直した後も変わらない', async () => {
      await registerSketch()
      store().setLockAspect(false)
      store().updateObjectProperty('height', 260)
      store().updateObjectProperty('width', 300)
      const size = getObjectSize(canvas.getObjects()[0])
      expect(size.width).toBeCloseTo(300, 1)
      expect(size.height).toBeCloseTo(260, 1)
      useCanvasStore.setState(({ components: [c] }) => ({ components: [{ ...c, version: 2 }] }))
      await store().syncCanvasInstances()
      const rebuilt = canvas.getObjects()[0]
      expect(rebuilt.data?.componentVersion).toBe(2)
      expect(getObjectSize(rebuilt).width).toBeCloseTo(300, 1)
      expect(getObjectSize(rebuilt).height).toBeCloseTo(260, 1)
    })

    it('ペンの線を含む部品は、縦横比を保って大きさが変わる', async () => {
      const instance = await registerSketch()
      expect(isAspectLocked(instance)).toBe(true)
      store().updateObjectProperty('width', 420)
      expect(penOf(instance).scaleX).toBeCloseTo(penOf(instance).scaleY ?? 0)
      expect(penOf(instance).scaleX).toBeGreaterThan(1.5)
    })

    it('「線や文字も一緒に拡大縮小」のときは、幅を入れても線の太さごと変わり、作り直しても残る', async () => {
      const instance = await registerSketch()
      const { width, height } = getObjectSize(instance)
      store().setScaleMode(true)
      store().updateObjectProperty('width', width * 2)
      store().setScaleMode(false)
      expect(getObjectSize(instance).height).toBeCloseTo(height * 2, 1)
      expect(penOf(instance).strokeWidth).toBeCloseTo(40)
      expect(instance.data?.styleScale).toBeCloseTo(2)
      useCanvasStore.setState(({ components: [c] }) => ({ components: [{ ...c, version: 2 }] }))
      await store().syncCanvasInstances()
      const rebuilt = canvas.getObjects()[0]
      expect(getObjectSize(rebuilt).width).toBeCloseTo(width * 2, 1)
      expect(penOf(rebuilt).strokeWidth).toBeCloseTo(40)
    })
  })

  it('切り離したインスタンスは、通常のグループとして中身ごとレイヤーに並ぶ', async () => {
    await registerButton()
    store().detachInstance()
    expect(canvas.getObjects()[0].data?.componentId).toBeUndefined()
    expect(store().layers.map((l) => l.type)).toEqual(['GROUP', 'RECTANGLE', 'RECTANGLE'])
  })

  it('トークンの値を変えると、インスタンスの中身にも反映される', async () => {
    store().addStarterTokens()
    const token = store().tokensData.tokens.find((t) => t.name === 'color/primary')!
    addShape('bg', 0).data!.tokenRefs = { fill: token.id }
    selectObjects(canvas, [canvas.getObjects()[0]])
    await store().createComponentFromSelection()
    store().updateToken(token.id, { values: { light: '#123456', dark: '#123456' } })
    await store().syncCanvasInstances()
    expect(childrenOf(canvas.getObjects()[0])[0].fill).toBe('#123456')
  })
})

describe('グループと複製', () => {
  beforeEach(() => {
    canvas = createCanvas()
    useCanvasStore.setState({ fabricCanvas: canvas, layers: [], componentEdit: null })
  })
  afterEach(() => useCanvasStore.setState({ fabricCanvas: null }))

  it('グループ化して解除しても、位置が変わらない', () => {
    selectObjects(canvas, [addShape('a', 100), addShape('b', 300)])
    store().groupSelection()
    expect(canvas.getObjects()).toHaveLength(1)
    store().ungroupSelection()
    canvas.discardActiveObject()
    const lefts = canvas.getObjects().map((o) => Math.round(o.left ?? 0))
    expect(lefts).toEqual([100, 300])
  })

  it('グループの中の重なり順を変えても、グループの外との重なり順は変わらない', () => {
    const back = addShape('back', 0)
    const [a, b] = [addShape('a', 20), addShape('b', 40)]
    const front = addShape('front', 60)
    selectObjects(canvas, [a, b])
    store().groupSelection()
    const group = canvas.getObjects()[1]
    store().enterGroup(group as fabric.Group)
    selectObjects(canvas, [b])
    store().restackSelection('back')
    expect(canvas.getObjects()).toEqual([back, b, a, front])
    store().exitGroup()
    expect(canvas.getObjects()).toEqual([back, group, front])
    expect(childrenOf(group)).toEqual([b, a])
  })

  it('複数選択の複製は、要素ごとに別IDのまま並ぶ', async () => {
    selectObjects(canvas, [addShape('a', 100), addShape('b', 300)])
    await store().duplicateSelection()
    canvas.discardActiveObject()
    expect(canvas.getObjects().map((o) => o.type)).toEqual(['rect', 'rect', 'rect', 'rect'])
    expect(new Set(canvas.getObjects().map((o) => o.data?.id)).size).toBe(4)
    expect(store().layers).toHaveLength(4)
  })
})
