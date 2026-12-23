import { describe, it, expect } from 'vitest'
import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { autoLayerName, nextTypeName, refreshAutoName, typeNameOf } from '../editor/layerNames'
import { createPolygonPoints, type PolygonShape } from '../geometry/polygon'

const layerOf = (name: string, patch: Partial<Layer> = {}): Layer => ({
  id: `layer-${name}`,
  objectId: 'shape',
  name,
  visible: true,
  locked: false,
  type: 'RECTANGLE',
  ...patch,
})

// 中に文字を書いた四角
const rectWith = (text: string): fabric.Rect =>
  new fabric.Rect({ data: { id: 'shape', label: { text, fontSize: 16, align: 'center' } } })

const polygonOf = (type: PolygonShape): fabric.Polygon =>
  new fabric.Polygon(createPolygonPoints(type, 100, 80), { data: { id: type, type } })

describe('レイヤーの自動の名前', () => {
  it('文字のある図形は、書かれている内容が名前になる', () => {
    expect(autoLayerName(rectWith('買い物リスト'), [])).toBe('買い物リスト')
  })

  it('何行もあるときは、最初の空でない行だけを使う', () => {
    expect(autoLayerName(rectWith('\n  見出し  \n本文'), [])).toBe('見出し')
  })

  it('長い文字は、先頭の24文字で切る', () => {
    expect(autoLayerName(rectWith('あ'.repeat(30)), [])).toBe('あ'.repeat(24))
  })

  it('文字の無い図形は、種類と番号が名前になる', () => {
    expect(autoLayerName(rectWith(''), [])).toBe('長方形 1')
  })

  it.each([
    ['diamond', 'ひし形'],
    ['triangle', '三角形'],
  ] as const)('多角形の %s は「%s」と呼ぶ', (type, name) => {
    expect(typeNameOf(polygonOf(type))).toBe(name)
  })

  it('画像は「画像」と呼ぶ', () => {
    expect(typeNameOf(new fabric.Image(document.createElement('img')))).toBe('画像')
  })

  it('番号は、同じ種類で使われているいちばん大きい番号の次になる', () => {
    const layers = [layerOf('長方形 2'), layerOf('長方形 7'), layerOf('円 9'), layerOf('長方形 x')]
    expect(nextTypeName('長方形', layers)).toBe('長方形 8')
  })
})

describe('refreshAutoName（文字を書き換えた後の名前）', () => {
  it('自動で付けた名前は、書き換えた文字に合わせて変わる', () => {
    const layers = [layerOf('長方形 1', { isAutoNamed: true })]
    expect(refreshAutoName(rectWith('会議'), layers)[0].name).toBe('会議')
  })

  it('利用者が付けた名前は、文字を書き換えても変わらない', () => {
    const layers = [layerOf('ロゴ', { isAutoNamed: false })]
    expect(refreshAutoName(rectWith('会議'), layers)).toBe(layers)
  })

  it('文字を消すと、種類と番号の名前に戻る', () => {
    const layers = [layerOf('会議', { isAutoNamed: true }), layerOf('長方形 3', { objectId: 'b' })]
    expect(refreshAutoName(rectWith(''), layers)[0].name).toBe('長方形 4')
  })

  it('文字の無いままなら、付いている番号は変えない', () => {
    const layers = [layerOf('長方形 3', { isAutoNamed: true })]
    expect(refreshAutoName(rectWith(''), layers)).toBe(layers)
  })

  it('以前の版が自動で付けた英語の名前も、書き換えた文字に合わせて変わる', () => {
    const layers = [layerOf('rectangle 1')]
    expect(refreshAutoName(rectWith('会議'), layers)[0].name).toBe('会議')
  })

  it('以前の版のデータでも、利用者が付けた名前は変わらない', () => {
    const layers = [layerOf('rectangle main')]
    expect(refreshAutoName(rectWith('会議'), layers)).toBe(layers)
  })
})
