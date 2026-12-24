import { describe, expect, it } from 'vitest'
import { readDefinitions } from '../components/library'
import { readClipboardHtml, toClipboardHtml, toClipboardText } from '../editor/clipboardHtml'
import type { SerializedObject } from '../editor/objectGraph'
import { isLayer, isSafeObject } from '../editor/safeObject'
import { toSafeSvg } from '../editor/safeSvg'

const EXTERNAL = 'http://leak.example/a.png'
const EMBEDDED = 'data:image/png;base64,AAAA'

const rect = (patch: Record<string, unknown> = {}): SerializedObject => ({
  type: 'rect',
  left: 0,
  top: 0,
  width: 10,
  height: 10,
  fill: '#ff0000',
  data: { id: 'a' },
  ...patch,
})
const image = (src: string): SerializedObject => rect({ type: 'image', src, filters: [] })

describe('外から来た要素の検査', () => {
  it.each([
    ['外部の画像', image(EXTERNAL)],
    ['画像の切り抜き', { ...image(EMBEDDED), clipPath: image(EXTERNAL) }],
    [
      '画像の効果',
      { ...image(EMBEDDED), filters: [{ type: 'BlendImage', image: image(EXTERNAL) }] },
    ],
    ['塗りの模様', rect({ fill: { type: 'pattern', source: EXTERNAL } })],
    ['色のふりをした外部の画像', rect({ fill: `url(${EXTERNAL})` })],
    ['記号を置き換えた書き方', rect({ stroke: `\\75rl(${EXTERNAL})` })],
    ['線の形を読むファイル', rect({ type: 'path', path: [], sourcePath: 'http://leak.example/a' })],
    [
      '文字を沿わせる線',
      rect({ type: 'text', text: '', path: rect({ fill: `url(${EXTERNAL})` }) }),
    ],
    ['グループの中', rect({ type: 'group', objects: [image(EXTERNAL)] })],
    ['中身を外部から読むグループ', rect({ clipPath: rect({ type: 'group', objects: EXTERNAL }) })],
    ['数でない不透明度', rect({ opacity: '1"/><script>' })],
    [
      '部品の上書きの色',
      rect({ data: { id: 'a', overrides: { b: { textFill: `url(${EXTERNAL})` } } } }),
    ],
    ['文字でない文', rect({ data: { id: 'a', label: { text: 1, fontSize: 16 } } })],
    ['色でない文字の色', rect({ data: { id: 'a', label: { text: '', fontSize: 16, fill: {} } } })],
    ['点の無い道筋', rect({ data: { id: 'a', elbow: { points: [null, null] } } })],
  ])('%s は開かない', (_, node) => {
    expect(isSafeObject(node)).toBe(false)
  })

  it.each([
    ['写真', image(EMBEDDED)],
    ['計算できずに空になった値', rect({ left: null, strokeWidth: null })],
    ['塗りなし・透明・新しい書き方の色', rect({ fill: null, stroke: 'oklch(0.7 0.1 200 / 50%)' })],
    ['文に書いてある url( や記号', rect({ type: 'textbox', text: `url(${EXTERNAL}) <b>"'` })],
    [
      'グラデーション',
      rect({ fill: { type: 'linear', colorStops: [{ offset: 0, color: '#fff' }] } }),
    ],
    ['まとめて複製したもの', rect({ type: 'activeSelection', objects: [rect()] })],
    [
      'トークンを当てたもの',
      rect({ data: { id: 'a', tokenRefs: { fontSize: 'b1-x', strokeWidth: 'b2-x', fill: 'b3' } } }),
    ],
    [
      '文字とかぎ形の線',
      rect({ data: { label: { text: 'A', fontSize: 16 }, elbow: { points: [] } } }),
    ],
  ])('%s は開ける', (_, node) => {
    expect(isSafeObject(node)).toBe(true)
  })

  it('知らない種類のレイヤーは使わない', () => {
    const layer = { id: 'l', name: 'A', objectId: 'a', type: 'RECTANGLE' }
    expect(isLayer(layer)).toBe(true)
    expect(isLayer({ ...layer, type: 'constructor' })).toBe(false)
    expect(isLayer({ ...layer, name: { a: 1 } })).toBe(false)
  })

  it('部品の、外部の絵は使わず、中身が外部の画像なら部品ごと除く', () => {
    const definition = (id: string, thumbnail: string, objects: SerializedObject[]) => ({
      id,
      name: id,
      version: 1,
      thumbnail,
      node: rect({ type: 'group', objects }),
    })
    const read = readDefinitions([
      definition('a', EXTERNAL, [rect()]),
      definition('b', EMBEDDED, [rect()]),
      definition('c', EMBEDDED, [image(EXTERNAL)]),
    ])
    expect(read.map(({ id, thumbnail }) => [id, thumbnail])).toEqual([
      ['a', ''],
      ['b', EMBEDDED],
    ])
  })
})

describe('クリップボードの内容', () => {
  const clip = (...objects: SerializedObject[]) => ({
    id: 'clip',
    objects,
    layers: [{ id: 'l', name: 'A', objectId: 'a', type: 'RECTANGLE' as const }].map((l) => ({
      ...l,
      visible: true,
      locked: false,
    })),
    center: { x: 0, y: 0 },
  })

  it('外部の画像や知らない種類を含むものは、中身を受け付けない', () => {
    expect(readClipboardHtml(toClipboardHtml(clip(rect())))?.data?.objects).toHaveLength(1)
    expect(readClipboardHtml(toClipboardHtml(clip(image(EXTERNAL))))).toEqual({ id: 'clip' })
    expect(
      readClipboardHtml(toClipboardHtml(clip(rect({ type: 'unknown' }))))?.data
    ).toBeUndefined()
  })

  it('グループの中で隠したものの文字は、ほかのアプリに渡さない', () => {
    const labeled = (text: string, visible: boolean) =>
      rect({ visible, data: { label: { text, fontSize: 16, align: 'center' } } })
    const group = rect({ type: 'group', objects: [labeled('秘密', false), labeled('公開', true)] })
    expect(toClipboardText(clip(group))).toBe('公開')
  })
})

describe('書き出す SVG', () => {
  const svg = (content: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${content}</svg>`

  it('ふつうの図は、1文字も変えない', () => {
    const drawing = svg(
      `<g style="fill: url(#p); stroke: url( '#p')"><text xml:space="preserve"><tspan>&lt;b&gt; &amp; 日本語</tspan></text><image xlink:href="${EMBEDDED}"/></g>`
    )
    expect(toSafeSvg(drawing)).toBe(drawing)
  })

  it('スクリプトや、外部を開くものを取り除き、図は残す', () => {
    const safe = toSafeSvg(
      svg(
        `<script>a()</script><style>@import '${EXTERNAL}'</style><g style="fill: url( '${EXTERNAL}#p')"/><foreignObject><b xmlns="http://www.w3.org/1999/xhtml"/></foreignObject><a xlink:href="javascript:a()"/><rect id="r" onload="a()" width="1"/><image xlink:href="${EXTERNAL}"/>`
      )
    )
    expect(safe).not.toMatch(/script|style|foreignObject|onload|<b|leak/)
    expect(safe).toMatch(/<rect id="r" width="1"/)
  })

  it('XML に書けない文字だけを除く。SVG として読めないものは書き出さない', () => {
    expect(toSafeSvg(svg('<text>a\u000bb</text>'))).toBe(svg('<text>ab</text>'))
    expect(() => toSafeSvg(svg('<g><script>a()</script>'))).toThrow()
  })
})
