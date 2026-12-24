import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import type { ComponentDefinition } from '../components/componentTypes'
import { COMPONENT_EDIT_STORAGE_KEY } from '../components/componentConstants'
import { isInstance, listEditableNodes } from '../components/nodePaths'
import { createLayersFor } from '../editor/layerFactory'
import { enliven, selectObjects } from '../editor/objectGraph'
import { getObjectSize } from '../geometry/resize'
import { useCanvasStore } from '../store'
import { createEmptyTokensData } from '../tokens/tokenConstants'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const BASE = '#111111'
const RED = '#ff0000'
const GREEN = '#00ff00'
const BLUE = '#0000ff'

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 800, height: 600 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const addShape = (id: string, left: number) => {
  const rect = new fabric.Rect({
    left,
    top: 0,
    width: 100,
    height: 50,
    strokeWidth: 0,
    fill: BASE,
  })
  rect.data = { id }
  canvas.add(rect)
  useCanvasStore.setState((s) => ({ layers: [...createLayersFor(rect), ...s.layers] }))
  return rect
}

// 四角2つの部品を作り、その場に置かれたものを選んだ状態にする
const createButton = async (): Promise<ComponentDefinition> => {
  selectObjects(canvas, [addShape('bg', 0), addShape('badge', 120)])
  await store().createComponentFromSelection()
  return store().components[store().components.length - 1]
}

const definitionOf = (id: string) => store().components.find((c) => c.id === id)!
const instances = () => canvas.getObjects().filter(isInstance)
const select = (obj: fabric.Object) => selectObjects(canvas, [obj])

// 入れ子の中まで含めた、図形の塗り
const fillsOf = (obj: fabric.Object): unknown[] =>
  obj.type === 'group' ? (obj as fabric.Group).getObjects().flatMap(fillsOf) : [obj.fill]

// 編集のために広げた要素（インスタンスになっていないもの）を塗り替える
const paintEditing = (fill: string) =>
  canvas
    .getObjects()
    .filter((o) => o.type === 'rect')
    .forEach((o) => o.set({ fill }))

const editSelected = async (fill: string, options?: { isNewVariant?: boolean }) => {
  await store().startComponentEdit(undefined, options)
  paintEditing(fill)
  await store().finishComponentEdit()
}

setupCanvasContext()
beforeEach(() => {
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  canvas = createCanvas()
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    tokensData: createEmptyTokensData(),
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null, componentEdit: null })
})

