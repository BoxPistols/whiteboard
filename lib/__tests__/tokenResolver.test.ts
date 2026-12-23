import { describe, it, expect } from 'vitest'
import { fabric } from 'fabric'
import {
  resolveToken,
  coerceForProp,
  applyResolvedValue,
  resolveTokensOnCanvas,
} from '../tokens/tokenResolver'
import type { TokensData } from '../tokens/tokenTypes'
import { getSceneBox, unionBoxes } from '../geometry/absolute'

const data: TokensData = {
  version: 1,
  modes: [
    { id: 'light', name: 'Light' },
    { id: 'dark', name: 'Dark' },
  ],
  collections: [{ id: 'c1', name: 'Brand', modeIds: ['light', 'dark'] }],
  tokens: [
    {
      id: 't-fill',
      name: 'brand/primary',
      collectionId: 'c1',
      type: 'color',
      values: { light: '#ffffff', dark: '#000000' },
    },
    {
      id: 't-size',
      name: 'space/sm',
      collectionId: 'c1',
      type: 'dimension',
      values: { light: 4, dark: 8 },
    },
    // light のみ定義（fallback 確認用）
    {
      id: 't-partial',
      name: 'partial',
      collectionId: 'c1',
      type: 'color',
      values: { light: '#abcabc' },
    },
  ],
}

// 最小限の fabric オブジェクトモック
function mockObj(init: Partial<fabric.Object> & { data?: fabric.Object['data'] }) {
  const o = {
    type: 'rect',
    dirty: false,
    ...init,
    set(key: string, value: unknown) {
      ;(this as Record<string, unknown>)[key] = value
      return this
    },
  }
  return o as unknown as fabric.Object
}

describe('resolveToken', () => {
  it('指定モードの値を返す', () => {
    expect(resolveToken(data, 't-fill', 'light')).toBe('#ffffff')
    expect(resolveToken(data, 't-fill', 'dark')).toBe('#000000')
    expect(resolveToken(data, 't-size', 'dark')).toBe(8)
  })

  it('モードに値が無ければコレクション先頭モードへフォールバック', () => {
    // t-partial は dark 未定義 → collection 先頭(light)へ
    expect(resolveToken(data, 't-partial', 'dark')).toBe('#abcabc')
  })

  it('存在しないトークンは undefined（orphan）', () => {
    expect(resolveToken(data, 'missing', 'light')).toBeUndefined()
  })
})

describe('coerceForProp', () => {
  it('色プロパティは文字列を維持', () => {
    expect(coerceForProp('#fff', 'fill')).toBe('#fff')
    expect(coerceForProp('#fff', 'stroke')).toBe('#fff')
  })
  it('dimension/number は数値へ（"4px" は parseFloat）', () => {
    expect(coerceForProp(4, 'strokeWidth')).toBe(4)
    expect(coerceForProp('4px', 'strokeWidth')).toBe(4)
    expect(coerceForProp('12.5rem', 'fontSize')).toBe(12.5)
  })
  it('数値化できない値は 0', () => {
    expect(coerceForProp('abc', 'strokeWidth')).toBe(0)
  })
  it('負の値や、けた違いの値は、その項目が取れる範囲に収める', () => {
    expect(coerceForProp(-5, 'strokeWidth')).toBe(0)
    expect(coerceForProp('-5px', 'cornerRadius')).toBe(0)
    expect(coerceForProp(0, 'fontSize')).toBe(1)
    expect(coerceForProp(99999, 'strokeWidth')).toBe(100)
    expect(coerceForProp(99999, 'fontSize')).toBe(400)
  })
})

describe('applyResolvedValue', () => {
  it('色は base 色と baseTheme を同期する', () => {
    const obj = mockObj({ type: 'rect', data: { id: 'o1' } })
    applyResolvedValue(obj, 'fill', '#123456', 'dark')
    expect(obj.fill).toBe('#123456')
    expect(obj.data?.baseFill).toBe('#123456')
    expect(obj.data?.baseTheme).toBe('dark')
    expect(obj.dirty).toBe(true)
  })

  it('fontSize は非テキストには適用しない', () => {
    const rect = mockObj({ type: 'rect', data: { id: 'o2' } })
    applyResolvedValue(rect, 'fontSize', 20, 'light')
    expect((rect as unknown as { fontSize?: number }).fontSize).toBeUndefined()

    const text = mockObj({ type: 'i-text', data: { id: 'o3' } })
    applyResolvedValue(text, 'fontSize', 20, 'light')
    expect((text as unknown as { fontSize?: number }).fontSize).toBe(20)
  })
})

