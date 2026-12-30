import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import type { ComponentDefinition } from '../components/componentTypes'
import { createLayersFor } from '../editor/layerFactory'
import {
  copySelectionAsImage,
  exportJson,
  exportPng,
  exportSvg,
  importBoardFile,
  saveSelectionAsImage,
  saveSelectionAsJpg,
} from '../editor/exportBoard'
import { installLabelRendering } from '../label/labelRender'
import type { Page } from '../storeHelpers'
import { getSceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { createEmptyTokensData, STARTER_TOKENS } from '../tokens/tokenConstants'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

// 書き出す範囲のまわりの余白と、画像の細かさ
const MARGIN = 32
const IMAGE_SCALE = 2
// 端末によっては、これより大きな画像を作れない
const MAX_IMAGE_SIDE = 8192
const MAX_IMAGE_PIXELS = 16_777_216

interface ExportedPage {
  name?: string
  notes?: string
  canvas: { objects: { data?: { id?: string } }[] } | null
  layers?: { id: string }[]
}
interface ExportedFile {
  pages: ExportedPage[]
  components: { id: string }[]
  tokens: { tokens: { name: string }[] }
}

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 800, height: 600 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const addShape = (id: string, left: number, top: number, size = 100) => {
  const rect = new fabric.Rect({ left, top, width: size, height: size, strokeWidth: 0 })
  rect.data = { id }
  canvas.add(rect)
  useCanvasStore.setState((s) => ({ layers: [...createLayersFor(rect), ...s.layers] }))
  return rect
}

// jsdom の Blob には text() が無い
const readBlob = (blob: Blob): Promise<string> =>
  new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.readAsText(blob)
  })

const readSvg = async (): Promise<SVGSVGElement> => {
  const text = await readBlob(exportSvg(canvas)!)
  return new DOMParser().parseFromString(text, 'image/svg+xml')
    .documentElement as unknown as SVGSVGElement
}

const readJson = async () => JSON.parse(await readBlob(exportJson(canvas))) as ExportedFile

const fileOf = (content: unknown): File =>
  ({
    text: async () => (typeof content === 'string' ? content : JSON.stringify(content)),
  }) as unknown as File

const page = (id: string, name: string, patch: Partial<Page> = {}): Page => ({
  id,
  name,
  canvasData: null,
  layers: [],
  ...patch,
})

const contentOf = (id: string) => ({
  objects: [{ type: 'rect', left: 0, top: 0, width: 10, height: 10, data: { id } }],
})

