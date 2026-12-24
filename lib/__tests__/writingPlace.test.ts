import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { FRAME_RENAME_EVENT } from '../canvas/events'
import { selectObjects } from '../editor/objectGraph'
import { openAt } from '../editor/openTarget'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { createSticky } from '../editor/sticky'
import { findWritingPlace, startWritingIn } from '../editor/writingPlace'
import type { SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { setLabel } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { createTextAt } from '../text/createText'
import { getActiveTarget } from '../text/editingOwner'
import { getActiveEditor, stopTextEditing } from '../text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
// 中央 (400, 300)。角は、中の文字を書く範囲から外れる
const LARGE: SceneBox = { left: 50, top: 50, width: 700, height: 500 }
const CENTER = { x: 400, y: 300 }
const CORNER = { x: 80, y: 80 }

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const add = <T extends fabric.Object>(obj: T): T => {
  store().insertObjects([obj])
  return obj
}
const addBox = (box: SceneBox, { fill = '#ffffff', text = '' } = {}): fabric.Object => {
  const obj = createBoxShape('rectangle', box, STYLE)
  obj.set({ fill })
  if (text) setLabel(obj, { text })
  return add(obj)
}
const addHollow = (box: SceneBox, text = '') => addBox(box, { fill: 'transparent', text })
const addText = (x: number, y: number, text: string) => add(createTextAt({ x, y }, { text }))
const nodeAt = (point: Point2D, margin?: number) =>
  findWritingPlace(canvas, point, margin)?.node ?? null
const layerOf = (obj: fabric.Object) => store().layers.find((l) => l.objectId === obj.data?.id)!
const group = (objects: fabric.Object[]): fabric.Group => {
  selectObjects(canvas, objects)
  store().groupSelection()
  return canvas.getObjects().find((o) => o.type === 'group') as fabric.Group
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  canvas.requestRenderAll = () => canvas
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    openGroupIds: [],
    componentEdit: null,
    history: [],
    historyIndex: -1,
  })
})
afterEach(() => {
  stopTextEditing(canvas)
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('押した所で書ける文字を探す', () => {
  it('文字の上なら、その文字', () => {
    const text = addText(100, 100, 'あいう')
    expect(nodeAt({ x: 110, y: 100 })).toBe(text)
    expect(nodeAt({ x: 300, y: 100 })).toBeNull()
  })

  it('文字のすぐ外は、指定した幅まで文字の上とみなす（画面上の幅で決める）', () => {
    const text = addText(100, 100, 'あいう')
    const beside = { x: 100 + (text.width ?? 0) + 5, y: 100 }
    expect(nodeAt(beside)).toBeNull()
    expect(nodeAt(beside, 6)).toBe(text)
    canvas.setZoom(2)
    expect(nodeAt(beside, 6)).toBeNull()
  })

  it('付箋は、どこを押しても中に書く', () => {
    const sticky = add(createSticky({ x: 200, y: 200 }, '#FEF3B5'))
    expect(nodeAt({ x: 280, y: 280 })).toBe(sticky)
  })

  it('図形は、中の文字の場所の近くを押したときだけ中に書く', () => {
    const box = addBox(LARGE)
    expect(nodeAt(CENTER)).toBe(box)
    expect(nodeAt({ x: CENTER.x + 150, y: CENTER.y })).toBe(box)
    expect(nodeAt({ x: CENTER.x + 170, y: CENTER.y })).toBeNull()
    expect(nodeAt(CORNER)).toBeNull()
  })

  it('近いかどうかは、画面上の距離で決める', () => {
    const box = addBox(LARGE)
    canvas.setZoom(0.4)
    expect(nodeAt({ x: CENTER.x + 300, y: CENTER.y })).toBe(box)
    canvas.setZoom(2)
    expect(nodeAt({ x: CENTER.x + 100, y: CENTER.y })).toBeNull()
  })

  it('左にそろえた文字では、左端からの距離で決める', () => {
    const box = addBox(LARGE)
    setLabel(box, { align: 'left', text: '左' })
    expect(nodeAt({ x: 90, y: CENTER.y })).toBe(box)
    expect(nodeAt({ x: CENTER.x, y: CENTER.y })).toBeNull()
  })

  it('傾いた図形でも、描かれている文字の場所から測る', () => {
    const box = addBox(LARGE)
    setLabel(box, { align: 'left', text: '左' })
    box.rotate(90)
    box.setCoords()
    // 右へ90度回すと、左端の文字は上に来る
    expect(nodeAt({ x: CENTER.x, y: -30 })).toBe(box)
    expect(nodeAt({ x: 90, y: CENTER.y })).toBeNull()
  })

  it('線は、上に書いた文字を押したときだけ', () => {
    const line = add(createLinear('arrow', { x: 100, y: 200 }, { x: 500, y: 200 }, STYLE))
    expect(nodeAt({ x: 300, y: 200 })).toBeNull()
    setLabel(line, { text: '線' })
    expect(nodeAt({ x: 300, y: 200 })).toBe(line)
    expect(nodeAt({ x: 120, y: 200 })).toBeNull()
  })

  it('重なっている図形では、押した所を囲むいちばん小さいものに書く', () => {
    const small = addHollow({ left: 340, top: 270, width: 120, height: 60 })
    const large = addHollow({ left: 200, top: 150, width: 400, height: 300 })
    expect(nodeAt(CENTER)).toBe(small)
    expect(nodeAt({ x: 400, y: 380 })).toBe(large)
    const filled = addBox(LARGE)
    expect(nodeAt(CENTER)).toBe(filled)
  })

  it('塗りの無い図形で囲んだ文字は、文字を優先する', () => {
    const text = addText(380, 300, '囲んだ語')
    addHollow({ left: 380, top: 285, width: 40, height: 30 })
    expect(nodeAt({ x: 400, y: 300 })).toBe(text)
  })

  it('画像の上では書かず、ペンの線は通り抜ける', () => {
    const box = addBox({ left: 300, top: 200, width: 200, height: 200 })
    add(
      new fabric.Path('M 300 200 L 500 400', {
        fill: undefined,
        stroke: '#000',
        data: { id: 'pen' },
      })
    )
    expect(nodeAt(CENTER)).toBe(box)
    const image = new fabric.Image(document.createElement('img'), { width: 200, height: 200 })
    image.set({ left: 300, top: 200, data: { id: 'image' } })
    add(image)
    expect(nodeAt(CENTER)).toBeNull()
  })

  it('隠した要素とロックした要素には書かない', () => {
    const text = addText(100, 100, 'あいう')
    const point = { x: 110, y: 100 }
    store().toggleLayerLock(layerOf(text).id)
    expect(nodeAt(point)).toBeNull()
    store().toggleLayerLock(layerOf(text).id)
    expect(nodeAt(point)).toBe(text)
    text.set({ visible: false })
    expect(nodeAt(point)).toBeNull()
  })

  it('部品の編集中は、その部品の外にある文字には書かない', () => {
    const text = addText(100, 100, 'あいう')
    useCanvasStore.setState({
      componentEdit: {
        componentId: 'c',
        pageId: 'p',
        baselineIds: [text.data!.id!],
        layerName: '',
      } as never,
    })
    expect(nodeAt({ x: 110, y: 100 })).toBeNull()
  })
})

describe('グループと部品の中の文字', () => {
  const box: SceneBox = { left: 100, top: 100, width: 200, height: 100 }

  it('グループの中では、文字のある図形にだけ書き、グループを開いて書き始める', () => {
    const written = addBox(box, { text: '文字' })
    const empty = addBox({ ...box, left: 400 })
    const opened = group([written, empty])
    expect(nodeAt({ x: 500, y: 150 })).toBeNull()
    const place = findWritingPlace(canvas, { x: 200, y: 150 })!
    expect(place).toEqual({ node: written, owner: written })
    expect(startWritingIn(canvas, place)).toBe(true)
    expect(store().openGroupIds).toEqual([opened.data?.id])
    expect(getActiveTarget(canvas)).toBe(written)
  })

  it('部品の中の文字は、その部品の変更として書く', async () => {
    selectObjects(canvas, [addBox(box, { text: '文字' }), addBox({ ...box, left: 400 })])
    await store().createComponentFromSelection()
    const [instance] = canvas.getObjects() as fabric.Group[]
    const place = findWritingPlace(canvas, { x: 200, y: 150 })!
    expect(place.owner).toBe(instance)
    expect(place.node.data?.label?.text).toBe('文字')
    expect(startWritingIn(canvas, place)).toBe(true)
    expect(getActiveTarget(canvas)).toBe(instance)
    expect(nodeAt({ x: 500, y: 150 })).toBeNull()
  })
})

describe('ダブルクリックで開く', () => {
  const countTexts = () => canvas.getObjects().filter((o) => o.type === 'textbox').length

  // 塗りの無い図形の内側は、対象が渡されても渡されなくても同じになる
  it.each([
    ['図形が渡されたとき', true],
    ['何も渡されないとき', false],
  ])('塗りの無い図形の内側: %s', (_, isPassed) => {
    const hollow = addHollow(LARGE)
    const target = isPassed ? hollow : null
    openAt(canvas, target, CENTER)
    expect(getActiveTarget(canvas)).toBe(hollow)
    stopTextEditing(canvas)
    openAt(canvas, target, CORNER)
    const text = getActiveEditor(canvas)!
    expect(text).not.toBe(hollow)
    expect(text.left).toBe(CORNER.x)
    expect(store().layers).toHaveLength(2)
  })

  it('塗りの無い図形の縁を押したときは、文字が離れていてもその図形に書く', () => {
    const hollow = addHollow(LARGE)
    openAt(canvas, hollow, { x: LARGE.left + 2, y: LARGE.top + 100 })
    expect(getActiveTarget(canvas)).toBe(hollow)
  })

  it('塗った図形は、文字が離れていてもその図形に書く', () => {
    const box = addBox(LARGE)
    openAt(canvas, box, CORNER)
    expect(getActiveTarget(canvas)).toBe(box)
  })

  it('下の図形を押したことになっていても、手前の小さい枠に書く', () => {
    const card = addBox(LARGE)
    const button = addHollow({ left: 100, top: 400, width: 120, height: 40 })
    openAt(canvas, card, { x: 160, y: 420 })
    expect(getActiveTarget(canvas)).toBe(button)
  })

  it('枠の中を通る線は、枠ではなく線に書く', () => {
    addHollow(LARGE)
    const line = add(createLinear('arrow', { x: 100, y: 300 }, { x: 700, y: 300 }, STYLE))
    openAt(canvas, line, CENTER)
    expect(getActiveTarget(canvas)).toBe(line)
  })

  it('グループでは中へ入り、フレームの内側では新しい文字を書く', () => {
    const opened = group([
      addBox({ left: 100, top: 100, width: 100, height: 60 }, { text: 'a' }),
      addBox({ left: 300, top: 100, width: 100, height: 60 }),
    ])
    openAt(canvas, opened, { x: 150, y: 130 })
    expect(store().openGroupIds).toEqual([opened.data?.id])
    expect(getActiveEditor(canvas)).toBeNull()
    store().exitAllGroups()

    const frame = add(createBoxShape('frame', LARGE, STYLE))
    canvas.sendToBack(frame)
    const renamed = vi.fn()
    canvas.on(FRAME_RENAME_EVENT, renamed)
    openAt(canvas, frame, { x: 400, y: 400 })
    expect(countTexts()).toBe(1)
    expect(renamed).not.toHaveBeenCalled()
  })
})
