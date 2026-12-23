import type { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { typeNameOf } from '../editor/layerNames'

// レイヤーの一覧と同じ呼び方にする。種類は type と data だけで決まるため、保存用の形のまま調べられる
export const defaultNodeLabel = (node: SerializedObject): string =>
  typeNameOf(node as unknown as fabric.Object)

// 色の上書きを塗りに当てるか（線やフリーハンドのように塗りが無いものは線の色）
export const isPaintedWithFill = (node: SerializedObject): boolean =>
  node.type !== 'line' &&
  typeof node.fill === 'string' &&
  node.fill !== '' &&
  node.fill !== 'transparent'