describe('バリアント', () => {
  it('バリアントを追加すると、編集していたものだけが新しい見た目になり、ほかは標準のまま', async () => {
    const { id } = await createButton()
    await store().insertInstance(id)
    const edited = canvas.getActiveObject()!.data!.id
    await editSelected(RED, { isNewVariant: true })

    const [variant] = definitionOf(id).variants!
    expect(variant.name).toBe('バリアント 2')
    const looks = instances().map((o) => [o.data?.id === edited, o.data?.variantId, fillsOf(o)])
    expect(looks).toContainEqual([true, variant.id, [RED, RED]])
    expect(looks).toContainEqual([false, undefined, [BASE, BASE]])
  })

  it('追加をやめると、バリアントは残らず、標準の見た目に戻る', async () => {
    const { id } = await createButton()
    await store().startComponentEdit(undefined, { isNewVariant: true })
    paintEditing(RED)
    await store().cancelComponentEdit()
    expect(definitionOf(id).variants).toBeUndefined()
    expect(instances().map(fillsOf)).toEqual([[BASE, BASE]])
  })

  it('見た目を切り替えても、位置と、個別に変えた色は残る', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    const [variant] = definitionOf(id).variants!
    await store().insertInstance(id, { x: 300, y: 400 })
    const inserted = canvas.getActiveObject()!
    const [bg] = listEditableNodes(definitionOf(id).node)
    store().setInstanceOverride(bg.key, { fill: BLUE })
    const { left, top } = inserted

    await store().setInstanceVariant(variant.id)
    const switched = canvas.getActiveObject()!
    expect(fillsOf(switched)).toEqual([BLUE, RED])
    expect([switched.left, switched.top]).toEqual([left, top])

    await store().setInstanceVariant(undefined)
    expect(fillsOf(canvas.getActiveObject()!)).toEqual([BLUE, BASE])
  })

  it('バリアントを編集しても、標準の見た目は変わらない', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    await store().insertInstance(id)
    select(instances().find((o) => o.data?.variantId)!)
    await editSelected(GREEN)
    expect(definitionOf(id).variants).toHaveLength(1)
    expect(instances().map(fillsOf)).toContainEqual([GREEN, GREEN])
    expect(instances().map(fillsOf)).toContainEqual([BASE, BASE])
  })

  it('標準を編集しても、バリアントの見た目は変わらない', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    await store().insertInstance(id)
    await editSelected(GREEN)
    expect(instances().map(fillsOf)).toContainEqual([RED, RED])
    expect(instances().map(fillsOf)).toContainEqual([GREEN, GREEN])
  })

  it('バリアントを選んで部品を置くと、その見た目で置かれる', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    const [variant] = definitionOf(id).variants!
    await store().insertInstance(id, undefined, variant.id)
    expect(fillsOf(canvas.getActiveObject()!)).toEqual([RED, RED])
  })

  it('名前を変えると、そのバリアントだけが変わる', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    await editSelected(GREEN, { isNewVariant: true })
    const [first] = definitionOf(id).variants!
    store().renameVariant(id, first.id, '選択中')
    expect(definitionOf(id).variants!.map((v) => v.name)).toEqual(['選択中', 'バリアント 3'])
    expect(definitionOf(id).name).toBe('部品 1')
  })

  it('途中のものを消してから足しても、名前は重ならない', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    await editSelected(GREEN, { isNewVariant: true })
    await store().removeVariant(id, definitionOf(id).variants![0].id)
    await editSelected(BLUE, { isNewVariant: true })
    const names = definitionOf(id).variants!.map((v) => v.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('使用中のバリアントを消すと、それを使っていたものは標準の見た目に戻る', async () => {
    const { id } = await createButton()
    await editSelected(RED, { isNewVariant: true })
    await store().removeVariant(id, definitionOf(id).variants![0].id)
    expect(definitionOf(id).variants).toEqual([])
    expect(instances().map((o) => [o.data?.variantId, fillsOf(o)])).toEqual([
      [undefined, [BASE, BASE]],
    ])
  })
})

