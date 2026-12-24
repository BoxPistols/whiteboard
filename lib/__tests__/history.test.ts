import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { readBoard } from '../canvas/boardRecord'
import { attachImages } from '../canvas/imageRefs'
import { serializeCanvas } from '../canvas/serialize'
import { boxToScreen } from '../canvas/viewport'
import type { ComponentDefinition } from '../components/componentTypes'
import { isInstance } from '../components/nodePaths'
import { selectObjects } from '../editor/objectGraph'
import { selectedObjectsOf } from '../editor/objectProps'
import { getSceneBox } from '../geometry/absolute'
import { saveLibraryRecord } from '../storage'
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
const GREEN = '#00ff00'

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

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
  store().insertObjects([rect])
  return rect
}

// 履歴から作り直された後の、いまの要素
const objectOf = (id: string) => canvas.getObjects().find((o) => o.data?.id === id)!
const ids = () => canvas.getObjects().map((o) => o.data?.id)
const selectedIds = () => {
  const active = canvas.getActiveObject()
  return active ? selectedObjectsOf(active).map((o) => o.data?.id) : []
}

// 矢印キーで動かしたのと同じように、変更を1回分の履歴として残す
const nudge = (obj: fabric.Object, left: number) => {
  obj.set({ left })
  obj.setCoords()
  store().saveHistory()
}

const travel = async (go: 'undo' | 'redo') => {
  const before = store().historyIndex
  store()[go]()
  await vi.waitFor(() => {
    expect(store().historyIndex).not.toBe(before)
    expect(store().isUndoRedoAction).toBe(false)
  })
}
const undo = () => travel('undo')
const redo = () => travel('redo')

const groupShapes = () => {
  selectObjects(canvas, [addShape('a', 0), addShape('b', 200)])
  store().groupSelection()
  return canvas.getActiveObject()!.data!.id!
}

const fillsOf = (obj: fabric.Object): unknown[] =>
  obj.type === 'group' ? (obj as fabric.Group).getObjects().flatMap(fillsOf) : [obj.fill]

setupCanvasContext()
beforeEach(() => {
  // 部品を作るときの縮小画像
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    tokensData: createEmptyTokensData(),
    isUndoRedoAction: false,
  })
  store().clearHistory()
  store().saveHistory()
})
afterEach(() => {
  store().clearHistory()
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null, componentEdit: null })
})

