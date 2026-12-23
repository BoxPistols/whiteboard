import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { parsePage, showPage } from '../editor/pageContent'
import type { SerializedObject } from '../editor/objectGraph'
import type { Page } from '../storeHelpers'

const pageOf = (canvasData: string | null): Page => ({
  id: 'p1',
  name: 'ページ 1',
  canvasData,
  layers: [],
})
const withObjects = (objects: unknown): Page => pageOf(JSON.stringify({ objects }))
const rect = (id: string): SerializedObject => ({
  type: 'rect',
  width: 10,
  height: 10,
  data: { id },
})

// テスト環境では絵を描けないため、要素の出し入れだけができるボードを使う
const createBoard = (...ids: string[]) => {
  const objects = ids.map((id) => new fabric.Rect({ data: { id } }) as fabric.Object)
  return {
    getObjects: () => objects,
    clear: () => objects.splice(0),
    add: (...added: fabric.Object[]) => objects.push(...added),
  } as unknown as fabric.Canvas
}
const createContext = () =>
  new Proxy(
    {
      setLineDash: (dash: unknown) => {
        if (!Array.isArray(dash)) throw new TypeError('配列ではない')
      },
    },
    {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
      set: () => true,
    }
  ) as unknown as CanvasRenderingContext2D

const idsOf = (canvas: fabric.Canvas) => canvas.getObjects().map((o) => o.data?.id)

describe('ページの内容を読み取る', () => {
  it('まだ何も描いていないページや、要素の一覧が無いページは空として扱う', () => {
    expect(parsePage(pageOf(null))).toEqual([])
    expect(parsePage(pageOf('{}'))).toEqual([])
    expect(parsePage(withObjects('壊れた一覧'))).toEqual([])
  })

  it('要素でないものと、何も書かれていない文字を除く', () => {
    const text = { type: 'textbox', text: 'メモ', data: { id: 't1' } }
    const nodes = parsePage(withObjects([null, 1, rect('r1'), { ...text, text: ' ' }, text]))
    expect(nodes.map((n) => n.data?.id)).toEqual(['r1', 't1'])
  })

  it('途中で切れた内容は、空と区別できるよう例外にする', () => {
    expect(() => parsePage(pageOf('{"objects":[{"type":'))).toThrow()
  })
})

describe('ページをボードに広げる', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(createContext as never)
  })
  afterEach(() => vi.restoreAllMocks())

  it('壊れた要素だけを除き、ほかの要素は元の順に置く', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const canvas = createBoard('前のページ')
    const unknownType = { type: '知らない種類', data: { id: 'x1' } }
    const brokenDash = { ...rect('x2'), strokeDashArray: 5 }
    const count = await showPage(canvas, [rect('r1'), unknownType, brokenDash, rect('r2')])
    expect(count).toBe(2)
    expect(idsOf(canvas)).toEqual(['r1', 'r2'])
  })

  it('空のページを開くと、前のページの内容は残らない', async () => {
    const canvas = createBoard('前のページ')
    expect(await showPage(canvas, [])).toBe(0)
    expect(canvas.getObjects()).toHaveLength(0)
  })
})
