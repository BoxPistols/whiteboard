import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { DARK_CANVAS_BG } from '../slices/themeSlice'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const GREEN = '#16a34a'
const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

const createColorToken = (): string => {
  const id = store().createToken('color')
  store().updateToken(id, { values: { light: '#b91c1c', dark: '#f87171' } })
  return id
}

describe('トークンの色を使った線を、ふつうの色に変える', () => {
  it('軸と矢じりの両方で結び付きが外れ、開き直しても、変えた色のまま残る', async () => {
    const arrow = board.arrow('arrow', [0, 0], [100, 0])
    board.select('arrow')
    store().bindObjectProperty('stroke', createColorToken())
    expect([arrow.fill, arrow.stroke]).toEqual(['#b91c1c', '#b91c1c'])
    store().updateObjectProperty('stroke', GREEN)
    expect(arrow.data?.tokenRefs).toEqual({})
    await store().syncCanvasInstances()
    expect([arrow.fill, arrow.stroke]).toEqual([GREEN, GREEN])
  })

  it('一緒に選んだ文字は、塗りを変えても色が変わらないため、結び付きも残る', () => {
    board.shape('shape', { left: 0, top: 0, width: 100, height: 50 })
    const text = board.text('text', '文字', 200, 0)
    const token = createColorToken()
    board.select('text')
    store().bindObjectProperty('textFill', token)
    board.select('shape', 'text')
    store().updateObjectProperty('fill', GREEN)
    expect([text.fill, text.data?.tokenRefs]).toEqual(['#b91c1c', { fill: token }])
    store().updateObjectProperty('textFill', GREEN)
    expect([text.fill, text.data?.tokenRefs]).toEqual([GREEN, {}])
  })
})

describe('置いた先だけ変えた、トークンの色', () => {
  it.each(['fill', 'stroke'] as const)(
    '矢印の色（%s）は、トークンの値や明暗が変わっても残る',
    async (key) => {
      board.arrow('arrow', [0, 0], [100, 0])
      board.shape('shape', { left: 0, top: 50, width: 100, height: 50 })
      board.select('arrow')
      const token = createColorToken()
      store().bindObjectProperty('stroke', token)
      const definition = await board.create('arrow', 'shape')
      const colors = () => childrenOf(board.active()).map((o) => [o.type, o.fill, o.stroke])

      store().setInstanceOverride(board.key(definition), { [key]: GREEN })
      store().updateToken(token, { values: { light: '#ff00ff', dark: '#ff00ff' } })
      await store().syncCanvasInstances()
      expect(colors()).toContainEqual(['path', GREEN, GREEN])
      useCanvasStore.setState({ theme: 'dark', canvasBackground: DARK_CANVAS_BG })
      await store().syncCanvasInstances()
      expect(colors()).toContainEqual(['path', GREEN, GREEN])
    }
  )
})
