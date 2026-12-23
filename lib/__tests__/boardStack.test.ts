import { describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { setupComponentBoard } from '@/tests/componentBoard'
import { getStackUnits, tidyStack } from '../editor/boardStack'
import { childrenOf, getLayerTree } from '../editor/layerTree'
import { createBoxShape } from '../editor/shapeFactory'
import { getSceneBox } from '../geometry/absolute'
import { withClosedGroups } from '../groups/groupEditing'
import { sortLayersByCanvas } from '../storeHelpers'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

const boardOrder = (canvas: fabric.StaticCanvas = board.canvas): string =>
  canvas
    .getObjects()
    .map((o) => o.data?.id)
    .join(' ')

// 一覧を下から読んだ、要素の順。フレームの枠は、中身の奥にある
const listOrder = (): string => {
  const tree = getLayerTree(store().layers)
  const ids = new Set(board.canvas.getObjects().map((o) => o.data?.id))
  const visit = (parentId: string | null): string[] =>
    childrenOf(tree, parentId).flatMap((l) =>
      l.type === 'SECTION' ? [...visit(l.id), l.objectId] : [l.objectId, ...visit(l.id)]
    )
  return visit(null)
    .filter((id) => ids.has(id))
    .reverse()
    .join(' ')
}

const box = (left: number, top = 40, size = 50) => ({ left, top, width: size, height: size })

const move = (id: string, left: number, top = 40): void => {
  const obj = board.find(id)
  obj.set({ left, top })
  obj.setCoords()
  store().settleFrames([obj])
}

describe('入れ物の中身を続けて並べる', () => {
  // 背面から順に「id:左の位置」で書く。大文字は幅の広いフレーム。parents に入れ物を書く
  const setup = (order: string, parents: Record<string, string>, folders: string[] = []) => {
    const canvas = new fabric.StaticCanvas(null, { renderOnAddRemove: false })
    const items = order.split(' ').map((item) => item.split(':'))
    items.forEach(([id, left]) => {
      const isFrame = id === id.toUpperCase()
      const size = isFrame ? 200 : 20
      const data = { id, ...(isFrame && { type: 'frame' as const }) }
      canvas.add(new fabric.Rect({ left: Number(left), width: size, height: size, data }))
    })
    const layers = [...folders, ...items.map(([id]) => id).reverse()].map(
      (id): Layer => ({
        id,
        objectId: id,
        name: id,
        type: folders.includes(id) ? 'FRAME' : id === id.toUpperCase() ? 'SECTION' : 'RECTANGLE',
        visible: true,
        locked: false,
        parentId: parents[id],
        children: [],
      })
    )
    return { canvas, layers }
  }
  const tidy = (...args: Parameters<typeof setup>): string => {
    const { canvas, layers } = setup(...args)
    tidyStack(canvas, layers)
    return boardOrder(canvas)
  }

  it('そろっているときは、何も変えない', () => {
    expect(tidy('x:0 F:0 a:10 b:40 y:20', { a: 'F', b: 'F' })).toBe('x F a b y')
  })

  it('間に挟まった要素は、フレームの裏に隠れない側へ出す', () => {
    expect(tidy('F:0 x:50 a:50 b:50', { a: 'F', b: 'F' })).toBe('F a b x')
  })

  it('重なっていなければ、一覧での位置のままにする', () => {
    expect(tidy('F:0 x:500 a:50', { a: 'F' })).toBe('F a x')
    expect(tidy('a:0 x:500 b:50', { a: 'folder', b: 'folder' }, ['folder'])).toBe('x a b')
  })

  it('フォルダの中身の間に重なったものがあるときは、入れ替わりの少ない側へ寄せる', () => {
    const parents = { a: 'folder', b: 'folder', c: 'folder' }
    // x に重なっているのは a だけなので、a が奥のままになるよう、フォルダを奥へ寄せる
    expect(tidy('a:0 x:5 b:100 c:200', parents, ['folder'])).toBe('a b c x')
    expect(tidy('a:0 x:205 b:100 c:200', parents, ['folder'])).toBe('x a b c')
  })

  it('枠より奥にある中身は、枠の手前に出す', () => {
    expect(tidy('a:10 x:500 F:0', { a: 'F' })).toBe('x F a')
  })

  it('レイヤーの無い要素や、書き出さない要素は、そのまま残す', () => {
    const { canvas, layers } = setup('F:0 x:50 a:50', { a: 'F' })
    const draft = new fabric.Rect({ data: { id: 'draft' }, excludeFromExport: true })
    canvas.insertAt(draft, 1, false)
    tidyStack(canvas, layers)
    expect(boardOrder(canvas)).toBe('F draft a x')
    expect(getStackUnits(canvas.getObjects(), [], null)).toHaveLength(4)
  })

  it('空のフォルダは、すぐ下のものに付いて動き、先頭へ飛ばない', () => {
    const { canvas, layers } = setup('a:0 b:100', {})
    const folder: Layer = { ...layers[0], id: 'folder', objectId: 'folder', type: 'FRAME' }
    const [b, a] = layers
    const sorted = sortLayersByCanvas(canvas as fabric.Canvas, [b, folder, a])
    expect(sorted.map((l) => l.id)).toEqual(['b', 'folder', 'a'])
    canvas.sendToBack(canvas.getObjects()[1])
    expect(sortLayersByCanvas(canvas as fabric.Canvas, sorted).map((l) => l.id)).toEqual([
      'folder',
      'a',
      'b',
    ])
  })
})

describe('足す・出し入れするときの重なり', () => {
  const setupFrame = () => {
    board.shape('a', box(40))
    board.shape('b', box(120))
    board.frame('frame', { left: 0, top: 0, width: 400, height: 300 })
    board.shape('x', box(700))
  }

  it('フレームに描いた要素は、中身のいちばん手前に入る', () => {
    setupFrame()
    board.shape('new', box(200))
    expect(boardOrder()).toBe('frame a b new x')
    expect(listOrder()).toBe(boardOrder())
  })

  it('外から入れた要素は中身のいちばん手前、出した要素はフレームのすぐ手前に置く', () => {
    setupFrame()
    board.shape('y', box(800))
    move('y', 200)
    expect(boardOrder()).toBe('frame a b y x')
    move('a', 800)
    expect(boardOrder()).toBe('frame b y a x')
    expect(listOrder()).toBe(boardOrder())
  })

  it('フレームより奥にあった要素も、中に入れると見える', () => {
    board.shape('back', box(700))
    board.shape('a', box(40))
    board.frame('frame', { left: 0, top: 0, width: 400, height: 300 })
    move('back', 200)
    expect(boardOrder()).toBe('frame a back')
  })

  it('フレームに貼り付けた要素も、中身のいちばん手前に入る', async () => {
    setupFrame()
    board.select('x')
    store().copySelection()
    await store().pasteClipboard({ at: { x: 250, y: 150 } })
    const id = board.active().data!.id!
    expect(boardOrder()).toBe(`frame a b ${id} x`)
    expect(listOrder()).toBe(boardOrder())
  })

  it('違う入れ物のものを一緒に複製すると、それぞれの元の上に置く', async () => {
    setupFrame()
    board.shape('y', box(800))
    board.select('a', 'x')
    await store().duplicateSelection()
    const names = new Map(['frame', 'a', 'b', 'x', 'y'].map((id) => [id, id]))
    expect(
      boardOrder()
        .split(' ')
        .map((id) => names.get(id) ?? 'new')
        .join(' ')
    ).toBe('frame a new b x new y')
    expect(listOrder()).toBe(boardOrder())
  })

  it('重なる位置を決めて足せて、選んでいなければ入れ物の中へは上げない', () => {
    setupFrame()
    const obj = createBoxShape('rectangle', box(200), {
      defaults: { fill: '', stroke: '#111', strokeWidth: 0, textFill: '', stickyColor: '' },
      theme: 'light',
    })
    obj.data = { ...obj.data, id: 'new' }
    store().insertObjects([obj], { index: 1 })
    expect(boardOrder()).toBe('frame new a b x')
    expect(listOrder()).toBe(boardOrder())
  })

  it('違う入れ物のものをグループにしても、入れ物の中身は続いたまま', () => {
    setupFrame()
    board.shape('y', box(200, 400))
    board.shape('c', box(150, 200))
    board.select('a', 'y')
    store().groupSelection()
    expect(listOrder()).toBe(boardOrder())
  })
})

describe('グループの中の編集', () => {
  const setupGroup = () => {
    board.shape('a', box(40))
    board.shape('b', box(120))
    board.select('a', 'b')
    store().groupSelection()
    const group = board.active()
    group.data = { ...group.data, name: 'グループ' }
    board.shape('x', box(700))
    return group
  }

  it('開いている間に足した要素は、中身のいちばん手前に入り、閉じても外の要素との順は変わらない', () => {
    const group = setupGroup()
    store().enterGroup(group)
    board.shape('new', box(700))
    expect(boardOrder()).toBe('a b new x')
    expect(listOrder()).toBe(boardOrder())
    store().exitAllGroups()
    expect(boardOrder()).toBe(`${group.data!.id} x`)
    expect(listOrder()).toBe(boardOrder())
  })

  it('閉じた形で書き出したときと、実際に閉じたときで、重なりが同じになる', () => {
    const group = setupGroup()
    store().enterGroup(group)
    // 中身がすべて手前へ動いていても（以前の版の重なり）、同じ所に戻る
    ;['a', 'b'].forEach((id) => board.canvas.bringToFront(board.find(id)))
    const saved = withClosedGroups(board.canvas, () => boardOrder())
    store().exitAllGroups()
    expect(boardOrder()).toBe(saved)
  })

  it('開いたまま一覧でロックしたり隠したりしても、グループ自体に当たる', () => {
    const group = setupGroup()
    const { id } = store().layers.find((l) => l.objectId === group.data!.id)!
    store().enterGroup(group)
    store().setLayersLocked([id], true)
    expect(store().openGroupIds).toEqual([])
    expect(board.find(group.data!.id!).selectable).toBe(false)
    store().setLayersLocked([id], false)
    store().enterGroup(group)
    store().setLayersVisible([id], false)
    expect(board.find(group.data!.id!).visible).toBe(false)
  })

  it('描き足して、取り消してやり直しても、並びが変わらない', async () => {
    const group = setupGroup()
    store().saveHistory()
    store().enterGroup(group)
    board.shape('new', box(700))
    const list = listOrder()
    await board.undo()
    await board.redo()
    expect(listOrder()).toBe(list)
    expect(boardOrder()).toBe(list)
  })
})

describe('まとめて選んだまま、フォルダにまとめたとき', () => {
  it('グループの中へ移る要素も、選択を外した後に場所がずれない', () => {
    board.shape('x', box(700))
    board.shape('y', box(900, 300))
    board.shape('a', box(40))
    board.shape('b', box(120))
    board.select('a', 'b')
    store().groupSelection()
    const group = board.active() as fabric.Group
    const x = board.find('x')
    const before = getSceneBox(x)
    board.select('x', 'y')
    const ids = ['a', 'x'].map((id) => store().layers.find((l) => l.objectId === id)!.id)
    store().groupLayersIntoFolder(ids)
    board.canvas.discardActiveObject()
    expect(group.getObjects()).toContain(x)
    const after = getSceneBox(x)
    expect(after.left).toBeCloseTo(before.left)
    expect(after.top).toBeCloseTo(before.top)
  })
})
