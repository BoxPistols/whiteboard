import { describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { restack, type StackMode } from '../editor/stackOrder'

const isFrameId = (id: string): boolean => id === id.toUpperCase()
const idOf = (obj: fabric.Object): string => obj.data?.id ?? ''

// 'F a b x' のように、背面から順に書く。大文字はフレームで、parents に中身の所属を書く
const setup = (order: string, parents: Record<string, string> = {}) => {
  const canvas = new fabric.StaticCanvas(null, { renderOnAddRemove: false })
  const ids = order.split(' ')
  ids.forEach((id) => {
    const data = isFrameId(id) ? { id, type: 'frame' } : { id }
    canvas.add(new fabric.Rect({ width: 10, height: 10, data }))
  })
  const layers = ids.map(
    (id): Layer => ({
      id,
      objectId: id,
      name: id,
      type: isFrameId(id) ? 'SECTION' : 'RECTANGLE',
      visible: true,
      locked: false,
      parentId: parents[id],
      children: [],
    })
  )
  return (selected: string, mode: StackMode): string => {
    const roots = canvas.getObjects().filter((o) => selected.split(' ').includes(idOf(o)))
    return restack(layers, roots, mode, canvas.getObjects()).map(idOf).join(' ')
  }
}

describe('重なり順', () => {
  it('手前・奥へ1つずつ、または端まで動かす', () => {
    const move = setup('a b c d')
    expect(move('b', 'forward')).toBe('a c b d')
    expect(move('c', 'backward')).toBe('a c b d')
    expect(move('b', 'front')).toBe('a c d b')
    expect(move('c', 'back')).toBe('c a b d')
  })

  it('端まで来たら、それ以上は動かない', () => {
    const move = setup('a b c')
    expect(move('c', 'forward')).toBe('a b c')
    expect(move('a', 'backward')).toBe('a b c')
  })

  it('いくつか選んでいるときは、いまの順のまま続けて置く', () => {
    const move = setup('a b c d')
    expect(move('d b', 'front')).toBe('a c b d')
    expect(move('a b', 'forward')).toBe('c a b d')
    expect(move('c d', 'back')).toBe('c d a b')
  })

  it('フレームは中身ごと動く', () => {
    const move = setup('F a b x', { a: 'F', b: 'F' })
    expect(move('F', 'front')).toBe('x F a b')
    expect(move('F', 'forward')).toBe('x F a b')
  })

  it('ほかのフレームは、中身の間に入り込まず、まとめて越える', () => {
    const parents = { a: 'F', b: 'F' }
    expect(setup('F a b x', parents)('x', 'backward')).toBe('x F a b')
    expect(setup('x F a b', parents)('x', 'forward')).toBe('F a b x')
    expect(setup('F a b G c', { ...parents, c: 'G' })('G', 'backward')).toBe('G c F a b')
  })

  it('フレームの中の要素は、そのフレームの奥へは行かない', () => {
    const move = setup('x F a b', { a: 'F', b: 'F' })
    expect(move('b', 'back')).toBe('x F b a')
    expect(move('b', 'backward')).toBe('x F b a')
    expect(move('a', 'backward')).toBe('x F a b')
  })

  it('フレームの中の要素は、いちばん手前へ送っても、フレームの中のいちばん手前まで', () => {
    const move = setup('F a b x', { a: 'F', b: 'F' })
    expect(move('a', 'front')).toBe('F b a x')
    expect(move('a', 'forward')).toBe('F b a x')
    expect(move('b', 'forward')).toBe('F a b x')
  })

  it('フレームの中と外を一緒に選んでいても、それぞれをいちばん奥へ送る', () => {
    const move = setup('x F a b y', { a: 'F', b: 'F' })
    expect(move('b y', 'back')).toBe('y x F b a')
  })
})