describe('部品の編集', () => {
  it('一覧から編集すると、置いてあるものには反映され、編集に使った写しは残らない', async () => {
    const { id } = await createButton()
    canvas.discardActiveObject()
    await store().startComponentEdit(id)
    paintEditing(GREEN)
    await store().finishComponentEdit()
    expect(canvas.getObjects().map(fillsOf)).toEqual([[GREEN, GREEN]])
    expect(store().layers.map((l) => l.type)).toEqual(['INSTANCE'])
  })

  it('大きさを変えたものは、部品を編集しても、変えた大きさのまま新しい見た目になる', async () => {
    const { id } = await createButton()
    const { id: first } = canvas.getActiveObject()!.data!
    store().updateObjectProperty('width', 440)
    await store().insertInstance(id)
    await editSelected(GREEN)
    const resized = instances().find((o) => o.data?.id === first)!
    expect(getObjectSize(resized).width).toBeCloseTo(440)
    expect(fillsOf(resized)).toEqual([GREEN, GREEN])
  })

  it('個別に変えた色は、まとめて元に戻せる', async () => {
    const { node } = await createButton()
    const [bg] = listEditableNodes(node)
    store().setInstanceOverride(bg.key, { fill: BLUE })
    await store().resetInstance()
    expect(fillsOf(canvas.getActiveObject()!)).toEqual([BASE, BASE])
    expect(canvas.getActiveObject()?.data?.overrides).toBeUndefined()
  })

  it('中身をすべて消して完了すると、部品は元のまま残る', async () => {
    const { id } = await createButton()
    await store().startComponentEdit()
    store().removeLayers(store().layers.map((l) => l.id))
    await store().finishComponentEdit()
    expect(definitionOf(id).version).toBe(1)
    expect(instances().map(fillsOf)).toEqual([[BASE, BASE]])
  })

  it('何も変えずに完了すると、部品の版は上がらない', async () => {
    const { id } = await createButton()
    await store().startComponentEdit()
    await store().finishComponentEdit()
    expect(definitionOf(id).version).toBe(1)
    expect(store().componentEdit).toBeNull()
    expect(instances().map(fillsOf)).toEqual([[BASE, BASE]])
  })

  it('何も変えずに完了しても、足したバリアントは残る', async () => {
    const { id } = await createButton()
    await store().startComponentEdit(undefined, { isNewVariant: true })
    await store().finishComponentEdit()
    expect(definitionOf(id).variants).toHaveLength(1)
  })

  it('完了を待つ間にボードが読み直されたら編集を続け、もう一度押すと終わる', async () => {
    await createButton()
    addShape('other', 400)
    select(instances()[0])
    await store().startComponentEdit()
    const finishing = store().finishComponentEdit()
    // 別のタブの変更を取り込むと、同じ ID の別の要素に替わる
    const objects = canvas.getObjects().map((o) => o.toObject(['data']))
    const copies = await enliven(objects)
    canvas.clear()
    canvas.add(...copies)
    await finishing
    expect(store().componentEdit).not.toBeNull()
    expect(instances()).toHaveLength(0)
    await store().finishComponentEdit()
    expect(store().componentEdit).toBeNull()
    expect(canvas.getObjects().map((o) => o.data?.type ?? o.data?.id)).toEqual([
      'instance',
      'other',
    ])
  })

  it('編集の途中で再読み込みしても、続きから再開できる', async () => {
    await createButton()
    await store().startComponentEdit()
    const session = store().componentEdit
    useCanvasStore.setState({ componentEdit: null })
    store().restoreComponentEdit()
    expect(store().componentEdit).toEqual(session)
  })

  it('別のページを開いているときは、編集を再開しない', async () => {
    await createButton()
    await store().startComponentEdit()
    const saved = localStorage.getItem(COMPONENT_EDIT_STORAGE_KEY)
    localStorage.setItem(
      COMPONENT_EDIT_STORAGE_KEY,
      JSON.stringify({ ...JSON.parse(saved!), pageId: 'other-page' })
    )
    useCanvasStore.setState({ componentEdit: null })
    store().restoreComponentEdit()
    expect(store().componentEdit).toBeNull()
  })
})

