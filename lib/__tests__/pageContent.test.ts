import { describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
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
  setupCanvasContext()

  it('壊れた要素だけを除き、ほかの要素は元の順に置く', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const canvas = createBoard('前のページ')
    const unknownType = { type: '知らない種類', data: { id: 'x1' } }
    const brokenDash = { ...rect('x2'), strokeDashArray: 5 }
    const count = await showPage(canvas, [rect('r1'), unknownType, brokenDash, rect('r2')])
    expect(count).toBe(2)
    expect(idsOf(canvas)).toEqual(['r1', 'r2'])
  })

  it('以前の版で、選択の枠ごと複製されたものは、同じ所に1つずつ置く', async () => {
    const canvas = createBoard()
    const child = (left: number) => ({
      ...rect(''),
      data: undefined,
      left,
      top: -5,
      strokeWidth: 0,
    })
    const copied = { left: 100, top: 50, width: 40, height: 10, strokeWidth: 0 }
    const selection = { type: 'activeSelection', ...copied, objects: [child(-20), child(10)] }
    expect(await showPage(canvas, [rect('r1'), selection, rect('r2')])).toBe(0)
    expect(canvas.getObjects().map((o) => o.type)).toEqual(['rect', 'rect', 'rect', 'rect'])
    const [, first, second] = canvas.getObjects()
    expect([first.group, second.group]).toEqual([undefined, undefined])
    expect(second.left! - first.left!).toBeCloseTo(30)
    expect(first.left).toBeCloseTo(100)
  })

  it('枠の中に残った枠も外し、グループに入れた枠は、ふつうのグループにする', async () => {
    const canvas = createBoard()
    const box = { left: 0, top: 0, width: 10, height: 10, strokeWidth: 0 }
    const inner = { type: 'activeSelection', ...box, left: -5, top: -5, objects: [rect('a')] }
    const nested = { type: 'activeSelection', ...box, left: 100, objects: [inner, rect('b')] }
    const group = { type: 'group', ...box, data: { id: 'g' }, objects: [inner] }
    expect(await showPage(canvas, [nested, group])).toBe(0)
    expect(canvas.getObjects().map((o) => o.type)).toEqual(['rect', 'rect', 'group'])
    expect(canvas.getObjects().every((o) => !o.group)).toBe(true)
    const [child] = (canvas.getObjects()[2] as fabric.Group).getObjects()
    expect(child.type).toBe('group')
  })

  it('以前の版の付箋は、文字がはみ出さない高さで開く', async () => {
    const canvas = createBoard()
    const bg = { type: 'rect', width: 180, height: 180, scaleY: 1.2, fill: '#FEF3B5' }
    const nodes = parsePage(
      withObjects([
        { ...bg, data: { id: 's1', stickyId: 'k', stickyRole: 'bg' } },
        { type: 'textbox', text: '一行\n'.repeat(30), data: { stickyId: 'k', stickyRole: 'text' } },
        { ...bg, data: { id: 's2', stickyId: 'm', stickyRole: 'bg' } },
      ])
    )
    await showPage(canvas, nodes)
    const [long, short] = canvas.getObjects()
    expect(long.height).toBeGreaterThan(30 * 16)
    expect(long.data?.minHeight).toBe(216)
    expect(short.height).toBe(216)
  })

  it('読み終わらない要素は、待つのをやめて除く', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const canvas = createBoard()
    const endless = { type: 'image', src: '', filters: [{ type: 'NoSuchFilter' }], data: {} }
    const opened = showPage(canvas, [rect('r1'), endless])
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await opened).toBe(1)
    expect(idsOf(canvas)).toEqual(['r1'])
    vi.useRealTimers()
  })

  it('空のページを開くと、前のページの内容は残らない', async () => {
    const canvas = createBoard('前のページ')
    expect(await showPage(canvas, [])).toBe(0)
    expect(canvas.getObjects()).toHaveLength(0)
  })
})
