import type { fabric } from 'fabric'
import { overrideNodes } from '../components/instance'
import { getNodeKey } from '../components/nodePaths'
import { readTextStyle } from './textStyle'

// 要素の中にある文字。グループと部品は、中の要素を1つずつ調べる
export const listTextNodes = (obj: fabric.Object): fabric.Object[] => {
  if (obj.type === 'group') return (obj as fabric.Group).getObjects().flatMap(listTextNodes)
  return readTextStyle(obj)?.text?.trim() ? [obj] : []
}

// 部品の中の文字の太さを、置いた先での変更として変える
export const setInstanceBold = (instance: fabric.Object, bold: boolean): void => {
  const keys = listTextNodes(instance).flatMap((node) => getNodeKey(instance, node) ?? [])
  if (keys.length === 0) return
  overrideNodes(instance, Object.fromEntries(keys.map((key) => [key, { bold }])))
}
