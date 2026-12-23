import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { runCommand } from '../commands/commands'
import { createLayersFor } from '../editor/layerFactory'
import { selectLayers } from '../editor/layerSelection'
import {
  ancestorsOf,
  canContain,
  findDropPlace,
  findLastPlace,
  findStepPlace,
  getLayerTree,
  getVisibleRows,
  pickOutermost,
  selectBetween,
  toggleSelected,
  zoneAt,
  type DropZone,
  type LayerTree,
} from '../editor/layerTree'
import { createFrame } from '../frames/frames'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const createLayer = (id: string, type: Layer['type'], rest: Partial<Layer> = {}): Layer => ({
  id,
  name: id,
  visible: true,
  locked: false,
  objectId: id,
  type,
  ...rest,
})

// folder > circle, group > rect1, rect2
// frame > text
// line
const LAYERS: Layer[] = [
  createLayer('folder', 'FRAME'),
  createLayer('circle', 'ELLIPSE', { parentId: 'folder' }),
  createLayer('group', 'GROUP', { parentId: 'folder' }),
  createLayer('rect1', 'RECTANGLE', { parentId: 'group' }),
  createLayer('rect2', 'RECTANGLE', { parentId: 'group' }),
  createLayer('frame', 'SECTION'),
  createLayer('text', 'TEXT', { parentId: 'frame' }),
  createLayer('line', 'LINE'),
]
const tree = getLayerTree(LAYERS)
const rows = getVisibleRows(tree)
const get = (id: string): Layer => tree.byId.get(id)!
const patch = (id: string, change: Partial<Layer>): LayerTree =>
  getLayerTree(LAYERS.map((l) => (l.id === id ? { ...l, ...change } : l)))
const outline = (of: LayerTree, outsideIds?: string[]): string[] =>
  getVisibleRows(of, outsideIds).map((r) => `${'-'.repeat(r.depth)}${r.layer.id}`)

describe('レイヤーの親子関係', () => {
  it('入れ子を、上から順の行に並べる', () => {
    expect(outline(tree)).toEqual([
      'folder',
      '-circle',
      '-group',
      '--rect1',
      '--rect2',
      'frame',
      '-text',
      'line',
    ])
    expect(rows.filter((r) => r.hasChildren).map((r) => r.layer.id)).toEqual([
      'folder',
      'group',
      'frame',
    ])
  })

  it('閉じた入れ物の中は並べない', () => {
    expect(outline(patch('group', { expanded: false }))).not.toContain('--rect1')
    expect(outline(patch('folder', { expanded: false }))).toEqual([
      'folder',
      'frame',
      '-text',
      'line',
    ])
  })

  it('親を失ったレイヤーは、いちばん外側に並べる', () => {
    expect(outline(patch('text', { parentId: 'missing' }))).toContain('text')
  })

  it('部品の編集中は、編集を始める前からあったものを除く', () => {
    const outside = ['circle', 'rect1', 'rect2', 'group', 'text', 'frame']
    expect(outline(tree, outside)).toEqual(['line'])
    // フォルダの中で編集しているときは、フォルダごと出す
    expect(outline(tree, ['line', 'frame', 'text'])).toContain('folder')
    // 外側に何も無くても、空のフォルダは出さない
    const withEmpty = getLayerTree([createLayer('empty', 'FRAME'), createLayer('line', 'LINE')])
    expect(outline(withEmpty)).toEqual(['empty', 'line'])
    expect(outline(withEmpty, [])).toEqual(['line'])
  })

  it('同じ並びからは、索引を一度だけ作る', () => {
    expect(getLayerTree(LAYERS)).toBe(tree)
    expect(getLayerTree([...LAYERS])).not.toBe(tree)
  })

  it('親を、近い順に返す', () => {
    expect(ancestorsOf(tree, get('rect1')).map((l) => l.id)).toEqual(['group', 'folder'])
    expect(ancestorsOf(tree, get('line'))).toEqual([])
  })
})

