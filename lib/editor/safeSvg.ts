// fabric は、要素の値を文字に直さずに SVG へ書き込む。細工された値がスクリプトとして働かないよう、
// 書き出す前に、図を描く以外のものを取り除く

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const DRAWING_TAGS = new Set([
  'svg',
  'desc',
  'defs',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'textPath',
  'image',
  'use',
  'clipPath',
  'linearGradient',
  'radialGradient',
  'stop',
  'pattern',
  'filter',
  'feGaussianBlur',
  'feOffset',
  'feFlood',
  'feComposite',
  'feMerge',
  'feMergeNode',
])
const SAFE_LINK = /^(#|data:image\/)/
// 図の中の定義（グラデーションなど）ではなく、外部を指す url(...)
const EXTERNAL_URL = /url\((?!\s*["']?#)/i
// ほかのアプリから貼った文字に混ざることがある、XML に書けない文字
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g

const isDrawing = (element: Element): boolean =>
  element.namespaceURI === SVG_NAMESPACE && DRAWING_TAGS.has(element.localName)

const isSafeAttribute = ({ localName, value }: Attr): boolean =>
  !/^on/i.test(localName) &&
  (localName !== 'href' || SAFE_LINK.test(value)) &&
  !EXTERNAL_URL.test(value)

// 図だけにした SVG。取り除くものが無ければ、元のまま返す。SVG として読めないときは例外を投げる
export const toSafeSvg = (svg: string): string => {
  const text = svg.replace(FORBIDDEN_CHARS, '')
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml')
  if (parsed.querySelector('parsererror')) throw new Error('Failed to create an SVG')
  const elements = [...parsed.querySelectorAll('*')]
  const extras = elements.filter((e) => !isDrawing(e))
  const attributes = elements.flatMap((e) => [...e.attributes]).filter((a) => !isSafeAttribute(a))
  if (extras.length === 0 && attributes.length === 0) return text
  extras.forEach((e) => e.remove())
  attributes.forEach((a) => a.ownerElement?.removeAttributeNode(a))
  return new XMLSerializer().serializeToString(parsed)
}