describe('取り消しとやり直し', () => {
  it('取り消すと1つ前に戻り、やり直すと元に戻る', async () => {
    const a = addShape('a', 0)
    nudge(a, 300)
    await undo()
    expect(objectOf('a').left).toBe(0)
    await redo()
    expect(objectOf('a').left).toBe(300)
  })

  it('戻すのに時間がかかっても、続けて押した分だけ順に戻る', async () => {
    const a = addShape('a', 0)
    nudge(a, 100)
    nudge(a, 200)
    nudge(a, 300)
    // 1回目の読み込みだけを遅らせて、2回目に追い越されそうな状態にする
    const load = canvas.loadFromJSON.bind(canvas)
    const delays = [50, 0]
    const onLoad = vi.fn()
    canvas.loadFromJSON = ((json: unknown, callback: () => void) => {
      setTimeout(() => {
        load(json, callback)
        onLoad()
      }, delays.shift())
      return canvas
    }) as typeof canvas.loadFromJSON
    store().undo()
    store().undo()
    await vi.waitFor(() => expect(onLoad).toHaveBeenCalledTimes(2))
    await vi.waitFor(() => expect(store().isUndoRedoAction).toBe(false))
    expect(objectOf('a').left).toBe(100)
  })

  it('取り消した後に別の変更をすると、やり直しはできなくなる', async () => {
    const a = addShape('a', 0)
    nudge(a, 300)
    await undo()
    nudge(objectOf('a'), 50)
    expect(store().canRedo()).toBe(false)
  })

  it('置いたものを取り消すと、レイヤーも一緒に消える', async () => {
    addShape('a', 0)
    addShape('b', 200)
    await undo()
    expect(ids()).toEqual(['a'])
    expect(store().layers.map((l) => l.objectId)).toEqual(['a'])
  })

  it('選んでいた要素は、取り消しても選ばれたまま', async () => {
    const a = addShape('a', 0)
    addShape('b', 200)
    selectObjects(canvas, [a])
    nudge(a, 300)
    await undo()
    expect(selectedIds()).toEqual(['a'])
  })

  it('消した要素を取り消しで戻すと、その要素が選ばれる', async () => {
    addShape('a', 0)
    store().deleteSelection()
    await undo()
    expect(ids()).toEqual(['a'])
    expect(selectedIds()).toEqual(['a'])
  })

  it('描いた要素を取り消したら、前に選んでいた別の要素を選ばない', async () => {
    addShape('a', 0)
    addShape('b', 200)
    await undo()
    expect(selectedIds()).toEqual([])
    await redo()
    expect(selectedIds()).toEqual(['b'])
  })

  it('選択を外した後に取り消したら、戻した要素が選ばれる', async () => {
    const a = addShape('a', 0)
    const b = addShape('b', 200)
    selectObjects(canvas, [a])
    nudge(a, 300)
    selectObjects(canvas, [b])
    nudge(b, 500)
    canvas.discardActiveObject()
    await undo()
    expect(selectedIds()).toEqual(['b'])
    await undo()
    expect(selectedIds()).toEqual(['a'])
    await redo()
    expect(selectedIds()).toEqual(['a'])
  })

  it('描く道具を持っている間は、取り消しても何も選ばない', async () => {
    addShape('a', 0)
    store().deleteSelection()
    store().setSelectedTool('pencil')
    await undo()
    expect(ids()).toEqual(['a'])
    expect(selectedIds()).toEqual([])
    store().setSelectedTool('select')
  })

  it('戻した要素が画面の外にあれば、見える所まで画面を動かす', async () => {
    const a = addShape('a', 5000)
    nudge(a, 5100)
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    await undo()
    const { left, width } = boxToScreen(canvas, getSceneBox(objectOf('a')))
    expect(left).toBeGreaterThanOrEqual(0)
    expect(left + width).toBeLessThanOrEqual(800)
  })

  it('トークンの変更も、取り消すと元に戻る', async () => {
    const id = store().addToken({
      name: 'color/main',
      collectionId: 'default',
      type: 'color',
      values: { light: '#111111', dark: '#111111' },
    })
    store().flushHistory()
    store().updateToken(id, { name: 'color/brand' })
    store().flushHistory()
    await undo()
    expect(store().tokensData.tokens.map((t) => t.name)).toEqual(['color/main'])
  })

  it('記録を待っている変更があっても、取り消しで抜け落ちない', async () => {
    const a = addShape('a', 0)
    a.set({ left: 300 })
    store().scheduleHistory()
    store().undo()
    await vi.waitFor(() => expect(objectOf('a').left).toBe(0))
    await redo()
    expect(objectOf('a').left).toBe(300)
  })
})

describe('履歴の大きさ', () => {
  const MB = 1024 * 1024
  // 書き出すと大きくなる要素
  const addHeavy = (id: string, size: number) => {
    const rect = addShape(id, 0)
    rect.data = { ...rect.data, note: 'x'.repeat(size) } as typeof rect.data
    store().saveHistory()
    return rect
  }

  it('大きなページでも、直した分だけが1つずつ戻る', async () => {
    addHeavy('heavy', 12 * MB)
    const a = addShape('a', 0)
    ;[100, 200, 300].forEach((left) => nudge(a, left))
    await undo()
    expect(objectOf('a').left).toBe(200)
    await undo()
    expect(objectOf('a').left).toBe(100)
    expect(objectOf('heavy')).toBeDefined()
  })

  it('上限を超えたら古いものから捨てるが、直前の1回は必ず戻せる', async () => {
    const heavy = addHeavy('heavy', 20 * MB)
    ;[100, 200, 300].forEach((left) => nudge(heavy, left))
    expect(store().history).toHaveLength(2)
    await undo()
    expect(objectOf('heavy').left).toBe(200)
    expect(store().canUndo()).toBe(false)
  })

  it('件数の上限を超えたら、古いものから捨てる', () => {
    const a = addShape('a', 0)
    for (let left = 1; left <= 120; left += 1) nudge(a, left)
    expect(store().history).toHaveLength(100)
  })

  it('記録に失敗したら、それより前へは戻さない', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const a = addShape('a', 0)
    nudge(a, 100)
    vi.spyOn(canvas, 'toJSON').mockImplementationOnce(() => {
      throw new RangeError('大きすぎる')
    })
    nudge(a, 200)
    expect(store().canUndo()).toBe(false)
    nudge(a, 300)
    nudge(a, 400)
    await undo()
    expect(objectOf('a').left).toBe(300)
    expect(store().canUndo()).toBe(false)
  })

  it('消した写真のデータは、記録が無くなったらメモリに残さない', () => {
    const src = `data:image/png;base64,${'A'.repeat(5000)}`
    const photo = new fabric.Image(null as unknown as HTMLImageElement, { left: 0, top: 0 })
    photo.getSrc = () => src
    photo.data = { id: 'photo' }
    store().insertObjects([photo])
    const [key] = store().history.at(-1)!.board.imageKeys
    const read = () => attachImages({ objects: [{ type: 'image', src: key }] }).objects[0].src
    store().deleteSelection()
    store().flushHistory()
    expect(read()).toBe(src)
    store().clearHistory()
    expect(read()).toBe(key)
  })
})

