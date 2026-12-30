import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setupCanvasContext } from '@/tests/canvasContext'
import {
  countCells,
  DEFAULT_MOSAIC_SIZE,
  getMosaicSize,
  installMosaicRendering,
  MAX_MOSAIC_SIZE,
  MIN_MOSAIC_SIZE,
} from '../canvas/mosaic'
import { installRenderHooks } from '../canvas/renderHooks'
import { getBoardMenu } from '../commands/boardMenu'
import { applyProperty } from '../editor/applyProperty'
import { typeNameOf } from '../editor/layerNames'
import { getPaintedColorKeys, readObjectProps } from '../editor/objectProps'
import { createBoxShape } from '../editor/shapeFactory'
import { canBeMark } from '../frames/marks'
import { canHaveLabel } from '../label/shapeLabel'
import { useCanvasStore } from '../store'

const store = () => useCanvasStore.getState()
const createMosaic = () =>
  createBoxShape(
    'mosaic',
    { left: 0, top: 0, width: 100, height: 50 },
    { defaults: store().styleDefaults, theme: 'light' }
  )

setupCanvasContext()

describe('モザイク', () => {
  it('粗さだけを持ち、色・文字・不透明度は変えられない', () => {
    const mosaic = createMosaic()
    const props = readObjectProps(mosaic)
    expect(props).toMatchObject({ kind: 'mosaic', mosaicSize: DEFAULT_MOSAIC_SIZE, width: 100 })
    expect([props.fill, props.stroke, props.opacity, props.fontSize]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect(getPaintedColorKeys(mosaic)).toEqual([])
    expect(canHaveLabel(mosaic)).toBe(false)
    expect(typeNameOf(mosaic)).toBe('モザイク')
    applyProperty(mosaic, 'opacity', 0.2, 'light')
    expect(mosaic.opacity).toBe(1)
    applyProperty(mosaic, 'mosaicSize', 32, 'light')
    expect(getMosaicSize(mosaic)).toBe(32)
  })

  it.each([
    [undefined, DEFAULT_MOSAIC_SIZE],
    [NaN, DEFAULT_MOSAIC_SIZE],
    ['8', DEFAULT_MOSAIC_SIZE],
    [0, MIN_MOSAIC_SIZE],
    [1e9, MAX_MOSAIC_SIZE],
  ])('粗さが %s のデータも描ける', (mosaicSize, expected) => {
    const rect = new fabric.Rect({ data: { type: 'mosaic', mosaicSize: mosaicSize as number } })
    expect(getMosaicSize(rect)).toBe(expected)
  })

  it('ます目は、1つ以上で、増えすぎない', () => {
    expect([countCells(1, 16), countCells(160, 16), countCells(1e6, 4)]).toEqual([1, 10, 256])
  })

  it('半透明のデータでも、下の内容を読み取れるよう、別の紙には描かない', () => {
    installRenderHooks()
    installMosaicRendering()
    const mosaic = createMosaic()
    mosaic.opacity = 0.5
    expect((mosaic as unknown as { shouldCache: () => boolean }).shouldCache()).toBe(false)
  })

  it('SVG では、薄くしたグループの奥に、透けない四角を敷く', () => {
    installMosaicRendering()
    const group = new fabric.Group([createMosaic()])
    const covers = () => group.toSVG().split(' fill="#9a9a9a" />').length - 1
    expect(covers()).toBe(0)
    group.opacity = 0.5
    expect(covers()).toBe(1)
  })

  it('自動で並べるフレームでは、並びに入れず、載っている要素と一緒に動く', () => {
    expect(canBeMark(createMosaic())).toBe(true)
  })
})

describe('画像にする操作のメニュー', () => {
  beforeEach(() => {
    const canvas = new fabric.Canvas(null)
    canvas.requestRenderAll = () => canvas
    const mosaic = createMosaic()
    canvas.add(mosaic)
    canvas.setActiveObject(mosaic)
    useCanvasStore.setState({ fabricCanvas: canvas })
  })
  afterEach(() => {
    localStorage.clear()
    useCanvasStore.setState({
      fabricCanvas: null,
      imageStyle: { isRounded: false, radius: 24 },
    })
  })
  const labels = () =>
    getBoardMenu(false)
      .flat()
      .map(({ label }) => label)

  it('角丸を選んでいる間は、名前で分かる', () => {
    expect(labels()).toContain('JPG で保存')
    store().setImageStyle({ isRounded: true })
    expect(labels()).toEqual(
      expect.arrayContaining(['JPG で保存（角丸）', '画像としてコピー（角丸）', '画像の形を選ぶ…'])
    )
  })

  it('選んだ形は、次に開いたときも使う。壊れた値は使わない', () => {
    store().setImageStyle({ isRounded: true, radius: 40 })
    useCanvasStore.setState({ imageStyle: { isRounded: false, radius: 1 } })
    store().loadSavedImageStyle()
    expect(store().imageStyle).toEqual({ isRounded: true, radius: 40 })
    localStorage.setItem('twb-image-style', '{"isRounded":true,"radius":-5}')
    store().loadSavedImageStyle()
    expect(store().imageStyle).toEqual({ isRounded: true, radius: 24 })
  })
})
