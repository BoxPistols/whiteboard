import type { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { typeNameOf } from '../editor/layerNames'

// 種類は type と data だけで決まるため、保存用の形のまま調べられる
const typeOf = (node: SerializedObject): string => typeNameOf(node as unknown as fabric.Object)

// 部品の中の要素の呼び名。利用者が付けた名前を使い、無ければレイヤーの一覧と同じ種類の名前にする。
// 同じ種類が並ぶときは、どれのことか分かるよう番号を付ける
export const labelNodes = (nodes: SerializedObject[]): string[] => {
  const unnamed = nodes.filter((node) => !node.data?.name)
  return nodes.map((node) => {
    if (node.data?.name) return node.data.name
    const type = typeOf(node)
    const same = unnamed.filter((other) => typeOf(other) === type)
    return same.length > 1 ? `${type} ${same.indexOf(node) + 1}` : type
  })
}

// 色の上書きを塗りに当てるか（線やフリーハンドのように塗りが無いものは線の色）
export const isPaintedWithFill = (node: SerializedObject): boolean =>
  node.type !== 'line' &&
  typeof node.fill === 'string' &&
  node.fill !== '' &&
  node.fill !== 'transparent'
