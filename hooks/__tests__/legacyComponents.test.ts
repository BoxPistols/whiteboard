import { renderHook } from '@testing-library/react'
import { fabric } from 'fabric'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePageSync } from '@/hooks/canvas/usePageSync'
import { getObjectSize } from '@/lib/geometry/resize'
import { loadLibraryRecord } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  onSavedElsewhere: vi.fn(() => () => undefined),
  keepUnsaved: vi.fn(() => true),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue([]),
}))

const WHITE = '#FFFFFF'
const GREEN = '#16A34A'
const RED = '#E5484D'
const GRAY = '#57575C'
const CHANGED_SIZE = { width: 200, height: 90 }

// 以前の版が保存していた形。部品の中の要素にも、置いたものにも名前が無く、
// 幅だけを変えたときも、大きさ（size）は幅と高さの両方を持つ
const boxNode = (nodeId: string, top: number, height: number, width: number, data = {}) => ({
  type: 'rect',
  left: -width / 2,
  top,
  width: width - 2,
  height: height - 2,
  fill: WHITE,
  stroke: GRAY,
  strokeWidth: 2,
  data: { nodeId, baseFill: WHITE, baseStroke: GRAY, baseTheme: 'light', ...data },
})
const labelOf = (text: string) => ({ label: { text, fontSize: 16, align: 'center' } })
const cardNode = (width: number, text: string) => ({
  type: 'group',
  width,
  height: 90,
  strokeWidth: 0,
  objects: [boxNode('box', -45, 60, width, labelOf(text)), boxNode('note', 25, 20, width)],
})
const placedNode = (id: string, left: number, node: ReturnType<typeof cardNode>, data = {}) => ({
  ...node,
  left,
  top: 100,
  data: {
    id,
    type: 'instance',
    componentId: 'card',
    componentVersion: 1,
    lockAspect: false,
    ...data,
  },
})
const layerOf = (id: string) => ({
  id,
  objectId: id,
  name: '部品 1',
  type: 'INSTANCE' as const,
  visible: true,
  locked: false,
  isAutoNamed: false,
})

const changedNode = () => {
  const node = cardNode(CHANGED_SIZE.width, '変えた文字')
  node.objects[0] = { ...node.objects[0], fill: GREEN }
  return placedNode('changed', 400, node, {
    overrides: { box: { text: '変えた文字', fill: GREEN } },
    size: CHANGED_SIZE,
  })
}

const OLD_PAGE = {
  id: 'old',
  name: 'ページ 1',
  canvasData: JSON.stringify({
    version: '5.5.2',
    objects: [placedNode('source', 100, cardNode(140, '保存する')), changedNode()],
  }),
  layers: [layerOf('changed'), layerOf('source')],
}
const OLD_DEFINITION = {
  id: 'card',
  name: '部品 1',
  version: 1,
  lockAspect: false,
  node: cardNode(140, '保存する'),
  width: 140,
  height: 90,
  thumbnail: 'data:,',
}

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()
const boxOf = (id: string): fabric.Object => childrenOf(board.find(id))[0]

beforeEach(async () => {
  vi.mocked(loadLibraryRecord).mockResolvedValue([OLD_DEFINITION])
  await store().loadSavedComponents()
  useCanvasStore.setState({
    pages: [OLD_PAGE],
    currentPageId: 'old',
    loadedPageId: null,
    pagesInitialized: true,
    loadNotice: null,
  })
  renderHook(() => usePageSync(board.canvas))
  await vi.waitFor(() => expect(store().loadedPageId).toBe('old'))
})

describe('以前の版で保存した部品', () => {
  it('同じ見た目で開け、変えた所の記録も変わらない', () => {
    expect(store().loadNotice).toBeNull()
    expect(store().layers.map((l) => l.name)).toEqual(['部品 1', '部品 1'])
    expect(getObjectSize(board.find('source'))).toEqual({ width: 140, height: 90 })
    expect(boxOf('source')).toMatchObject({ fill: WHITE, data: labelOf('保存する') })
    const changed = board.find('changed')
    expect(getObjectSize(changed)).toEqual(CHANGED_SIZE)
    expect(changed.data?.size).toEqual(CHANGED_SIZE)
    expect(changed.data?.overrides).toEqual({ box: { text: '変えた文字', fill: GREEN } })
    expect(boxOf('changed')).toMatchObject({ fill: GREEN, data: labelOf('変えた文字') })
  })

  it('元の部品を直すと、変えた所と大きさは残り、変えていない所だけが付いてくる', async () => {
    board.select('source')
    await store().startComponentEdit()
    const box = board.canvas.getObjects().find((o) => o.data?.nodeId === 'box')!
    board.canvas.setActiveObject(box)
    store().updateObjectProperty('stroke', RED)
    await store().finishComponentEdit()
    expect(boxOf('source')).toMatchObject({ fill: WHITE, stroke: RED, data: labelOf('保存する') })
    expect(boxOf('changed')).toMatchObject({
      fill: GREEN,
      stroke: RED,
      data: labelOf('変えた文字'),
    })
    expect(getObjectSize(board.find('changed'))).toEqual(CHANGED_SIZE)
  })

  it('元の部品に合わせると、大きさも文字も元に戻る', async () => {
    board.select('changed')
    await store().resetInstance()
    const changed = board.find('changed')
    expect(getObjectSize(changed)).toEqual({ width: 140, height: 90 })
    expect(changed.data?.size).toBeUndefined()
    expect(boxOf('changed')).toMatchObject({ fill: WHITE, data: labelOf('保存する') })
  })
})