describe('resolveTokensOnCanvas', () => {
  function mockCanvas(objects: fabric.Object[]) {
    let rendered = false
    return {
      getObjects: () => objects,
      requestRenderAll: () => {
        rendered = true
      },
      get rendered() {
        return rendered
      },
    } as unknown as fabric.Canvas & { rendered: boolean }
  }

  it('tokenRefs を持つオブジェクトのみ解決し、無いものは触らない', () => {
    const bound = mockObj({
      type: 'rect',
      fill: '#old',
      data: { id: 'b', tokenRefs: { fill: 't-fill' } },
    })
    const plain = mockObj({ type: 'rect', fill: '#keep', data: { id: 'p' } })
    const canvas = mockCanvas([bound, plain])

    const changed = resolveTokensOnCanvas(canvas, data, 'dark', 'dark')
    expect(changed).toBe(true)
    expect(bound.fill).toBe('#000000') // dark モードの値
    expect(plain.fill).toBe('#keep') // 未バインドは不変
  })

  it('orphan 参照（削除済みトークン）は既存値を維持する', () => {
    const orphan = mockObj({
      type: 'rect',
      fill: '#keep',
      data: { id: 'o', tokenRefs: { fill: 'deleted' } },
    })
    const canvas = mockCanvas([orphan])
    const changed = resolveTokensOnCanvas(canvas, data, 'light', 'light')
    expect(changed).toBe(false)
    expect(orphan.fill).toBe('#keep')
  })
})

describe('線や文字も一緒に拡大した部品', () => {
  it('中身の大きさには、トークンの値に倍率を掛けて反映する', () => {
    const refs = { strokeWidth: 't-size', fill: 't-fill' }
    const create = () =>
      new fabric.Rect({ width: 100, height: 50, fill: '#111111', data: { tokenRefs: refs } })
    const [plain, scaled, nested] = [create(), create(), create()]
    const inner = new fabric.Group([nested], { data: { type: 'instance', styleScale: 3 } })
    const outer = new fabric.Group([scaled, inner], { data: { type: 'instance', styleScale: 2 } })
    const objects = [plain, outer]
    const canvas = { getObjects: () => objects, requestRenderAll: () => {} }
    resolveTokensOnCanvas(canvas as unknown as fabric.Canvas, data, 'light', 'light')
    expect([plain, scaled, nested].map((o) => o.strokeWidth)).toEqual([4, 8, 24])
    expect(nested.fill).toBe('#ffffff')
  })
})

describe('グループの中の要素の大きさが変わったとき', () => {
  const border = (value: number): TokensData => ({
    ...data,
    tokens: [
      {
        id: 't-border',
        name: 'border/regular',
        collectionId: 'c1',
        type: 'dimension',
        values: { light: value, dark: value },
      },
    ],
  })
  // 四角の左に、線の太さをトークンで決める縦線を置く。太らせると、左へはみ出す
  const build = (type?: string) => {
    const line = new fabric.Line([0, 0, 0, 50], {
      stroke: '#000000',
      strokeWidth: 2,
      data: { tokenRefs: { strokeWidth: 't-border' } },
    })
    const rect = new fabric.Rect({ left: 10, top: 0, width: 100, height: 50, strokeWidth: 0 })
    const group = new fabric.Group([line, rect], { left: 200, top: 100, data: { id: 'g', type } })
    const resolve = (value: number) => {
      const canvas = { getObjects: () => [group], requestRenderAll: () => {} }
      resolveTokensOnCanvas(canvas as unknown as fabric.Canvas, border(value), 'light', 'light')
    }
    return { group, line, rect, resolve }
  }

  it('枠を中身に合わせ、ほかの要素は動かさない', () => {
    const { group, line, rect, resolve } = build()
    const before = { width: group.width!, rect: getSceneBox(rect) }
    resolve(20)
    expect(group.width).toBeGreaterThan(before.width)
    const union = unionBoxes([line, rect].map(getSceneBox))
    expect(getSceneBox(group).width).toBeCloseTo(union.width)
    expect(getSceneBox(group).left).toBeCloseTo(union.left)
    expect(getSceneBox(rect).left).toBeCloseTo(before.rect.left)
  })

  it('部品は、組み直しても同じ場所に出るよう左上を動かさない', () => {
    const { group, resolve } = build('instance')
    const { width } = group
    resolve(20)
    expect(group.width).toBeGreaterThan(width!)
    expect(getSceneBox(group).left).toBeCloseTo(200)
    expect(getSceneBox(group).top).toBeCloseTo(100)
  })

  it('大きさが変わらなければ、枠に触れない', () => {
    const { group, resolve } = build()
    resolve(2)
    // 以前の版で保存した、余白のある枠
    group.set({ width: 300 })
    resolve(2)
    expect(group.width).toBe(300)
  })
})