setupCanvasContext()
installLabelRendering()
beforeEach(() => {
  canvas = createCanvas()
  useCanvasStore.setState({
    fabricCanvas: canvas,
    pages: [page('page-1', 'ページ 1')],
    currentPageId: 'page-1',
    loadedPageId: 'page-1',
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    tokensData: createEmptyTokensData(),
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('SVG の書き出し', () => {
  it('画面に見えている範囲ではなく、置いたもの全体に余白を付けた範囲になる', async () => {
    addShape('a', -500, -300)
    addShape('b', 1000, 700)
    canvas.setViewportTransform([2, 0, 0, 2, 999, 999])
    const svg = await readSvg()
    const width = 1600 + MARGIN * 2
    const height = 1100 + MARGIN * 2
    expect(svg.getAttribute('viewBox')).toBe(`${-500 - MARGIN} ${-300 - MARGIN} ${width} ${height}`)
    expect(svg.getAttribute('width')).toBe(String(width))
  })

  it('背景の色が、書き出した範囲の全体に付く', async () => {
    addShape('a', 500, 300)
    canvas.backgroundColor = '#123456'
    const background = (await readSvg()).querySelector('rect')!
    expect(background.getAttribute('fill')).toBe('#123456')
    expect([background.getAttribute('x'), background.getAttribute('y')]).toEqual([
      String(500 - MARGIN),
      String(300 - MARGIN),
    ])
  })

  it('隠したものや描きかけのものは、範囲にも中身にも入らない', async () => {
    addShape('a', 0, 0)
    addShape('hidden', 2000, 0).visible = false
    addShape('draft', 0, 2000).excludeFromExport = true
    const svg = await readSvg()
    expect(svg.getAttribute('viewBox')).toBe(
      `${-MARGIN} ${-MARGIN} ${100 + MARGIN * 2} ${100 + MARGIN * 2}`
    )
    // 背景は付けていないので、図形の1つだけになる
    expect(svg.querySelectorAll('g > rect')).toHaveLength(1)
  })

  it('グループの中で隠した図形の文字は、書き出さない', async () => {
    const labeled = (id: string, text: string) => {
      const shape = addShape(id, 0, 0)
      shape.data = { id, label: { text, fontSize: 16, align: 'center' } }
      return shape
    }
    const shapes = [labeled('a', 'HIDDEN'), labeled('b', 'SHOWN')]
    canvas.setActiveObject(new fabric.ActiveSelection(shapes, { canvas }))
    store().groupSelection()
    shapes[0].visible = false
    const svg = await readSvg()
    expect(svg.textContent).toContain('SHOWN')
    expect(svg.textContent).not.toContain('HIDDEN')
  })

  it('何も置いていなければ、書き出すものが無い', () => {
    expect(exportSvg(canvas)).toBeNull()
  })

  it('グループの中を編集している間でも、グループにまとまった形で書き出し、編集は続けられる', async () => {
    const [a, b] = [addShape('a', 0, 0), addShape('b', 200, 0)]
    canvas.setActiveObject(new fabric.ActiveSelection([a, b], { canvas }))
    store().groupSelection()
    store().revealObject('a')
    const svg = await readSvg()
    expect(svg.querySelectorAll('g > g > rect')).toHaveLength(2)
    expect(store().openGroupIds).toHaveLength(1)
    expect(canvas.getObjects()).toEqual([a, b])
  })
})

describe('PNG の書き出し', () => {
  // 実際には描かず、描こうとした範囲（画面の座標）と倍率だけを調べる
  const drawn = (dataUrl = `data:image/png;base64,${btoa('image')}`) => {
    const image = document.createElement('canvas')
    image.toDataURL = () => dataUrl
    const draw = vi.fn((_multiplier?: number, _box?: unknown) => image)
    canvas.toCanvasElement = draw as unknown as typeof canvas.toCanvasElement
    const blob = exportPng(canvas)
    const [multiplier, area] = (draw.mock.lastCall ?? []) as [
      number,
      { left: number; top: number; width: number; height: number },
    ]
    return { blob, multiplier, area }
  }

  it('置いたもの全体に余白を付けた範囲を、2倍の細かさで描く', () => {
    addShape('a', 100, 50)
    addShape('b', 300, 250)
    const { multiplier, area } = drawn()
    expect(multiplier).toBe(IMAGE_SCALE)
    expect(area).toEqual({
      left: 100 - MARGIN,
      top: 50 - MARGIN,
      width: 300 + MARGIN * 2,
      height: 300 + MARGIN * 2,
    })
  })

  it('描いた画像を、そのまま PNG のファイルにする', async () => {
    addShape('a', 0, 0)
    const blob = drawn().blob!
    expect(blob.type).toBe('image/png')
    expect(await readBlob(blob)).toBe('image')
  })

  it('画像を作れなかったときは、空のファイルを渡さず例外にする', () => {
    addShape('a', 0, 0)
    expect(() => drawn('data:,')).toThrow()
  })

  it('画面を拡大していても、画像の大きさは変わらない', () => {
    addShape('a', 100, 50)
    const before = drawn()
    canvas.setViewportTransform([3, 0, 0, 3, -500, 20])
    const after = drawn()
    expect(after.area.width * after.multiplier).toBeCloseTo(before.area.width * before.multiplier)
    expect(after.area.left).toBeCloseTo((100 - MARGIN) * 3 - 500)
  })

  it.each([
    ['広いボード', 50000, 20000],
    ['細長いボード', 50000, 0],
  ])('%s は、端末で作れる大きさまで縮めて描く', (_label, left, top) => {
    addShape('a', 0, 0)
    addShape('b', left, top)
    const { multiplier, area } = drawn()
    const [width, height] = [area.width * multiplier, area.height * multiplier]
    expect(Math.max(width, height)).toBeLessThanOrEqual(MAX_IMAGE_SIDE)
    expect(width * height).toBeLessThanOrEqual(MAX_IMAGE_PIXELS)
  })

  it('何も置いていなければ、書き出すものが無い', () => {
    expect(drawn().blob).toBeNull()
  })
})

describe('JSON の書き出し', () => {
  it('すべてのページを、名前とメモと一緒に書き出す', async () => {
    useCanvasStore.setState({
      pages: [
        page('page-1', '表紙'),
        page('page-2', '本文', { canvasData: JSON.stringify(contentOf('x')), notes: '確認中' }),
        page('page-3', '空のページ'),
      ],
    })
    const { pages } = await readJson()
    expect(pages.map((p) => p.name)).toEqual(['表紙', '本文', '空のページ'])
    expect(pages[1]).toMatchObject({ notes: '確認中', canvas: contentOf('x') })
    expect(pages[2].canvas).toBeNull()
  })

  it('開いているページは、まだ保存していない変更も書き出す', async () => {
    addShape('unsaved', 0, 0)
    const [current] = (await readJson()).pages
    expect(current.canvas?.objects.map((o) => o.data?.id)).toEqual(['unsaved'])
    expect(current.layers?.map((l) => l.id)).toEqual(['unsaved'])
  })

  it('壊れていて開けないページがあっても、ほかのページは書き出せる', async () => {
    const readable = page('page-3', '本文', { canvasData: JSON.stringify(contentOf('x')) })
    useCanvasStore.setState((s) => ({
      pages: [...s.pages, page('page-2', '壊れたページ', { canvasData: '{broken' }), readable],
    }))
    const { pages } = await readJson()
    expect(pages[1]).toMatchObject({ name: '壊れたページ', canvas: null })
    expect(pages[2].canvas).toEqual(contentOf('x'))
  })

  it('部品とトークンも書き出す', async () => {
    useCanvasStore.setState({ components: [{ id: 'button' } as ComponentDefinition] })
    store().addStarterTokens()
    const { components, tokens } = await readJson()
    expect(components.map((c) => c.id)).toEqual(['button'])
    expect(tokens.tokens).toHaveLength(STARTER_TOKENS.length)
  })
})

describe('JSON の読み込み', () => {
  it('いまのページを残したまま、後ろに加えて、加えた最初のページを開く', async () => {
    addShape('a', 0, 0)
    await importBoardFile(
      fileOf({
        pages: [
          { name: '読んだ1', canvas: contentOf('x'), layers: [], notes: 'メモ' },
          { name: '読んだ2', canvas: null, layers: [] },
        ],
      })
    )
    const { pages, currentPageId } = store()
    expect(pages.map((p) => p.name)).toEqual(['ページ 1', '読んだ1', '読んだ2'])
    expect(pages[1].id).toBe(currentPageId)
    expect(pages[1].notes).toBe('メモ')
    expect(JSON.parse(pages[1].canvasData!)).toEqual(contentOf('x'))
  })

  it('読み込む前に開いていたページの、まだ保存していない変更も残る', async () => {
    addShape('unsaved', 0, 0)
    await importBoardFile(fileOf({ pages: [{ name: '読んだ', canvas: null }] }))
    expect(store().pages[0].canvasData).toContain('unsaved')
  })

  it('何も置いていないボードなら、空のページを残さず置き換える', async () => {
    await importBoardFile(fileOf({ pages: [{ name: '読んだ', canvas: contentOf('x') }] }))
    expect(store().pages.map((p) => p.name)).toEqual(['読んだ'])
  })

  it('何も置いていなくても、メモを書いていれば残す', async () => {
    store().updatePageNotes('page-1', '書きかけのメモ')
    await importBoardFile(fileOf({ pages: [{ name: '読んだ', canvas: null }] }))
    expect(store().pages.map((p) => p.name)).toEqual(['ページ 1', '読んだ'])
  })

  it('同じ名前のページがあれば、見分けられる名前になる', async () => {
    addShape('a', 0, 0)
    await importBoardFile(
      fileOf({
        pages: [
          { name: 'ページ 1', canvas: null },
          { name: 'ページ 1', canvas: null },
        ],
      })
    )
    expect(store().pages.map((p) => p.name)).toEqual(['ページ 1', 'ページ 1 (2)', 'ページ 1 (3)'])
  })

  it('1ページ分だけの以前の形式も、部品やトークンが無くても読める', async () => {
    addShape('a', 0, 0)
    const layers = [{ id: 'x', objectId: 'x', name: '図形', type: 'RECTANGLE' }]
    await importBoardFile(fileOf({ canvas: contentOf('x'), layers }))
    const added = store().pages[1]
    expect(added.name).toBe('ページ 2')
    expect(added.layers.map((l) => l.id)).toEqual(['x'])
    expect(store().tokensData).toEqual(createEmptyTokensData())
  })

  it('形の合わない名前・メモ・レイヤーは使わない', async () => {
    addShape('a', 0, 0)
    const layers = [{ id: 'x', objectId: 'x', name: '図形', type: 'UNKNOWN' }]
    await importBoardFile(
      fileOf({ pages: [{ name: { a: 1 }, notes: ['x'], canvas: contentOf('x'), layers }] })
    )
    const added = store().pages[1]
    expect(added).toMatchObject({ name: 'ページ 2', layers: [] })
    expect(added.notes).toBeUndefined()
  })

  it('書き出したファイルを読み込むと、同じ内容のページになる', async () => {
    addShape('a', 10, 20)
    const exported = await readJson()
    await importBoardFile(fileOf(exported))
    const added = store().pages[1]
    expect(JSON.parse(added.canvasData!)).toEqual(exported.pages[0].canvas)
    expect(added.layers).toEqual(exported.pages[0].layers)
  })

  it('部品の編集中は、部品もトークンも取り込まずに知らせる', async () => {
    const component = { id: 'c1', name: '部品' } as ComponentDefinition
    useCanvasStore.setState({ componentEdit: { componentId: 'c0' } as never, notice: null })
    await importBoardFile(
      fileOf({
        pages: [{ name: '読んだ', canvas: null }],
        components: [component],
        tokens: { ...createEmptyTokensData(), tokens: STARTER_TOKENS },
      })
    )
    expect(store().components).toEqual([])
    expect(store().tokensData).toEqual(createEmptyTokensData())
    expect(store().pages).toHaveLength(1)
    expect(store().notice?.text).toBe('部品の編集を終えてから読み込んでください')
  })

  it.each([
    ['JSON ではないファイル', 'not json'],
    ['ほかのツールの JSON', { items: [] }],
    ['中身の無い一覧', { pages: [] }],
    ['ページの形が違うもの', { pages: [{ name: 'x', canvas: 'text' }] }],
    ['要素の一覧が無いページ', { pages: [{ name: 'x', canvas: {} }] }],
    ['空の値', null],
  ])('%s は例外になり、いまのページは変わらない', async (_label, content) => {
    addShape('a', 0, 0)
    const { pages } = store()
    await expect(importBoardFile(fileOf(content))).rejects.toThrow()
    expect(store().pages).toBe(pages)
  })
})

describe('選んだものを画像にする', () => {
  let saved: string[]
  const rename = (objectId: string, name: string) =>
    useCanvasStore.setState((s) => ({
      layers: s.layers.map((l) => (l.objectId === objectId ? { ...l, name } : l)),
    }))
  const select = (...objects: fabric.Object[]) =>
    canvas.setActiveObject(
      objects.length === 1 ? objects[0] : new fabric.ActiveSelection(objects, { canvas })
    )

  beforeEach(() => {
    saved = []
    useCanvasStore.setState({ notice: null })
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      saved.push(this.download)
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('1つならレイヤーの、複数ならページの名前で保存する', () => {
    const [a, b] = [addShape('a', 0, 0), addShape('b', 200, 0)]
    rename('a', 'ロゴ')
    select(a)
    saveSelectionAsImage(canvas)
    select(a, b)
    saveSelectionAsImage(canvas)
    expect(saved).toEqual(['ロゴ.png', 'ページ 1.png'])
    expect(store().notice).toBeNull()
  })

  it('ファイルの名前に使えない文字は除き、何も残らなければ日時の名前にする', () => {
    const a = addShape('a', 0, 0)
    select(a)
    rename('a', '..案A/B: "最終"?')
    saveSelectionAsImage(canvas)
    rename('a', '///')
    saveSelectionAsImage(canvas)
    expect(saved[0]).toBe('案A B 最終.png')
    expect(saved[1]).toMatch(/^whiteboard-.+\.png$/)
  })

  it('掛かっているモザイクは、選んでいなくても一緒に描く。奥や、離れたものは描かない', () => {
    const cover = (id: string, left: number) => {
      const rect = addShape(id, left, 0, 50)
      rect.data = { id, type: 'mosaic' }
    }
    cover('behind', 0)
    const photo = addShape('photo', 0, 0)
    addShape('other', 0, 0)
    cover('front', 20)
    cover('far', 900)
    select(photo)
    let drawn: (string | undefined)[] = []
    vi.spyOn(canvas, 'toCanvasElement').mockImplementation(() => {
      drawn = canvas.getObjects().map((o) => o.data?.id)
      return document.createElement('canvas')
    })
    saveSelectionAsJpg(canvas)
    expect(drawn).toEqual(['photo', 'front'])
    expect(saved[0]).toMatch(/\.jpg$/)
  })

  it('グループに入れたモザイクも、グループのほかの中身は描かずに、同じ場所へ掛ける', () => {
    const photo = addShape('photo', 0, 0)
    const mosaic = new fabric.Rect({ left: 20, top: 10, width: 40, height: 30, strokeWidth: 0 })
    mosaic.data = { type: 'mosaic', mosaicSize: 8 }
    const other = new fabric.Rect({ left: 60, top: 60, width: 10, height: 10, strokeWidth: 0 })
    const inner = new fabric.Group([mosaic, other], { data: { id: 'inner' } })
    const group = new fabric.Group([inner], { data: { id: 'group' } })
    group.set({ scaleX: 2 })
    canvas.add(group)
    const before = getSceneBox(mosaic)
    select(photo)
    let drawn: fabric.Object[] = []
    vi.spyOn(canvas, 'toCanvasElement').mockImplementation(() => {
      drawn = [...canvas.getObjects()]
      return document.createElement('canvas')
    })
    saveSelectionAsJpg(canvas)
    expect(drawn).toHaveLength(2)
    expect(drawn[1].data).toEqual({ type: 'mosaic', mosaicSize: 8 })
    const after = getSceneBox(drawn[1])
    expect(after.left).toBeCloseTo(before.left)
    expect(after.top).toBeCloseTo(before.top)
    expect(after.width).toBeCloseTo(before.width)
    inner.visible = false
    saveSelectionAsJpg(canvas)
    expect(drawn).toHaveLength(1)
  })

  it('コピーできたか、代わりに保存したかを知らせる', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('ClipboardItem', class {})
    vi.stubGlobal('navigator', { clipboard: { write } })
    select(addShape('a', 0, 0))
    await copySelectionAsImage(canvas)
    expect(store().notice?.text).toBe('画像をコピーしました')
    expect(saved).toEqual([])
    write.mockRejectedValue(new Error('NotAllowed'))
    await copySelectionAsImage(canvas)
    expect(store().notice?.text).toBe('画像を保存しました')
    expect(saved).toHaveLength(1)
  })
})