describe('レイヤーの選択', () => {
  it('入れ物ごと選ばれている中身を除き、一覧の順にする', () => {
    const picked = pickOutermost(tree, ['line', 'rect1', 'group', 'text'])
    expect(picked.map((l) => l.id)).toEqual(['group', 'text', 'line'])
  })

  it('足し引きでは、入れ物とその中身を一緒に選ばない', () => {
    expect(toggleSelected(tree, ['line'], 'circle')).toEqual(['circle', 'line'])
    expect(toggleSelected(tree, ['line', 'circle'], 'line')).toEqual(['circle'])
    expect(toggleSelected(tree, ['rect1', 'line'], 'folder')).toEqual(['folder', 'line'])
    expect(toggleSelected(tree, ['folder', 'line'], 'rect1')).toEqual(['rect1', 'line'])
  })

  it('続けて選ぶときは、間の行をまとめて選ぶ（上下どちらの向きでも同じ）', () => {
    expect(selectBetween(tree, rows, 'circle', 'group')).toEqual(['circle', 'group'])
    expect(selectBetween(tree, rows, 'line', 'rect2')).toEqual(['rect2', 'frame', 'line'])
  })
})

describe('レイヤーを落とす場所', () => {
  const drop = (ids: string[], rowId: string, zone: DropZone, of = tree) =>
    findDropPlace(of, ids, getVisibleRows(of).find((r) => r.layer.id === rowId)!, zone)

  it.each([
    ['フォルダには何でも入る', 'folder', 'frame', true],
    ['グループには図形が入る', 'group', 'line', true],
    ['フレームには図形が入る', 'frame', 'line', true],
    ['グループにフレームは入らない', 'group', 'frame', false],
    ['自分の中には入らない', 'group', 'folder', false],
    ['自分自身には入らない', 'folder', 'folder', false],
    ['図形の中には入らない', 'line', 'circle', false],
  ])('%s', (_, parent, layer, expected) => {
    expect(canContain(tree, get(parent), get(layer))).toBe(expected)
  })

  it('フレームを含むものは、フレームの中に入らない', () => {
    const nested = patch('frame', { parentId: 'folder' })
    const other = createLayer('other', 'SECTION')
    const of = getLayerTree([...nested.byId.values(), other])
    expect(canContain(of, other, of.byId.get('folder')!)).toBe(false)
    expect(canContain(of, other, of.byId.get('line')!)).toBe(true)
  })

  it('行を上・中・下に分け、中央は、入れ物なら中に入れ、ほかの行ならフォルダにまとめる', () => {
    const zones = (id: string, canMerge = true) =>
      [0.1, 0.35, 0.65, 0.9].map((ratio) => zoneAt(get(id), ratio, canMerge))
    expect(zones('line')).toEqual(['above', 'merge', 'merge', 'below'])
    expect(zones('group')).toEqual(['above', 'inside', 'inside', 'below'])
    // フォルダを作れないときは、前後だけ
    expect(zones('line', false)).toEqual(['above', 'above', 'below', 'below'])
    expect(zones('group', false)).toEqual(['above', 'inside', 'inside', 'below'])
  })

  it('まとめたフォルダは、落とした行のあった場所に置く。入れられない組み合わせではまとめない', () => {
    expect(drop(['line'], 'rect2', 'merge')).toMatchObject({ parentId: 'group', index: 1 })
    expect(drop(['frame'], 'rect1', 'merge')).toBeNull()
    expect(drop(['line'], 'line', 'merge')).toBeNull()
  })

  it('位置は、動かすものを除いた兄弟の中で数える', () => {
    expect(drop(['folder'], 'line', 'below')).toMatchObject({ parentId: null, index: 2 })
    expect(drop(['line'], 'frame', 'above')).toMatchObject({ parentId: null, index: 1, depth: 0 })
    expect(drop(['line'], 'rect2', 'below')).toMatchObject({
      parentId: 'group',
      index: 2,
      depth: 2,
    })
  })

  it('入れ物の下は、開いていれば中の先頭、閉じていれば次の行になる', () => {
    expect(drop(['line'], 'group', 'below')).toMatchObject({
      parentId: 'group',
      index: 0,
      depth: 2,
    })
    const closed = patch('group', { expanded: false })
    expect(drop(['line'], 'group', 'below', closed)).toMatchObject({
      parentId: 'folder',
      index: 2,
      depth: 1,
    })
  })

  it('動かす行の上や、1つでも入れられない場所には落とせない', () => {
    expect(drop(['line'], 'line', 'above')).toBeNull()
    expect(drop(['folder'], 'rect1', 'above')).toBeNull()
    expect(drop(['frame'], 'group', 'inside')).toBeNull()
    expect(drop(['line', 'frame'], 'rect1', 'below')).toBeNull()
  })

  it('前面へ・背面への行き先は、同じ入れ物の中の隣になる。端には無い', () => {
    expect(findStepPlace(tree, get('frame'), -1)).toEqual({ parentId: null, index: 0 })
    expect(findStepPlace(tree, get('frame'), 1)).toEqual({ parentId: null, index: 2 })
    expect(findStepPlace(tree, get('folder'), -1)).toBeNull()
    expect(findStepPlace(tree, get('group'), -1)).toEqual({ parentId: 'folder', index: 0 })
    expect(findStepPlace(tree, get('group'), 1)).toBeNull()
  })

  it('部品の編集中は、一覧に出ていない外側の要素を飛ばして隣を探す', () => {
    const of = getLayerTree(['a', 'outside', 'b'].map((id) => createLayer(id, 'RECTANGLE')))
    const step = (id: string, by: 1 | -1) => findStepPlace(of, of.byId.get(id)!, by, ['outside'])
    expect(step('a', -1)).toBeNull()
    expect(step('a', 1)).toEqual({ parentId: null, index: 2 })
    expect(step('b', -1)).toEqual({ parentId: null, index: 0 })
    expect(step('b', 1)).toBeNull()
  })

  it('一覧の下の余白に落とすと、いちばん外側の最後になる', () => {
    expect(findLastPlace(tree, ['circle'], rows)).toMatchObject({ parentId: null, index: 3 })
    expect(findLastPlace(tree, ['line'], rows)).toMatchObject({
      parentId: null,
      index: 2,
      rowId: 'line',
    })
  })
})