describe('別のタブで部品が変わったとき', () => {
  const [mine, theirs] = ['mine', 'theirs'].map(
    (id) => ({ id, name: id, version: 1 }) as ComponentDefinition
  )
  // 別のタブの変更が届いて、一覧が替わった状態にする
  const receive = () => {
    useCanvasStore.setState({ components: [mine, theirs] })
    store().rebaseHistory()
  }

  it('取り消してもやり直しても、別のタブの変更は残る', async () => {
    const a = addShape('a', 0)
    nudge(a, 100)
    nudge(a, 200)
    await undo()
    receive()
    await undo()
    expect(objectOf('a').left).toBe(0)
    await redo()
    await redo()
    expect(objectOf('a').left).toBe(200)
    expect(store().components).toEqual([mine, theirs])
    expect(saveLibraryRecord).not.toHaveBeenCalled()
  })

  it('このタブで部品を変えた所より前へは戻さない', async () => {
    const a = addShape('a', 0)
    useCanvasStore.setState({ components: [mine] })
    store().saveHistory()
    nudge(a, 100)
    receive()
    await undo()
    expect(objectOf('a').left).toBe(0)
    expect(store().canUndo()).toBe(false)
    expect(store().components).toEqual([mine, theirs])
  })

  it('取り消している途中に届いても、別のタブの変更は残る', async () => {
    addShape('a', 0)
    const load = canvas.loadFromJSON.bind(canvas)
    canvas.loadFromJSON = ((json: unknown, callback: () => void) => {
      receive()
      return load(json as string, callback)
    }) as typeof canvas.loadFromJSON
    await undo()
    expect(ids()).toEqual([])
    expect(store().components).toEqual([mine, theirs])
  })

  it('利用者の操作ではない変化は、取り消しの回数も、やり直せる分も変えない', async () => {
    const a = addShape('a', 0)
    nudge(a, 100)
    nudge(a, 200)
    await undo()
    objectOf('a').set({ fill: GREEN })
    store().amendHistory()
    await undo()
    expect([objectOf('a').left, objectOf('a').fill]).toEqual([0, BASE])
    await redo()
    expect([objectOf('a').left, objectOf('a').fill]).toEqual([100, GREEN])
    await redo()
    expect(objectOf('a').left).toBe(200)
  })
})

describe('グループの中を編集しているときの取り消し', () => {
  it('中の要素の動きだけが戻り、グループは開いたままになる', async () => {
    const group = groupShapes()
    store().revealObject('a')
    nudge(objectOf('a'), 50)
    await undo()
    expect(store().openGroupIds).toEqual([group])
    expect(objectOf('a').left).toBe(0)
    expect(objectOf('b').left).toBe(200)
  })

  it('開いたまま保存した内容でも、グループはまとまった形で記録される', () => {
    const group = groupShapes()
    store().revealObject('a')
    nudge(objectOf('a'), 50)
    const { history, historyIndex } = store()
    const { objects } = readBoard(history[historyIndex].board)
    expect(objects.map((o) => o.data?.id)).toEqual([group])
    expect(objects[0].objects).toHaveLength(2)
  })

  it('戻し終える前に書き出しても、グループはまとまった形のまま', async () => {
    const group = groupShapes()
    store().revealObject('a')
    nudge(objectOf('a'), 50)
    const load = canvas.loadFromJSON.bind(canvas)
    let during: (string | undefined)[] = []
    canvas.loadFromJSON = ((json: unknown, callback: () => void) => {
      during = serializeCanvas(canvas).objects!.map((o) => o.data?.id)
      return load(json as string, callback)
    }) as typeof canvas.loadFromJSON
    await undo()
    expect(during).toEqual([group])
    // 読み直した後に、前のグループの控えが残っていない
    store().exitAllGroups()
    expect(ids()).toEqual([group])
  })

  it('グループにまとめる前まで戻ると、グループは閉じて元の2つになる', async () => {
    groupShapes()
    store().revealObject('a')
    nudge(objectOf('a'), 50)
    await undo()
    await undo()
    expect(store().openGroupIds).toEqual([])
    expect(ids()).toEqual(['a', 'b'])
    expect(store().layers.map((l) => l.type)).toEqual(['RECTANGLE', 'RECTANGLE'])
  })

  it('外の要素を変えたのを取り消すと、グループを閉じてその要素を選ぶ', async () => {
    groupShapes()
    const c = addShape('c', 500)
    nudge(c, 600)
    store().revealObject('a')
    selectObjects(canvas, [objectOf('a')])
    await undo()
    expect(store().openGroupIds).toEqual([])
    expect(selectedIds()).toEqual(['c'])
    // 続けて描いたものが、閉じたグループの中に入らない
    addShape('d', 700)
    expect(store().layers.find((l) => l.objectId === 'd')?.parentId).toBeFalsy()
  })

  it('グループを閉じた後に取り消しても、中の要素の位置が正しく戻る', async () => {
    const group = groupShapes()
    store().revealObject('a')
    nudge(objectOf('a'), 50)
    store().exitAllGroups()
    await undo()
    expect(store().openGroupIds).toEqual([])
    expect(ids()).toEqual([group])
    expect(getSceneBox(objectOf(group))).toMatchObject({ left: 0, width: 300 })
  })
})

