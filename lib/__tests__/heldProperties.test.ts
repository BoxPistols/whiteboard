import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupComponentBoard } from '@/tests/componentBoard'
import { setLabel } from '../label/shapeLabel'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '../slices/themeSlice'
import { useCanvasStore } from '../store'
import type { BindableProp } from '../tokens/tokenConstants'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const BLUE = '#2E7DE1'
const store = () => useCanvasStore.getState()
const board = setupComponentBoard()
const box = (left: number) => ({ left, top: 0, width: 100, height: 60 })
const createBlue = (): string => store().createToken('color', { value: BLUE })
const valuesOf = (id: string | undefined) =>
  store().tokensData.tokens.find((t) => t.id === id)?.values

// 四角・矢印・付箋・文字・ペン・写真を1つずつ置く
const placeAll = () => {
  board.shape('shape', box(0))
  board.arrow('arrow', [0, 100], [100, 100])
  board.shape('sticky', box(200), 'sticky')
  board.text('text', '文字', 0, 200)
  board.add(
    new fabric.Path('M 0 0 L 50 50', { fill: '', stroke: '#000000', strokeWidth: 3 }),
    'pen'
  )
  board.add(new fabric.Image('', { left: 400, top: 0, width: 50, height: 50 }), 'photo')
  board.select('shape', 'arrow', 'sticky', 'text', 'pen', 'photo')
}
const read = (key: 'fill' | 'stroke') =>
  ['shape', 'arrow', 'sticky', 'text', 'pen', 'photo'].filter((id) => board.find(id)[key] === BLUE)

describe('まとめて選んだ要素の色を変える', () => {
  beforeEach(placeAll)

  it.each([
    ['色を選ぶ', (key: BindableProp) => store().updateObjectProperty(key, BLUE)],
    ['トークンを当てる', (key: BindableProp) => store().bindObjectProperty(key, createBlue())],
  ])('%s: 塗りは塗りを持つもの、線は線を持つものだけが変わる', (name, change) => {
    change('stroke')
    // 矢印は、軸と矢じりを同じ色に保つ
    expect(read('fill')).toEqual(['arrow'])
    expect(read('stroke')).toEqual(['shape', 'arrow', 'pen'])
    expect(board.find('photo').strokeWidth).toBeFalsy()
    change('fill')
    // 付箋の色は、専用の色だけから選ぶ
    expect(read('fill')).toEqual(
      name === '色を選ぶ' ? ['shape', 'arrow', 'sticky'] : ['shape', 'arrow']
    )
    change('textFill')
    expect(read('fill')).toContain('text')
  })

  it('線の太さと破線は、付箋・文字・写真には付かない', () => {
    store().updateObjectProperty('strokeWidth', 9)
    store().updateObjectProperty('isDashed', true)
    const widths = ['shape', 'arrow', 'pen'].map((id) => board.find(id).strokeWidth)
    expect(widths).toEqual([9, 9, 9])
    ;['sticky', 'text', 'photo'].forEach((id) => {
      expect(board.find(id).strokeWidth).not.toBe(9)
      expect(board.find(id).data?.isDashed).toBeFalsy()
    })
  })
})

describe('グループにトークンを当てる', () => {
  beforeEach(() => {
    board.shape('a', box(0))
    board.arrow('b', [0, 100], [100, 100])
    board.select('a', 'b')
    store().groupSelection()
  })

  it('中の要素が持つ項目に当てられ、もう一度押すと外れる', () => {
    expect(store().selectedObjectProps?.bindable).toEqual([
      'fill',
      'stroke',
      'textFill',
      'strokeWidth',
      'fontSize',
      'cornerRadius',
    ])
    const id = createBlue()
    store().bindObjectProperty('stroke', id)
    const children = (board.active() as fabric.Group).getObjects()
    expect(children.map((o) => o.stroke)).toEqual([BLUE, BLUE])
    expect(store().selectedObjectProps?.tokenRefs).toEqual({ stroke: id })
    expect(store().selectedObjectProps?.groupColors).toContain(BLUE)
    store().unbindObjectProperty('stroke')
    expect(store().selectedObjectProps?.tokenRefs).toEqual({})
  })

  it('一部の要素だけが使っているトークンは、使っている印を付けない', () => {
    const id = createBlue()
    const [first] = (board.active() as fabric.Group).getObjects()
    first.data = { ...first.data, tokenRefs: { stroke: id } }
    board.canvas.setActiveObject(board.active())
    store().bindObjectProperty('fill', id)
    expect(store().selectedObjectProps?.tokenRefs).toEqual({ fill: id })
  })

  it('部品には当てられない', async () => {
    const definition = await board.create(board.active().data!.id!)
    expect(definition).toBeTruthy()
    store().setSelectedObjectProps(null)
    store().bindObjectProperty('fill', createBlue())
    expect(store().selectedObjectProps?.bindable).toEqual([])
  })
})

