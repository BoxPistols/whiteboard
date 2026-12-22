import type { SerializedObject } from '../editor/objectGraph'

const NODE_LABELS: Record<string, string> = {
  rect: '矩形',
  ellipse: '円',
  circle: '円',
  line: '線',
  path: 'パス',
  image: '画像',
  'i-text': '文字',
  text: '文字',
  textbox: '文字',
}
const ARROW_LABEL = '矢印'
const OTHER_LABEL = '図形'

export const defaultNodeLabel = (node: SerializedObject): string =>
  node.data?.type === 'arrow' ? ARROW_LABEL : (NODE_LABELS[node.type] ?? OTHER_LABEL)

// 色の上書きを塗りに当てるか（線やフリーハンドのように塗りが無いものは線の色）
export const isPaintedWithFill = (node: SerializedObject): boolean =>
  node.type !== 'line' &&
  typeof node.fill === 'string' &&
  node.fill !== '' &&
  node.fill !== 'transparent'