describe('入れ子の部品', () => {
  // 部品 inner を1つ含む部品 outer を作る。どちらもボードに1つずつ置かれた状態にする
  const nest = async (innerId: string): Promise<ComponentDefinition> => {
    await store().insertInstance(innerId)
    const nested = canvas.getActiveObject()!
    const frame = addShape(`around-${innerId}`, 400)
    selectObjects(canvas, [nested, frame])
    await store().createComponentFromSelection()
    return store().components[store().components.length - 1]
  }
  const instanceOf = (componentId: string) =>
    instances().find((o) => o.data?.componentId === componentId)!

  it('中の部品を編集すると、外側の部品を置いたものまで変わる', async () => {
    const inner = await createButton()
    const outer = await nest(inner.id)
    select(instanceOf(inner.id))
    await editSelected(GREEN)
    expect(fillsOf(instanceOf(outer.id))).toEqual([GREEN, GREEN, BASE])
  })

  it('3段の入れ子でも、いちばん外側まで伝わる', async () => {
    const inner = await createButton()
    const middle = await nest(inner.id)
    const outer = await nest(middle.id)
    select(instanceOf(inner.id))
    await editSelected(GREEN)
    expect(fillsOf(instanceOf(outer.id))).toEqual([GREEN, GREEN, BASE, BASE])
  })

  it('外側で変えた中の部品の色は、中の部品を編集しても残る', async () => {
    const inner = await createButton()
    const outer = await nest(inner.id)
    const placed = instanceOf(outer.id)
    const [first] = listEditableNodes(definitionOf(outer.id).node)
    store().setInstanceOverride(first.key, { fill: BLUE }, placed.data?.id)
    select(instanceOf(inner.id))
    await editSelected(GREEN)
    expect(fillsOf(instanceOf(outer.id))).toEqual([BLUE, GREEN, BASE])
  })

  it('中で使っているバリアントを編集しても、外側の部品に伝わる', async () => {
    const inner = await createButton()
    await editSelected(RED, { isNewVariant: true })
    const [variant] = definitionOf(inner.id).variants!
    const used = instanceOf(inner.id)
    selectObjects(canvas, [used, addShape('around', 400)])
    await store().createComponentFromSelection()
    const outer = store().components[1]
    await store().insertInstance(inner.id, undefined, variant.id)
    await editSelected(GREEN)
    expect(fillsOf(instanceOf(outer.id))).toEqual([GREEN, GREEN, BASE])
  })

  it('編集中の部品の中に、その部品を含む部品は置けない', async () => {
    const inner = await createButton()
    const outer = await nest(inner.id)
    select(instanceOf(inner.id))
    await store().startComponentEdit()
    const before = canvas.getObjects().length
    await store().insertInstance(outer.id)
    await store().insertInstance(inner.id)
    expect(canvas.getObjects()).toHaveLength(before)
  })

  it('編集中の部品の中に、自分自身を貼り付けて完了すると、つながりの無い図形として入る', async () => {
    const { id } = await createButton()
    store().copySelection()
    await store().startComponentEdit()
    await store().pasteClipboard()
    await store().finishComponentEdit()
    const componentIds = (obj: fabric.Object): unknown[] =>
      obj.type === 'group'
        ? (obj as fabric.Group)
            .getObjects()
            .flatMap((o) => [o.data?.componentId, ...componentIds(o)])
        : []
    const [instance] = instances()
    expect(fillsOf(instance)).toEqual([BASE, BASE, BASE, BASE])
    expect(componentIds(instance)).not.toContain(id)
  })
})

describe('部品を消す', () => {
  it('使用中の部品を消しても、ボードに置いたものは見た目を保って残る', async () => {
    const { id } = await createButton()
    store().removeComponent(id)
    await store().syncCanvasInstances()
    expect(store().components).toEqual([])
    expect(canvas.getObjects().map(fillsOf)).toEqual([[BASE, BASE]])
  })

  it('元の部品が無くなったものも、切り離して普通のグループにできる', async () => {
    const { id } = await createButton()
    store().removeComponent(id)
    store().detachInstance()
    expect(store().layers.map((l) => l.type)).toEqual(['GROUP', 'RECTANGLE', 'RECTANGLE'])
  })

  it('編集している部品は消せない', async () => {
    const { id } = await createButton()
    await store().startComponentEdit()
    store().removeComponent(id)
    expect(store().components.map((c) => c.id)).toEqual([id])
  })
})

describe('部品の読み込み', () => {
  const withVersion = (definition: ComponentDefinition, version: number, name: string) => ({
    ...definition,
    version,
    name,
  })

  it('手元より新しい部品だけを取り込み、古い内容で戻さない', async () => {
    const definition = await createButton()
    useCanvasStore.setState({ components: [withVersion(definition, 5, '手元')] })
    await store().mergeComponents([withVersion(definition, 4, '古い')])
    expect(store().components.map((c) => c.name)).toEqual(['手元'])
    await store().mergeComponents([withVersion(definition, 6, '新しい')])
    expect(store().components.map((c) => c.name)).toEqual(['新しい'])
  })

  it('壊れたデータは読み飛ばし、使えるものだけを加える', async () => {
    const definition = await createButton()
    useCanvasStore.setState({ components: [] })
    await store().mergeComponents([null, { id: 'x' }, { ...definition, node: {} }, definition])
    expect(store().components.map((c) => c.id)).toEqual([definition.id])
  })
})
