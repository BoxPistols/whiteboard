import { describe, expect, it, vi } from 'vitest'
import type { fabric } from 'fabric'
import { setupComponentBoard } from '@/tests/componentBoard'
import { getBoardMenu } from '../commands/boardMenu'
import { canRunCommand, runCommand } from '../commands/commands'
import { childrenOf, getLayerTree } from '../editor/layerTree'
import { DEFAULT_LAYOUT } from '../frames/frames'
import { getSceneBox } from '../geometry/absolute'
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

const boardIds = (): (string | undefined)[] => board.canvas.getObjects().map((o) => o.data?.id)
const selectedIds = (): (string | undefined)[] =>
  board.canvas.getActiveObjects().map((o) => o.data?.id)
const layerIdOf = (objectId: string): string =>
  store().layers.find((l) => l.objectId === objectId)!.id

// 一覧の並び。入れ物の中身は ( ) に書く
const outline = (parentId: string | null = null): string =>
  childrenOf(getLayerTree(store().layers), parentId)
    .map((l) => {
      const inside = outline(l.id)
      const name = l.type === 'FRAME' ? 'folder' : l.type === 'GROUP' ? 'group' : l.objectId
      return inside ? `${name}(${inside})` : name
    })
    .join(' ')

const labels = (): string[] =>
  getBoardMenu(false)
    .flat()
    .filter(({ id }) => id === 'ungroup')
    .map(({ label }) => label)

const box = (left: number, top = 40) => ({ left, top, width: 50, height: 50 })

const setupFrame = (): fabric.Object => {
  board.shape('back', box(900))
  board.shape('a', box(40))
  board.shape('b', box(120))
  const frame = board.frame('frame', { left: 0, top: 0, width: 400, height: 300 })
  board.shape('front', box(1000))
  return frame
}

describe('フレームを外す', () => {
  it('枠だけが消え、中身は同じ場所・同じ重なりで残って、選ばれる。1回で取り消せる', async () => {
    setupFrame()
    store().saveHistory()
    const before = ['a', 'b'].map((id) => getSceneBox(board.find(id)))
    board.select('frame')
    expect(labels()).toEqual(['フレームを外す'])
    runCommand('ungroup')
    expect(boardIds()).toEqual(['back', 'a', 'b', 'front'])
    expect(outline()).toBe('front b a back')
    expect(['a', 'b'].map((id) => getSceneBox(board.find(id)))).toEqual(before)
    expect(selectedIds()).toEqual(['a', 'b'])
    await board.undo()
    expect(outline()).toBe('front frame(b a) back')
  })

  it('自動で並べていたものは、動かさない', () => {
    setupFrame()
    board.select('frame')
    store().setFrameLayout({ ...DEFAULT_LAYOUT, gap: 90 })
    const before = ['a', 'b'].map((id) => getSceneBox(board.find(id)))
    runCommand('ungroup')
    expect(['a', 'b'].map((id) => getSceneBox(board.find(id)))).toEqual(before)
  })

  it('中のフォルダは、フォルダのまま外に出る', () => {
    setupFrame()
    store().groupLayersIntoFolder([layerIdOf('a')])
    expect(outline()).toBe('front frame(b folder(a)) back')
    board.select('frame')
    runCommand('ungroup')
    expect(outline()).toBe('front b folder(a) back')
  })

  it('フォルダの中のフレームを外すと、中身はフォルダに残る', () => {
    setupFrame()
    store().groupLayersIntoFolder([layerIdOf('frame')])
    board.select('frame')
    runCommand('ungroup')
    expect(outline()).toBe('front folder(b a) back')
  })

  it('グループと一緒に選んでいれば、両方ともほどく', () => {
    setupFrame()
    board.select('back', 'front')
    store().groupSelection()
    const group = board.active().data!.id!
    board.select('frame', group)
    expect(labels()).toEqual(['グループを解除'])
    runCommand('ungroup')
    expect(boardIds().sort()).toEqual(['a', 'b', 'back', 'front'])
    expect(selectedIds()).toHaveLength(4)
  })

  it('中のグループも一緒に選んでいれば、消えたグループを選ばず、その中身を選ぶ', () => {
    setupFrame()
    board.shape('c', box(200))
    board.select('a', 'b')
    store().groupSelection()
    board.select('frame', board.active().data!.id!)
    runCommand('ungroup')
    expect(outline()).toBe('front c b a back')
    expect(selectedIds().sort()).toEqual(['a', 'b', 'c'])
    expect(boardIds()).toEqual(expect.arrayContaining(selectedIds()))
  })

  it('下に別のフレームがあれば、中身はそのフレームに入る', () => {
    board.shape('a', box(40))
    board.frame('inner', { left: 0, top: 0, width: 200, height: 200 })
    const outer = board.frame('outer', { left: 500, top: 0, width: 600, height: 600 })
    board.canvas.sendToBack(outer)
    outer.set({ left: -50, top: -50 })
    outer.setCoords()
    store().syncLayerOrder()
    board.select('inner')
    runCommand('ungroup')
    expect(outline()).toBe('outer(a)')
  })

  it('空のフレームは消えるだけ', () => {
    board.shape('a', box(900))
    board.frame('frame', { left: 0, top: 0, width: 400, height: 300 })
    board.select('frame')
    runCommand('ungroup')
    expect(boardIds()).toEqual(['a'])
    expect(selectedIds()).toEqual([])
  })

  it('ロックしたフレームや、部品だけを選んでいるときは使えない', async () => {
    const frame = setupFrame()
    board.canvas.setActiveObject(frame)
    frame.set({ selectable: false })
    expect(canRunCommand('ungroup')).toBe(false)
    frame.set({ selectable: true })
    await board.create('frame')
    expect(canRunCommand('ungroup')).toBe(false)
  })

  it('一緒に選んでいる部品は、切り離さない', async () => {
    setupFrame()
    await board.create('front')
    const [instance] = board.instances()
    board.select('frame', instance.data!.id!)
    runCommand('ungroup')
    expect(board.instances()).toEqual([instance])
  })

  it('部品の編集中も、中のフレームを外せる', async () => {
    setupFrame()
    await board.create('frame')
    board.canvas.setActiveObject(board.instances()[0])
    await store().startComponentEdit()
    const frame = board.canvas.getObjects().find((o) => o.data?.type === 'frame')!
    board.canvas.setActiveObject(frame)
    runCommand('ungroup')
    expect(board.canvas.getObjects().some((o) => o.data?.type === 'frame')).toBe(false)
    expect(selectedIds()).toHaveLength(2)
    await store().finishComponentEdit()
    expect(board.instances()).toHaveLength(1)
  })
})