describe('いまの値からトークンを作る', () => {
  const setBoard = (theme: 'light' | 'dark') =>
    useCanvasStore.setState({
      theme,
      canvasBackground: theme === 'dark' ? DARK_CANVAS_BG : LIGHT_CANVAS_BG,
    })
  const createFrom = (prop: BindableProp) => {
    const values = valuesOf(store().createTokenFromSelection(prop))
    return [values?.light, values?.dark]
  }

  it('もう片方の明るさには、トークンを使わないときに見えるのと同じ色を入れる', () => {
    board.shape('shape', box(0))
    board.text('text', '文字', 0, 200)
    board.select('text')
    expect(createFrom('textFill')).toEqual(['#000000', '#FFFFFF'])
    board.select('shape')
    expect(createFrom('stroke')).toEqual(['#111111', '#FFFFFF'])
    expect(createFrom('textFill')).toEqual(['#000000', '#ffffff'])
    store().updateObjectProperty('fill', BLUE)
    expect(createFrom('fill')).toEqual([BLUE, BLUE])
  })

  it('同じ色でも、塗りと線では、もう片方の値が変わる', () => {
    board.shape('shape', box(0))
    board.select('shape')
    store().updateObjectProperty('fill', '#1B4C94')
    store().updateObjectProperty('stroke', '#1B4C94')
    expect(createFrom('fill')).toEqual(['#1B4C94', '#1B4C94'])
    const [light, dark] = createFrom('stroke')
    expect(light).toBe('#1B4C94')
    expect(dark).not.toBe('#1B4C94')
  })

  it('図形の上の文字の色は、もう片方の明るさでの図形の色に合わせた値になる', () => {
    board.shape('paper', box(0))
    board.select('paper')
    store().updateObjectProperty('fill', '#C7E0FB')
    board.text('text', '字', 20, 20)
    board.select('text')
    store().updateObjectProperty('textFill', '#1B4C94')
    const [light, dark] = createFrom('textFill')
    store().unbindObjectProperty('textFill')
    setBoard('dark')
    store().settleColors()
    expect(light).toBe('#1B4C94')
    // トークンを使わずに明暗を切り替えたときと同じ色
    expect(dark).toBe(board.find('text').fill)
    expect(dark).not.toBe(light)
  })

  it('暗いボードで作ると、いまの色はダークの値になる', () => {
    setBoard('dark')
    board.arrow('arrow', [0, 0], [100, 0])
    store().settleColors()
    board.select('arrow')
    expect(createFrom('stroke')).toEqual(['#3F3F44', '#D0D0D6'])
  })
})

describe('グループ内の色', () => {
  it('図形の中の文字の色を変えると、文字のトークンが外れ、明暗を切り替えても残る', () => {
    const shape = board.shape('shape', box(0))
    setLabel(shape, { text: '字' })
    board.shape('other', box(200))
    board.select('shape')
    store().bindObjectProperty('textFill', createBlue())
    board.select('shape', 'other')
    store().groupSelection()
    store().replaceGroupColor(BLUE, '#D9641A')
    const [inside] = (board.active() as fabric.Group).getObjects()
    expect(inside.data?.tokenRefs).toEqual({})
    expect(inside.data?.label?.fill).toBe('#D9641A')
  })
})