describe('ボードと合わせたレイヤーの操作', () => {
  let canvas: fabric.Canvas
  const store = () => useCanvasStore.getState()
  // 親の名前を付けた、一覧の並び
  const listed = () =>
    store().layers.map((l) => (l.parentId ? `${l.parentId}/${l.objectId}` : l.objectId))
  // 奥から順の、ボードの並び
  const stacked = () => canvas.getObjects().map((o) => o.data?.id)

  const add = (obj: fabric.Object, id: string) => {
    obj.data = { ...obj.data, id }
    canvas.add(obj)
    useCanvasStore.setState((s) => ({ layers: [...createLayersFor(obj), ...s.layers] }))
  }
  const addShape = (id: string, left: number) =>
    add(new fabric.Rect({ left, top: 0, width: 50, height: 50, strokeWidth: 0 }), id)
  const settle = () => vi.advanceTimersByTime(1000)

  beforeEach(() => {
    vi.useFakeTimers()
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    // jsdom には 2D 描画が無いため、描画だけを無効にする
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      layers: [],
      selectedLayerIds: [],
      openGroupIds: [],
      componentEdit: null,
      history: [],
      historyIndex: -1,
    })
    // 一覧の上から: d, c, b, a, frame
    add(createFrame({ left: 0, top: 100, width: 300, height: 300 }, 'frame', 'light'), 'frame')
    ;['a', 'b', 'c', 'd'].forEach((id, i) => addShape(id, i * 60))
    store().saveHistory()
  })
  afterEach(() => {
    vi.useRealTimers()
    useCanvasStore.setState({ fabricCanvas: null, layers: [], selectedLayerIds: [] })
  })

  it('複数のレイヤーを、並びを保って続けて置く。取り消しの記録は1回分', () => {
    store().moveLayers(['a', 'c'], null, 0)
    settle()
    expect(listed()).toEqual(['c', 'a', 'd', 'b', 'frame'])
    expect(stacked()).toEqual(['frame', 'b', 'd', 'a', 'c'])
    expect(store().history).toHaveLength(2)
  })

  it('同じ場所に置いたときは、取り消しの記録を増やさない', () => {
    store().moveLayers(['c'], null, 1)
    settle()
    expect(listed()).toEqual(['d', 'c', 'b', 'a', 'frame'])
    expect(store().history).toHaveLength(1)
  })

  it('閉じたフレームに入れると、開いて中を見せる', () => {
    store().setLayersExpanded(['frame'], false)
    store().moveLayers(['d', 'b'], 'frame', 0)
    expect(listed()).toEqual(['c', 'a', 'frame', 'frame/d', 'frame/b'])
    expect(store().layers.find((l) => l.id === 'frame')?.expanded).toBe(true)
  })

  it('グループに入れると、ボードでもグループの中に入り、位置は変わらない', () => {
    canvas.setActiveObject(
      new fabric.ActiveSelection(
        canvas.getObjects().filter((o) => ['a', 'b'].includes(o.data?.id ?? '')),
        { canvas }
      )
    )
    store().groupSelection()
    const group = store().layers.find((l) => l.type === 'GROUP')!
    const moved = canvas.getObjects().find((o) => o.data?.id === 'd')!
    const before = moved.getCenterPoint()
    store().moveLayers(['d'], group.id, 0)
    expect(stacked()).not.toContain('d')
    expect(moved.group?.data?.id).toBe(group.objectId)
    const after = fabric.util.transformPoint(
      moved.getCenterPoint(),
      moved.group!.calcTransformMatrix()
    )
    expect([after.x, after.y].map(Math.round)).toEqual([before.x, before.y].map(Math.round))
  })

  it('1つでも入れられないものがあれば、何も動かさない', () => {
    store().groupLayersIntoFolder(['frame'], 'folder')
    const before = listed()
    const folder = store().layers.find((l) => l.type === 'FRAME')!
    store().moveLayers(['d', folder.id], 'frame', 0)
    expect(listed()).toEqual(before)
  })

  it('フォルダをほどくと、中身が同じ並びでフォルダの場所に出て、選ばれる', () => {
    store().groupLayersIntoFolder(['c', 'b'])
    const folder = store().layers.find((l) => l.type === 'FRAME')!
    expect(listed()).toEqual(['d', folder.id, `${folder.id}/c`, `${folder.id}/b`, 'a', 'frame'])
    store().dissolveFolder(folder.id)
    expect(listed()).toEqual(['d', 'c', 'b', 'a', 'frame'])
    expect(store().selectedLayerIds).toEqual(['c', 'b'])
    expect(stacked()).toEqual(['frame', 'a', 'b', 'c', 'd'])
  })

  it('重ねてまとめたフォルダは、落とした行のあった場所に置く。取り消しの記録は1回分', () => {
    store().groupLayersIntoFolder(['d', 'b'], undefined, 'b')
    settle()
    const folder = store().layers.find((l) => l.type === 'FRAME')!
    expect(listed()).toEqual(['c', folder.id, `${folder.id}/d`, `${folder.id}/b`, 'a', 'frame'])
    expect(stacked()).toEqual(['frame', 'a', 'b', 'd', 'c'])
    expect(store().selectedLayerIds).toEqual([folder.id])
    expect(store().history).toHaveLength(2)
  })

  it('入れ子のフォルダは、外側のフォルダの中にほどく', () => {
    store().groupLayersIntoFolder(['c', 'b'])
    const outer = store().layers.find((l) => l.type === 'FRAME')!
    store().groupLayersIntoFolder(['b'])
    const inner = store().layers.find((l) => l.type === 'FRAME' && l.id !== outer.id)!
    store().dissolveFolder(inner.id)
    expect(listed()).toEqual(['d', outer.id, `${outer.id}/c`, `${outer.id}/b`, 'a', 'frame'])
  })

  it('開閉は取り消しの対象にせず、記録済みの状態にも反映する', () => {
    store().moveLayers(['d'], 'frame', 0)
    settle()
    const { length } = store().history
    store().setLayersExpanded(['frame'], false)
    store().saveHistory()
    expect(store().history).toHaveLength(length)
    store().history.forEach((snapshot) =>
      expect(snapshot.layers.find((l) => l.id === 'frame')?.expanded).toBe(false)
    )
  })

  it('入れ物と中身を一緒に選んでいても、まとめて隠し、ロックする', () => {
    store().moveLayers(['d'], 'frame', 0)
    const states = (key: 'visible' | 'locked') =>
      ['frame', 'd'].map((id) => store().layers.find((l) => l.id === id)?.[key])
    canvas.setActiveObject(canvas.getObjects()[0])
    store().setSelectedLayerIds(['frame', 'd'])
    runCommand('lock')
    expect(states('locked')).toEqual([true, true])
    canvas.setActiveObject(canvas.getObjects()[0])
    store().setSelectedLayerIds(['frame', 'd'])
    runCommand('hide')
    expect(states('visible')).toEqual([false, false])
  })

  it('空のフォルダは、ボードに何も無くても、削除のキーで消せる', () => {
    store().createFolder()
    const [folder] = store().layers
    selectLayers([folder.id])
    runCommand('delete')
    expect(listed()).toEqual(['d', 'c', 'b', 'a', 'frame'])
  })
})