describe('入れ物につながっていた線', () => {
  it.each([
    ['group', { end: { id: 'b' } }],
    ['frame', undefined],
  ])('%s をほどくと、近くの中身へつなぎ替えるか、つながりを外してその場に残る', (kind, connect) => {
    board.shape('a', box(40))
    board.shape('b', box(120))
    if (kind === 'frame') board.frame('frame', { left: 0, top: 0, width: 400, height: 300 })
    else {
      board.select('a', 'b')
      store().groupSelection()
    }
    const container = kind === 'frame' ? board.find('frame') : board.active()
    const arrow = board.arrow('arrow', [700, 500], [410, 150])
    const { id } = container.data!
    arrow.data = { ...arrow.data, connect: { end: { id: id! } } }
    board.canvas.setActiveObject(container)
    runCommand('ungroup')
    expect(board.find('arrow').data?.connect).toEqual(connect)
  })
})

describe('フォルダの中にある要素の選択', () => {
  const setupFolder = () => {
    setupFrame()
    store().groupLayersIntoFolder([layerIdOf('a'), layerIdOf('b')])
  }

  it('⌘A は、フレームの中のフォルダに入れた要素を、フレームと二重に選ばない', () => {
    setupFolder()
    runCommand('selectAll')
    expect(selectedIds()).toEqual(['back', 'frame', 'front'])
  })

  it('Tab は同じフレームの中を回り、Shift+Enter はフレームを選ぶ', () => {
    setupFolder()
    board.select('a')
    runCommand('selectNext')
    expect(selectedIds()).toEqual(['b'])
    runCommand('selectNext')
    expect(selectedIds()).toEqual(['a'])
    expect(canRunCommand('closeSelection')).toBe(true)
    runCommand('closeSelection')
    expect(selectedIds()).toEqual(['frame'])
    runCommand('openSelection')
    expect(selectedIds()).toEqual(['a', 'b'])
  })
})
