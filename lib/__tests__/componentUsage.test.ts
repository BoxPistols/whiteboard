import { describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { countUsage } from '../components/usage'
import type { Page } from '../storeHelpers'

const instance = (componentId: string, children: fabric.Object[] = []) => {
  const group = new fabric.Group(children)
  group.data = { type: 'instance', componentId }
  return group
}

const pageOf = (id: string, objects: unknown[]): Page => ({
  id,
  name: id,
  canvasData: JSON.stringify({ objects }),
  layers: [],
})

const saved = (componentId: string, objects: unknown[] = []) => ({
  type: 'group',
  data: { type: 'instance', componentId },
  objects,
})

const canvasWith = (...objects: fabric.Object[]) =>
  ({ getObjects: () => objects }) as unknown as fabric.Canvas

describe('countUsage', () => {
  it('いまのページは、ボードにある要素から数える', () => {
    const board = {
      fabricCanvas: canvasWith(instance('a'), instance('b'), instance('a'), new fabric.Rect()),
      // 保存は遅れて行われるため、いまのページの保存済みの内容は見ない
      pages: [pageOf('p1', [saved('a')])],
      currentPageId: 'p1',
    }
    expect(countUsage(board, 'a')).toBe(2)
    expect(countUsage(board, 'b')).toBe(1)
    expect(countUsage(board, 'c')).toBe(0)
  })

  it('グループや、ほかの部品の中にあるものも数える', () => {
    const board = {
      fabricCanvas: canvasWith(
        new fabric.Group([instance('a'), new fabric.Group([instance('a')])]),
        instance('card', [instance('a')])
      ),
      pages: [pageOf('p1', []), pageOf('p2', [saved('card', [saved('a')])])],
      currentPageId: 'p1',
    }
    expect(countUsage(board, 'a')).toBe(4)
    expect(countUsage(board, 'card')).toBe(2)
  })

  it('ほかのページの分も合わせる。空のページは0個とみなす', () => {
    const board = {
      fabricCanvas: canvasWith(instance('a')),
      pages: [
        pageOf('p1', []),
        pageOf('p2', [saved('a'), saved('a')]),
        { ...pageOf('p3', []), canvasData: null },
      ],
      currentPageId: 'p1',
    }
    expect(countUsage(board, 'a')).toBe(3)
  })

  it('文字として書かれた同じ並びは数えない', () => {
    const text = { type: 'textbox', text: '"componentId":"a"' }
    const board = {
      fabricCanvas: canvasWith(),
      pages: [pageOf('p1', []), pageOf('p2', [text, saved('a')])],
      currentPageId: 'p1',
    }
    expect(countUsage(board, 'a')).toBe(1)
  })
})