describe('部品にまたがる取り消し', () => {
  const createButton = async () => {
    selectObjects(canvas, [addShape('a', 0), addShape('b', 200)])
    await store().createComponentFromSelection()
    return store().components[0].id
  }
  const paintEditing = (fill: string) => {
    canvas
      .getObjects()
      .filter((o) => o.type === 'rect')
      .forEach((o) => o.set({ fill }))
    store().saveHistory()
  }

  it('部品にしたのを取り消すと元の要素に戻り、やり直すと部品も戻る', async () => {
    const id = await createButton()
    await undo()
    expect(store().components).toEqual([])
    expect(ids()).toEqual(['a', 'b'])
    await redo()
    expect(store().components.map((c) => c.id)).toEqual([id])
    expect(canvas.getObjects().map(isInstance)).toEqual([true])
  })

  it('編集の途中で取り消すと、途中の変更だけが戻り、編集は続く', async () => {
    const id = await createButton()
    await store().startComponentEdit()
    paintEditing(GREEN)
    await undo()
    expect(store().componentEdit?.componentId).toBe(id)
    expect(canvas.getObjects().flatMap(fillsOf)).toEqual([BASE, BASE])
  })

  it('編集を始めたところまで取り消すと、編集前のボードに戻る', async () => {
    await createButton()
    await store().startComponentEdit()
    await undo()
    expect(store().componentEdit).toBeNull()
    expect(canvas.getObjects().map(isInstance)).toEqual([true])
  })

  it('完了した編集は、途中の変更が何回あっても、1回の取り消しで元に戻る', async () => {
    await createButton()
    await store().startComponentEdit()
    paintEditing('#ff0000')
    paintEditing('#0000ff')
    paintEditing(GREEN)
    await store().finishComponentEdit()
    expect(canvas.getObjects().flatMap(fillsOf)).toEqual([GREEN, GREEN])

    await undo()
    expect(store().componentEdit).toBeNull()
    expect(canvas.getObjects().flatMap(fillsOf)).toEqual([BASE, BASE])
    // 部品そのものも戻っているので、新しく置いても元の見た目になる
    await store().insertInstance(store().components[0].id)
    expect(fillsOf(canvas.getActiveObject()!)).toEqual([BASE, BASE])
  })

  it('完了した編集を取り消してからやり直すと、編集後の見た目に戻る', async () => {
    await createButton()
    await store().startComponentEdit()
    paintEditing(GREEN)
    await store().finishComponentEdit()
    await undo()
    await redo()
    expect(canvas.getObjects().flatMap(fillsOf)).toEqual([GREEN, GREEN])
  })

  it('部品の名前を変えたのも、取り消すと元の名前に戻る', async () => {
    const id = await createButton()
    const { name } = store().components[0]
    store().renameComponent(id, '保存ボタン')
    store().flushHistory()
    await undo()
    expect(store().components[0].name).toBe(name)
  })

  it('消した部品も、取り消すと一覧に戻る', async () => {
    const id = await createButton()
    store().removeComponent(id)
    store().flushHistory()
    await undo()
    expect(store().components.map((c) => c.id)).toEqual([id])
  })
})
